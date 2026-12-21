"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CrmError, CustomerInput, contactOf, createCustomer, findByContact } from "@/lib/customers";
import { inquiryCounts } from "@/lib/inquiries";
import { sydneyDay } from "@/lib/inquiry-rules";
import { addPastTrip, PastTripInput } from "@/lib/past-trips";

export interface PastFormState {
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
const FIELDS = ["customerId", "name", "phone", "email", "destinations", "dateFrom", "dateTo", "tripType", "adults", "children", "source", "referredBy", "paidAud", "supplierId", "notes", "contactOn"];

/** Adds a past customer (or picks one on file) and their trip. */
export async function savePastTripAction(prev: PastFormState, f: FormData): Promise<PastFormState> {
  const user = await requireUser();
  const values = Object.fromEntries(FIELDS.map((k) => [k, str(f, k)]));
  const back = (more: Partial<PastFormState>): PastFormState => ({ n: prev.n + 1, values, ...more });
  const trip = PastTripInput.safeParse(values);
  if (!trip.success) return back({ error: trip.error.issues[0]?.message ?? "Check the form." });

  let customerId = values.customerId;
  let goTo: string;
  try {
    if (!/^[0-9a-f]{24}$/.test(customerId)) {
      const who = CustomerInput.safeParse({ name: values.name, phone: values.phone, email: values.email });
      if (!who.success) return back({ error: who.error.issues[0]?.message ?? "Check the customer's details." });
      const contact = contactOf(who.data);
      const same = contact.phoneKey || contact.email ? await findByContact(contact) : [];
      const choice = str(f, "dupChoice");
      if (same.length && choice.startsWith("use:") && same.some((c) => c._id === choice.slice(4))) {
        customerId = choice.slice(4);
      } else if (same.length && choice !== "new") {
        const counts = await inquiryCounts(same.map((c) => c._id));
        return back({ dup: same.map((c) => ({ id: c._id, name: c.name, phone: c.phone, email: c.email, all: counts.get(c._id)?.all ?? 0 })) });
      } else {
        customerId = await createCustomer(user, who.data);
      }
    }
    await addPastTrip(user, customerId, trip.data, sydneyDay(new Date()));
    goTo = `/customers/${customerId}?note=${encodeURIComponent("Past trip added.")}`;
  } catch (e) {
    if (e instanceof CrmError) return back({ error: e.message });
    if (e instanceof z.ZodError) return back({ error: e.issues[0]?.message ?? "Check the form." });
    throw e;
  }
  revalidatePath("/customers");
  redirect(goTo);
}
