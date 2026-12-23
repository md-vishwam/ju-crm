import "server-only";
import type { Filter } from "mongodb";
import { z } from "zod";
import { CrmError, customerSearch, newId } from "./customers";
import { collections } from "./db";
import type { Actor } from "./inquiries";
import { daysBetween, formatDay, isDay, isOpen, SOURCE, STAGE } from "./inquiry-rules";
import { versionName } from "./round-rules";
import type { Session } from "./session";
import { saveTripMoney } from "./trip-money";
import { readSupplierRef, tripNoFormat } from "./trip-ref-rules";
import { changedTripFields } from "./trip-rules";
import type { ActivityDoc, CustomerDoc, TripDoc, TripMoney, VersionDoc } from "./types";

/**
 * Trips. A trip starts in one of two ways: an inquiry is won (staff press "Won: start the trip";
 * later, raising the invoice will do it), or it is added directly because it was booked or taken
 * outside JU Customers. From then on the inquiry is closed and everything happens on the trip:
 * its money, its documents, who looks after it, its tasks and its history.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const ID = /^[0-9a-f]{24}$/;

export async function logTrip(user: Actor, t: Pick<TripDoc, "_id" | "customerId">, kind: ActivityDoc["kind"], text: string, at = new Date(), extra: Partial<ActivityDoc> = {}) {
  const { activity } = await collections();
  await activity.insertOne({ _id: newId(), tripId: t._id, customerId: t.customerId, at, by: user.uid, byName: user.name, kind, text: text.slice(0, 1500), ...extra });
}

/** JU-2026-001: numbered within the year the trip was started (Sydney time). */
async function nextTripNo(now: Date): Promise<string> {
  const { counters } = await collections();
  const year = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric" }).format(now));
  const r = await counters.findOneAndUpdate({ _id: `trip-${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  return tripNoFormat(year, r!.seq);
}

async function supplierNamed(supplierId: string | undefined) {
  if (!supplierId) return null;
  const { suppliers } = await collections();
  const s = await suppliers.findOne({ _id: supplierId }, { projection: { name: 1 } });
  if (!s) throw new CrmError("That supplier is not on the list any more.");
  return s;
}

const supplierRef = z.preprocess((v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || undefined : v), z.string().max(60, "Keep the supplier's reference under 60 characters.").optional());
const tripDay = (missing: string) => z.string(missing).refine(isDay, missing);

// ---------------------------------------------------------------- a trip added directly

export const DirectTripInput = z
  .object({
    destinations: z.string().trim().min(2, "Say where they went.").max(200, "Keep the places under 200 characters."),
    dateFrom: tripDay("Give the day they left."),
    dateTo: tripDay("Give the day they came back."),
    tripType: z.enum(["holiday", "family_visit", "wedding", "pilgrimage", "other"]).default("holiday"),
    adults: z.preprocess((v) => blank(v) ?? 0, z.coerce.number("Adults: type a number.").int().min(0).max(99)),
    children: z.preprocess((v) => blank(v) ?? 0, z.coerce.number("Children: type a number.").int().min(0).max(30)),
    source: z.enum(["whatsapp", "website", "phone", "referral", "other"], "Say how they found Journeys Unlimited."),
    referredBy: z.preprocess(blank, z.string().trim().max(120).optional()),
    supplierId: z.preprocess(blank, z.string().regex(ID).optional()),
    /** The supplier's own booking reference. */
    supplierRef,
    notes: z.preprocess(blank, z.string().trim().max(3000, "Keep the notes under 3,000 characters.").optional()),
    /** A day to get in touch again about a new trip: it becomes a task for whoever adds the trip. */
    contactOn: z.preprocess(blank, z.string().refine(isDay, "The day to contact them is not a real date.").optional()),
  })
  .refine((v) => daysBetween(v.dateFrom, v.dateTo) >= 0, { message: "They came back before they left. Check the dates.", path: ["dateTo"] })
  .refine((v) => v.adults + v.children > 0, { message: "Say how many travelled.", path: ["adults"] });
export type DirectTripInput = z.infer<typeof DirectTripInput>;

/**
 * Keeps a trip that was booked or taken outside the inquiry route, with its money. Whoever adds it
 * looks after it. Returns the trip.
 */
export async function addDirectTrip(user: Session, customerId: string, input: DirectTripInput, money: Omit<TripMoney, "updatedAt" | "updatedBy">, today: string): Promise<TripDoc> {
  if (input.contactOn && daysBetween(today, input.contactOn) < 0) throw new CrmError("The day to contact them again is in the past.");
  const { customers, trips } = await collections();
  if (!(await customers.findOne({ _id: customerId }, { projection: { _id: 1 } }))) throw new CrmError("Customer not found.");
  const supplier = await supplierNamed(input.supplierId);
  const now = new Date();
  const ended = daysBetween(today, input.dateTo) < 0;
  const doc: TripDoc = {
    _id: newId(),
    tripNo: await nextTripNo(now),
    customerId,
    destinations: input.destinations,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    tripType: input.tripType,
    adults: input.adults || undefined,
    children: input.children || undefined,
    travellerIds: [],
    source: input.source,
    referredBy: input.source === "referral" ? input.referredBy : undefined,
    notes: input.notes,
    ...(supplier ? { supplierId: supplier._id, supplierName: supplier.name } : {}),
    supplierRef: input.supplierRef,
    ownerId: user.uid,
    createdAt: now,
    createdBy: user.uid,
    updatedAt: now,
  };
  await trips.insertOne(doc, { ignoreUndefined: true });
  await customers.updateOne({ _id: customerId }, { $set: { updatedAt: now } });
  const facts = [
    `${ended ? "Past trip added" : "Trip added"}: ${formatDay(input.dateFrom)} to ${formatDay(input.dateTo)} (${SOURCE[input.source]}).`,
    supplier ? `Supplier: ${supplier.name}.` : "",
    input.supplierRef ? `Supplier's reference: ${input.supplierRef}.` : "",
  ].filter(Boolean);
  await logTrip(user, doc, "created", facts.join(" "), now);
  await saveTripMoney(user, doc._id, money);
  return doc;
}

// ---------------------------------------------------------------- a won inquiry becomes a trip

export const StartTripInput = z
  .object({
    dateFrom: tripDay("Give the day they leave."),
    dateTo: tripDay("Give the day they come back."),
    supplierId: z.preprocess(blank, z.string().regex(ID).optional()),
    supplierRef,
  })
  .refine((v) => daysBetween(v.dateFrom, v.dateTo) >= 0, { message: "They come back before they leave. Check the dates.", path: ["dateTo"] });
export type StartTripInput = z.infer<typeof StartTripInput>;

/** The quote the customer said yes to, if there is one: the newest accepted quote. */
export async function acceptedQuote(inquiryId: string): Promise<VersionDoc | null> {
  const { versions } = await collections();
  return versions.find({ inquiryId, kind: "quote", status: "accepted" }).sort({ no: -1 }).limit(1).next();
}

/**
 * Won: the inquiry is closed and becomes a trip, looked after by the same person. Until invoices
 * are built this is a button staff press; raising the invoice will do it then. Returns the trip.
 */
export async function startTrip(user: Session, inquiryId: string, input: StartTripInput): Promise<TripDoc> {
  const { inquiries, trips, customers } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId });
  if (!i) throw new CrmError("Inquiry not found.");
  if (i.stage === "won") throw new CrmError("This inquiry is already won and has its trip.");
  if (!isOpen(i.stage)) throw new CrmError("This inquiry is closed. Reopen it first.");
  const supplier = await supplierNamed(input.supplierId);
  const quote = await acceptedQuote(inquiryId);
  const now = new Date();
  const doc: TripDoc = {
    _id: newId(),
    tripNo: await nextTripNo(now),
    customerId: i.customerId,
    inquiryId: i._id,
    inquiryNo: i.inquiryNo,
    versionId: quote?._id,
    destinations: i.destinations,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    tripType: i.tripType,
    departureCity: i.departureCity,
    adults: i.adults,
    children: i.children,
    travellerIds: i.travellerIds,
    source: i.source,
    referredBy: i.referredBy,
    ...(supplier ? { supplierId: supplier._id, supplierName: supplier.name } : {}),
    supplierRef: input.supplierRef,
    ownerId: i.ownerId,
    createdAt: now,
    createdBy: user.uid,
    updatedAt: now,
  };
  // The inquiry is closed first, and only if it is still open: two presses can't make two trips.
  const closed = await inquiries.updateOne(
    { _id: inquiryId, stage: i.stage },
    { $set: { stage: "won", stageSince: now, tripId: doc._id, tripNo: doc.tripNo, updatedAt: now, updatedBy: user.uid }, $unset: { followUpOn: "", followUpNote: "", lost: "" } },
  );
  if (!closed.modifiedCount) throw new CrmError("This inquiry changed while you were looking at it. Reload the page and try again.");
  await trips.insertOne(doc, { ignoreUndefined: true });
  await customers.updateOne({ _id: i.customerId }, { $set: { updatedAt: now } });
  const { activity } = await collections();
  await activity.insertOne({ _id: newId(), inquiryId, customerId: i.customerId, at: now, by: user.uid, byName: user.name, kind: "stage", text: `Won: ${STAGE[i.stage].label} → Won. Trip ${doc.tripNo} started.` });
  const facts = [
    `Trip started from ${i.inquiryNo}${quote ? ` (${versionName(quote)} accepted)` : ""}: ${formatDay(input.dateFrom)} to ${formatDay(input.dateTo)}.`,
    supplier ? `Supplier: ${supplier.name}.` : "",
    input.supplierRef ? `Supplier's reference: ${input.supplierRef}.` : "",
  ].filter(Boolean);
  await logTrip(user, doc, "created", facts.join(" "), now);
  return doc;
}

