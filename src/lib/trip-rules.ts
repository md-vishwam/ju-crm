/**
 * The fixed lists and date sums behind trips. No database here, so everything can be unit tested.
 */
import { daysBetween, formatDay } from "./inquiry-rules";
import type { CancelMoney, TripDoc, TripMoney, TripStatus } from "./types";

export const TRIP_STATUSES: TripStatus[] = ["in_progress", "in_transit", "travelled", "cancelled"];

export const TRIP_STATUS: Record<TripStatus, { label: string; className: string; hint: string }> = {
  in_progress: { label: "In progress", className: "bg-emerald-100 text-emerald-900", hint: "Started. Payments and bookings are being made before they leave." },
  in_transit: { label: "In transit", className: "bg-sky-100 text-sky-900", hint: "They are travelling now." },
  travelled: { label: "Travelled", className: "bg-lime-100 text-lime-900", hint: "The trip has happened." },
  cancelled: { label: "Cancelled", className: "bg-slate-200 text-slate-700", hint: "Called off." },
};

/**
 * A trip's status follows its dates: In progress until the day it starts, In transit from that day
 * to the day it ends, Travelled from the day after. Only a cancellation is recorded by hand.
 */
export function tripStatus(t: Pick<TripDoc, "dateFrom" | "dateTo" | "cancelled">, today: string): TripStatus {
  if (t.cancelled) return "cancelled";
  if (daysBetween(today, t.dateFrom) > 0) return "in_progress";
  return daysBetween(today, t.dateTo) >= 0 ? "in_transit" : "travelled";
}

/** Not finished and not called off: someone still has work to do on it. */
export const isLive = (t: Pick<TripDoc, "dateFrom" | "dateTo" | "cancelled">, today: string) => {
  const s = tripStatus(t, today);
  return s === "in_progress" || s === "in_transit";
};

const inDays = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

/** "Leaves in 3 days", "Back in 5 days", "Came back 12 Jan 2027", "Cancelled 2 Jan 2027". */
export function tripWhen(t: Pick<TripDoc, "dateFrom" | "dateTo" | "cancelled">, today: string): string {
  const s = tripStatus(t, today);
  if (s === "cancelled") return `Cancelled ${formatDay(t.cancelled!.at.toISOString().slice(0, 10))}`;
  if (s === "in_progress") return `Leaves ${inDays(daysBetween(today, t.dateFrom))}`;
  if (s === "in_transit") return `Back ${inDays(daysBetween(today, t.dateTo))}`;
  return `Came back ${formatDay(t.dateTo)}`;
}

/** What can be said about the trip money when a trip is cancelled. */
export const CANCEL_MONEY: Record<CancelMoney, { label: string; history: string }> = {
  refunded: { label: "Everything was refunded: set the trip money to 0", history: "Everything was refunded, so the trip money is now 0." },
  kept: { label: "Nothing was refunded: keep the trip money as it is", history: "Nothing was refunded, so the trip money stays as it is." },
  change: { label: "Part was kept: I will change the amounts now", history: "Part was kept: the trip money is to be changed." },
};

/** The same trip money with every amount at 0, in the same currencies. */
export function zeroMoney(m: TripMoney): Pick<TripMoney, "paidTo" | "revenue" | "cost" | "commission"> {
  const zero = (a: TripMoney["revenue"]) => ({ ...a, amount: 0, aud: 0 });
  return { ...(m.paidTo ? { paidTo: m.paidTo } : {}), revenue: zero(m.revenue), cost: zero(m.cost), commission: zero(m.commission) };
}

/**
 * A trip started from an inquiry by mistake can be undone only while nothing is recorded on it
 * that would be lost: no money and no documents.
 */
export const canUndoStart = (t: Pick<TripDoc, "inquiryId" | "money" | "documents">) => !!t.inquiryId && !t.money && !(t.documents?.length ?? 0);

export const TRIP_TABS = [
  { key: "in_progress", label: "In progress", statuses: ["in_progress"] as TripStatus[] },
  { key: "in_transit", label: "In transit", statuses: ["in_transit"] as TripStatus[] },
  { key: "travelled", label: "Travelled", statuses: ["travelled"] as TripStatus[] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] as TripStatus[] },
  { key: "all", label: "All", statuses: TRIP_STATUSES },
] as const;

/** Names the trip details that differ, for the history. */
export function changedTripFields(before: Partial<TripDoc>, after: Partial<TripDoc>): string[] {
  const groups: [string, (keyof TripDoc)[]][] = [
    ["destinations", ["destinations"]],
    ["dates", ["dateFrom", "dateTo"]],
    ["travellers", ["adults", "children", "travellerIds"]],
    ["kind of trip", ["tripType"]],
    ["leaving from", ["departureCity"]],
    ["how they found us", ["source", "referredBy"]],
    ["notes", ["notes"]],
  ];
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return groups.filter(([, keys]) => keys.some((k) => !same(before[k], after[k]))).map(([label]) => label);
}
