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
import { cancelTrip, restoreTrip, setSupplierRef, TripInput, updateTrip } from "@/lib/trips";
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
 * page to land on; `from` is a page other than the trip's own to return to when something is wrong.
 */
async function run(f: FormData, fn: (tripId: string) => Promise<string>, at = "", from?: (tripId: string) => string): Promise<never> {
  const tripId = id(f);
  const hash = at ? `#${at}` : "";
  let note: string;
  try {
    note = await fn(tripId);
  } catch (e) {
    const msg = e instanceof CrmError ? e.message : e instanceof z.ZodError ? firstIssue(e) : null;
    if (msg === null) throw e;
    redirect(`${from?.(tripId) ?? `/trips/${tripId}`}?error=${encodeURIComponent(msg)}${from ? "" : hash}`);
  }
  revalidatePath("/trips");
  redirect(`/trips/${tripId}?note=${encodeURIComponent(note)}${hash}`);
}

/** The trip's details: where, when, who is going. */
export async function saveTripAction(f: FormData) {
  const user = await requireUser();
  return run(
    f,
    async (tripId) => {
      const input = TripInput.parse({
        destinations: str(f, "destinations"),
        dateFrom: str(f, "dateFrom"),
        dateTo: str(f, "dateTo"),
        tripType: str(f, "tripType"),
        departureCity: str(f, "departureCity"),
        adults: str(f, "adults"),
        children: str(f, "children"),
        travellerIds: f.getAll("travellerIds").filter((v): v is string => typeof v === "string"),
        source: str(f, "source"),
        referredBy: str(f, "referredBy"),
        notes: str(f, "notes"),
      });
      await updateTrip(user, tripId, input);
      return "Saved.";
    },
    "",
    (tripId) => `/trips/${tripId}/edit`,
  );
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

export async function cancelTripAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    await cancelTrip(user, tripId, str(f, "reason"));
    return "Trip cancelled. Change the trip money to what was kept or refunded.";
  }, "status");
}

export async function restoreTripAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (tripId) => {
    await restoreTrip(user, tripId);
    return "The trip is going ahead again.";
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
