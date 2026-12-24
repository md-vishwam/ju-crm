import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { CrmError, newId } from "./customers";
import { collections } from "./db";
import { normalisePhone, whatsappLink } from "./contact";
import { appUrl, emailEnabled, sendEmail } from "./email";
import { versionEmail } from "./email-templates";
import { deleteFile, readFile } from "./files";
import { startWork } from "./inquiries";
import { formatDay, isOpen, STAGE } from "./inquiry-rules";
import { customerWord, firstName, linkLastDay } from "./link-rules";
import { linkToken } from "./link-token";
import { money, optionLine, type PricesData } from "./quote-rules";
import { dayProblem, type SendVia, stageOnAccepted, stageOnRequest, stageOnSent, versionName, waitingOn } from "./round-rules";
import type { Session } from "./session";
import type { ActivityDoc, InquiryDoc, InquiryStage, QuoteOption, StoredFile, SupplierRequestDoc, VersionDoc } from "./types";
import { storeUpload } from "./uploads";

/**
 * The rounds on an inquiry: what is asked of suppliers and what comes back, and the versions made
 * for the customer and what they say. Each step is written in the inquiry's history and moves the
 * stage by itself. Nothing here is deleted: requests are cancelled, unsent versions are discarded.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const id24 = (message: string) => z.string().regex(/^[0-9a-f]{24}$/, message);
const words = (max: number, label: string) => z.preprocess(blank, z.string().trim().max(max, `Keep ${label} under ${max.toLocaleString("en-AU")} characters.`).optional());

export const RequestInput = z.object({
  supplierId: id24("Choose a supplier."),
  purpose: z.enum(["itinerary", "price"], "Say what you asked for."),
  asked: words(2000, "what you asked"),
  sentOn: z.string(),
});
export type RequestInput = z.infer<typeof RequestInput>;

/** The supplier's own reference for their itinerary or quote: tidied, at most 60 characters, nothing when blank. */
const theirRef = z.preprocess((v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || undefined : v), z.string().max(60, "Keep their reference under 60 characters.").optional());

export const SupplierAnswerInput = z.object({ backOn: z.string(), note: words(2000, "the note"), ref: theirRef });
export type SupplierAnswerInput = z.infer<typeof SupplierAnswerInput>;

/** A file a supplier sent, added from the one "Add an itinerary or quote" form. */
export const SupplierFileInput = z.object({
  supplierId: id24("Choose which supplier sent it."),
  kind: z.enum(["itinerary", "quote"]),
  backOn: z.string(),
  title: z.preprocess(blank, z.string().trim().max(160, "Keep the title under 160 characters.").optional()),
  ref: theirRef,
  note: words(2000, "the note"),
});
export type SupplierFileInput = z.infer<typeof SupplierFileInput>;

export const VersionInput = z.object({
  kind: z.enum(["itinerary", "quote"], "Say whether it has prices."),
  title: z.string().trim().min(2, "Give it a title.").max(160, "Keep the title under 160 characters."),
  note: words(2000, "the note"),
  /** The supplier's file it was made from, when it was: one already saved on this inquiry. */
  fromRequestId: z.preprocess(blank, id24("Choose the supplier's file from the list.").optional()),
});
export type VersionInput = z.infer<typeof VersionInput>;

export const EmailVersionInput = z.object({
  to: z.email("That is not an email address.").max(200),
  message: words(1500, "your message"),
});
export type EmailVersionInput = z.infer<typeof EmailVersionInput>;

export const CustomerAnswerInput = z.object({
  answer: z.enum(["accepted", "changes"], "Say whether they accepted it or asked for changes."),
  text: words(2000, "what they said"),
  on: z.string(),
  /** For a quote with more than one option: the one they chose. */
  optionId: z.preprocess(blank, z.string().max(40).optional()),
});
export type CustomerAnswerInput = z.infer<typeof CustomerAnswerInput>;

type InquiryLite = Pick<InquiryDoc, "_id" | "customerId" | "stage" | "destinations" | "openRequests" | "openVersions">;

/** Whoever did something: a signed-in member of staff, or the customer on their private link. */
export type Actor = Pick<Session, "uid" | "name">;

