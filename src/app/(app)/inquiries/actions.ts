"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CrmError, CustomerInput, contactOf, createCustomer, findByContact } from "@/lib/customers";
import { createInquiry, FollowUpInput, InquiryInput, inquiryCounts, recordPackagesSent, setFollowUp, setStage, updateInquiry } from "@/lib/inquiries";
import { sydneyDay } from "@/lib/inquiry-rules";
import { readPrices, type RawOption } from "@/lib/quote-rules";
import { addSupplierFile, addSupplierRequest, addVersion, answerSupplierRequest, cancelSupplierRequest, canSendBy, CustomerAnswerInput, discardVersion, emailVersion, EmailVersionInput, markVersionSent, recordCustomerAnswer, RequestInput, setQuotePrices, SupplierAnswerInput, SupplierFileInput, VersionInput } from "@/lib/rounds";
import { ADD_KINDS, isSupplierKind, SEND_VIA, supplierFileName, versionName } from "@/lib/round-rules";
import { addNote, addTask, completeTask, handOver, HandoverInput, markNoteSeen, TaskInput } from "@/lib/team";
import { startTrip, StartTripInput } from "@/lib/trips";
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
    const stage = z.enum(["new", "in_discussion", "packages_sent", "with_supplier", "with_customer", "itinerary_agreed", "quote_requested", "quote_sent", "quote_accepted"]).parse(str(f, "stage"));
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
      const input = SupplierAnswerInput.parse({ backOn: str(f, "backOn"), note: str(f, "note"), ref: str(f, "ref") });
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

export interface AddFileState {
  /** Goes up with every answer, so the form shows what was typed again. */
  n: number;
  error?: string;
  /** What was typed, given back when the form is refused. A chosen file can't be given back: the browser forgets it. */
  values?: Record<string, string>;
}

const ADD_FIELDS = ["kind", "supplierId", "backOn", "ref", "fromRequestId", "title", "note", "send", "via", "message"] as const;

/**
 * The one form that adds an itinerary or a quote to an inquiry: a file a supplier sent (kept under
 * Suppliers, never shown to the customer) or ours for the customer (a version). One file each time.
 * Ours can be sent straight away: by email from here, or marked as sent with its link ready for
 * WhatsApp or to copy. A quote goes on to its prices first. When the form is refused, nothing is
 * saved and what was typed is given back.
 */
export async function addFileAction(prev: AddFileState, f: FormData): Promise<AddFileState> {
  const user = await requireUser();
  const values = Object.fromEntries(ADD_FIELDS.map((k) => [k, str(f, k)]));
  const back = (error: string): AddFileState => ({ n: prev.n + 1, error, values });
  const parsedId = z.string().regex(/^[0-9a-f]{24}$/).safeParse(str(f, "id"));
  if (!parsedId.success) return back("This page is out of date. Reload it and try again.");
  const inquiryId = parsedId.data;
  const kind = z.enum(ADD_KINDS).safeParse(values.kind);
  if (!kind.success) return back("Say what it is: a supplier's itinerary or quote, or ours.");
  const today = sydneyDay(new Date());
  const file = uploaded(f.get("file"));
  const page = `/inquiries/${inquiryId}`;
  let goTo: string;
  try {
    if (isSupplierKind(kind.data)) {
      const input = SupplierFileInput.parse({ supplierId: values.supplierId, kind: kind.data === "supplier_quote" ? "quote" : "itinerary", backOn: values.backOn, title: values.title, ref: values.ref, note: values.note });
      const saved = await addSupplierFile(user, inquiryId, input, file, today);
      // Back on the page, the form is open again on our own file, made from this one.
      const note = `${supplierFileName({ supplierName: saved.supplierName, purpose: saved.purpose, ref: input.ref })} is saved under Suppliers. To add your own version of it, the form below is ready.`;
      goTo = `${page}?note=${encodeURIComponent(note)}&made=${saved.requestId}#versions`;
    } else {
      const input = VersionInput.parse({ kind: kind.data, title: values.title, note: values.note, fromRequestId: values.fromRequestId });
      // A quote is not finished until it has prices, so it is sent from its prices page or from the inquiry afterwards.
      const sending = input.kind === "itinerary" && values.send === "yes";
      const via = sending ? z.enum(SEND_VIA, "Say how you will send it: by email, on WhatsApp, or by copying the link.").parse(values.via) : undefined;
      // Whether it can go that way is checked first, so nothing is saved when it can't.
      const to = via ? await canSendBy(inquiryId, via) : {};
      const message = via === "email" ? EmailVersionInput.shape.message.parse(values.message) : undefined;
      const version = await addVersion(user, inquiryId, input, file);
      const name = versionName(version);
      let note = `${name} is saved, not sent yet.`;
      let problem = "";
      if (version.kind === "quote") {
        goTo = `${page}/versions/${version._id}/prices?note=${encodeURIComponent(`${name} is saved. Now set its prices.`)}`;
      } else {
        // From here the version is saved: a problem with sending is told on the page, not by refusing the form.
        try {
          if (via === "email" && to.email) {
            await emailVersion(user, inquiryId, version._id, { to: to.email, message }, today);
            note = `${name} is saved and emailed to ${to.email}.`;
          } else if (via) {
            await markVersionSent(user, inquiryId, version._id, today, today, via);
            note = via === "whatsapp" ? `${name} is saved and marked as sent today. Press "Send on WhatsApp" under it: the message is ready.` : `${name} is saved and marked as sent today. Copy its link below and send it to the customer.`;
          }
        } catch (e) {
          if (!(e instanceof CrmError)) throw e;
          problem = `${name} is saved, but it has not been sent. ${e.message}`;
        }
        goTo = `${page}?${problem ? `error=${encodeURIComponent(problem)}` : `note=${encodeURIComponent(note)}`}${via && !problem ? `&sent=${version._id}#send` : "#versions"}`;
      }
    }
  } catch (e) {
    if (e instanceof CrmError) return back(e.message);
    if (e instanceof z.ZodError) return back(firstIssue(e));
    throw e;
  }
  revalidatePath("/inquiries");
  redirect(goTo);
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

/**
 * Won: the inquiry closes and becomes a trip, and the page that opens is the trip's. Until invoices
 * are built this button is how a trip starts; raising the invoice will do it then.
 */
export async function startTripAction(f: FormData) {
  const user = await requireUser();
  let tripPage = "";
  return run(
    f,
    async (inquiryId) => {
      const input = StartTripInput.parse({ dateFrom: str(f, "dateFrom"), dateTo: str(f, "dateTo"), supplierId: str(f, "supplierId"), supplierRef: str(f, "supplierRef") });
      const trip = await startTrip(user, inquiryId, input);
      revalidatePath("/trips");
      tripPage = `/trips/${trip._id}`;
      return `Won. Trip ${trip.tripNo} has started: its money, documents and bookings are kept here from now on.`;
    },
    "won",
    () => tripPage,
  );
}
