import { profitAud } from "./money-rules";
import type { PaidTo, TripMoney } from "./types";

/**
 * Revenue, cost and profit across trips, with no database, so it can be tested. Trips count in
 * the month they ended. Periods are Australian financial years, July to June.
 */

export interface TripFigures {
  /** The day the trip ended, YYYY-MM-DD. */
  day: string;
  /** Not ended yet (In progress or In transit): counted, and the page says how many. */
  booked?: boolean;
  /** Called off: counted with whatever money was left on it, and the page says how many. */
  cancelled?: boolean;
  destinations: string;
  supplierName?: string;
  money: Pick<TripMoney, "revenue" | "cost" | "commission" | "paidTo">;
}

export interface Sums {
  trips: number;
  revenue: number;
  cost: number;
  commission: number;
  profit: number;
}

const zero = (): Sums => ({ trips: 0, revenue: 0, cost: 0, commission: 0, profit: 0 });
const cents = (n: number) => Math.round(n * 100) / 100;

function add(s: Sums, t: TripFigures) {
  s.trips += 1;
  s.revenue = cents(s.revenue + t.money.revenue.aud);
  s.cost = cents(s.cost + (t.money.cost?.aud ?? 0));
  s.commission = cents(s.commission + (t.money.commission?.aud ?? 0));
  s.profit = cents(s.profit + profitAud(t.money));
}

/** The financial year a day falls in, named by the year it starts: 2026-12-23 → 2026 (July 2026 to June 2027). */
export const fyOf = (day: string) => (Number(day.slice(5, 7)) >= 7 ? Number(day.slice(0, 4)) : Number(day.slice(0, 4)) - 1);
export const fyLabel = (start: number) => `FY ${start}–${String(start + 1).slice(2)}`;
export const fyRange = (start: number) => ({ from: `${start}-07-01`, to: `${start + 1}-06-30` });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;

/** The months a period covers: a financial year's twelve, or for all time every month from the first trip to the last. */
export function monthsOf(fy: number | null, trips: TripFigures[]): string[] {
  let first: string, last: string;
  if (fy !== null) {
    first = `${fy}-07`;
    last = `${fy + 1}-06`;
  } else {
    if (!trips.length) return [];
    const days = trips.map((t) => t.day).sort();
    first = days[0].slice(0, 7);
    last = days[days.length - 1].slice(0, 7);
  }
  const out: string[] = [];
  let [y, m] = first.split("-").map(Number);
  while (`${y}-${String(m).padStart(2, "0")}` <= last) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export interface Summary {
  totals: Sums;
  /** Trips whose revenue was entered as 0 (not known). They count, but revenue and profit are short by them. */
  unknownRevenue: number;
  /** Trips counted that have not ended yet. */
  booked: number;
  /** Cancelled trips counted. */
  cancelled: number;
  months: (Sums & { key: string; label: string })[];
  bySupplier: (Sums & { name: string })[];
  byDestination: (Sums & { name: string })[];
  /** Paid to Journeys Unlimited, then paid to the supplier directly; only those with trips. */
  byPaidTo: (Sums & { name: string; paidTo: PaidTo })[];
}

/** Everything the Analytics page shows, for one financial year (`fy`) or all time (null). */
export function summarise(all: TripFigures[], fy: number | null): Summary {
  const trips = fy === null ? all : all.filter((t) => fyOf(t.day) === fy);
  const totals = zero();
  const months = new Map(monthsOf(fy, trips).map((k) => [k, zero()]));
  const suppliers = new Map<string, Sums>();
  const places = new Map<string, { name: string; sums: Sums }>();
  let unknownRevenue = 0;
  let booked = 0;
  let cancelled = 0;
  const paid: Record<PaidTo, Sums> = { ju: zero(), supplier: zero() };
  for (const t of trips) {
    add(totals, t);
    add(paid[t.money.paidTo ?? "ju"], t);
    // A cancelled trip's 0 is a real answer (it was refunded), not "not known".
    if (t.money.revenue.amount === 0 && !t.cancelled) unknownRevenue += 1;
    if (t.booked) booked += 1;
    if (t.cancelled) cancelled += 1;
    const m = months.get(t.day.slice(0, 7));
    if (m) add(m, t);
    const sup = t.supplierName ?? "No supplier recorded";
    if (!suppliers.has(sup)) suppliers.set(sup, zero());
    add(suppliers.get(sup)!, t);
    const placeKey = t.destinations.trim().toLowerCase();
    if (!places.has(placeKey)) places.set(placeKey, { name: t.destinations.trim(), sums: zero() });
    add(places.get(placeKey)!.sums, t);
  }
  const byProfit = (a: Sums, b: Sums) => b.profit - a.profit || b.revenue - a.revenue;
  return {
    totals,
    unknownRevenue,
    booked,
    cancelled,
    months: [...months].map(([key, s]) => ({ key, label: monthLabel(key), ...s })),
    bySupplier: [...suppliers].map(([name, s]) => ({ name, ...s })).sort(byProfit),
    byDestination: [...places.values()].map(({ name, sums }) => ({ name, ...sums })).sort(byProfit),
    byPaidTo: (["ju", "supplier"] as PaidTo[]).filter((p) => paid[p].trips > 0).map((p) => ({ paidTo: p, name: p === "ju" ? "Paid to Journeys Unlimited" : "Paid to the supplier directly", ...paid[p] })),
  };
}

/** Profit as a share of revenue, or null when there is no revenue. */
export const marginPct = (s: Pick<Sums, "revenue" | "profit">) => (s.revenue > 0 ? Math.round((s.profit / s.revenue) * 1000) / 10 : null);
