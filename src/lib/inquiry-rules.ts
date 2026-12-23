/**
 * The fixed lists and the date sums behind inquiries. No database here, so everything can be unit tested.
 */
import type { InquiryDoc, InquiryKind, InquirySource, InquiryStage, LostReason, Traveller, TripType } from "./types";

export const STAGES: InquiryStage[] = ["new", "in_discussion", "packages_sent", "with_supplier", "with_customer", "itinerary_agreed", "quote_requested", "quote_sent", "quote_accepted", "won", "lost"];

export const STAGE: Record<InquiryStage, { label: string; className: string; hint: string }> = {
  new: { label: "New", className: "bg-sky-100 text-sky-900", hint: "Just in. Nothing done yet." },
  in_discussion: { label: "In discussion", className: "bg-cyan-100 text-cyan-900", hint: "Someone has started on it. Nothing sent yet." },
  packages_sent: { label: "Packages sent", className: "bg-indigo-100 text-indigo-900", hint: "The customer is looking at packages." },
  with_supplier: { label: "With supplier", className: "bg-amber-100 text-amber-900", hint: "A supplier is working on the itinerary." },
  with_customer: { label: "With customer", className: "bg-violet-100 text-violet-900", hint: "The customer is looking at an itinerary." },
  itinerary_agreed: { label: "Itinerary agreed", className: "bg-teal-100 text-teal-900", hint: "The customer is happy with the itinerary. Ask the supplier for a price." },
  quote_requested: { label: "Quote requested", className: "bg-amber-100 text-amber-900", hint: "A supplier is pricing the itinerary." },
  quote_sent: { label: "Quote sent", className: "bg-violet-100 text-violet-900", hint: "The customer has the price." },
  quote_accepted: { label: "Quote accepted", className: "bg-emerald-100 text-emerald-900", hint: "The customer said yes to the quote. Start the trip when the invoice is raised." },
  won: { label: "Won", className: "bg-lime-100 text-lime-900", hint: "It became a trip." },
  lost: { label: "Lost", className: "bg-slate-200 text-slate-700", hint: "Not going ahead." },
};

/** Not closed yet: new, or being worked on. */
export const isOpen = (stage: InquiryStage) => stage !== "won" && stage !== "lost";
export const OPEN_STAGES = STAGES.filter(isOpen);
/** Being worked on: every open stage after New. These are the statuses under the Open tab. */
export const WORKING_STAGES = OPEN_STAGES.filter((s) => s !== "new");
/** A New inquiry turns Open at the first thing done on it. This is where it goes when nothing has been sent yet. */
export const FIRST_OPEN: InquiryStage = "in_discussion";

/** Whose move it is at each open stage. */
export const WAITING_ON: Record<InquiryStage, "us" | "supplier" | "customer" | null> = {
  new: "us",
  in_discussion: "us",
  packages_sent: "customer",
  with_supplier: "supplier",
  with_customer: "customer",
  itinerary_agreed: "us",
  quote_requested: "supplier",
  quote_sent: "customer",
  quote_accepted: "us",
  won: null,
  lost: null,
};

export const SOURCE: Record<InquirySource, string> = { whatsapp: "WhatsApp", website: "Website", phone: "Phone", referral: "Referral", other: "Other" };
export const KIND: Record<InquiryKind, string> = {
  ideas: "Ideas for a destination",
  custom: "A custom trip",
  group: "To join a group departure",
  single: "One hotel or service",
};
export const TRIP_TYPE: Record<TripType, string> = { holiday: "Holiday", family_visit: "Family visit", wedding: "Wedding", pilgrimage: "Pilgrimage", other: "Other" };
export const LOST: Record<LostReason, string> = {
  price: "Too expensive",
  booked_elsewhere: "Booked elsewhere",
  no_reply: "Stopped replying",
  changed_plans: "Plans changed",
  could_not_do: "We couldn't do it",
  other: "Other",
};
export const FLIGHTS = { yes: "Yes", no: "No", unsure: "Not sure yet" } as const;

