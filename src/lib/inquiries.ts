import "server-only";
import type { Filter } from "mongodb";
import { z } from "zod";
import { CrmError, customerSearch, newId } from "./customers";
import { collections } from "./db";
import { changedFields, daysBetween, FIRST_OPEN, formatDay, isDay, isOpen, LOST, OPEN_STAGES, SOURCE, STAGE, STAGES, WORKING_STAGES } from "./inquiry-rules";
import { waitingOn } from "./round-rules";
import type { Session } from "./session";
import type { ActivityDoc, CustomerDoc, InquiryDoc, InquiryStage, LostReason } from "./types";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const day = (label: string) => z.preprocess(blank, z.string().refine(isDay, `${label} is not a real date.`).optional());
const count = (label: string, max: number) => z.preprocess(blank, z.coerce.number(`${label} is a number.`).int(`${label} is a whole number.`).min(0).max(max, `${label} can be ${max} at most.`).optional());

export const InquiryInput = z
  .object({
    source: z.enum(["whatsapp", "website", "phone", "referral", "other"]),
    referredBy: z.preprocess(blank, z.string().trim().max(120).optional()),
    kind: z.enum(["ideas", "custom", "group", "single"]),
    tripType: z.enum(["holiday", "family_visit", "wedding", "pilgrimage", "other"]),
    destinations: z.string().trim().min(2, "Say where they want to go.").max(200),
    dateFrom: day("The start date"),
    dateTo: day("The end date"),
    datesNote: z.preprocess(blank, z.string().trim().max(120).optional()),
    departureCity: z.preprocess(blank, z.string().trim().max(80).optional()),
    flights: z.enum(["yes", "no", "unsure"]),
    adults: count("Adults", 99),
    children: count("Children", 30),
    travellerIds: z.array(z.string().max(40)).max(30),
    budgetAmount: z.preprocess(blank, z.coerce.number("The budget is a number of dollars.").min(1, "The budget is a number of dollars.").max(10_000_000).optional()),
    budgetPer: z.enum(["person", "total"]),
    message: z.preprocess(blank, z.string().trim().max(5000).optional()),
    notes: z.preprocess(blank, z.string().trim().max(2000).optional()),
  })
  .refine((v) => !v.dateFrom || !v.dateTo || daysBetween(v.dateFrom, v.dateTo) >= 0, "The end date is before the start date.");
export type InquiryInput = z.infer<typeof InquiryInput>;

export const FollowUpInput = z.object({
  on: day("The follow-up date"),
  note: z.preprocess(blank, z.string().trim().max(300).optional()),
});
export type FollowUpInput = z.infer<typeof FollowUpInput>;

/** The stored fields a form fills in. Blank ones are left out. */
function detailsOf(v: InquiryInput, customer: Pick<CustomerDoc, "travellers">) {
  const known = new Set(customer.travellers.map((t) => t.id));
  return {
    source: v.source,
    referredBy: v.source === "referral" ? v.referredBy : undefined,
    kind: v.kind,
    tripType: v.tripType,
    destinations: v.destinations,
    dateFrom: v.dateFrom,
    dateTo: v.dateTo,
    datesNote: v.datesNote,
    departureCity: v.departureCity,
    flights: v.flights,
    adults: v.adults || undefined,
    children: v.children || undefined,
    travellerIds: [...new Set(v.travellerIds)].filter((id) => known.has(id)),
    budget: v.budgetAmount ? { amount: Math.round(v.budgetAmount), per: v.budgetPer } : undefined,
    message: v.message,
    notes: v.notes,
  };
}