async function inquiryFor(id: string, opts: { mustBeOpen: boolean }): Promise<InquiryLite> {
  const { inquiries } = await collections();
  const i = await inquiries.findOne({ _id: id }, { projection: { customerId: 1, stage: 1, destinations: 1, openRequests: 1, openVersions: 1 } });
  if (!i) throw new CrmError("Inquiry not found.");
  if (opts.mustBeOpen && !isOpen(i.stage)) throw new CrmError("This inquiry is closed. Reopen it first.");
  return i;
}

async function log(user: Actor, i: Pick<InquiryDoc, "_id" | "customerId">, kind: ActivityDoc["kind"], text: string, at: Date) {
  const { activity } = await collections();
  await activity.insertOne({ _id: newId(), inquiryId: i._id, customerId: i.customerId, at, by: user.uid, byName: user.name, kind, text: text.slice(0, 1500) });
}

/**
 * After any step: counts what is still waiting, moves the stage when asked to, and restarts the
 * "waiting since" clock whenever the move changes hands (a supplier answered, the customer asked
 * for changes), even if the stage stays the same.
 */
async function settle(user: Actor, before: InquiryLite, now: Date, to?: InquiryStage): Promise<void> {
  const { inquiries, supplierRequests, versions } = await collections();
  const [requests, requestsOpen, made, withCustomer] = await Promise.all([
    supplierRequests.countDocuments({ inquiryId: before._id }),
    supplierRequests.countDocuments({ inquiryId: before._id, status: "open" }),
    versions.countDocuments({ inquiryId: before._id }),
    versions.countDocuments({ inquiryId: before._id, status: "sent" }),
  ]);
  const counts = { ...(requests ? { openRequests: requestsOpen } : {}), ...(made ? { openVersions: withCustomer } : {}) };
  const stage = to && isOpen(before.stage) ? to : before.stage;
  const after = { stage, openRequests: counts.openRequests ?? before.openRequests, openVersions: counts.openVersions ?? before.openVersions };
  const moved = stage !== before.stage;
  const handsChanged = waitingOn(before) !== waitingOn(after);
  await inquiries.updateOne({ _id: before._id }, { $set: { ...counts, updatedAt: now, updatedBy: user.uid, ...(moved ? { stage, stageSince: now } : handsChanged ? { stageSince: now } : {}) } });
  // A millisecond later, so the history reads in order: what happened, then the stage it caused.
  if (moved) await log(user, before, "stage", `Stage: ${STAGE[before.stage].label} → ${STAGE[stage].label}.`, new Date(now.getTime() + 1));
}

// ---------------------------------------------------------------- suppliers

export async function addSupplierRequest(user: Session, inquiryId: string, input: RequestInput, today: string): Promise<string> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: true });
  const { suppliers, supplierRequests } = await collections();
  const supplier = await suppliers.findOne({ _id: input.supplierId }, { projection: { name: 1, active: 1 } });
  if (!supplier) throw new CrmError("That supplier is not on the list. Reload the page and try again.");
  if (!supplier.active) throw new CrmError(`${supplier.name} is marked as no longer used.`);
  const problem = dayProblem("The day it was sent", input.sentOn, today);
  if (problem) throw new CrmError(problem);
  const now = new Date();
  const doc: SupplierRequestDoc = {
    _id: newId(),
    inquiryId,
    customerId: inquiry.customerId,
    supplierId: supplier._id,
    supplierName: supplier.name,
    purpose: input.purpose,
    asked: input.asked,
    sentOn: input.sentOn,
    status: "open",
    createdAt: now,
    createdBy: user.uid,
    updatedAt: now,
  };
  await supplierRequests.insertOne(doc, { ignoreUndefined: true });
  await log(user, inquiry, "supplier", `Asked ${supplier.name} for ${input.purpose === "price" ? "a price" : "an itinerary"}.${input.asked ? ` ${input.asked}` : ""}`, now);
  await settle(user, inquiry, now, stageOnRequest(input.purpose));
  return supplier.name;
}

async function requestFor(inquiryId: string, requestId: string): Promise<SupplierRequestDoc> {
  const { supplierRequests } = await collections();
  const r = await supplierRequests.findOne({ _id: requestId, inquiryId });
  if (!r) throw new CrmError("That request is not there. Reload the page and try again.");
  return r;
}