// ---------------------------------------------------------------- days (the business runs on Sydney time)

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (s: string) => DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** The date in Sydney at this moment, as YYYY-MM-DD. */
export const sydneyDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Whole days from one day to another (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** 21 Dec 2026, or Mon 21 Dec when the year is this one and a weekday helps. */
export const formatDay = (day: string, opts: { weekday?: boolean } = {}) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric", ...(opts.weekday ? { weekday: "short" } : {}) });

export type FollowUpBucket = "overdue" | "today" | "later" | "none";

export function followUpBucket(followUpOn: string | undefined, today: string): FollowUpBucket {
  if (!followUpOn) return "none";
  const d = daysBetween(today, followUpOn);
  return d < 0 ? "overdue" : d === 0 ? "today" : "later";
}

/** "3 days overdue", "Today", "Tomorrow", "In 5 days". */
export function followUpText(followUpOn: string, today: string): string {
  const d = daysBetween(today, followUpOn);
  if (d < -1) return `${-d} days overdue`;
  if (d === -1) return "1 day overdue";
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  return `In ${d} days`;
}

/** Whole days an inquiry has been in its stage, by the Sydney calendar. */
export const daysInStage = (stageSince: Date, now: Date) => Math.max(0, daysBetween(sydneyDay(stageSince), sydneyDay(now)));

export const daysText = (n: number) => (n === 0 ? "today" : n === 1 ? "1 day" : `${n} days`);

// ---------------------------------------------------------------- short descriptions

type TripBits = Pick<InquiryDoc, "dateFrom" | "dateTo" | "datesNote" | "adults" | "children" | "budget">;

export function datesText(i: Pick<TripBits, "dateFrom" | "dateTo" | "datesNote">): string {
  const range = i.dateFrom && i.dateTo ? `${formatDay(i.dateFrom)} to ${formatDay(i.dateTo)}` : i.dateFrom ? `From ${formatDay(i.dateFrom)}` : i.dateTo ? `Until ${formatDay(i.dateTo)}` : "";
  return [range, i.datesNote].filter(Boolean).join(" · ") || "Not known yet";
}

/** Nights away, when both dates are known. */
export const nights = (i: Pick<TripBits, "dateFrom" | "dateTo">) => (i.dateFrom && i.dateTo ? daysBetween(i.dateFrom, i.dateTo) : undefined);

export function partyText(i: Pick<TripBits, "adults" | "children">): string {
  const bits = [i.adults ? `${i.adults} adult${i.adults === 1 ? "" : "s"}` : "", i.children ? `${i.children} child${i.children === 1 ? "" : "ren"}` : ""].filter(Boolean);
  return bits.join(", ") || "Not known yet";
}

export const formatAUD = (n: number) => `$${n.toLocaleString("en-AU", { maximumFractionDigits: 0 })}`;

export function budgetText(i: Pick<TripBits, "budget">): string {
  return i.budget ? `${formatAUD(i.budget.amount)} ${i.budget.per === "person" ? "per person" : "in total"}` : "Not known yet";
}

/** A traveller's likely age now, from the age told earlier. */
export function ageNow(t: Pick<Traveller, "age" | "ageNotedOn">, today: string): number | undefined {
  if (t.age === undefined) return undefined;
  if (!t.ageNotedOn) return t.age;
  return t.age + Math.max(0, Math.floor(daysBetween(t.ageNotedOn, today) / 365.25));
}

/** Names the fields that differ, for the activity log. */
export function changedFields(before: Partial<InquiryDoc>, after: Partial<InquiryDoc>): string[] {
  const groups: [string, (keyof InquiryDoc)[]][] = [
    ["destinations", ["destinations"]],
    ["dates", ["dateFrom", "dateTo", "datesNote"]],
    ["travellers", ["adults", "children", "travellerIds"]],
    ["budget", ["budget"]],
    ["flights", ["flights", "departureCity"]],
    ["trip type", ["tripType", "kind"]],
    ["source", ["source", "referredBy"]],
    ["message", ["message"]],
    ["notes", ["notes"]],
  ];
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return groups.filter(([, keys]) => keys.some((k) => !same(before[k], after[k]))).map(([label]) => label);
}