// ---------------------------------------------------------------- changing a trip

export const TripInput = z
  .object({
    destinations: z.string().trim().min(2, "Say where the trip goes.").max(200, "Keep the places under 200 characters."),
    dateFrom: tripDay("Give the day they leave."),
    dateTo: tripDay("Give the day they come back."),
    tripType: z.enum(["holiday", "family_visit", "wedding", "pilgrimage", "other"]),
    departureCity: z.preprocess(blank, z.string().trim().max(80).optional()),
    adults: z.preprocess(blank, z.coerce.number("Adults: type a number.").int().min(0).max(99).optional()),
    children: z.preprocess(blank, z.coerce.number("Children: type a number.").int().min(0).max(30).optional()),
    travellerIds: z.array(z.string().max(40)).max(30),
    source: z.enum(["whatsapp", "website", "phone", "referral", "other"]),
    referredBy: z.preprocess(blank, z.string().trim().max(120).optional()),
    notes: z.preprocess(blank, z.string().trim().max(3000, "Keep the notes under 3,000 characters.").optional()),
  })
  .refine((v) => daysBetween(v.dateFrom, v.dateTo) >= 0, { message: "They come back before they leave. Check the dates.", path: ["dateTo"] });
export type TripInput = z.infer<typeof TripInput>;