/** Records what the supplier sent back: their file, a note, or both. */
export async function answerSupplierRequest(user: Session, inquiryId: string, requestId: string, input: SupplierAnswerInput, file: File | undefined, today: string): Promise<string> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: false });
  const request = await requestFor(inquiryId, requestId);
  if (request.status !== "open") throw new CrmError(request.status === "cancelled" ? "That request was cancelled." : "That request already has its answer.");
  const problem = dayProblem("The day it came back", input.backOn, today, { day: request.sentOn, label: "the day it was sent" });
  if (problem) throw new CrmError(problem);
  if (!file && !input.note) throw new CrmError("Add their file, or a line about what came back.");
  const stored = file ? await storeUpload(user, `inquiries/${inquiryId}/requests/${requestId}`, file) : undefined;
  const { supplierRequests } = await collections();
  const now = new Date();
  // Only an open request takes an answer, so two people answering at once can't both win.
  const done = await supplierRequests.updateOne(
    { _id: requestId, status: "open" },
    { $set: { status: "answered", backOn: input.backOn, updatedAt: now, updatedBy: user.uid, ...(stored ? { file: stored } : {}), ...(input.note ? { answerNote: input.note } : {}), ...(input.ref ? { ref: input.ref } : {}) } },
  );
  if (done.modifiedCount === 0) {
    if (stored) await deleteFile(stored.key).catch(() => {});
    throw new CrmError("That request already has its answer.");
  }
  await log(user, inquiry, "supplier", `${request.supplierName} answered${stored ? ` with ${stored.name}` : ""}${input.ref ? `, their reference ${input.ref}` : ""}.${input.note ? ` ${input.note}` : ""}`, now);
  await settle(user, inquiry, now);
  return request.supplierName;
}

export async function cancelSupplierRequest(user: Session, inquiryId: string, requestId: string): Promise<string> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: false });
  const request = await requestFor(inquiryId, requestId);
  if (request.status !== "open") throw new CrmError(request.status === "cancelled" ? "That request is already cancelled." : "That request already has its answer.");
  const { supplierRequests } = await collections();
  const now = new Date();
  const done = await supplierRequests.updateOne({ _id: requestId, status: "open" }, { $set: { status: "cancelled", updatedAt: now, updatedBy: user.uid } });
  if (done.modifiedCount === 0) throw new CrmError("That request already has its answer.");
  await log(user, inquiry, "supplier", `Request to ${request.supplierName} for ${request.purpose === "price" ? "a price" : "an itinerary"} cancelled.`, now);
  await settle(user, inquiry, now);
  return request.supplierName;
}

// ---------------------------------------------------------------- versions for the customer

/**
 * Keeps a file a supplier sent: their itinerary or their quote, with its title, their own reference
 * and a note. It needs the file, a note, or both. If that supplier was asked through JU Customers
 * and is still waiting, this is their answer (to the request for the same thing first). Otherwise
 * it is recorded as sent without being asked for here. The customer never sees a supplier's file.
 */
