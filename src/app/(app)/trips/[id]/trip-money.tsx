import { saveTripMoneyAction } from "../actions";
import { PendingButton } from "@/components/pending-button";
import { type MoneyStart, TripMoneyFields } from "@/components/trip-money-fields";
import { type MoneyField, amountLine, moneyLabel, PAID_TO_LABEL, profitAud } from "@/lib/money-rules";
import { money } from "@/lib/quote-rules";
import type { TripAmount, TripDoc } from "@/lib/types";

const asStart = (a?: TripAmount): MoneyStart | undefined =>
  a ? { amount: String(a.amount), currency: a.currency, rate: a.currency === "AUD" ? "" : String(a.rate), rateSource: a.rateSource === "ecb" ? "ecb" : "typed", rateDate: a.rateDate } : undefined;

/** What the trip brought in and cost, and the profit. The form is open when the trip is over and nothing is recorded (`ended`), or when asked for (`open`). */
export function TripMoneyBox({ t, suppliers, ended, open = false }: { t: TripDoc; suppliers: { _id: string; name: string; currency?: string }[]; ended: boolean; open?: boolean }) {
  const m = t.money;
  const before = t.cancelled?.moneyBefore;
  const paidTo = m?.paidTo ?? "ju";
  // Paid to the supplier directly, the supplier cost is the same amount, so it isn't shown twice.
  const rows: [MoneyField, TripAmount | undefined][] = [
    ["revenue", m?.revenue],
    ...(paidTo === "supplier" ? [] : ([["cost", m?.cost]] as [MoneyField, TripAmount | undefined][])),
    ["commission", m?.commission],
  ];
  return (
    <section id="money" className="order-1 min-w-0 scroll-mt-4 rounded-2xl border border-line bg-card p-5 lg:order-none">
      <h2 className="font-display text-xl text-navy">Trip money</h2>
      {m ? (
        <dl className="mt-3 flex flex-col gap-2 text-sm">
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted">The customer paid</dt>
            <dd>{PAID_TO_LABEL[paidTo]}</dd>
          </div>
          {rows.map(([f, a]) => (
            <div key={f} className="flex flex-wrap justify-between gap-x-4">
              <dt className="text-muted">{moneyLabel(f, paidTo)}</dt>
              <dd>{a ? amountLine(a) : "Not recorded"}</dd>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-x-4 border-t border-line pt-2 font-semibold">
            <dt>Profit</dt>
            <dd className={profitAud(m) < 0 ? "text-red-800" : "text-navy"}>{money(profitAud(m), "AUD")}</dd>
          </div>
          {m.revenue.amount === 0 && !t.cancelled && <p className="text-xs text-amber-800">Revenue is 0, so it shows as not known in Analytics.</p>}
          {before && <p className="text-xs text-muted">Set to 0 when the trip was cancelled, as everything was refunded. Before that the customer had paid {amountLine(before.revenue)}.</p>}
          {t.supplierName && <p className="text-xs text-muted">Supplier: {t.supplierName}</p>}
        </dl>
      ) : (
        <p className="mt-1 text-sm text-muted">Not recorded yet. Add what the customer paid, what the supplier was paid and the commission (0 is fine), so the trip counts in Analytics. Once payments are built, they will fill this in.</p>
      )}
      <details className="mt-3" open={open || (!m && ended)}>
        <summary className="cursor-pointer text-sm text-navy underline">{m ? "Change the trip money" : "Add the trip money"}</summary>
        <form action={saveTripMoneyAction} className="mt-3 flex flex-col gap-4">
          <input type="hidden" name="id" value={t._id} />
          <label className="flex flex-col gap-1 text-xs text-muted">
            Supplier used (optional)
            <select className="field sm:max-w-sm" name="supplierId" defaultValue={t.supplierId ?? ""}>
              <option value="">None or not on the list</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <TripMoneyFields
            day={t.dateTo}
            costCurrency={suppliers.find((s) => s._id === t.supplierId)?.currency}
            paidTo={m?.paidTo}
            start={{ revenue: asStart(m?.revenue), cost: paidTo === "supplier" ? undefined : asStart(m?.cost), commission: asStart(m?.commission) }}
          />
          <div>
            <PendingButton pendingLabel="Saving…" className="btn-line">
              Save trip money
            </PendingButton>
          </div>
        </form>
      </details>
    </section>
  );
}
