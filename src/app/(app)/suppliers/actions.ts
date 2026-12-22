"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CrmError } from "@/lib/customers";
import { createSupplier, SupplierInput, updateSupplier } from "@/lib/suppliers";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const read = (f: FormData) =>
  SupplierInput.parse({
    name: str(f, "name"),
    country: str(f, "country"),
    covers: str(f, "covers"),
    contactName: str(f, "contactName"),
    phone: str(f, "phone"),
    email: str(f, "email"),
    currency: str(f, "currency"),
    notes: str(f, "notes"),
  });

/** Runs a change, then goes to `ok` with a note, or back to `back` with the problem. */
async function run(back: string, fn: () => Promise<{ to: string; note: string }>): Promise<never> {
  let done: { to: string; note: string };
  try {
    done = await fn();
  } catch (e) {
    if (e instanceof CrmError) redirect(`${back}?error=${encodeURIComponent(e.message)}`);
    if (e instanceof z.ZodError) redirect(`${back}?error=${encodeURIComponent(e.issues[0]?.message ?? "Check the form.")}`);
    throw e;
  }
  revalidatePath("/suppliers");
  redirect(`${done.to}?note=${encodeURIComponent(done.note)}`);
}

export async function addSupplierAction(f: FormData) {
  const user = await requireUser();
  return run("/suppliers/new", async () => {
    const input = read(f);
    const id = await createSupplier(user, input);
    return { to: `/suppliers/${id}`, note: `${input.name} added.` };
  });
}

export async function saveSupplierAction(f: FormData) {
  const user = await requireUser();
  const id = z.string().regex(/^[0-9a-f]{24}$/).parse(str(f, "id"));
  return run(`/suppliers/${id}`, async () => {
    await updateSupplier(user, id, read(f), str(f, "active") !== "no");
    return { to: `/suppliers/${id}`, note: "Saved." };
  });
}