export async function addSupplierFile(user: Session, inquiryId: string, input: SupplierFileInput, file: File | undefined, today: string): Promise<{ requestId: string; supplierName: string; purpose: SupplierRequestDoc["purpose"] }> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: true });
  if (!file && !input.note) throw new CrmError("Add the supplier's file, or a line about what they sent.");
  const { suppliers, supplierRequests } = await collections();
  const supplier = await suppliers.findOne({ _id: input.supplierId }, { projection: { name: 1 } });
  if (!supplier) throw new CrmError("That supplier is not on the list. Reload the page and try again.");
  const purpose: SupplierRequestDoc["purpose"] = input.kind === "quote" ? "price" : "itinerary";
  const waiting = await supplierRequests.find({ inquiryId, supplierId: supplier._id, status: "open" }).sort({ createdAt: 1 }).toArray();
  const request = waiting.find((r) => r.purpose === purpose) ?? waiting[0];
  const problem = dayProblem("The day it arrived", input.backOn, today, request ? { day: request.sentOn, label: `the day you asked ${supplier.name}` } : undefined);
  if (problem) throw new CrmError(problem);
  const id = request?._id ?? newId();
  const stored = file ? await storeUpload(user, `inquiries/${inquiryId}/requests/${id}`, file) : undefined;
  const now = new Date();
  const said = { ...(input.title ? { title: input.title } : {}), ...(input.ref ? { ref: input.ref } : {}), ...(input.note ? { answerNote: input.note } : {}) };
  const tail = `${input.ref ? `, their reference ${input.ref}` : ""}.${input.note ? ` ${input.note}` : ""}`;
  if (request) {
    // Only an open request takes an answer, so two people answering at once can't both win.
    const done = await supplierRequests.updateOne({ _id: id, status: "open" }, { $set: { status: "answered", backOn: input.backOn, updatedAt: now, updatedBy: user.uid, ...(stored ? { file: stored } : {}), ...said } });
    if (done.modifiedCount === 0) {
      if (stored) await deleteFile(stored.key).catch(() => {});
      throw new CrmError(`${supplier.name}'s request already has its answer. Reload the page and try again.`);
    }
    await log(user, inquiry, "supplier", `${supplier.name} answered${stored ? ` with ${stored.name}` : ""}${tail}`, now);
  } else {
    const doc: SupplierRequestDoc = { _id: id, inquiryId, customerId: inquiry.customerId, supplierId: supplier._id, supplierName: supplier.name, purpose, sentOn: input.backOn, status: "answered", unasked: true, backOn: input.backOn, file: stored, ...said, createdAt: now, createdBy: user.uid, updatedAt: now };
    await supplierRequests.insertOne(doc, { ignoreUndefined: true });
    await log(user, inquiry, "supplier", `${supplier.name} sent ${purpose === "price" ? "a quote" : "an itinerary"}${input.title ? `: ${input.title}` : ""}${stored ? ` (${stored.name})` : ""}${tail}`, now);
  }
  await settle(user, inquiry, now);
  // Keeping a supplier's file is work on it: a New inquiry becomes Open.
  await startWork(user, inquiry, now);
  return { requestId: id, supplierName: supplier.name, purpose };
}

/** Adds a version for the customer that has not been sent yet. It needs the file to send, a note, or both. */
export async function addVersion(user: Session, inquiryId: string, input: VersionInput, file: File | undefined): Promise<VersionDoc> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: true });
  if (!file && !input.note) throw new CrmError("Add the file you will send, or a note on what this version is.");
  const { supplierRequests, versions } = await collections();
  const fromRequestId = input.fromRequestId;
  if (fromRequestId) {
    const from = await supplierRequests.findOne({ _id: fromRequestId, inquiryId }, { projection: { status: 1 } });
    if (!from || from.status !== "answered") throw new CrmError("Choose the supplier's file from the list.");
  }
  const id = newId();
  const stored = file ? await storeUpload(user, `inquiries/${inquiryId}/versions/${id}`, file) : undefined;
  const now = new Date();
  let doc: VersionDoc | undefined;
  // The next number is one more than the highest so far. If someone else took it a moment ago, try the next.
  for (let attempt = 0; attempt < 3 && !doc; attempt++) {
    const last = await versions.find({ inquiryId }, { projection: { no: 1 } }).sort({ no: -1 }).limit(1).next();
    const candidate: VersionDoc = {
      _id: id,
      inquiryId,
      customerId: inquiry.customerId,
      no: (last?.no ?? 0) + 1,
      kind: input.kind,
      title: input.title,
      file: stored,
      note: input.note,
      fromRequestId,
      status: "draft",
      createdAt: now,
      createdBy: user.uid,
      updatedAt: now,
    };
    try {
      await versions.insertOne(candidate, { ignoreUndefined: true });
      doc = candidate;
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
  }
  if (!doc) {
    if (stored) await deleteFile(stored.key).catch(() => {});
    throw new CrmError("Someone else added a version at the same moment. Try again.");
  }
  await log(user, inquiry, "version", `${versionName(doc)} added${stored ? ` (${stored.name})` : ""}, not sent yet.${input.note ? ` ${input.note}` : ""}`, now);
  await settle(user, inquiry, now);
  // Making a version is work on it: a New inquiry becomes Open.
  await startWork(user, inquiry, now);
  return doc;
}

async function versionFor(inquiryId: string, versionId: string): Promise<VersionDoc> {
  const { versions } = await collections();
  const v = await versions.findOne({ _id: versionId, inquiryId });
  if (!v) throw new CrmError("That version is not there. Reload the page and try again.");
  return v;
}

/**
 * Who the customer's link can go to, checked before a version is saved to be sent: an email needs
 * the site's email set up and an address on file, WhatsApp needs a mobile number with its country
 * code. Returns the address the email goes to. Throws a plain message saying what to do instead.
 */
