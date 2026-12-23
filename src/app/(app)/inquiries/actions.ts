"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { collections } from "@/lib/db";
import { CrmError, CustomerInput, contactOf, createCustomer, findByContact } from "@/lib/customers";
import { createInquiry, FollowUpInput, InquiryInput, inquiryCounts, recordPackagesSent, setFollowUp, setStage, updateInquiry } from "@/lib/inquiries";
import { sydneyDay } from "@/lib/inquiry-rules";
import { readPrices, type RawOption } from "@/lib/quote-rules";
import { addSupplierRequest, addVersion, answerSupplierRequest, cancelSupplierRequest, CustomerAnswerInput, discardVersion, emailVersion, EmailVersionInput, markVersionSent, recordCustomerAnswer, RequestInput, setQuotePrices, SupplierAnswerInput, VersionInput } from "@/lib/rounds";
import { versionName } from "@/lib/round-rules";
import { addNote, addTask, completeTask, handOver, HandoverInput, markNoteSeen, TaskInput } from "@/lib/team";
import { addTripDocument, removeTripDocument, setSupplierRef } from "@/lib/trip-docs";
import { readTripMoney, saveTripMoney } from "@/lib/trip-money";
import { DOC_KINDS } from "@/lib/trip-ref-rules";
import { uploaded } from "@/lib/uploads";

export interface InquiryFormState {
  /** Goes up with every answer, so the form shows what was typed again. */
  n: number;
  error?: string;
  /** Customers who already have this phone or email. */
  dup?: { id: string; name: string; phone?: string; email?: string; all: number; open: number }[];
  values?: Record<string, string | string[]>;
}

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form.";

/** What was typed, to put back in the form. */
function typed(f: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const k of new Set(f.keys())) {
    if (k.startsWith("$") || k === "dupChoice") continue;
    const all = f.getAll(k).filter((v): v is string => typeof v === "string");
    out[k] = k === "travellerIds" ? all : (all[0] ?? "");
  }
  return out;
}

/** Adds an inquiry (and its customer, if new) or saves changes to one. */
export async function saveInquiryAction(prev: InquiryFormState, f: FormData): Promise<InquiryFormState> {
  const user = await requireUser();
  const back = (more: Partial<InquiryFormState>): InquiryFormState => ({ n: prev.n + 1, values: typed(f), ...more });

  const trip = InquiryInput.safeParse({
    source: str(f, "source"),
    referredBy: str(f, "referredBy"),
    kind: str(f, "kind"),
    tripType: str(f, "tripType"),
    destinations: str(f, "destinations"),
    dateFrom: str(f, "dateFrom"),
    dateTo: str(f, "dateTo"),
    datesNote: str(f, "datesNote"),
    departureCity: str(f, "departureCity"),
    flights: str(f, "flights"),
    adults: str(f, "adults"),
    children: str(f, "children"),
    travellerIds: f.getAll("travellerIds").filter((v): v is string => typeof v === "string"),
    budgetAmount: str(f, "budgetAmount"),
    budgetPer: str(f, "budgetPer") || "total",
    message: str(f, "message"),
    notes: str(f, "notes"),
  });
  if (!trip.success) return back({ error: firstIssue(trip.error) });

  let goTo: string;
  try {
    if (str(f, "mode") === "edit") {
      const id = str(f, "inquiryId");
      await updateInquiry(user, id, trip.data);
      goTo = `/inquiries/${id}?note=${encodeURIComponent("Saved.")}`;
    } else {
      const followUp = FollowUpInput.safeParse({ on: str(f, "followUpOn"), note: str(f, "followUpNote") });
      if (!followUp.success) return back({ error: firstIssue(followUp.error) });

      let customerId = str(f, "customerId");
      if (!customerId) {
        const who = CustomerInput.safeParse({ firstName: str(f, "firstName"), lastName: str(f, "lastName"), name: str(f, "name"), phone: str(f, "phone"), email: str(f, "email") });
        if (!who.success) return back({ error: firstIssue(who.error) });
        const contact = contactOf(who.data);
        if (!contact.phoneKey && !contact.email) return back({ error: "Add a phone number or an email, so there is a way to reply." });
        const same = await findByContact(contact);
        const choice = str(f, "dupChoice");
        if (same.length && choice.startsWith("use:") && same.some((c) => c._id === choice.slice(4))) {
          customerId = choice.slice(4);
        } else if (same.length && choice !== "new") {
          const counts = await inquiryCounts(same.map((c) => c._id));
          return back({ dup: same.map((c) => ({ id: c._id, name: c.name, phone: c.phone, email: c.email, all: counts.get(c._id)?.all ?? 0, open: counts.get(c._id)?.open ?? 0 })) });
        } else {
          customerId = await createCustomer(user, who.data);
        }
      }
      const id = await createInquiry(user, customerId, trip.data, followUp.data, sydneyDay(new Date()));
      goTo = `/inquiries/${id}?note=${encodeURIComponent("Inquiry added.")}`;
    }
  } catch (e) {
    if (e instanceof CrmError) return back({ error: e.message });
    throw e;
  }
  revalidatePath("/inquiries");
  redirect(goTo);
}

