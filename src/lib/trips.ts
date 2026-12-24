import "server-only";
import type { ClientSession, Filter } from "mongodb";
import { z } from "zod";
import { CrmError, customerSearch, newId } from "./customers";
import { allOrNothing, collections } from "./db";
import type { Actor } from "./inquiries";
import { daysBetween, FIRST_OPEN, formatDay, isDay, isOpen, SOURCE, STAGE } from "./inquiry-rules";
import { moneyHistory } from "./money-rules";
import { versionName } from "./round-rules";
import type { Session } from "./session";
import { readSupplierRef, readTripNo, tripNoFormat } from "./trip-ref-rules";
import { CANCEL_MONEY, canUndoStart, changedTripFields, zeroMoney } from "./trip-rules";
import type { ActivityDoc, CancelMoney, CustomerDoc, TripDoc, TripMoney, VersionDoc } from "./types";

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

/**
 * JU-2026-001: numbered within the year the trip was started (Sydney time). Taken inside the same
 * all-or-nothing save as the trip, so a trip that is not saved does not use up a number.
 */
async function nextTripNo(now: Date, session: ClientSession): Promise<string> {
  const { counters } = await collections();
  const year = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric" }).format(now));
  const r = await counters.findOneAndUpdate({ _id: `trip-${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after", session });
  return tripNoFormat(year, r!.seq);
}

/** A line of history, made now and saved by the caller (with the rest of an all-or-nothing save). */
const line = (user: Actor, about: Pick<ActivityDoc, "customerId" | "tripId" | "inquiryId">, kind: ActivityDoc["kind"], text: string, at: Date): ActivityDoc => ({ _id: newId(), ...about, at, by: user.uid, byName: user.name, kind, text: text.slice(0, 1500) });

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
 * looks after it. The trip, its money, its number and its history are saved together or not at all.
 * Returns the trip.
 */
export async function addDirectTrip(user: Session, customerId: string, input: DirectTripInput, money: Omit<TripMoney, "updatedAt" | "updatedBy">, today: string): Promise<TripDoc> {
  if (input.contactOn && daysBetween(today, input.contactOn) < 0) throw new CrmError("The day to contact them again is in the past.");
  const { customers, trips, activity } = await collections();
  if (!(await customers.findOne({ _id: customerId }, { projection: { _id: 1 } }))) throw new CrmError("Customer not found.");
  const supplier = await supplierNamed(input.supplierId);
  const now = new Date();
  const ended = daysBetween(today, input.dateTo) < 0;
  const facts = [
    `${ended ? "Past trip added" : "Trip added"}: ${formatDay(input.dateFrom)} to ${formatDay(input.dateTo)} (${SOURCE[input.source]}).`,
    supplier ? `Supplier: ${supplier.name}.` : "",
    input.supplierRef ? `Supplier's reference: ${input.supplierRef}.` : "",
  ].filter(Boolean);
  const make = (tripNo: string): TripDoc => ({
    _id: newId(),
    tripNo,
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
    money: { ...money, updatedAt: now, updatedBy: user.uid },
    ownerId: user.uid,
    createdAt: now,
    createdBy: user.uid,
    updatedAt: now,
  });
  return allOrNothing(async (session) => {
    const doc = make(await nextTripNo(now, session));
    await trips.insertOne(doc, { ignoreUndefined: true, session });
    await customers.updateOne({ _id: customerId }, { $set: { updatedAt: now } }, { session });
    const about = { tripId: doc._id, customerId };
    // The money line is a moment later, so the history reads in the order things were said.
    await activity.insertMany([line(user, about, "created", facts.join(" "), now), line(user, about, "edited", moneyHistory(money), new Date(now.getTime() + 1))], { session });
    return doc;
  });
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
 * are built this is a button staff press; raising the invoice will do it then. Closing the inquiry,
 * the trip, its number and both history lines are saved together or not at all, so there is never
 * a won inquiry with no trip. Returns the trip.
 */
export async function startTrip(user: Session, inquiryId: string, input: StartTripInput): Promise<TripDoc> {
  const { inquiries, trips, customers, activity } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId });
  if (!i) throw new CrmError("Inquiry not found.");
  if (i.stage === "won") throw new CrmError("This inquiry is already won and has its trip.");
  if (!isOpen(i.stage)) throw new CrmError("This inquiry is closed. Reopen it first.");
  const supplier = await supplierNamed(input.supplierId);
  const quote = await acceptedQuote(inquiryId);
  const now = new Date();
  const make = (tripNo: string): TripDoc => ({
    _id: newId(),
    tripNo,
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
  });
  const facts = [
    `Trip started from ${i.inquiryNo}${quote ? ` (${versionName(quote)} accepted)` : ""}: ${formatDay(input.dateFrom)} to ${formatDay(input.dateTo)}.`,
    supplier ? `Supplier: ${supplier.name}.` : "",
    input.supplierRef ? `Supplier's reference: ${input.supplierRef}.` : "",
  ].filter(Boolean);
  // How the inquiry stood, kept so a trip started by mistake can be undone.
  const wonFrom = { stage: i.stage, ...(i.followUpOn ? { followUpOn: i.followUpOn } : {}), ...(i.followUpNote ? { followUpNote: i.followUpNote } : {}) };
  return allOrNothing(async (session) => {
    const doc = make(await nextTripNo(now, session));
    // Only if the inquiry is still as it was: two presses can't make two trips.
    const closed = await inquiries.updateOne(
      { _id: inquiryId, stage: i.stage },
      { $set: { stage: "won", stageSince: now, tripId: doc._id, tripNo: doc.tripNo, wonFrom, updatedAt: now, updatedBy: user.uid }, $unset: { followUpOn: "", followUpNote: "", lost: "" } },
      { session },
    );
    if (!closed.modifiedCount) throw new CrmError("This inquiry changed while you were looking at it. Reload the page and try again.");
    await trips.insertOne(doc, { ignoreUndefined: true, session });
    await customers.updateOne({ _id: i.customerId }, { $set: { updatedAt: now } }, { session });
    await activity.insertMany(
      [line(user, { inquiryId, customerId: i.customerId }, "stage", `Won: ${STAGE[i.stage].label} → Won. Trip ${doc.tripNo} started.`, now), line(user, { tripId: doc._id, customerId: i.customerId }, "created", facts.join(" "), now)],
      { session },
    );
    return doc;
  });
}