export async function canSendBy(inquiryId: string, via: SendVia): Promise<{ email?: string }> {
  if (via === "link") return {};
  const { inquiries, customers } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { customerId: 1 } });
  const c = i ? await customers.findOne({ _id: i.customerId }, { projection: { email: 1, phone: 1, phoneKey: 1 } }) : null;
  if (via === "email") {
    if (!emailEnabled()) throw new CrmError("Email is not set up on this site yet. Choose WhatsApp, or copy the link and send it yourself.");
    if (!c?.email) throw new CrmError("This customer has no email address on file. Add it on their page, or choose WhatsApp or copy the link.");
    return { email: c.email };
  }
  const phone = c?.phoneKey && c.phone ? { key: c.phoneKey, display: c.phone } : c?.phone ? normalisePhone(c.phone) : null;
  if (!phone || !whatsappLink(phone)) throw new CrmError("This customer has no mobile number with a country code on file, so WhatsApp can't be opened for them. Choose email, or copy the link.");
  return {};
}

/** Marks a version as sent to the customer. From here it never changes. `via` is noted in the history when it went by WhatsApp. */
export async function markVersionSent(user: Session, inquiryId: string, versionId: string, sentOn: string, today: string, via?: SendVia): Promise<string> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: true });
  const version = await versionFor(inquiryId, versionId);
  if (version.status !== "draft") throw new CrmError(version.status === "discarded" ? "That version was discarded." : "That version is already marked as sent.");
  const problem = dayProblem("The day it was sent", sentOn, today);
  if (problem) throw new CrmError(problem);
  if (version.kind === "quote" && !version.options?.length) throw new CrmError("Set the prices before marking a quote as sent.");
  const { versions } = await collections();
  const now = new Date();
  // The customer's private link starts to work now. It is made from this salt (see customer-link.ts).
  const done = await versions.updateOne({ _id: versionId, status: "draft" }, { $set: { status: "sent", sentOn, linkSalt: version.linkSalt ?? randomBytes(16).toString("hex"), updatedAt: now, updatedBy: user.uid } });
  if (done.modifiedCount === 0) throw new CrmError("That version is already marked as sent.");
  // An older version the customer never answered is overtaken by this one.
  const overtaken = await versions.find({ inquiryId, status: "sent", no: { $lt: version.no } }, { projection: { no: 1, kind: 1 } }).toArray();
  if (overtaken.length) await versions.updateMany({ _id: { $in: overtaken.map((o) => o._id) } }, { $set: { status: "replaced", updatedAt: now, updatedBy: user.uid } });
  const name = versionName(version);
  await log(user, inquiry, "version", `${name} sent to the customer${via === "whatsapp" ? " on WhatsApp" : ""}.${overtaken.length ? ` It replaces ${overtaken.map(versionName).join(", ")}, which had no answer.` : ""}`, now);
  await settle(user, inquiry, now, stageOnSent(version.kind));
  return name;
}

/**
 * Emails the customer the private link to a version, from the CRM. A version that has not been sent
 * is marked as sent today once the email has gone; one already with the customer can be emailed again.
 * If the email does not go out, nothing is marked.
 */
