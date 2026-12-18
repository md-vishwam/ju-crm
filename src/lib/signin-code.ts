import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { collections } from "./db";
import { sendEmail } from "./email";
import { signinCodeEmail } from "./email-templates";
import type { UserDoc } from "./types";

/**
 * The second step of every sign-in: after the password, a 6-digit code goes to the person's email.
 * There is no "trust this browser": the code is asked for at every sign-in (a session lasts 7 days).
 * SIGNIN_CODE=off switches the step off, for when email is down and staff must get in.
 */
const PENDING = "jucrm_pending";
const CODE_MINUTES = 10;
const MAX_TRIES = 5;

export const codeRequired = () => process.env.SIGNIN_CODE?.trim() !== "off";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const cookieBase = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };

/** Emails a fresh code (any earlier one stops working) and remembers who is signing in. */
export async function sendCode(user: Pick<UserDoc, "_id" | "email" | "name">): Promise<"sent" | "not_sent" | "failed"> {
  const { tokens } = await collections();
  const pending = randomBytes(24).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  await tokens.deleteMany({ userId: user._id, type: "signin" });
  await tokens.insertOne({
    _id: sha(pending),
    type: "signin",
    userId: user._id,
    codeHash: sha(`${pending}:${code}`),
    attempts: 0,
    createdAt: now,
    expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000),
  });
  (await cookies()).set(PENDING, pending, { ...cookieBase, maxAge: CODE_MINUTES * 60 });
  const status = await sendEmail({ kind: "signin_code", to: user.email, ...signinCodeEmail(user.name, code) });
  // Without an email key (a run on a developer's computer) the code is only in the server log.
  if (status === "not_sent" && process.env.NODE_ENV !== "production") console.info(`[signin] code for ${user.email}: ${code}`);
  return status;
}

/** The person part-way through signing in on this browser, if any. */
export async function pendingSignin(): Promise<{ userId: string } | null> {
  const pending = (await cookies()).get(PENDING)?.value;
  if (!pending) return null;
  const { tokens } = await collections();
  const t = await tokens.findOne({ _id: sha(pending), type: "signin", usedAt: { $exists: false }, expiresAt: { $gt: new Date() } });
  return t ? { userId: t.userId } : null;
}

export type CodeCheck = { ok: true; userId: string } | { ok: false; why: "expired" | "wrong" | "locked" };

/** Checks a typed code. Five wrong tries end that code. */
export async function checkCode(typed: string): Promise<CodeCheck> {
  const jar = await cookies();
  const pending = jar.get(PENDING)?.value;
  if (!pending) return { ok: false, why: "expired" };
  const { tokens } = await collections();
  const t = await tokens.findOneAndUpdate(
    { _id: sha(pending), type: "signin", usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (!t) return { ok: false, why: "expired" };
  if ((t.attempts ?? 0) > MAX_TRIES) return { ok: false, why: "locked" };
  const want = Buffer.from(t.codeHash ?? "");
  const got = Buffer.from(sha(`${pending}:${typed.replace(/\D/g, "")}`));
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, why: (t.attempts ?? 0) >= MAX_TRIES ? "locked" : "wrong" };
  await tokens.updateOne({ _id: t._id }, { $set: { usedAt: new Date() } });
  jar.delete(PENDING);
  return { ok: true, userId: t.userId };
}

/** Forgets a half-finished sign-in on this browser. */
export async function clearPending() {
  (await cookies()).delete(PENDING);
}
