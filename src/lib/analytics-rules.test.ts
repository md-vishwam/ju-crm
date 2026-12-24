import { describe, expect, it } from "vitest";
import { fyLabel, fyOf, marginPct, monthsOf, summarise, type TripFigures } from "./analytics-rules";

const aud = (n: number) => ({ amount: n, currency: "AUD", rate: 1, rateSource: "same" as const, aud: n });
const trip = (day: string, revenue: number, cost = 0, commission = 0, supplierName?: string, destinations = "Kerala"): TripFigures => ({
  day,
  destinations,
  supplierName,
  money: { revenue: aud(revenue), cost: aud(cost), commission: aud(commission) },
});

describe("financial years", () => {
  it("run July to June and are named by the year they start", () => {
    expect(fyOf("2026-07-01")).toBe(2026);
    expect(fyOf("2027-06-30")).toBe(2026);
    expect(fyOf("2026-06-30")).toBe(2025);
    expect(fyLabel(2026)).toBe("FY 2026–27");
    expect(monthsOf(2026, [])).toHaveLength(12);
    expect(monthsOf(2026, [])[0]).toBe("2026-07");
  });
});

describe("summary", () => {
  const trips = [
    trip("2026-08-10", 10000, 8000, 0, "Travel Dilse", "Kerala"),
    trip("2026-08-20", 5000, 4500, -200, "Travel Dilse", "kerala "),
    trip("2026-11-02", 0, 0, 600, "Soul 2 Soul", "Bali"),
    trip("2025-12-01", 3000, 2000, undefined, undefined, "Goa"),
  ];
  it("adds up a financial year: profit is revenue minus cost plus commission", () => {
    const s = summarise(trips, 2026);
    expect(s.totals).toEqual({ trips: 3, revenue: 15000, cost: 12500, commission: 400, profit: 2900 });
    expect(s.unknownRevenue).toBe(1);
    expect(marginPct(s.totals)).toBe(19.3);
  });
  it("a cancelled trip refunded to 0 is counted as cancelled, not as revenue not known", () => {
    const s = summarise([...trips, { ...trip("2026-09-05", 0, 0, 0, "Travel Dilse", "Kerala"), cancelled: true }], 2026);
    expect(s.totals).toEqual({ trips: 4, revenue: 15000, cost: 12500, commission: 400, profit: 2900 });
    expect(s.cancelled).toBe(1);
    expect(s.unknownRevenue).toBe(1);
  });
  it("puts each trip in the month it ended", () => {
    const aug = summarise(trips, 2026).months.find((m) => m.key === "2026-08")!;
    expect(aug).toMatchObject({ label: "Aug 26", trips: 2, revenue: 15000, profit: 2300 });
  });
  it("groups by supplier and by place, best profit first, places ignoring case", () => {
    const s = summarise(trips, 2026);
    expect(s.bySupplier.map((x) => [x.name, x.profit])).toEqual([
      ["Travel Dilse", 2300],
      ["Soul 2 Soul", 600],
    ]);
    expect(s.byDestination.map((x) => [x.name, x.trips])).toEqual([
      ["Kerala", 2],
      ["Bali", 1],
    ]);
  });
  it("covers every month from the first trip to the last for all time", () => {
    const s = summarise(trips, null);
    expect(s.totals.trips).toBe(4);
    expect(s.months[0].key).toBe("2025-12");
    expect(s.months.at(-1)!.key).toBe("2026-11");
    expect(s.bySupplier.map((x) => x.name)).toEqual(["Travel Dilse", "No supplier recorded", "Soul 2 Soul"]);
  });
});

describe("who the customer paid", () => {
  it("splits trips paid to Journeys Unlimited from those paid to the supplier directly, with profit the same", () => {
    const direct: TripFigures = { day: "2026-09-10", destinations: "Goa", money: { paidTo: "supplier", revenue: aud(7556), cost: aud(7556), commission: aud(600) } };
    const s = summarise([trip("2026-08-01", 10000, 8000, 0), direct], 2026);
    expect(s.totals.profit).toBe(2600);
    expect(s.byPaidTo.map((r) => [r.paidTo, r.trips, r.revenue, r.profit])).toEqual([
      ["ju", 1, 10000, 2000],
      ["supplier", 1, 7556, 600],
    ]);
    expect(summarise([trip("2026-08-01", 10000, 8000, 0)], 2026).byPaidTo.map((r) => r.paidTo)).toEqual(["ju"]);
  });
});

describe("trips that are not finished, or were called off", () => {
  it("counts them with whatever money is on them, and says how many there are", () => {
    const going: TripFigures = { day: "2027-01-12", booked: true, destinations: "Kerala", money: { revenue: aud(13000), cost: aud(11000), commission: aud(0) } };
    const off: TripFigures = { day: "2026-11-02", cancelled: true, destinations: "Bali", money: { revenue: aud(500), cost: aud(0), commission: aud(0) } };
    const s = summarise([trip("2026-08-01", 10000, 8000, 0), going, off], 2026);
    expect([s.booked, s.cancelled, s.totals.trips, s.totals.profit]).toEqual([1, 1, 3, 4500]);
  });
});