export async function emailVersion(user: Session, inquiryId: string, versionId: string, input: EmailVersionInput, today: string): Promise<string> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: true });
  const version = await versionFor(inquiryId, versionId);
  if (version.status !== "draft" && version.status !== "sent") throw new CrmError("That version can't be emailed any more: it has been answered, replaced or discarded.");
  if (version.kind === "quote" && !version.options?.length) throw new CrmError("Set the prices before emailing a quote.");
  if (!emailEnabled()) throw new CrmError("Email is not set up on this site yet, so nothing was sent. Mark it as sent and copy the link instead.");
  const { versions, customers } = await collections();
  // The link is made from the version's salt, so that has to exist before the email is written.
  // The link itself only starts to work when the version is marked as sent, a moment after the email goes.
  let salt = version.linkSalt;
  if (!salt) {
    await versions.updateOne({ _id: versionId, linkSalt: { $exists: false } }, { $set: { linkSalt: randomBytes(16).toString("hex") } });
    salt = (await versions.findOne({ _id: versionId }, { projection: { linkSalt: 1 } }))?.linkSalt;
  }
  const token = linkToken({ _id: versionId, linkSalt: salt });
  if (!token) throw new CrmError("The link could not be made. Try again.");
  const customer = await customers.findOne({ _id: inquiry.customerId }, { projection: { name: 1 } });
  const mail = versionEmail({
    firstName: firstName(customer?.name ?? ""),
    word: customerWord(version.kind),
    title: version.title,
    url: `${await appUrl()}/c/${versionId}/${token}`,
    lastDay: formatDay(linkLastDay(version.sentOn ?? today)),
    message: input.message,
  });
  const from = process.env.EMAIL_FROM?.trim();
  const status = await sendEmail({ kind: "customer_link", to: input.to, ...mail, ...(from ? { replyTo: from } : {}) });
  const name = versionName(version);
  if (status !== "sent") throw new CrmError(`The email did not go out, so ${version.status === "draft" ? "nothing was marked as sent" : "nothing changed"}. Try again in a minute, or copy the link and send it yourself.`);
  if (version.status === "draft") await markVersionSent(user, inquiryId, versionId, today, today);
  const now = new Date();
  await versions.updateOne({ _id: versionId }, { $set: { sentTo: input.to, updatedAt: now, updatedBy: user.uid } });
  await log(user, inquiry, "version", `${name} emailed to ${input.to}.`, new Date(now.getTime() + 2));
  return name;
}

/**
 * Sets the prices on a quote that has not been sent yet: its currency, its markup and its options.
 * Once the quote is sent the prices are fixed; a change of price is a new version.
 */
export async function setQuotePrices(user: Session, inquiryId: string, versionId: string, data: PricesData): Promise<string> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: true });
  const version = await versionFor(inquiryId, versionId);
  if (version.kind !== "quote") throw new CrmError("Only a quote has prices. This version is an itinerary.");
  if (version.status !== "draft") throw new CrmError(version.status === "discarded" ? "That version was discarded." : "This quote has been sent, so its prices are fixed. Add a new version to change them.");
  const { versions } = await collections();
  const now = new Date();
  // An option keeps its id when its name is unchanged, so nothing that points at it goes stale.
  const before = version.options ?? [];
  const options = data.options.map((o) => ({ id: before.find((b) => b.name === o.name)?.id ?? newId().slice(0, 8), ...o }));
  const done = await versions.updateOne(
    { _id: versionId, status: "draft" },
    data.markupPct === undefined ? { $set: { currency: data.currency, options, updatedAt: now, updatedBy: user.uid }, $unset: { markupPct: "" } } : { $set: { currency: data.currency, markupPct: data.markupPct, options, updatedAt: now, updatedBy: user.uid } },
    { ignoreUndefined: true },
  );
  if (done.modifiedCount === 0) throw new CrmError("This quote has been sent, so its prices are fixed. Add a new version to change them.");
  const name = versionName(version);
  await log(user, inquiry, "version", `Prices ${before.length ? "changed" : "set"} on ${name}: ${options.map((o) => `${o.name} ${money(o.perPerson, data.currency)} per person`).join("; ")}.`, now);
  await settle(user, inquiry, now);
  return name;
}

/** Sets aside a version that was never sent. Its file is removed from storage. */
export async function discardVersion(user: Session, inquiryId: string, versionId: string): Promise<string> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: false });
  const version = await versionFor(inquiryId, versionId);
  if (version.status !== "draft") throw new CrmError(version.status === "discarded" ? "That version is already discarded." : "A version that was sent can't be discarded.");
  const { versions } = await collections();
  const now = new Date();
  const done = await versions.updateOne({ _id: versionId, status: "draft" }, { $set: { status: "discarded", updatedAt: now, updatedBy: user.uid }, $unset: { file: "" } });
  if (done.modifiedCount === 0) throw new CrmError("A version that was sent can't be discarded.");
  if (version.file) await deleteFile(version.file.key).catch(() => {});
  const name = versionName(version);
  await log(user, inquiry, "version", `${name} discarded before it was sent.`, now);
  await settle(user, inquiry, now);
  return name;
}

/**
 * Records what the customer said about a version they were sent. `by` says who is recording it:
 * staff who heard it from the customer, or the customer themselves on their link.
 */
