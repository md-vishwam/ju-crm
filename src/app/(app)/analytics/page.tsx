import Link from "next/link";
import { ProfitChart, RevenueCostChart } from "./charts";
import { PageHeader } from "@/components/page-header";
import { one } from "@/components/ui";
import { tripFigures, tripsWithoutMoney } from "@/lib/analytics";
import { fyLabel, fyOf, fyRange, marginPct, type Sums, summarise } from "@/lib/analytics-rules";
import { requireUser } from "@/lib/auth";
import { formatDay, sydneyDay } from "@/lib/inquiry-rules";

const aud = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-AU", { maximumFractionDigits: 0 })}`;

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-line bg-card p-4">
      <span className="text-xs text-muted">{label}</span>
      <span className={`font-display text-2xl ${tone === "bad" ? "text-red-800" : "text-navy"}`}>{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </div>
  );
}

function Table({ title, about, first, rows }: { title: string; about?: string; first: string; rows: (Sums & { name: string })[] }) {
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="font-display text-xl text-navy">{title}</h2>
        {about && <p className="text-xs text-muted">{about}</p>}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-navy text-sand">
            <tr>
              <th className="px-4 py-2.5 font-semibold">{first}</th>
              <th className="px-4 py-2.5 text-right font-semibold">Trips</th>
              <th className="px-4 py-2.5 text-right font-semibold">Revenue</th>
              <th className="px-4 py-2.5 text-right font-semibold">Supplier cost</th>
              <th className="px-4 py-2.5 text-right font-semibold">Commission</th>
              <th className="px-4 py-2.5 text-right font-semibold">Profit</th>
              <th className="px-4 py-2.5 text-right font-semibold">Margin</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-line">
                <td className="px-4 py-2.5">{r.name}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{r.trips}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{aud(r.revenue)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{aud(r.cost)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{aud(r.commission)}</td>
                <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${r.profit < 0 ? "text-red-800" : ""}`}>{aud(r.profit)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{marginPct(r) === null ? "–" : `${marginPct(r)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Revenue, supplier cost, commission and profit from trips. Admins only. */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("admin");
  const sp = await searchParams;
  const today = sydneyDay(new Date());
  const [trips, missing] = await Promise.all([tripFigures(today), tripsWithoutMoney()]);
  const years = [...new Set([fyOf(today), ...trips.map((t) => fyOf(t.day))])].sort((a, b) => b - a);
  const asked = one(sp.fy);
  const fy = asked === "all" ? null : asked && /^\d{4}$/.test(asked) && years.includes(Number(asked)) ? Number(asked) : fyOf(today);
  const s = summarise(trips, fy);
  const margin = marginPct(s.totals);
  const direct = s.byPaidTo.find((r) => r.paidTo === "supplier");
  const range = fy !== null ? fyRange(fy) : null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Analytics"
        about={`Revenue, supplier cost and profit from trips, in AUD. ${range ? `${fyLabel(fy!)}: ${formatDay(range.from)} to ${formatDay(range.to)}.` : "All time."} Each trip counts in the month it ended.`}
      />

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Period">
        {[...years.map((y) => ({ key: String(y), label: fyLabel(y) })), { key: "all", label: "All time" }].map((p) => {
          const on = fy === null ? p.key === "all" : p.key === String(fy);
          return (
            <Link key={p.key} href={`/analytics?fy=${p.key}`} className={`rounded-full px-4 py-1.5 ${on ? "bg-navy text-sand" : "border border-line bg-card hover:border-navy"}`} aria-current={on ? "page" : undefined}>
              {p.label}
            </Link>
          );
        })}
      </nav>

      {(s.booked > 0 || s.cancelled > 0) && (
        <p className="text-sm text-muted">
          {s.booked > 0 && `Includes ${s.booked === 1 ? "1 trip that hasn't" : `${s.booked} trips that haven't`} ended yet. `}
          {s.cancelled > 0 && `Includes ${s.cancelled === 1 ? "1 cancelled trip" : `${s.cancelled} cancelled trips`}, with the money left on ${s.cancelled === 1 ? "it" : "them"}.`}
        </p>
      )}
      {(missing > 0 || s.unknownRevenue > 0) && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {missing > 0 && (
            <>
              {missing === 1 ? "1 trip has" : `${missing} trips have`} no money recorded, so {missing === 1 ? "it is" : "they are"} not counted.{" "}
              <Link href="/trips?tab=all&money=none" className="underline">
                See {missing === 1 ? "it" : "them"}
              </Link>
              .{" "}
            </>
          )}
          {s.unknownRevenue > 0 && `${s.unknownRevenue === 1 ? "1 trip has" : `${s.unknownRevenue} trips have`} revenue entered as 0 (not known), so revenue and profit are short by ${s.unknownRevenue === 1 ? "it" : "them"}.`}
        </p>
      )}

      {s.totals.trips === 0 ? (
        <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">
          No trips with money recorded {fy !== null ? `in ${fyLabel(fy)}` : "yet"}. Money is added in the Trip money part of each trip.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Tile
              label="Revenue"
              value={aud(s.totals.revenue)}
              sub={`${s.totals.trips} ${s.totals.trips === 1 ? "trip" : "trips"}${direct ? `. ${aud(direct.revenue)} of it paid to suppliers directly` : ""}`}
            />
            <Tile label="Paid to suppliers" value={aud(s.totals.cost)} />
            <Tile label="Commission" value={aud(s.totals.commission)} />
            <Tile label="Profit" value={aud(s.totals.profit)} sub={margin !== null ? `${margin}% of revenue` : undefined} tone={s.totals.profit < 0 ? "bad" : undefined} />
            <Tile label="Profit per trip" value={aud(Math.round(s.totals.profit / s.totals.trips))} />
          </div>

          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
            <h2 className="font-display text-xl text-navy">Revenue and supplier cost each month</h2>
            <RevenueCostChart months={s.months} />
          </section>
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
            <div>
              <h2 className="font-display text-xl text-navy">Profit each month</h2>
              <p className="text-xs text-muted">Revenue minus supplier cost plus commission. Below the line is a loss.</p>
            </div>
            <ProfitChart months={s.months} />
          </section>

          {s.byPaidTo.some((r) => r.paidTo === "supplier") && (
            <Table
              title="Who the customer paid"
              about="When the customer paid the supplier directly, the whole trip counts as revenue and as supplier cost, so the profit is the commission and the margin looks lower."
              first="Paid to"
              rows={s.byPaidTo}
            />
          )}
          <Table title="By supplier" first="Supplier" rows={s.bySupplier} />
          <Table title="By destination" first="Destination" rows={s.byDestination} />
        </>
      )}
    </div>
  );
}
