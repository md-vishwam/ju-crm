"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { AccountError, changePassword, passwordSchema, requestPasswordReset, setPasswordWithToken } from "@/lib/accounts";
import { requireUser } from "@/lib/auth";
import { allowAll, clientIp } from "@/lib/ratelimit";
import { createSession } from "@/lib/session";

export interface FormState {
  error?: string;
  ok?: boolean;
}

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form.";

export async function forgotAction(f: FormData): Promise<void> {
  const email = z.email().max(200).safeParse(str(f, "email").trim());
  if (email.success) {
    const ip = await clientIp();
    // Over the limit: say the same thing and send nothing.
    if (await allowAll([["forgot-email", email.data, 3, 3600], ["forgot-ip", ip, 10, 3600]])) await requestPasswordReset(email.data);
  }
  redirect("/forgot?sent=1");
}

export async function resetAction(_: FormState, f: FormData): Promise<FormState> {
  const token = str(f, "token");
  if (str(f, "password") !== str(f, "confirm")) return { error: "The two passwords don't match." };
  const pw = passwordSchema.safeParse(str(f, "password"));
  if (!pw.success) return { error: firstIssue(pw.error) };
  try {
    await setPasswordWithToken(token, pw.data);
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
  redirect("/login?reset=1");
}

export async function changePasswordAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!(await allowAll([["change-password", user.uid, 10, 3600]]))) return { error: "Too many attempts. Try again in an hour." };
  if (str(f, "password") !== str(f, "confirm")) return { error: "The two new passwords don't match." };
  const pw = passwordSchema.safeParse(str(f, "password"));
  if (!pw.success) return { error: firstIssue(pw.error) };
  try {
    const sv = await changePassword(user.uid, str(f, "current"), pw.data);
    // Keep this device signed in; every other session ends.
    await createSession({ uid: user.uid, name: user.name, role: user.role, sv });
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
  return { ok: true };
}