/**
 * Undoes a trip that was started from an inquiry by mistake: the trip is removed and the inquiry is
 * open again as it was, with the trip's notes, history and tasks moved back onto it. Allowed only
 * while the trip has no money and no documents, so nothing recorded is lost. The JU number is given
 * back only when it was the latest one. Returns the inquiry to go back to.
 */
export async function undoStartTrip(user: Session, tripId: string): Promise<{ inquiryId: string; inquiryNo: string; tripNo: string; back: string }> {
  const { trips, inquiries, activity, tasks, counters, customers } = await collections();
  const t = await trips.findOne({ _id: tripId });
  if (!t) throw new CrmError("Trip not found.");
  if (!t.inquiryId) throw new CrmError("This trip was added directly, not started from an inquiry, so there is nothing to go back to.");
  if (!canUndoStart(t)) throw new CrmError("This trip has money or documents on it, so it can't be undone. Cancel the trip instead.");
  const i = await inquiries.findOne({ _id: t.inquiryId });
  if (!i || i.stage !== "won" || i.tripId !== t._id) throw new CrmError("The inquiry this trip came from is not there any more, so it can't be undone. Cancel the trip instead.");
  const was = i.wonFrom ?? { stage: FIRST_OPEN };
  const now = new Date();
  const no = readTripNo(t.tripNo);
  await allOrNothing(async (session) => {
    // Only while it still has no money and no documents: someone may have added some a moment ago.
    const gone = await trips.deleteOne({ _id: tripId, money: { $exists: false }, $or: [{ documents: { $exists: false } }, { documents: { $size: 0 } }] }, { session });
    if (!gone.deletedCount) throw new CrmError("This trip changed while you were looking at it. Reload the page and try again.");
    await inquiries.updateOne(
      { _id: i._id },
      { $set: { stage: was.stage, stageSince: now, updatedAt: now, updatedBy: user.uid, ...(was.followUpOn ? { followUpOn: was.followUpOn } : {}), ...(was.followUpNote ? { followUpNote: was.followUpNote } : {}) }, $unset: { tripId: "", tripNo: "", wonFrom: "" } },
      { session },
    );
    await activity.updateMany({ tripId }, { $set: { inquiryId: i._id }, $unset: { tripId: "" } }, { session });
    await tasks.updateMany({ tripId }, { $set: { inquiryId: i._id }, $unset: { tripId: "" } }, { session });
    await activity.insertOne(line(user, { inquiryId: i._id, customerId: i.customerId }, "stage", `Trip ${t.tripNo} was started by mistake and has been undone. Stage: Won → ${STAGE[was.stage].label}.`, now), { session });
    if (no) await counters.updateOne({ _id: `trip-${no.year}`, seq: no.seq }, { $inc: { seq: -1 } }, { session });
    await customers.updateOne({ _id: i.customerId }, { $set: { updatedAt: now } }, { session });
  });
  return { inquiryId: i._id, inquiryNo: i.inquiryNo, tripNo: t.tripNo, back: STAGE[was.stage].label };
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

/**
 * Calls the trip off. It stays on record. When money is recorded on it, `money` says what happened
 * to it, so Analytics does not go on counting money that was given back: all refunded (the amounts
 * become 0, and what they were is kept so undoing the cancellation puts them back), nothing
 * refunded (kept as it is), or part kept (to be changed by hand straight after).
 */
export async function cancelTrip(user: Session, id: string, reason: string, money?: CancelMoney): Promise<{ money?: CancelMoney }> {
  const why = reason.replace(/\s+/g, " ").trim();
  if (why.length < 3) throw new CrmError("Say why the trip was cancelled.");
  if (why.length > 300) throw new CrmError("Keep the reason under 300 characters.");
  const { trips, activity } = await collections();
  const t = await trips.findOne({ _id: id }, { projection: { customerId: 1, money: 1, cancelled: 1 } });
  if (!t || t.cancelled) throw new CrmError("That trip is already cancelled, or it is not there any more.");
  if (t.money && !money) throw new CrmError("Say what happened to the money: refunded, kept, or part kept.");
  const now = new Date();
  const said = t.money ? money : undefined;
  const cancelled = { reason: why, at: now, by: user.uid, byName: user.name, ...(said ? { money: said } : {}), ...(said === "refunded" ? { moneyBefore: t.money } : {}) };
  const set: Record<string, unknown> = { cancelled, updatedAt: now, updatedBy: user.uid };
  if (said === "refunded" && t.money) set.money = { ...zeroMoney(t.money), updatedAt: now, updatedBy: user.uid };
  await allOrNothing(async (session) => {
    // Only if the money is still what was looked at, so a refund never wipes amounts typed a moment ago.
    const done = await trips.updateOne({ _id: id, cancelled: { $exists: false }, ...(t.money ? { "money.updatedAt": t.money.updatedAt } : { money: { $exists: false } }) }, { $set: set }, { session });
    if (!done.modifiedCount) throw new CrmError("This trip changed while you were looking at it. Reload the page and try again.");
    await activity.insertOne(line(user, { tripId: id, customerId: t.customerId }, "stage", `Trip cancelled: ${why}${/[.!?]$/.test(why) ? "" : "."}${said ? ` ${CANCEL_MONEY[said].history}` : ""}`, now), { session });
  });
  return { money: said };
}

/**
 * Undoes a cancellation made by mistake. The status goes back to what the dates say, and money that
 * was set to 0 as refunded goes back to what it was (unless it has been changed by hand since).
 */
export async function restoreTrip(user: Session, id: string): Promise<{ moneyBack: boolean }> {
  const { trips, activity } = await collections();
  const t = await trips.findOne({ _id: id }, { projection: { customerId: 1, cancelled: 1 } });
  if (!t?.cancelled) throw new CrmError("That trip is not cancelled.");
  const now = new Date();
  const before = t.cancelled.moneyBefore;
  await allOrNothing(async (session) => {
    const done = await trips.updateOne({ _id: id, "cancelled.at": t.cancelled!.at }, { $unset: { cancelled: "" }, $set: { updatedAt: now, updatedBy: user.uid, ...(before ? { money: { ...before, updatedAt: now, updatedBy: user.uid } } : {}) } }, { session });
    if (!done.modifiedCount) throw new CrmError("This trip changed while you were looking at it. Reload the page and try again.");
    await activity.insertOne(line(user, { tripId: id, customerId: t.customerId }, "stage", `Cancellation undone: the trip is going ahead.${before ? " The trip money is back to what it was before the cancellation." : ""}`, now), { session });
  });
  return { moneyBack: !!before };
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
