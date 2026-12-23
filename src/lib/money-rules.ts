import { isDay } from "./inquiry-rules";
import { money } from "./quote-rules";
import type { PaidTo, TripAmount, TripMoney } from "./types";

/**
 * Trip money with no database or network, so it can be tested: reading the three amounts from a
 * form, turning each into AUD, and profit.
 */

/** Currencies a trip's money can be in. LKR and AED have no European Central Bank rate: type it. */
export const TRIP_CURRENCIES = ["AUD", "INR", "USD", "NZD", "SGD", "EUR", "GBP", "IDR", "THB", "MYR", "LKR", "AED"];

export type MoneyField = "revenue" | "cost" | "commission";
/** Who the customer paid, in words. */
export const PAID_TO_LABEL: Record<PaidTo, string> = { ju: "Journeys Unlimited", supplier: "The supplier directly" };

/** The labels when the customer paid the supplier directly. */
export const DIRECT_LABEL: Record<MoneyField, string> = {
  revenue: "Total the customer paid the supplier",
  cost: "Total paid to the supplier",
  commission: "Commission the supplier paid us",
};

export const moneyLabel = (field: MoneyField, paidTo: PaidTo = "ju") => (paidTo === "supplier" ? DIRECT_LABEL : MONEY_LABEL)[field];

export const MONEY_LABEL: Record<MoneyField, string> = {
  revenue: "Total amount paid for the trip (revenue)",
  cost: "Total paid to the supplier",
  commission: "Total commission earned",
};

const cents = (n: number) => Math.round(n * 100) / 100;

/** "8,400", "$8400", " -1 200.50 " → a number; "" → undefined; anything else → NaN. */
export function readAmount(raw: string | undefined): number | undefined {
  const s = (raw ?? "").replace(/[\s,$]/g, "");
  if (!s) return undefined;
  return /^-?\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}

/** A typed rate: a positive number, or undefined when blank. */
export function readRate(raw: string | undefined): number | undefined {
  const s = (raw ?? "").replace(/[\s,]/g, "");
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** The AUD value of an amount: amount ÷ (how many of the currency make 1 AUD), to the cent. */
export const toAud = (amount: number, currency: string, rate: number) => (currency === "AUD" ? cents(amount) : cents(amount / rate));

export interface MoneyLine {
  amount?: string;
  currency?: string;
  rate?: string;
  /** "ecb" when the rate box still holds the bank's rate for `rateDate`, "typed" otherwise. */
  rateSource?: string;
  rateDate?: string;
}

/**
 * One amount from the form, or an error to show. `required` needs an amount; `signed` allows a
 * negative one. `lookup` gives the bank's rate when none was typed.
 */
/** What to say when an amount is left empty. Every amount is needed: 0 is a real answer. */
const MISSING_HINT: Record<MoneyField, string> = {
  revenue: "Put 0 if you don't know it.",
  cost: "Put 0 if nothing was paid to a supplier.",
  commission: "Put 0 if there was none.",
};

export function readLine(
  field: MoneyField,
  line: MoneyLine,
  opts: { required: boolean; signed: boolean; lookupRate?: number; lookupDate?: string },
): { ok: true; value?: TripAmount } | { ok: false; error: string } {
  const label = field === "revenue" ? "The trip's revenue" : field === "cost" ? "What was paid to the supplier" : "The commission";
  const amount = readAmount(line.amount);
  if (amount === undefined) return opts.required ? { ok: false, error: `${label} is needed. ${MISSING_HINT[field]}` } : { ok: true };
  if (Number.isNaN(amount)) return { ok: false, error: `${label} should be a number, like 8,400 or 8400.50.` };
  if (amount < 0 && !opts.signed) return { ok: false, error: `${label} can't be below 0.` };
  if (Math.abs(amount) > 100_000_000) return { ok: false, error: `${label} looks too big.` };
  const currency = (line.currency ?? "AUD").toUpperCase();
  if (!TRIP_CURRENCIES.includes(currency)) return { ok: false, error: `Choose the currency for ${label.toLowerCase()}.` };
  if (currency === "AUD") return { ok: true, value: { amount, currency, rate: 1, rateSource: "same", aud: cents(amount) } };
  const typed = readRate(line.rate);
  if (Number.isNaN(typed)) return { ok: false, error: `The exchange rate for ${currency} should be a number above 0: how many ${currency} make 1 AUD.` };
  const useTyped = typed !== undefined && !(line.rateSource === "ecb" && opts.lookupRate !== undefined && Math.abs(typed - opts.lookupRate) < 1e-9);
  const rate = useTyped ? typed! : opts.lookupRate;
  if (rate === undefined) return { ok: false, error: `Type the exchange rate for ${currency}: how many ${currency} make 1 AUD.` };
  return {
    ok: true,
    value: {
      amount,
      currency,
      rate,
      rateSource: useTyped ? "typed" : "ecb",
      ...(useTyped ? {} : isDay(opts.lookupDate ?? "") ? { rateDate: opts.lookupDate } : {}),
      aud: toAud(amount, currency, rate),
    },
  };
}

/** Profit in AUD: revenue - supplier cost + commission. */
export const profitAud = (m: Pick<TripMoney, "revenue" | "cost" | "commission">) => cents(m.revenue.aud - m.cost.aud + m.commission.aud);

/** "INR 767,856 (AUD 13,193 at 58.2)" or "AUD 8,400". */
export function amountLine(a: TripAmount): string {
  if (a.currency === "AUD") return money(a.amount, "AUD");
  return `${money(a.amount, a.currency)} (${money(a.aud, "AUD")} at ${Number(a.rate.toFixed(4))})`;
}

/** The history line when trip money is saved. */
export function moneyHistory(m: Pick<TripMoney, "revenue" | "cost" | "commission" | "paidTo">): string {
  if (m.paidTo === "supplier") return `Trip money: the customer paid the supplier directly ${amountLine(m.revenue)}, commission ${amountLine(m.commission)}. Profit ${money(profitAud(m), "AUD")}.`;
  const parts = [`revenue ${amountLine(m.revenue)}`];
  parts.push(`supplier ${amountLine(m.cost)}`, `commission ${amountLine(m.commission)}`);
  return `Trip money: ${parts.join(", ")}. Profit ${money(profitAud(m), "AUD")}.`;
}
