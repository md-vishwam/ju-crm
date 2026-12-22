"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AccountError, InviteInput, inviteUser, resendInvite, setUserRole, setUserStatus } from "@/lib/accounts";
import { requireUser } from "@/lib/auth";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : undefined;
};
const id = (f: FormData) => z.string().min(3).max(40).parse(str(f, "id"));

/** Run an admin change, then come back to the page with a note or the problem. */
async function run(fn: () => Promise<string>, back = "/admin/people"): Promise<never> {
  let note: string;
  try {
    note = await fn();
  } catch (e) {
    if (e instanceof AccountError) redirect(`${back}?error=${encodeURIComponent(e.message)}`);
    if (e instanceof z.ZodError) redirect(`${back}?error=${encodeURIComponent("Check the form: a name and a real email address are needed.")}`);
    throw e;
  }
  revalidatePath("/admin/people");
  redirect(`/admin/people?note=${encodeURIComponent(note)}`);
}

export async function inviteAction(f: FormData) {
  await requireUser("admin");
  return run(async () => {
    const input = InviteInput.parse({ name: str(f, "name"), email: str(f, "email"), role: str(f, "role") });
    await inviteUser(input);
    return `Invitation sent to ${input.email.toLowerCase()}. The link works for 7 days.`;
  }, "/admin/people/new");
}

export async function resendInviteAction(f: FormData) {
  await requireUser("admin");
  return run(async () => {
    await resendInvite(id(f));
    return "A new invitation is on its way. The earlier link no longer works.";
  });
}

export async function setStatusAction(f: FormData) {
  const admin = await requireUser("admin");
  return run(async () => {
    const status = z.enum(["active", "disabled"]).parse(str(f, "status"));
    await setUserStatus(admin.uid, id(f), status);
    return status === "disabled" ? "Access removed. They are signed out everywhere." : "Access given back.";
  });
}

export async function setRoleAction(f: FormData) {
  const admin = await requireUser("admin");
  return run(async () => {
    const role = z.enum(["staff", "admin"]).parse(str(f, "role"));
    await setUserRole(admin.uid, id(f), role);
    return `Role changed to ${role === "admin" ? "Admin" : "Staff"}. They need to sign in again.`;
  });
}
