"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { addTraveller, contactOf, CrmError, CustomerInput, findByContact, removeTraveller, TravellerInput, updateCustomer, updateTraveller } from "@/lib/customers";
import { sydneyDay } from "@/lib/inquiry-rules";
import { addTask, completeTask, handOverCustomer, HandoverInput, TaskInput } from "@/lib/team";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const hexId = (f: FormData, k: string, len: number) => z.string().regex(new RegExp(`^[0-9a-f]{${len}}$`)).parse(str(f, k));

/** Runs a change on one customer, then comes back to their page with a note or the problem. */
async function run(f: FormData, fn: (customerId: string) => Promise<string>): Promise<never> {
  const customerId = hexId(f, "id", 24);
  let note: string;
  try {
    note = await fn(customerId);
  } catch (e) {
    if (e instanceof CrmError) redirect(`/customers/${customerId}?error=${encodeURIComponent(e.message)}`);
    if (e instanceof z.ZodError) redirect(`/customers/${customerId}?error=${encodeURIComponent(e.issues[0]?.message ?? "Check the form.")}`);
    throw e;
  }
  revalidatePath("/customers");
  redirect(`/customers/${customerId}?note=${encodeURIComponent(note)}`);
}

export async function saveCustomerAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (customerId) => {
    const input = CustomerInput.parse({ firstName: str(f, "firstName"), lastName: str(f, "lastName"), name: str(f, "name"), phone: str(f, "phone"), email: str(f, "email"), suburb: str(f, "suburb"), notes: str(f, "notes") });
    const contact = contactOf(input);
    if (!contact.phoneKey && !contact.email) throw new CrmError("Keep a phone number or an email, so there is a way to reply.");
    await updateCustomer(user, customerId, input);
    const same = await findByContact(contact, customerId);
    return same.length ? `Saved. The same phone or email is also on ${same.map((c) => c.name).join(" and ")}.` : "Saved.";
  });
}

export async function addTravellerAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (customerId) => {
    const input = TravellerInput.parse({ firstName: str(f, "firstName"), lastName: str(f, "lastName"), relation: str(f, "relation"), age: str(f, "age") });
    await addTraveller(user, customerId, input, sydneyDay(new Date()));
    return `${input.name} added.`;
  });
}

export async function saveTravellerAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (customerId) => {
    const travellerId = hexId(f, "travellerId", 12);
    if (str(f, "remove") === "1") {
      await removeTraveller(user, customerId, travellerId);
      return "Traveller removed.";
    }
    const input = TravellerInput.parse({ firstName: str(f, "firstName"), lastName: str(f, "lastName"), relation: str(f, "relation"), age: str(f, "age") });
    await updateTraveller(user, customerId, travellerId, input, sydneyDay(new Date()));
    return `${input.name} saved.`;
  });
}

// ---------------------------------------------------------------- team

/** Gives every open inquiry of this customer to one person. */
export async function handOverCustomerAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (customerId) => {
    const { name, inquiries, trips } = await handOverCustomer(user, customerId, HandoverInput.parse({ to: str(f, "to"), note: str(f, "note") }));
    const parts = [inquiries ? (inquiries === 1 ? "open inquiry" : `${inquiries} open inquiries`) : "", trips ? (trips === 1 ? "unfinished trip" : `${trips} unfinished trips`) : ""].filter(Boolean);
    const what = `Their ${parts.join(" and ")} ${inquiries + trips === 1 ? "is" : "are"}`;
    return name === user.name ? `${what} yours now.` : `${what} with ${name} now.`;
  });
}

export async function addCustomerTaskAction(f: FormData) {
  const user = await requireUser();
  return run(f, async (customerId) => {
    const input = TaskInput.parse({ text: str(f, "text"), forId: str(f, "forId"), dueOn: str(f, "dueOn"), customerId });
    const name = await addTask(user, input, sydneyDay(new Date()));
    return name === user.name ? "Task added for you." : `Task added for ${name}.`;
  });
}

export async function customerTaskDoneAction(f: FormData) {
  const user = await requireUser();
  return run(f, async () => {
    const t = await completeTask(user, hexId(f, "taskId", 24));
    return `Done: ${t.text}`;
  });
}