async function nextNo(): Promise<string> {
  const { counters } = await collections();
  const r = await counters.findOneAndUpdate({ _id: "inquiry" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  return `INQ-${1000 + r!.seq}`;
}

async function log(user: Actor, i: Pick<InquiryDoc, "_id" | "customerId">, kind: ActivityDoc["kind"], text: string, at = new Date()) {
  const { activity } = await collections();
  await activity.insertOne({ _id: newId(), inquiryId: i._id, customerId: i.customerId, at, by: user.uid, byName: user.name, kind, text });
}

const followUpLine = (on: string | undefined, note: string | undefined) => (on ? `Next follow-up: ${formatDay(on)}.${note ? ` ${note}` : ""}` : "Follow-up date cleared.");

/** Who did something: a signed-in person, or the website form. */
export type Actor = Pick<Session, "uid" | "name">;

/**
 * Adds an inquiry. Whoever adds it looks after it, unless `owner` says otherwise
 * (the website form passes the person chosen in Settings, or null for nobody).
 */
export async function createInquiry(user: Actor, customerId: string, input: InquiryInput, followUp: FollowUpInput, today: string, owner?: string | null): Promise<string> {
  const { inquiries, customers } = await collections();
  const customer = await customers.findOne({ _id: customerId }, { projection: { travellers: 1 } });
  if (!customer) throw new CrmError("Customer not found.");
  if (followUp.on && daysBetween(today, followUp.on) < 0) throw new CrmError("The follow-up date is in the past.");
  const now = new Date();
  const details = detailsOf(input, customer);
  const doc: InquiryDoc = {
    _id: newId(),
    inquiryNo: await nextNo(),
    customerId,
    ...details,
    stage: "new",
    stageSince: now,
    ...(followUp.on ? { followUpOn: followUp.on, followUpNote: followUp.note } : {}),
    // Whoever adds it looks after it, until it is handed over.
    ownerId: owner === undefined ? user.uid : (owner ?? undefined),
    createdAt: now,
    createdBy: user.uid,
    updatedAt: now,
  };
  // Blank fields are left out of the record (the driver would otherwise store them as null).
  await inquiries.insertOne(doc, { ignoreUndefined: true });
  await customers.updateOne({ _id: customerId }, { $set: { updatedAt: now } });
  await log(user, doc, "created", `Inquiry added (${SOURCE[doc.source]}).${followUp.on ? ` ${followUpLine(followUp.on, followUp.note)}` : ""}`, now);
  return doc._id;
}

/**
 * A New inquiry turns Open at the first thing done on it. Sending packages and asking a supplier
 * move it to their own stage; anything else (a follow-up logged, a note) moves it to In discussion.
 */
export async function startWork(user: Actor, i: Pick<InquiryDoc, "_id" | "customerId" | "stage">, now = new Date()): Promise<void> {
  if (i.stage !== "new") return;
  const { inquiries } = await collections();
  const moved = await inquiries.updateOne({ _id: i._id, stage: "new" }, { $set: { stage: FIRST_OPEN, stageSince: now } });
  // A millisecond later, so the history reads in order: what was done, then the stage it caused.
  if (moved.modifiedCount) await log(user, i, "stage", `Stage: ${STAGE.new.label} → ${STAGE[FIRST_OPEN].label}.`, new Date(now.getTime() + 1));
}

/** Replaces the trip details with what the form says now: a blank field clears what was there. */
export async function updateInquiry(user: Session, id: string, input: InquiryInput): Promise<void> {
  const { inquiries, customers } = await collections();
  const before = await inquiries.findOne({ _id: id });
  if (!before) throw new CrmError("Inquiry not found.");
  if (before.stage === "won") throw new CrmError("This inquiry is won and can't be changed. Change the trip instead.");
  const customer = await customers.findOne({ _id: before.customerId }, { projection: { travellers: 1 } });
  const details = detailsOf(input, customer ?? { travellers: [] });
  const set: Record<string, unknown> = { updatedAt: new Date(), updatedBy: user.uid };
  const unset: Record<string, ""> = {};
  for (const [k, v] of Object.entries(details)) {
    if (v === undefined) unset[k] = "";
    else set[k] = v;
  }
  await inquiries.updateOne({ _id: id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  const changed = changedFields(before, details);
  if (changed.length) await log(user, before, "edited", `Details changed: ${changed.join(", ")}.`);
}

/**
 * Moves an inquiry to another stage. Lost needs a reason; leaving Lost forgets it. Won is not set
 * here: starting the trip does that (see startTrip), and a won inquiry stays won.
 */
export async function setStage(user: Session, id: string, stage: Exclude<InquiryStage, "won">, lost?: { reason: LostReason; note?: string }): Promise<void> {
  const { inquiries } = await collections();
  const before = await inquiries.findOne({ _id: id });
  if (!before) throw new CrmError("Inquiry not found.");
  if (before.stage === "won") throw new CrmError("This inquiry is won and has its trip, so its stage can't change.");
  if (before.stage === stage) throw new CrmError(`It is already at "${STAGE[stage].label}".`);
  if (stage === "lost" && !lost) throw new CrmError("Choose why it was lost.");
  const now = new Date();
  await inquiries.updateOne(
    { _id: id },
    stage === "lost"
      ? // A lost inquiry needs no more follow-ups.
        { $set: { stage, stageSince: now, lost: { reason: lost!.reason, ...(lost!.note ? { note: lost!.note } : {}) }, updatedAt: now, updatedBy: user.uid }, $unset: { followUpOn: "", followUpNote: "" } }
      : { $set: { stage, stageSince: now, updatedAt: now, updatedBy: user.uid }, $unset: { lost: "" } },
  );
  const text =
    stage === "lost"
      ? `Marked as lost: ${LOST[lost!.reason]}.${lost!.note ? ` ${lost!.note}` : ""}`
      : !isOpen(before.stage) && isOpen(stage)
        ? `Reopened: ${STAGE[before.stage].label} → ${STAGE[stage].label}.`
        : `Stage: ${STAGE[before.stage].label} → ${STAGE[stage].label}.`;
  await log(user, before, "stage", text, now);
}

export async function setFollowUp(user: Session, id: string, input: FollowUpInput, today: string): Promise<void> {
  const { inquiries } = await collections();
  const before = await inquiries.findOne({ _id: id }, { projection: { customerId: 1, stage: 1, followUpOn: 1, followUpNote: 1 } });
  if (!before) throw new CrmError("Inquiry not found.");
  if (input.on && daysBetween(today, input.on) < 0) throw new CrmError("The follow-up date is in the past.");
  if (input.on && !isOpen(before.stage)) throw new CrmError("This inquiry is closed. Reopen it to set a follow-up.");
  if (!input.on && !before.followUpOn) throw new CrmError("Choose a follow-up date.");
  if (input.on === before.followUpOn && (input.note ?? "") === (before.followUpNote ?? "")) return;
  const now = new Date();
  await inquiries.updateOne(
    { _id: id },
    input.on
      ? { $set: { followUpOn: input.on, updatedAt: now, updatedBy: user.uid, ...(input.note ? { followUpNote: input.note } : {}) }, ...(input.note ? {} : { $unset: { followUpNote: "" } }) }
      : { $set: { updatedAt: now, updatedBy: user.uid }, $unset: { followUpOn: "", followUpNote: "" } },
  );
  await log(user, before, "follow_up", followUpLine(input.on, input.note), now);
  // Logging a follow-up is work on it: a New inquiry becomes Open.
  if (input.on) await startWork(user, { _id: id, customerId: before.customerId, stage: before.stage }, now);
}

/**
 * Notes which packages went to the customer. A New inquiry moves to "Packages sent".
 * Sending the same package again is recorded again: it happens.
 */
export async function recordPackagesSent(user: Session, id: string, packageIds: string[]): Promise<string[]> {
  const ids = [...new Set(packageIds)].slice(0, 20);
  if (!ids.length) throw new CrmError("Tick the packages you sent.");
  const { inquiries, packages } = await collections();
  const before = await inquiries.findOne({ _id: id }, { projection: { customerId: 1, stage: 1 } });
  if (!before) throw new CrmError("Inquiry not found.");
  if (!isOpen(before.stage)) throw new CrmError("This inquiry is closed. Reopen it first.");
  const found = await packages.find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray();
  if (found.length !== ids.length) throw new CrmError("One of those packages is no longer there. Reload the page and try again.");
  const now = new Date();
  // In the order they were ticked.
  const sent = ids.map((pid) => ({ packageId: pid, name: found.find((f) => f._id === pid)!.name, at: now, by: user.uid }));
  const moves = before.stage === "new" || before.stage === FIRST_OPEN;
  await inquiries.updateOne(
    { _id: id },
    { $push: { packagesSent: { $each: sent } }, $set: { updatedAt: now, updatedBy: user.uid, ...(moves ? { stage: "packages_sent" as const, stageSince: now } : {}) } },
  );
  const names = sent.map((s) => s.name);
  await log(user, { _id: id, customerId: before.customerId }, "packages", `Packages sent: ${names.join(", ")}.`, now);
  if (moves) await log(user, { _id: id, customerId: before.customerId }, "stage", `Stage: ${STAGE[before.stage].label} → ${STAGE.packages_sent.label}.`, new Date(now.getTime() + 1));
  return names;
}

// ---------------------------------------------------------------- reading

export async function loadInquiry(id: string) {
  if (!/^[0-9a-f]{24}$/.test(id)) return null;
  const { inquiries, customers, activity } = await collections();
  const inquiry = await inquiries.findOne({ _id: id });
  if (!inquiry) return null;
  const [customer, history] = await Promise.all([customers.findOne({ _id: inquiry.customerId }), activity.find({ inquiryId: id }).sort({ at: -1 }).limit(200).toArray()]);
  return customer ? { inquiry, customer, history } : null;
}

export interface InquiryRow {
  doc: InquiryDoc;
  customer?: Pick<CustomerDoc, "_id" | "name" | "phone">;
}

async function withCustomers(docs: InquiryDoc[]): Promise<InquiryRow[]> {
  if (!docs.length) return [];
  const { customers } = await collections();
  const found = await customers.find({ _id: { $in: [...new Set(docs.map((d) => d.customerId))] } }, { projection: { name: 1, phone: 1 } }).toArray();
  const byId = new Map(found.map((c) => [c._id, c]));
  return docs.map((doc) => ({ doc, customer: byId.get(doc.customerId) }));
}

/** New: nothing done yet. Open: being worked on, each with its own status. Won: became a trip. */
export const TABS = [
  { key: "new", label: "New", stages: ["new"] as InquiryStage[] },
  { key: "open", label: "Open", stages: WORKING_STAGES },
  { key: "won", label: "Won", stages: ["won"] as InquiryStage[] },
  { key: "lost", label: "Lost", stages: ["lost"] as InquiryStage[] },
  { key: "all", label: "All", stages: STAGES },
] as const;
/** The tab the Inquiries page opens on. */
export const DEFAULT_TAB = "open";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Inquiries, newest change first. The search matches the number, the destinations, or the customer. */
export async function listInquiries(opts: { q?: string; stage?: InquiryStage; limit?: number } = {}): Promise<InquiryRow[]> {
  const { inquiries, customers } = await collections();
  const q = (opts.q ?? "").trim().slice(0, 80);
  let filter: Filter<InquiryDoc> = opts.stage ? { stage: opts.stage } : {};
  if (q) {
    const who = await customers.find(customerSearch(q), { projection: { _id: 1 } }).limit(200).toArray();
    filter = {
      ...filter,
      $or: [{ inquiryNo: { $regex: escapeRegex(q), $options: "i" } }, { tripNo: { $regex: escapeRegex(q), $options: "i" } }, { destinations: { $regex: escapeRegex(q), $options: "i" } }, { customerId: { $in: who.map((c) => c._id) } }],
    };
  }
  return withCustomers(await inquiries.find(filter).sort({ updatedAt: -1 }).limit(opts.limit ?? 300).toArray());
}

export async function customerInquiries(customerId: string): Promise<InquiryDoc[]> {
  const { inquiries } = await collections();
  return inquiries.find({ customerId }).sort({ createdAt: -1 }).limit(100).toArray();
}

/** How many inquiries each of these customers has, and how many are open. For the "already a customer" warning. */
export async function inquiryCounts(customerIds: string[]): Promise<Map<string, { all: number; open: number }>> {
  const out = new Map<string, { all: number; open: number }>();
  if (!customerIds.length) return out;
  const { inquiries } = await collections();
  for (const i of await inquiries.find({ customerId: { $in: customerIds } }, { projection: { customerId: 1, stage: 1 } }).toArray()) {
    const c = out.get(i.customerId) ?? { all: 0, open: 0 };
    out.set(i.customerId, { all: c.all + 1, open: c.open + (isOpen(i.stage) ? 1 : 0) });
  }
  return out;
}

export interface FollowUps {
  overdue: InquiryRow[];
  today: InquiryRow[];
  supplier: InquiryRow[];
  customer: InquiryRow[];
  undated: InquiryRow[];
  /** Open inquiries with a follow-up day still to come, soonest first. */
  later: InquiryRow[];
}

/** Every open inquiry, sorted into the lists on the Follow-ups page. One inquiry can be in a date list and a waiting list. */
export async function followUps(today: string, keep: (i: InquiryDoc) => boolean = () => true): Promise<FollowUps> {
  const { inquiries } = await collections();
  const rows = await withCustomers((await inquiries.find({ stage: { $in: OPEN_STAGES } }).sort({ stageSince: 1 }).limit(1000).toArray()).filter(keep));
  const byDay = (a: InquiryRow, b: InquiryRow) => (a.doc.followUpOn ?? "").localeCompare(b.doc.followUpOn ?? "");
  const dated = rows.filter((r) => r.doc.followUpOn).sort(byDay);
  return {
    overdue: dated.filter((r) => daysBetween(today, r.doc.followUpOn!) < 0),
    today: dated.filter((r) => r.doc.followUpOn === today),
    later: dated.filter((r) => daysBetween(today, r.doc.followUpOn!) > 0),
    supplier: rows.filter((r) => waitingOn(r.doc) === "supplier"),
    customer: rows.filter((r) => waitingOn(r.doc) === "customer"),
    undated: rows.filter((r) => !r.doc.followUpOn && waitingOn(r.doc) === "us"),
  };
}
