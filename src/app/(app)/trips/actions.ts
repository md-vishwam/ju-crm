"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CrmError } from "@/lib/customers";
import { collections } from "@/lib/db";
import { sydneyDay } from "@/lib/inquiry-rules";
import { addTask, addTripNote, completeTask, handOverTrip, HandoverInput, markNoteSeen, TaskInput } from "@/lib/team";
import { addTripDocument, removeTripDocument } from "@/lib/trip-docs";
import { readTripMoney, saveTripMoney } from "@/lib/trip-money";
import { DOC_KINDS } from "@/lib/trip-ref-rules";
import { cancelTrip, restoreTrip, setSupplierRef, TripInput, undoStartTrip, updateTrip } from "@/lib/trips";
import { uploaded } from "@/lib/uploads";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const ID = /^[0-9a-f]{24}$/;
const id = (f: FormData) => z.string().regex(ID).parse(str(f, "id"));
const itemId = (f: FormData, k: string) => z.string().regex(ID, "That item is not there. Reload the page and try again.").parse(str(f, k));
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form.";

/**
 * Runs one change to a trip and goes back to its page with what happened. `at` is the part of the
 * page to land on. `fn` gives the message, or the message with somewhere else to go.
 */
async function run(f: FormData, fn: (tripId: string) => Promise<string | { note: string; to: string }>, at = ""): Promise<never> {
  const tripId = id(f);
  const hash = at ? `#${at}` : "";
  let done: string | { note: string; to: string };
  try {
    done = await fn(tripId);
  } catch (e) {
    const msg = e instanceof CrmError ? e.message : e instanceof z.ZodError ? firstIssue(e) : null;
    if (msg === null) throw e;
    redirect(`/trips/${tripId}?error=${encodeURIComponent(msg)}${hash}`);
  }
  revalidatePath("/trips");
  if (typeof done === "string") redirect(`/trips/${tripId}?note=${encodeURIComponent(done)}${hash}`);
  const [path, anchor] = done.to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}note=${encodeURIComponent(done.note)}${anchor ? `#${anchor}` : ""}`);
}

export interface TripEditState {
  n: number;
  error?: string;
  /** What was typed, given back when the form is refused. `travellerIds` holds the ticked travellers, comma-separated. */
  values?: Record<string, string>;
}

const EDIT_FIELDS = ["destinations", "dateFrom", "dateTo", "tripType", "departureCity", "adults", "children", "source", "referredBy", "notes"] as const;

/** The trip's details: where, when, who is going. When something is wrong, what was typed is kept. */
export async function saveTripAction(prev: TripEditState, f: FormData): Promise<TripEditState> {
  const user = await requireUser();
  const tripId = id(f);
  const travellerIds = f.getAll("travellerIds").filter((v): v is string => typeof v === "string");
  const values: Record<string, string> = { ...Object.fromEntries(EDIT_FIELDS.map((k) => [k, str(f, k)])), travellerIds: travellerIds.join(",") };
  const back = (error: string): TripEditState => ({ n: prev.n + 1, error, values });
  const input = TripInput.safeParse({ ...values, travellerIds });
  if (!input.success) return back(firstIssue(input.error));
  try {
    await updateTrip(user, tripId, input.data);
  } catch (e) {
    if (e instanceof CrmError) return back(e.message);
    throw e;
  }
  revalidatePath("/trips");
  redirect(`/trips/${tripId}?note=${encodeURIComponent("Saved.")}`);
}

/** A trip's revenue, supplier cost and commission, and the supplier used. */
export async function saveTripMoneyAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const { trips } = await collections();
    const t = await trips.findOne({ _id: tripId }, { projection: { dateTo: 1 } });
    const today = sydneyDay(new Date());
    const m = await readTripMoney((k) => str(f, k), t?.dateTo ?? today, today);
    const supplierId = str(f, "supplierId");
    await saveTripMoney(user, tripId, m, ID.test(supplierId) ? supplierId : null);
    return "Trip money saved.";
  }, "money");
}

export async function addTripDocumentAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const kind = z.enum(DOC_KINDS as [string, ...string[]], "Choose what kind of document it is.").parse(str(f, "kind"));
    const doc = await addTripDocument(user, tripId, kind as (typeof DOC_KINDS)[number], str(f, "note").trim() || undefined, uploaded(f.get("file")));
    return `${doc.file.name} added.`;
  }, "documents");
}

export async function removeTripDocumentAction(f: FormData) {
  const user = await requireUser("admin");
  return run(f, async (tripId) => {
    await removeTripDocument(user, tripId, str(f, "docId"));
    return "Document deleted.";
  }, "documents");
}

export async function supplierRefAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    await setSupplierRef(user, tripId, str(f, "supplierRef"));
    return "Supplier's reference saved.";
  }, "documents");
}

/** Cancels a trip. With money recorded, the form also says what happened to it. */
export async function cancelTripAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const money = z.enum(["refunded", "kept", "change"]).optional().catch(undefined).parse(str(f, "money") || undefined);
    const done = await cancelTrip(user, tripId, str(f, "reason"), money);
    if (done.money === "refunded") return "Trip cancelled. Everything was refunded, so the trip money is now 0.";
    if (done.money === "kept") return "Trip cancelled. Nothing was refunded, so the trip money stays as it is.";
    // Part was kept: straight to the money, with its form open.
    if (done.money === "change") return { note: "Trip cancelled. Now change the trip money to what was kept.", to: `/trips/${tripId}?money=open#money` };
    return "Trip cancelled.";
  }, "status");
}

export async function restoreTripAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const done = await restoreTrip(user, tripId);
    return `The trip is going ahead again.${done.moneyBack ? " The trip money is back to what it was before the cancellation." : ""}`;
  }, "status");
}

/** A trip started from an inquiry by mistake: the trip goes and the inquiry is open again as it was. */
export async function undoStartTripAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const done = await undoStartTrip(user, tripId);
    revalidatePath("/inquiries");
    return { note: `Trip ${done.tripNo} is undone. ${done.inquiryNo} is open again (${done.back}), with the trip's notes and tasks.`, to: `/inquiries/${done.inquiryId}` };
  }, "status");
}

export async function addTripNoteAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const forId = str(f, "forId");
    const who = await addTripNote(user, tripId, str(f, "text"), ID.test(forId) ? forId : undefined);
    return who ? `Note added for ${who}. It shows on their Follow-ups until they mark it seen.` : "Note added.";
  }, "history");
}

export async function tripNoteSeenAction(f: FormData) {
  const user = await requireUser();
  return run(f, async () => {
    await markNoteSeen(user, itemId(f, "noteId"));
    return "Marked as seen.";
  }, "history");
}

export async function handOverTripAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const name = await handOverTrip(user, tripId, HandoverInput.parse({ to: str(f, "to"), note: str(f, "note") }));
    return name === user.name ? "It is yours now." : `Handed over to ${name}.`;
  }, "team");
}

export async function addTripTaskAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    const input = TaskInput.parse({ text: str(f, "text"), forId: str(f, "forId"), dueOn: str(f, "dueOn"), tripId });
    const name = await addTask(user, input, sydneyDay(new Date()));
    return name === user.name ? "Task added for you." : `Task added for ${name}.`;
  }, "team");
}

export async function tripTaskDoneAction(f: FormData) {
  const user = await requireUser();
  return run(f, async () => {
    const t = await completeTask(user, itemId(f, "taskId"));
    return `Done: ${t.text}`;
  }, "team");
}
