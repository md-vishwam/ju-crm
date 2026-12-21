import "server-only";
import { z } from "zod";
import { CrmError, newId } from "./customers";
import { collections } from "./db";
import { daysBetween, isDay, isOpen, OPEN_STAGES } from "./inquiry-rules";
import type { Session } from "./session";
import { handoverLine, type Member, ownerOf, sortTasks, taskLine } from "./team-rules";
import type { ActivityDoc, CustomerDoc, InquiryDoc, TaskDoc } from "./types";

/**
 * The team: who looks after each inquiry, handing it over, tasks for each other, and notes
 * addressed to someone. Nothing here sends email: it all shows on the person's Follow-ups.
 */

/** Everyone who can be given work: people with access, and people invited who have not signed in yet. */
export async function listTeam(): Promise<Member[]> {
  const { users } = await collections();
  const found = await users.find({ status: { $in: ["active", "invited"] } }, { projection: { name: 1, status: 1 } }).sort({ name: 1 }).toArray();
  return found.map((u) => ({ _id: u._id, name: u.name, status: u.status as Member["status"] }));
}

async function member(id: string): Promise<Member> {
  const team = await listTeam();
  const m = team.find((x) => x._id === id);
  if (!m) throw new CrmError("Choose someone on the team.");
  return m;
}

async function log(user: Session, i: Pick<InquiryDoc, "_id" | "customerId">, kind: ActivityDoc["kind"], text: string, at = new Date(), extra: Partial<ActivityDoc> = {}) {
  const { activity } = await collections();
  await activity.insertOne({ _id: newId(), inquiryId: i._id, customerId: i.customerId, at, by: user.uid, byName: user.name, kind, text: text.slice(0, 1500), ...extra });
}

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const someone = z.string().regex(/^[0-9a-f]{24}$/, "Choose someone on the team.");
const anId = z.preprocess(blank, z.string().regex(/^[0-9a-f]{24}$/).optional());

// ---------------------------------------------------------------- handing over

export const HandoverInput = z.object({
  to: someone,
  note: z.preprocess(blank, z.string().trim().max(1000, "Keep the handover note under 1,000 characters.").optional()),
});
export type HandoverInput = z.infer<typeof HandoverInput>;

/** Gives one inquiry to someone, with a line on where things stand. Returns their name. */
export async function handOver(user: Session, inquiryId: string, input: HandoverInput): Promise<string> {
  const { inquiries } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { customerId: 1, ownerId: 1, stage: 1 } });
  if (!i) throw new CrmError("Inquiry not found.");
  const team = await listTeam();
  const to = team.find((m) => m._id === input.to);
  if (!to) throw new CrmError("Choose someone on the team.");
  const from = ownerOf(i, team);
  if (from?._id === to._id) throw new CrmError(`${to.name} is already looking after it.`);
  const now = new Date();
  await inquiries.updateOne({ _id: inquiryId }, { $set: { ownerId: to._id, updatedAt: now, updatedBy: user.uid } });
  await log(user, i, "handover", handoverLine({ from: from?.name, to: to.name, self: user.uid === to._id, note: input.note }), now);
  return to.name;
}

/** Gives all of a customer's open inquiries to someone. Returns their name and how many moved. */
export async function handOverCustomer(user: Session, customerId: string, input: HandoverInput): Promise<{ name: string; moved: number }> {
  const { inquiries } = await collections();
  const to = await member(input.to);
  const open = await inquiries.find({ customerId, stage: { $in: OPEN_STAGES }, ownerId: { $ne: to._id } }, { projection: { _id: 1 } }).toArray();
  if (!open.length) throw new CrmError(`Every open inquiry of this customer is already with ${to.name}, or there are none.`);
  for (const i of open) await handOver(user, i._id, input);
  return { name: to.name, moved: open.length };
}

// ---------------------------------------------------------------- tasks

export const TaskInput = z.object({
  text: z.string().trim().min(2, "Say what is to be done.").max(500, "Keep the task under 500 characters."),
  forId: someone,
  dueOn: z.preprocess(blank, z.string().refine(isDay, "The due day is not a real date.").optional()),
  inquiryId: anId,
  customerId: anId,
});
export type TaskInput = z.infer<typeof TaskInput>;

/** Sets a task for someone (or for yourself). On an inquiry it also goes in the history. */
export async function addTask(user: Session, input: TaskInput, today: string): Promise<string> {
  if (input.dueOn && daysBetween(today, input.dueOn) < 0) throw new CrmError("The due day is in the past.");
  const who = await member(input.forId);
  const { tasks, inquiries, customers } = await collections();
  let customerId = input.customerId;
  let inquiry: Pick<InquiryDoc, "_id" | "customerId" | "stage"> | null = null;
  if (input.inquiryId) {
    inquiry = await inquiries.findOne({ _id: input.inquiryId }, { projection: { customerId: 1, stage: 1 } });
    if (!inquiry) throw new CrmError("Inquiry not found.");
    if (!isOpen(inquiry.stage)) throw new CrmError("This inquiry is closed. Reopen it to add a task.");
    customerId = inquiry.customerId;
  } else if (customerId && !(await customers.findOne({ _id: customerId }, { projection: { _id: 1 } }))) {
    throw new CrmError("Customer not found.");
  }
  const now = new Date();
  const doc: TaskDoc = {
    _id: newId(),
    text: input.text,
    forId: who._id,
    dueOn: input.dueOn,
    inquiryId: inquiry?._id,
    customerId,
    status: "open",
    createdAt: now,
    createdBy: user.uid,
    createdByName: user.name,
  };
  await tasks.insertOne(doc, { ignoreUndefined: true });
  if (inquiry) {
    await inquiries.updateOne({ _id: inquiry._id }, { $set: { updatedAt: now, updatedBy: user.uid } });
    await log(user, inquiry, "task", taskLine({ forName: who.name, text: input.text, dueOn: input.dueOn }), now);
  }
  return who.name;
}