const id = (f: FormData) => z.string().regex(/^[0-9a-f]{24}$/).parse(str(f, "id"));

/** Runs a change on one inquiry, then comes back to its page with a note or the problem. */
/**
 * Runs one change to an inquiry and goes back to its page with what happened. `at` is the part of
 * the page to land on. `elsewhere` can name another page to go to when the change worked.
 */
async function run(f: FormData, fn: (inquiryId: string) => Promise<string>, at = "", elsewhere?: () => string): Promise<never> {
  const inquiryId = id(f);
  const hash = at ? `#${at}` : "";
  let note: string;
  try {
    note = await fn(inquiryId);
  } catch (e) {
    if (e instanceof CrmError) redirect(`/inquiries/${inquiryId}?error=${encodeURIComponent(e.message)}${hash}`);
    if (e instanceof z.ZodError) redirect(`/inquiries/${inquiryId}?error=${encodeURIComponent(firstIssue(e))}${hash}`);
    throw e;
  }
  revalidatePath("/inquiries");
  const other = elsewhere?.();
  redirect(other ? `${other}?note=${encodeURIComponent(note)}` : `/inquiries/${inquiryId}?note=${encodeURIComponent(note)}${hash}`);
}

export async function setStageAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const stage = z.enum(["new", "packages_sent", "with_supplier", "with_customer", "itinerary_agreed", "quote_requested", "quote_sent", "approved", "travelled"]).parse(str(f, "stage"));
    await setStage(user, inquiryId, stage);
    return "Stage changed.";
  });
}

export async function markLostAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const reason = z.enum(["price", "booked_elsewhere", "no_reply", "changed_plans", "could_not_do", "other"], "Choose why it was lost.").parse(str(f, "reason"));
    await setStage(user, inquiryId, "lost", { reason, note: str(f, "note").trim().slice(0, 300) || undefined });
    return "Marked as lost.";
  });
}

export async function followUpAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const clear = str(f, "clear") === "1";
    const input = FollowUpInput.parse(clear ? {} : { on: str(f, "on"), note: str(f, "note") });
    await setFollowUp(user, inquiryId, input, sydneyDay(new Date()));
    return input.on ? "Follow-up saved." : "Follow-up cleared.";
  });
}

export async function addNoteAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const forId = str(f, "forId");
    const who = await addNote(user, inquiryId, str(f, "text"), /^[0-9a-f]{24}$/.test(forId) ? forId : undefined);
    return who ? `Note added for ${who}. It shows on their Follow-ups until they mark it seen.` : "Note added.";
  }, "history");
}

export async function handOverAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const name = await handOver(user, inquiryId, HandoverInput.parse({ to: str(f, "to"), note: str(f, "note") }));
    return name === user.name ? "It is yours now." : `Handed over to ${name}. It is on their Follow-ups now.`;
  }, "team");
}

export async function addInquiryTaskAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const input = TaskInput.parse({ text: str(f, "text"), forId: str(f, "forId"), dueOn: str(f, "dueOn"), inquiryId });
    const name = await addTask(user, input, sydneyDay(new Date()));
    return name === user.name ? "Task added for you." : `Task added for ${name}.`;
  }, "team");
}