/** Replaces the trip's details with what the form says now: a blank field clears what was there. */
export async function updateTrip(user: Session, id: string, input: TripInput): Promise<void> {
  const { trips, customers } = await collections();
  const before = await trips.findOne({ _id: id });
  if (!before) throw new CrmError("Trip not found.");
  const customer = await customers.findOne({ _id: before.customerId }, { projection: { travellers: 1 } });
  const known = new Set((customer?.travellers ?? []).map((t) => t.id));
  const details = {
    destinations: input.destinations,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    tripType: input.tripType,
    departureCity: input.departureCity,
    adults: input.adults || undefined,
    children: input.children || undefined,
    travellerIds: [...new Set(input.travellerIds)].filter((t) => known.has(t)),
    source: input.source,
    referredBy: input.source === "referral" ? input.referredBy : undefined,
    notes: input.notes,
  };
  const set: Record<string, unknown> = { updatedAt: new Date(), updatedBy: user.uid };
  const unset: Record<string, ""> = {};
  for (const [k, v] of Object.entries(details)) {
    if (v === undefined) unset[k] = "";
    else set[k] = v;
  }
  await trips.updateOne({ _id: id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  const changed = changedTripFields(before, details);
  if (changed.length) await logTrip(user, before, "edited", `Details changed: ${changed.join(", ")}.${changed.includes("dates") ? ` Now ${formatDay(input.dateFrom)} to ${formatDay(input.dateTo)}.` : ""}`);
}

/** Calls the trip off. It stays on record with its money, which can be changed to what was kept or refunded. */
export async function cancelTrip(user: Session, id: string, reason: string): Promise<void> {
  const why = reason.replace(/\s+/g, " ").trim();
  if (why.length < 3) throw new CrmError("Say why the trip was cancelled.");
  if (why.length > 300) throw new CrmError("Keep the reason under 300 characters.");
  const { trips } = await collections();
  const now = new Date();
  const t = await trips.findOneAndUpdate({ _id: id, cancelled: { $exists: false } }, { $set: { cancelled: { reason: why, at: now, by: user.uid, byName: user.name }, updatedAt: now, updatedBy: user.uid } }, { projection: { customerId: 1 } });
  if (!t) throw new CrmError("That trip is already cancelled, or it is not there any more.");
  await logTrip(user, t, "stage", `Trip cancelled: ${why}`, now);
}

/** Undoes a cancellation made by mistake. The status goes back to what the dates say. */
export async function restoreTrip(user: Session, id: string): Promise<void> {
  const { trips } = await collections();
  const now = new Date();
  const t = await trips.findOneAndUpdate({ _id: id, cancelled: { $exists: true } }, { $unset: { cancelled: "" }, $set: { updatedAt: now, updatedBy: user.uid } }, { projection: { customerId: 1 } });
  if (!t) throw new CrmError("That trip is not cancelled.");
  await logTrip(user, t, "stage", "Cancellation undone: the trip is going ahead.", now);
}

export async function setSupplierRef(user: Session, tripId: string, raw: string): Promise<void> {
  let ref: string | undefined;
  try {
    ref = readSupplierRef(raw);
  } catch (e) {
    throw new CrmError((e as Error).message);
  }
  const { trips } = await collections();
  const t = await trips.findOne({ _id: tripId }, { projection: { customerId: 1, supplierRef: 1 } });
  if (!t) throw new CrmError("Trip not found.");
  if ((t.supplierRef ?? "") === (ref ?? "")) return;
  const now = new Date();
  await trips.updateOne({ _id: tripId }, ref ? { $set: { supplierRef: ref, updatedAt: now, updatedBy: user.uid } } : { $unset: { supplierRef: "" }, $set: { updatedAt: now, updatedBy: user.uid } });
  await logTrip(user, t, "edited", ref ? `Supplier's reference: ${ref}.` : "Supplier's reference removed.", now);
}

// ---------------------------------------------------------------- reading

export async function loadTrip(id: string) {
  if (!ID.test(id)) return null;
  const { trips, customers, activity, inquiries, versions } = await collections();
  const trip = await trips.findOne({ _id: id });
  if (!trip) return null;
  const [customer, history, inquiry, quote] = await Promise.all([
    customers.findOne({ _id: trip.customerId }),
    activity.find({ tripId: id }).sort({ at: -1 }).limit(200).toArray(),
    trip.inquiryId ? inquiries.findOne({ _id: trip.inquiryId }, { projection: { inquiryNo: 1, destinations: 1 } }) : null,
    trip.versionId ? versions.findOne({ _id: trip.versionId }) : null,
  ]);
  return customer ? { trip, customer, history, inquiry, quote } : null;
}

export interface TripRow {
  doc: TripDoc;
  customer?: Pick<CustomerDoc, "_id" | "name" | "phone">;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Trips, the latest to leave first. The search matches the trip number, the supplier's reference, the places, or the customer. */
export async function listTrips(opts: { q?: string; limit?: number } = {}): Promise<TripRow[]> {
  const { trips, customers } = await collections();
  const q = (opts.q ?? "").trim().slice(0, 80);
  let filter: Filter<TripDoc> = {};
  if (q) {
    const who = await customers.find(customerSearch(q), { projection: { _id: 1 } }).limit(200).toArray();
    const like = { $regex: escapeRegex(q), $options: "i" };
    filter = { $or: [{ tripNo: like }, { inquiryNo: like }, { supplierRef: like }, { destinations: like }, { customerId: { $in: who.map((c) => c._id) } }] };
  }
  const docs = await trips.find(filter).sort({ dateFrom: -1 }).limit(opts.limit ?? 500).toArray();
  if (!docs.length) return [];
  const found = await customers.find({ _id: { $in: [...new Set(docs.map((d) => d.customerId))] } }, { projection: { name: 1, phone: 1 } }).toArray();
  const byId = new Map(found.map((c) => [c._id, c]));
  return docs.map((doc) => ({ doc, customer: byId.get(doc.customerId) }));
}

export async function customerTrips(customerId: string): Promise<TripDoc[]> {
  const { trips } = await collections();
  return trips.find({ customerId }).sort({ dateFrom: -1 }).limit(100).toArray();
}

/** How many trips each of these customers has. */
export async function tripCounts(customerIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!customerIds.length) return out;
  const { trips } = await collections();
  for (const t of await trips.find({ customerId: { $in: customerIds } }, { projection: { customerId: 1 } }).toArray()) out.set(t.customerId, (out.get(t.customerId) ?? 0) + 1);
  return out;
}