/** Ticks a task done. Anyone on the team can, and the history says who. */
export async function completeTask(user: Session, taskId: string): Promise<TaskDoc> {
  const { tasks } = await collections();
  const now = new Date();
  const t = await tasks.findOneAndUpdate({ _id: taskId, status: "open" }, { $set: { status: "done", doneAt: now, doneBy: user.uid, doneByName: user.name } }, { returnDocument: "after" });
  if (!t) throw new CrmError("That task is already done, or it is not there any more.");
  if (t.inquiryId && t.customerId) await log(user, { _id: t.inquiryId, customerId: t.customerId }, "task", `Task done: ${t.text}`, now);
  return t;
}

export interface TaskRow {
  task: TaskDoc;
  forName: string;
  inquiry?: Pick<InquiryDoc, "_id" | "inquiryNo" | "destinations">;
  customer?: Pick<CustomerDoc, "_id" | "name">;
}

async function withContext(list: TaskDoc[], team: Member[]): Promise<TaskRow[]> {
  if (!list.length) return [];
  const { inquiries, customers } = await collections();
  const iIds = [...new Set(list.map((t) => t.inquiryId).filter((x): x is string => !!x))];
  const cIds = [...new Set(list.map((t) => t.customerId).filter((x): x is string => !!x))];
  const [is, cs] = await Promise.all([
    iIds.length ? inquiries.find({ _id: { $in: iIds } }, { projection: { inquiryNo: 1, destinations: 1 } }).toArray() : [],
    cIds.length ? customers.find({ _id: { $in: cIds } }, { projection: { name: 1 } }).toArray() : [],
  ]);
  return list.map((task) => ({
    task,
    forName: team.find((m) => m._id === task.forId)?.name ?? "Someone no longer on the team",
    inquiry: is.find((x) => x._id === task.inquiryId),
    customer: cs.find((x) => x._id === task.customerId),
  }));
}

/** Open tasks, by who does them, who set them, or what they are about. Late and due ones first. */
export async function openTasks(where: { forId?: string; notForId?: string; createdBy?: string; inquiryId?: string; customerId?: string }, today: string, team: Member[]): Promise<TaskRow[]> {
  const { tasks } = await collections();
  const filter: Record<string, unknown> = { status: "open" };
  if (where.forId) filter.forId = where.forId;
  if (where.notForId) filter.forId = { $ne: where.notForId };
  if (where.createdBy) filter.createdBy = where.createdBy;
  if (where.inquiryId) filter.inquiryId = where.inquiryId;
  if (where.customerId) filter.customerId = where.customerId;
  const found = await tasks.find(filter).limit(500).toArray();
  return withContext(sortTasks(found, today), team);
}

/** The last few done, for an inquiry or a customer. */
export async function doneTasks(where: { inquiryId?: string; customerId?: string }, team: Member[]): Promise<TaskRow[]> {
  const { tasks } = await collections();
  const found = await tasks.find({ status: "done", ...where }).sort({ doneAt: -1 }).limit(10).toArray();
  return withContext(found, team);
}

// ---------------------------------------------------------------- notes for someone

/** A note in an inquiry's history, for everyone or addressed to one person. */
export async function addNote(user: Session, inquiryId: string, text: string, forId?: string): Promise<string | undefined> {
  const note = text.trim();
  if (note.length < 2) throw new CrmError("Write the note first.");
  if (note.length > 2000) throw new CrmError("That note is too long. Keep it under 2,000 characters.");
  const who = forId ? await member(forId) : undefined;
  const { inquiries } = await collections();
  const i = await inquiries.findOneAndUpdate({ _id: inquiryId }, { $set: { updatedAt: new Date(), updatedBy: user.uid } }, { projection: { customerId: 1 } });
  if (!i) throw new CrmError("Inquiry not found.");
  await log(user, { _id: inquiryId, customerId: i.customerId }, "note", note, new Date(), who ? { forId: who._id, forName: who.name } : {});
  return who?.name;
}

/** The person a note is for presses Seen. Only they can. */
export async function markNoteSeen(user: Session, noteId: string): Promise<void> {
  const { activity } = await collections();
  const done = await activity.updateOne({ _id: noteId, kind: "note", forId: user.uid, seenAt: { $exists: false } }, { $set: { seenAt: new Date() } });
  if (done.matchedCount === 0) throw new CrmError("That note is already marked as seen, or it is not for you.");
}

export interface NoteRow {
  note: ActivityDoc;
  inquiry?: Pick<InquiryDoc, "_id" | "inquiryNo" | "destinations">;
  customer?: Pick<CustomerDoc, "_id" | "name">;
}

/** Notes addressed to this person that they have not marked as seen, oldest first. */
export async function notesFor(uid: string): Promise<NoteRow[]> {
  const { activity, inquiries, customers } = await collections();
  const notes = await activity.find({ kind: "note", forId: uid, seenAt: { $exists: false } }).sort({ at: 1 }).limit(200).toArray();
  if (!notes.length) return [];
  const [is, cs] = await Promise.all([
    inquiries.find({ _id: { $in: [...new Set(notes.map((n) => n.inquiryId))] } }, { projection: { inquiryNo: 1, destinations: 1 } }).toArray(),
    customers.find({ _id: { $in: [...new Set(notes.map((n) => n.customerId))] } }, { projection: { name: 1 } }).toArray(),
  ]);
  return notes.map((note) => ({ note, inquiry: is.find((x) => x._id === note.inquiryId), customer: cs.find((x) => x._id === note.customerId) }));
}
