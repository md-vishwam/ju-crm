import type { QuoteOption } from "./types";

/**
 * Prices on a quote. A quote has one currency (the one the customer pays in), one markup, and one
 * or more options, each priced per person. No database here, so it can be tested.
 *
 * The exchange rate is typed the way people say it: "1 AUD = 58.2 INR" is a rate of 58.2, meaning
 * how many of the supplier's currency buy one of the quote's.
 */

export const MAX_OPTIONS = 6;
export const QUOTE_CURRENCIES = ["AUD", "INR", "USD", "NZD", "SGD", "EUR", "GBP"];

type CostBits = Pick<QuoteOption, "cost" | "costCurrency" | "rate">;

/** The supplier's amount in the quote's currency, or null when it can't be worked out yet. */
export function costInQuoteCurrency(o: CostBits, quoteCurrency: string): number | null {
  if (o.cost === undefined || !o.costCurrency) return null;
  if (o.costCurrency === quoteCurrency) return o.cost;
  return o.rate && o.rate > 0 ? o.cost / o.rate : null;
}

/**
 * The price per person the markup gives: the supplier's amount in the quote's currency, plus the
 * markup, shared between the people, rounded up to a whole unit. Null until there is enough to go on.
 */
export function suggestedPerPerson(o: CostBits & { people?: number }, quoteCurrency: string, markupPct: number | undefined): number | null {
  const cost = costInQuoteCurrency(o, quoteCurrency);
  if (cost === null || !o.people || o.people < 1) return null;
  // Rounded to cents first, so a sum that is a whole number on paper isn't pushed up by a stray fraction.
  return Math.ceil(Math.round(((cost * (1 + (markupPct ?? 0) / 100)) / o.people) * 100) / 100);
}

export const optionTotal = (o: Pick<QuoteOption, "perPerson" | "people">) => Math.round(o.perPerson * o.people * 100) / 100;

/** What is left after the supplier is paid, and that as a percentage on top of the supplier's amount. */
export function margin(o: QuoteOption, quoteCurrency: string): { amount: number; pct: number | null } | null {
  const cost = costInQuoteCurrency(o, quoteCurrency);
  if (cost === null) return null;
  const amount = optionTotal(o) - cost;
  return { amount, pct: cost > 0 ? Math.round((amount / cost) * 1000) / 10 : null };
}

/** "AUD 3,685", "INR 767,856", "AUD 3,685.50". */
export const money = (amount: number, currency: string) => `${currency} ${amount.toLocaleString("en-AU", { maximumFractionDigits: Number.isInteger(amount) ? 0 : 2, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 })}`;

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/** What the customer is offered: "AUD 3,685 per person, AUD 14,740 for 4 people". */
export function optionLine(o: Pick<QuoteOption, "perPerson" | "people">, currency: string): string {
  return o.people === 1 ? `${money(o.perPerson, currency)} for 1 person` : `${money(o.perPerson, currency)} per person, ${money(optionTotal(o), currency)} for ${people(o.people)}`;
}

/** Staff only: "Supplier INR 767,856 at 1 AUD = 58.2 INR is AUD 13,193. Margin AUD 1,547 (11.7%)." Null when no supplier amount is recorded. */
export function costLine(o: QuoteOption, currency: string): string | null {
  if (o.cost === undefined || !o.costCurrency) return null;
  const supplier = `Supplier ${money(o.cost, o.costCurrency)}`;
  const m = margin(o, currency);
  if (!m) return `${supplier}. Add the exchange rate to see the margin.`;
  const converted = o.costCurrency === currency ? "" : ` at 1 ${currency} = ${o.rate} ${o.costCurrency} is ${money(Math.round(costInQuoteCurrency(o, currency)!), currency)}`;
  return `${supplier}${converted}. Margin ${money(Math.round(m.amount), currency)}${m.pct === null ? "" : ` (${m.pct}%)`}.`;
}

// ---------------------------------------------------------------- reading the prices form

export interface PricesData {
  currency: string;
  markupPct?: number;
  options: Omit<QuoteOption, "id">[];
}

export interface RawOption {
  name: string;
  people: string;
  perPerson: string;
  cost: string;
  costCurrency: string;
  rate: string;
}

/** Reads a typed number: "3,685", " 767 856 ", "58.2". Empty is undefined; anything else that isn't a number is NaN. */
export function typedNumber(raw: string): number | undefined {
  const s = raw.replace(/[\s,]/g, "");
  if (s === "") return undefined;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

const CODE = /^[A-Z]{3}$/;

/** Checks what was typed on the prices form. Says what is wrong in plain words, naming the option. */
export function readPrices(raw: { currency: string; markupPct: string; options: RawOption[] }): { ok: true; data: PricesData } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  const currency = raw.currency.trim().toUpperCase();
  if (!CODE.test(currency)) return bad("The currency is a three-letter code, like AUD or INR.");
  const markupPct = typedNumber(raw.markupPct);
  if (markupPct !== undefined && (Number.isNaN(markupPct) || markupPct > 500)) return bad("The markup is a percentage, like 12 or 12.5.");
  // A row left completely empty is ignored, so a spare option doesn't get in the way.
  const rows = raw.options.filter((o) => [o.name, o.people, o.perPerson, o.cost, o.rate].some((x) => x.trim() !== ""));
  if (rows.length === 0) return bad("Add at least one option with a price.");
  if (rows.length > MAX_OPTIONS) return bad(`A quote can have up to ${MAX_OPTIONS} options.`);
  const options: PricesData["options"] = [];
  for (const [i, r] of rows.entries()) {
    const which = rows.length === 1 ? "The option" : `Option ${i + 1}`;
    const name = r.name.trim();
    if (!name) return bad(`${which} needs a name.`);
    if (name.length > 60) return bad(`Keep the name of ${which.toLowerCase()} under 60 characters.`);
    if (options.some((o) => o.name.toLowerCase() === name.toLowerCase())) return bad(`Two options are both called "${name}". Give each its own name.`);
    const count = typedNumber(r.people);
    if (count === undefined || !Number.isInteger(count) || count < 1 || count > 99) return bad(`${which} needs the number of people it is priced for.`);
    const perPerson = typedNumber(r.perPerson);
    if (perPerson === undefined || Number.isNaN(perPerson) || perPerson <= 0 || perPerson > 100_000_000) return bad(`${which} needs a price per person.`);
    const cost = typedNumber(r.cost);
    if (cost !== undefined && (Number.isNaN(cost) || cost > 10_000_000_000)) return bad(`The supplier's amount for ${which.toLowerCase()} is not a number.`);
    const option: PricesData["options"][number] = { name, people: count, perPerson: Math.round(perPerson * 100) / 100 };
    if (cost !== undefined) {
      const costCurrency = r.costCurrency.trim().toUpperCase();
      if (!CODE.test(costCurrency)) return bad(`Say which currency the supplier's amount for ${which.toLowerCase()} is in (a three-letter code, like INR).`);
      option.cost = cost;
      option.costCurrency = costCurrency;
      if (costCurrency !== currency) {
        const rate = typedNumber(r.rate);
        if (rate === undefined || Number.isNaN(rate) || rate <= 0) return bad(`${which} needs the exchange rate: how many ${costCurrency} for 1 ${currency}.`);
        option.rate = rate;
      }
    }
    options.push(option);
  }
  return { ok: true, data: { currency, markupPct, options } };
}
