"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { HOME } from "@/lib/auth";
import { collections } from "@/lib/db";
import { allowAll, clientIp } from "@/lib/ratelimit";
import { createSession, deleteSession } from "@/lib/session";
import { checkCode, clearPending, codeRequired, pendingSignin, sendCode } from "@/lib/signin-code";

const LoginInput = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });

// Compared against when the email is unknown, so both paths take the same time.
const DUMMY_HASH = bcrypt.hashSync("no-such-account", 12);

/** First step of a sign-in: email and password. The second step is the emailed code. */
export async function login(formData: FormData): Promise<void> {
  const parsed = LoginInput.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) redirect("/login?error=1");

  const email = parsed.data.email.toLowerCase();
  const ip = await clientIp();
  if (!(await allowAll([["login-email", email, 10, 900], ["login-ip", ip, 40, 900]]))) redirect("/login?error=limit");

  const { users } = await collections();
  const user = await users.findOne({ email, status: "active" });
  const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok) redirect("/login?error=1");

  // Everyone also enters a code sent to their email.
  if (codeRequired()) {
    const sent = await sendCode(user);
    redirect(sent === "failed" ? "/login?error=code-email" : "/login/code");
  }

  await users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  await createSession({ uid: user._id, name: user.name, role: user.role, sv: user.sessionVersion ?? 0 });
  redirect(HOME);
}

/** Second step of a sign-in: the emailed code. */
export async function verifySigninCode(formData: FormData): Promise<void> {
  const pending = await pendingSignin();
  if (!pending) redirect("/login?error=code-expired");
  if (!(await allowAll([["signin-code", pending.userId, 10, 900]]))) redirect("/login/code?error=limit");
  const res = await checkCode(String(formData.get("code") ?? "").slice(0, 20));
  if (!res.ok) redirect(res.why === "wrong" ? "/login/code?error=wrong" : `/login?error=code-${res.why}`);
  const { users } = await collections();
  const user = await users.findOne({ _id: res.userId, status: "active" });
  if (!user) redirect("/login?error=1");
  await users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  await createSession({ uid: user._id, name: user.name, role: user.role, sv: user.sessionVersion ?? 0 });
  redirect(HOME);
}

/** Sends a new code to the person part-way through signing in. */
export async function resendSigninCode(): Promise<void> {
  const pending = await pendingSignin();
  if (!pending) redirect("/login?error=code-expired");
  if (!(await allowAll([["signin-resend", pending.userId, 3, 900]]))) redirect("/login/code?error=limit");
  const { users } = await collections();
  const user = await users.findOne({ _id: pending.userId, status: "active" });
  if (!user) redirect("/login?error=1");
  const sent = await sendCode(user);
  redirect(sent === "failed" ? "/login?error=code-email" : "/login/code?sent=1");
}

/** Gives up on a half-finished sign-in. */
export async function cancelSignin(): Promise<void> {
  await clearPending();
  redirect("/login");
}

export async function logout(): Promise<void> {
  await deleteSession();
  redirect("/login");
}