export async function inquiryTaskDoneAction(f: FormData) {
  const user = await requireUser();
  return run(f, async () => {
    const t = await completeTask(user, itemId(f, "taskId"));
    return `Done: ${t.text}`;
  }, "team");
}

export async function inquiryNoteSeenAction(f: FormData) {
  const user = await requireUser();
  return run(f, async () => {
    await markNoteSeen(user, itemId(f, "noteId"));
    return "Marked as seen.";
  }, "history");
}

export async function packagesSentAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const ids = z.array(z.string().regex(/^[0-9a-f]{24}$/)).max(20).parse(f.getAll("packageIds"));
    const names = await recordPackagesSent(user, inquiryId, ids);
    return names.length === 1 ? `Noted: ${names[0]} was sent.` : `Noted: ${names.length} packages were sent.`;
  });
}

// ---------------------------------------------------------------- rounds: suppliers, and versions for the customer

const itemId = (f: FormData, k: string) => z.string().regex(/^[0-9a-f]{24}$/, "That item is not there. Reload the page and try again.").parse(str(f, k));

export async function askSupplierAction(f: FormData) {
  const user = await requireUser();
  return run(
    f,
    async (inquiryId) => {
      const input = RequestInput.parse({ supplierId: str(f, "supplierId"), purpose: str(f, "purpose"), asked: str(f, "asked"), sentOn: str(f, "sentOn") });
      const name = await addSupplierRequest(user, inquiryId, input, sydneyDay(new Date()));
      return `Noted: ${name} was asked.`;
    },
    "suppliers",
  );
}

export async function supplierAnswerAction(f: FormData) {
  const user = await requireUser();
  return run(
    f,
    async (inquiryId) => {
      const input = SupplierAnswerInput.parse({ backOn: str(f, "backOn"), note: str(f, "note") });
      const name = await answerSupplierRequest(user, inquiryId, itemId(f, "requestId"), input, uploaded(f.get("file")), sydneyDay(new Date()));
      return `${name}'s answer is saved. Your move.`;
    },
    "suppliers",
  );
}

export async function cancelRequestAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => `The request to ${await cancelSupplierRequest(user, inquiryId, itemId(f, "requestId"))} is cancelled.`, "suppliers");
}

export async function addVersionAction(f: FormData) {
  const user = await requireUser();
  // A quote is not finished until it has prices, so saving one goes on to the prices page.
  let pricesPage = "";
  return run(
    f,
    async (inquiryId) => {
      const input = VersionInput.parse({ kind: str(f, "kind"), title: str(f, "title"), note: str(f, "note"), fromRequestId: str(f, "fromRequestId") });
      const version = await addVersion(user, inquiryId, input, uploaded(f.get("file")));
      if (version.kind === "quote") {
        pricesPage = `/inquiries/${inquiryId}/versions/${version._id}/prices`;
        return `${versionName(version)} is saved. Now set its prices.`;
      }
      // "Save and mark as sent today" does both steps.
      if (str(f, "then") !== "sent") return `${versionName(version)} is saved, not sent yet.`;
      const today = sydneyDay(new Date());
      await markVersionSent(user, inquiryId, version._id, today, today);
      return `${versionName(version)} is saved and marked as sent today.`;
    },
    "versions",
    () => pricesPage,
  );
}

export async function versionSentAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => `${await markVersionSent(user, inquiryId, itemId(f, "versionId"), str(f, "sentOn"), sydneyDay(new Date()))} is marked as sent.`, "versions");
}

/** Emails the customer their private link. A version not yet sent is marked as sent once the email has gone. */
export async function emailVersionAction(f: FormData) {
  const user = await requireUser();
  return run(
    f,
    async (inquiryId) => {
      const input = EmailVersionInput.parse({ to: str(f, "to").trim().toLowerCase(), message: str(f, "message") });
      const name = await emailVersion(user, inquiryId, itemId(f, "versionId"), input, sydneyDay(new Date()));
      return `${name} was emailed to ${input.to}.`;
    },
    "versions",
  );
}

export async function discardVersionAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => `${await discardVersion(user, inquiryId, itemId(f, "versionId"))} is discarded.`, "versions");
}

