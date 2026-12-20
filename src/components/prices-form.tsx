"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { savePricesAction, type PricesFormState } from "@/app/(app)/inquiries/actions";
import { margin, MAX_OPTIONS, money, optionLine, QUOTE_CURRENCIES, suggestedPerPerson, typedNumber } from "@/lib/quote-rules";

export interface PriceRow {
  name: string;
  people: string;
  perPerson: string;
  cost: string;
  costCurrency: string;
  rate: string;
}

interface Props {
  inquiryId: string;
  versionId: string;
  currency: string;
  markupPct: string;
  rows: PriceRow[];
  /** Whose amount "what the supplier charges" is, when the quote was made from a supplier's answer. */
  supplierName?: string;
  cancelHref: string;
}

const CODE = /^[A-Z]{3}$/;
const good = (n: number | undefined): n is number => n !== undefined && !Number.isNaN(n);

/**
 * The prices on a quote: the currency the customer pays in, the markup for this quote, and one or
 * more options priced per person. What the supplier charges is typed beside each option, so the
 * suggested price and the margin show as you type. Everything typed is kept here, so it survives
 * a problem with one field.
 */
export function PricesForm({ inquiryId, versionId, currency: initialCurrency, markupPct: initialMarkup, rows: initialRows, supplierName, cancelHref }: Props) {
  const [state, action, pending] = useActionState(savePricesAction, { n: 0 } as PricesFormState);
  const [currency, setCurrency] = useState(initialCurrency);
  const [markup, setMarkup] = useState(initialMarkup);
  const [rows, setRows] = useState(() => initialRows.map((r, i) => ({ id: i, ...r })));
  const [nextId, setNextId] = useState(initialRows.length);

  const quoteCurrency = currency.trim().toUpperCase();
  const markupNumber = typedNumber(markup.replace("%", ""));
  const change = (id: number, patch: Partial<PriceRow>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="id" value={inquiryId} />
      <input type="hidden" name="versionId" value={versionId} />

      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">For the whole quote</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            Currency the customer pays in
            <input className="field max-w-40 uppercase" name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} list="quote-currencies" maxLength={3} required autoComplete="off" />
            <span className="text-xs font-normal text-muted">AUD unless they are paying from another country.</span>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            Markup for this quote, as a percentage
            <input className="field max-w-40" name="markupPct" value={markup} onChange={(e) => setMarkup(e.target.value)} inputMode="decimal" placeholder="12" autoComplete="off" />
            <span className="text-xs font-normal text-muted">Starts from the usual markup in Settings. Changing it here changes this quote only.</span>
          </label>
        </div>
        <datalist id="quote-currencies">
          {QUOTE_CURRENCIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </section>

      {rows.map((r, i) => {
        const people = typedNumber(r.people);
        const cost = typedNumber(r.cost);
        const rate = typedNumber(r.rate);
        const perPerson = typedNumber(r.perPerson);
        const costCurrency = r.costCurrency.trim().toUpperCase();
        const needsRate = CODE.test(costCurrency) && CODE.test(quoteCurrency) && costCurrency !== quoteCurrency;
        const costBits = { cost: good(cost) ? cost : undefined, costCurrency: CODE.test(costCurrency) ? costCurrency : undefined, rate: needsRate && good(rate) && rate > 0 ? rate : undefined };
        const count = good(people) && Number.isInteger(people) && people > 0 ? people : undefined;
        const suggested = good(markupNumber) || markupNumber === undefined ? suggestedPerPerson({ ...costBits, people: count }, quoteCurrency, markupNumber) : null;
        const priced = good(perPerson) && perPerson > 0 && count ? { id: "", name: r.name, people: count, perPerson, ...costBits } : null;
        const m = priced ? margin(priced, quoteCurrency) : null;
        return (
          <section key={r.id} className="rounded-2xl border border-line bg-card p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-xl text-navy">Option {i + 1}</h2>
              {rows.length > 1 && (
                <button type="button" className="ml-auto text-xs text-red-800 underline" onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}>
                  Remove this option
                </button>
              )}
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-6">
              <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-4">
                Name the customer sees
                <input className="field" name="optName" value={r.name} onChange={(e) => change(r.id, { name: e.target.value })} maxLength={60} placeholder="Option 1, or 4-star hotels" autoComplete="off" />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-2">
                People
                <input className="field" name="optPeople" value={r.people} onChange={(e) => change(r.id, { people: e.target.value })} inputMode="numeric" placeholder="4" autoComplete="off" />
              </label>
            </div>

            <div className="mt-4 rounded-xl bg-navy/5 p-3">
              <p className="text-sm font-medium">What {supplierName ?? "the supplier"} charges for everyone</p>
              <p className="text-xs text-muted">Only staff see this. Leave it empty if you only want to record the price.</p>
              <div className="mt-2 flex flex-wrap items-end gap-3">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">
                  Amount
                  <input className="field w-40" name="optCost" value={r.cost} onChange={(e) => change(r.id, { cost: e.target.value })} inputMode="decimal" placeholder="767,856" autoComplete="off" />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">
                  Currency
                  <input className="field w-24 uppercase" name="optCostCurrency" value={r.costCurrency} onChange={(e) => change(r.id, { costCurrency: e.target.value })} list="quote-currencies" maxLength={3} placeholder="INR" autoComplete="off" />
                </label>
                {needsRate ? (
                  <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">
                    Exchange rate: 1 {quoteCurrency} =
                    <span className="flex items-center gap-2">
                      <input className="field w-28" name="optRate" value={r.rate} onChange={(e) => change(r.id, { rate: e.target.value })} inputMode="decimal" placeholder="58.2" autoComplete="off" />
                      <span className="text-sm font-normal">{costCurrency}</span>
                    </span>
                  </label>
                ) : (
                  <input type="hidden" name="optRate" value="" />
                )}
              </div>
              {suggested !== null && (
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span>
                    {good(markupNumber) && markupNumber > 0 ? `With ${markupNumber}% markup` : "With no markup"}: <strong>{money(suggested, quoteCurrency)}</strong> per person
                  </span>
                  <button type="button" className="text-navy underline" onClick={() => change(r.id, { perPerson: String(suggested) })}>
                    Use this price
                  </button>
                </p>
              )}
            </div>

            <label className="mt-4 flex min-w-0 flex-col gap-1 text-sm font-medium">
              Price per person{CODE.test(quoteCurrency) ? `, in ${quoteCurrency}` : ""}
              <input className="field max-w-48" name="optPerPerson" value={r.perPerson} onChange={(e) => change(r.id, { perPerson: e.target.value })} inputMode="decimal" placeholder="3,685" autoComplete="off" />
            </label>
            {priced && CODE.test(quoteCurrency) && (
              <p className="mt-2 text-sm">
                The customer sees: {optionLine(priced, quoteCurrency)}.
                {m && (
                  <span className={m.amount < 0 ? " font-semibold text-red-800" : " text-muted"}>
                    {" "}
                    {m.amount < 0 ? "This is below what the supplier charges: " : "Margin: "}
                    {money(Math.round(m.amount), quoteCurrency)}
                    {m.pct === null ? "" : ` (${m.pct}%)`}.
                  </span>
                )}
              </p>
            )}
          </section>
        );
      })}

      {rows.length < MAX_OPTIONS && (
        <div>
          <button
            type="button"
            className="btn-line"
            onClick={() => {
              const first = rows[0];
              setRows((all) => [...all, { id: nextId, name: `Option ${all.length + 1}`, people: first?.people ?? "", perPerson: "", cost: "", costCurrency: first?.costCurrency ?? "", rate: first?.rate ?? "" }]);
              setNextId((n) => n + 1);
            }}
          >
            + Add an option
          </button>
        </div>
      )}

      {state.error && (
        <p key={state.n} role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-line disabled:opacity-60" disabled={pending}>
          {pending ? "Saving…" : "Save prices"}
        </button>
        <button className="btn disabled:opacity-60" disabled={pending} name="then" value="sent">
          Save and mark as sent today
        </button>
        <Link href={cancelHref} className="text-sm text-navy underline">
          Cancel
        </Link>
      </div>
      <p className="text-xs text-muted">Once a quote is marked as sent its prices are fixed. A change of price is a new version.</p>
    </form>
  );
}
