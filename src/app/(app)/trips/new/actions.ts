"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CrmError, CustomerInput, contactOf, createCustomer, findByContact } from "@/lib/customers";
import { inquiryCounts } from "@/lib/inquiries";
import { sydneyDay } from "@/lib/inquiry-rules";
import { addTask } from "@/lib/team";
import { readTripMoney } from "@/lib/trip-money";
import { addDirectTrip, DirectTripInput, tripCounts } from "@/lib/trips";

export interface TripFormState {
  n: number;
  error?: string;
  /** Customers who already have this phone or email. */
  dup?: { id: string; name: string; phone?: string; email?: string; all: number }[];
  values?: Record<string, string>;
}

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const FIELDS = ["customerId", "firstName", "lastName", "name", "phone", "email", "destinations", "dateFrom", "dateTo", "tripType", "adults", "children", "source", "referredBy", "supplierId", "supplierRef", "notes", "contactOn", "paidTo", ...["revenue", "cost", "commission"].flatMap((m) => [`${m}Amount`, `${m}Currency`, `${m}Rate`, `${m}RateSource`, `${m}RateDate`])];

/** Adds a trip that was booked or taken outside the inquiry route, for a new customer or one on file. */
export async function saveDirectTripAction(prev: TripFormState, f: FormData): Promise<TripFormState> {
  const user = await requireUser();
  const values = Object.fromEntries(FIELDS.map((k) => [k, str(f, k)]));
  const back = (more: Partial<TripFormState>): TripFormState => ({ n: prev.n + 1, values, ...more });
  const trip = DirectTripInput.safeParse(values);
  if (!trip.success) return back({ error: trip.error.issues[0]?.message ?? "Check the form." });

  let customerId = values.customerId;
  let goTo: string;
  try {
    // The money is checked first, so nothing is saved when an amount or rate is wrong.
    const money = await readTripMoney((k) => values[k] ?? "", trip.data.dateTo, sydneyDay(new Date()));
    if (!/^[0-9a-f]{24}$/.test(customerId)) {
      const who = CustomerInput.safeParse({ firstName: values.firstName, lastName: values.lastName, name: values.name, phone: values.phone, email: values.email });
      if (!who.success) return back({ error: who.error.issues[0]?.message ?? "Check the customer's details." });
      const contact = contactOf(who.data);
      const same = contact.phoneKey || contact.email ? await findByContact(contact) : [];
      const choice = str(f, "dupChoice");
      if (same.length && choice.startsWith("use:") && same.some((c) => c._id === choice.slice(4))) {
        customerId = choice.slice(4);
      } else if (same.length && choice !== "new") {
        const [counts, went] = await Promise.all([inquiryCounts(same.map((c) => c._id)), tripCounts(same.map((c) => c._id))]);
        return back({ dup: same.map((c) => ({ id: c._id, name: c.name, phone: c.phone, email: c.email, all: (counts.get(c._id)?.all ?? 0) + (went.get(c._id) ?? 0) })) });
      } else {
        customerId = await createCustomer(user, who.data);
      }
    }
    const today = sydneyDay(new Date());
    const added = await addDirectTrip(user, customerId, trip.data, money, today);
    if (trip.data.contactOn) {
      await addTask(user, { text: `Get in touch about a new trip (they went to ${trip.data.destinations}).`.slice(0, 500), forId: user.uid, dueOn: trip.data.contactOn, customerId }, today);
    }
    goTo = `/trips/${added._id}?note=${encodeURIComponent(`Trip ${added.tripNo} added. Add its documents below.`)}`;
  } catch (e) {
    if (e instanceof CrmError) return back({ error: e.message });
    if (e instanceof z.ZodError) return back({ error: e.issues[0]?.message ?? "Check the form." });
    throw e;
  }
  revalidatePath("/trips");
  revalidatePath("/customers");
  redirect(goTo);
}