export async function customerAnswerAction(f: FormData) {
  const user = await requireUser();
  return run(
    f,
    async (inquiryId) => {
      const input = CustomerAnswerInput.parse({ answer: str(f, "answer"), text: str(f, "text"), on: str(f, "on"), optionId: str(f, "optionId") });
      const { name, accepted } = await recordCustomerAnswer(user, inquiryId, itemId(f, "versionId"), input, sydneyDay(new Date()));
      return accepted ? `Noted: the customer accepted ${name}.` : `Noted: the customer asked for changes to ${name}. Your move.`;
    },
    "versions",
  );
}

// ---------------------------------------------------------------- prices on a quote

export interface PricesFormState {
  /** Goes up with every answer, so the form shows what was typed again. */
  n: number;
  error?: string;
}

const strings = (f: FormData, k: string) => f.getAll(k).filter((v): v is string => typeof v === "string");

/** Saves the prices typed on a quote that has not been sent. "Save and mark as sent today" then sends it. */
export async function savePricesAction(prev: PricesFormState, f: FormData): Promise<PricesFormState> {
  const user = await requireUser();
  const back = (error: string): PricesFormState => ({ n: prev.n + 1, error });
  const ids = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/), versionId: z.string().regex(/^[0-9a-f]{24}$/) }).safeParse({ id: str(f, "id"), versionId: str(f, "versionId") });
  if (!ids.success) return back("This page is out of date. Go back to the inquiry and try again.");
  const cols = { name: strings(f, "optName"), people: strings(f, "optPeople"), perPerson: strings(f, "optPerPerson"), cost: strings(f, "optCost"), costCurrency: strings(f, "optCostCurrency"), rate: strings(f, "optRate") };
  const options: RawOption[] = cols.name.map((name, i) => ({ name, people: cols.people[i] ?? "", perPerson: cols.perPerson[i] ?? "", cost: cols.cost[i] ?? "", costCurrency: cols.costCurrency[i] ?? "", rate: cols.rate[i] ?? "" }));
  const read = readPrices({ currency: str(f, "currency"), markupPct: str(f, "markupPct").replace("%", ""), options });
  if (!read.ok) return back(read.error);
  let note: string;
  try {
    const name = await setQuotePrices(user, ids.data.id, ids.data.versionId, read.data);
    note = `The prices on ${name} are saved.`;
    if (str(f, "then") === "sent") {
      const today = sydneyDay(new Date());
      await markVersionSent(user, ids.data.id, ids.data.versionId, today, today);
      note = `${name} is priced and marked as sent today.`;
    }
  } catch (e) {
    if (e instanceof CrmError) return back(e.message);
    throw e;
  }
  revalidatePath("/inquiries");
  redirect(`/inquiries/${ids.data.id}?note=${encodeURIComponent(note)}#versions`);
}

/** A travelled trip's revenue, supplier cost and commission, and the supplier used. */
export async function saveTripMoneyAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const { inquiries } = await collections();
    const i = await inquiries.findOne({ _id: inquiryId }, { projection: { dateTo: 1 } });
    const today = sydneyDay(new Date());
    const m = await readTripMoney((k) => str(f, k), i?.dateTo ?? today, today);
    const supplierId = str(f, "supplierId");
    await saveTripMoney(user, inquiryId, m, /^[0-9a-f]{24}$/.test(supplierId) ? supplierId : null);
    return "Trip money saved.";
  }, "money");
}

export async function addTripDocumentAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    const kind = z.enum(DOC_KINDS as [string, ...string[]], "Choose what kind of document it is.").parse(str(f, "kind"));
    const doc = await addTripDocument(user, inquiryId, kind as (typeof DOC_KINDS)[number], str(f, "note").trim() || undefined, uploaded(f.get("file")));
    return `${doc.file.name} added.`;
  }, "documents");
}

export async function removeTripDocumentAction(f: FormData) {
  const user = await requireUser("admin");
  return run(f, async (inquiryId) => {
    await removeTripDocument(user, inquiryId, str(f, "docId"));
    return "Document deleted.";
  }, "documents");
}

export async function supplierRefAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (inquiryId) => {
    await setSupplierRef(user, inquiryId, str(f, "supplierRef"));
    return "Supplier's reference saved.";
  }, "documents");
}