export async function recordCustomerAnswer(user: Actor, inquiryId: string, versionId: string, input: CustomerAnswerInput, today: string, by: "staff" | "customer" = "staff"): Promise<{ name: string; accepted: boolean; option?: QuoteOption }> {
  const inquiry = await inquiryFor(inquiryId, { mustBeOpen: true });
  const version = await versionFor(inquiryId, versionId);
  if (version.status !== "sent" || !version.sentOn) throw new CrmError(version.status === "draft" ? "Mark it as sent first." : "That version already has the customer's answer.");
  const problem = dayProblem("The day they answered", input.on, today, { day: version.sentOn, label: "the day it was sent" });
  if (problem) throw new CrmError(problem);
  if (input.answer === "changes" && !input.text) throw new CrmError("Say what they want changed.");
  const accepted = input.answer === "accepted";
  // Saying yes to a quote means saying yes to one of its options. With only one, that is the one.
  const options = version.options ?? [];
  const chosen = !accepted || options.length === 0 ? undefined : options.length === 1 ? options[0] : options.find((o) => o.id === input.optionId);
  if (accepted && options.length > 1 && !chosen) throw new CrmError("Say which option they chose.");
  const { versions } = await collections();
  const now = new Date();
  const done = await versions.updateOne(
    { _id: versionId, status: "sent" },
    { $set: { status: input.answer, answeredOn: input.on, answeredBy: by, updatedAt: now, updatedBy: user.uid, ...(input.text ? { answer: input.text } : {}), ...(chosen ? { acceptedOptionId: chosen.id } : {}) } },
  );
  if (done.modifiedCount === 0) throw new CrmError("That version already has the customer's answer.");
  const name = versionName(version);
  const which = chosen ? `${options.length > 1 ? `, ${chosen.name}` : ""} (${optionLine(chosen, version.currency ?? "AUD")})` : "";
  const how = by === "customer" ? " on their link" : "";
  await log(user, inquiry, "version", accepted ? `The customer accepted ${name}${which}${how}.${input.text ? ` ${input.text}` : ""}` : `The customer asked for changes to ${name}${how}: ${input.text}`, now);
  await settle(user, inquiry, now, accepted ? stageOnAccepted(version.kind) : undefined);
  return { name, accepted, option: chosen };
}

// ---------------------------------------------------------------- reading

export async function loadRounds(inquiryId: string): Promise<{ requests: SupplierRequestDoc[]; versions: VersionDoc[] }> {
  const { supplierRequests, versions } = await collections();
  const [requests, made] = await Promise.all([
    supplierRequests.find({ inquiryId }).sort({ createdAt: -1 }).limit(200).toArray(),
    versions.find({ inquiryId }).sort({ no: -1 }).limit(200).toArray(),
  ]);
  return { requests, versions: made };
}

const ID = /^[0-9a-f]{24}$/;

/** One version with the bits of its inquiry the prices page needs, or null. */
export async function loadVersion(inquiryId: string, versionId: string) {
  if (!ID.test(inquiryId) || !ID.test(versionId)) return null;
  const { inquiries, versions, supplierRequests, suppliers } = await collections();
  const [inquiry, version] = await Promise.all([inquiries.findOne({ _id: inquiryId }, { projection: { inquiryNo: 1, destinations: 1, stage: 1, adults: 1, children: 1 } }), versions.findOne({ _id: versionId, inquiryId })]);
  if (!inquiry || !version) return null;
  // The supplier whose answer it was made from tells us the currency their amount is likely to be in.
  const from = version.fromRequestId ? await supplierRequests.findOne({ _id: version.fromRequestId }, { projection: { supplierId: 1, supplierName: 1 } }) : null;
  const supplier = from ? await suppliers.findOne({ _id: from.supplierId }, { projection: { currency: 1 } }) : null;
  return { inquiry, version, supplierName: from?.supplierName, supplierCurrency: supplier?.currency };
}

/** A supplier's file or a version's file, for a signed-in person. */
export async function roundFile(inquiryId: string, kind: "request" | "version", itemId: string): Promise<{ file: StoredFile; data: Buffer } | null> {
  if (!ID.test(inquiryId) || !ID.test(itemId)) return null;
  const { supplierRequests, versions } = await collections();
  const item = kind === "request" ? await supplierRequests.findOne({ _id: itemId, inquiryId }, { projection: { file: 1 } }) : await versions.findOne({ _id: itemId, inquiryId }, { projection: { file: 1 } });
  if (!item?.file) return null;
  const data = await readFile(item.file.key);
  return data ? { file: item.file, data } : null;
}
