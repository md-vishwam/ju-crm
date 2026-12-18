import "server-only";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { MongoServerError } from "mongodb";
import { z } from "zod";
import { collections } from "./db";
import { appUrl, sendEmail } from "./email";
import { inviteEmail, resetEmail } from "./email-templates";
import type { TokenDoc, UserDoc } from "./types";

/**
 * Staff accounts. Nobody can sign up: an admin adds each person, who then chooses a password
 * from an emailed link.
 */

/** A rule the person broke; shown to them as a message. */
export class AccountError extends Error {}

export const passwordSchema = z.string().min(10, "Use at least 10 characters for the password.").max(200);

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const newId = () => randomBytes(12).toString("hex");
const TTL_SECONDS: Record<TokenDoc["type"], number> = { reset: 60 * 60, invite: 7 * 24 * 3600, signin: 10 * 60 };

export const hashPassword = (p: string) => bcrypt.hash(p, 12);
const isDuplicate = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

// ---------------------------------------------------------------- single-use links

async function issueToken(type: TokenDoc["type"], userId: string): Promise<string> {
  const { tokens } = await collections();
  // One live link per purpose: a new email makes the older link stop working.
  await tokens.deleteMany({ userId, type, usedAt: { $exists: false } });
  const token = randomBytes(32).toString("base64url");
  await tokens.insertOne({ _id: sha(token), type, userId, createdAt: new Date(), expiresAt: new Date(Date.now() + TTL_SECONDS[type] * 1000) });
  return token;
}

const tokenShape = /^[A-Za-z0-9_-]{40,50}$/;

/** Look a link up without using it, to show the right page. */
export async function peekToken(token: string, types: TokenDoc["type"][]) {
  if (!tokenShape.test(token)) return null;
  const { tokens, users } = await collections();
  const t = await tokens.findOne({ _id: sha(token), type: { $in: types }, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } });
  if (!t) return null;
  const user = await users.findOne({ _id: t.userId }, { projection: { email: 1, name: 1, status: 1 } });
  return user && user.status !== "disabled" ? { type: t.type, user } : null;
}

/** Marks the link used and returns it, only the first time. */
async function spendToken(token: string, types: TokenDoc["type"][]) {
  if (!tokenShape.test(token)) return null;
  const { tokens } = await collections();
  return tokens.findOneAndUpdate(
    { _id: sha(token), type: { $in: types }, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
  );
}

// ---------------------------------------------------------------- passwords

/** Always looks the same to the caller, whether or not the account exists. */
export async function requestPasswordReset(email: string): Promise<void> {
  const { users } = await collections();
  const user = await users.findOne({ email: email.toLowerCase(), status: { $in: ["active", "invited"] } });
  if (!user) return;
  const token = await issueToken("reset", user._id);
  await sendEmail({ kind: "reset", to: user.email, ...resetEmail(user.name, `${await appUrl()}/reset?token=${token}`) });
}

/** For a reset or an invitation link. Signs the account out everywhere. */
export async function setPasswordWithToken(token: string, password: string): Promise<void> {
  const t = await spendToken(token, ["reset", "invite"]);
  if (!t) throw new AccountError("This link has expired or was already used. Ask for a new one.");
  const { users, tokens } = await collections();
  const user = await users.findOne({ _id: t.userId });
  if (!user || user.status === "disabled") throw new AccountError("This account is closed.");
  await users.updateOne(
    { _id: user._id },
    {
      $set: { passwordHash: await hashPassword(password), passwordChangedAt: new Date(), status: "active" },
      $inc: { sessionVersion: 1 },
    },
  );
  await tokens.deleteMany({ userId: user._id, type: { $in: ["reset", "invite"] }, usedAt: { $exists: false } });
}

/** Returns the new session version, so the caller can keep this session and end the others. */
export async function changePassword(uid: string, current: string, next: string): Promise<number> {
  const { users } = await collections();
  const user = await users.findOne({ _id: uid, status: "active" });
  if (!user?.passwordHash || !(await bcrypt.compare(current, user.passwordHash))) throw new AccountError("Your current password is not right.");
  if (current === next) throw new AccountError("Choose a password you have not used here before.");
  const updated = await users.findOneAndUpdate(
    { _id: uid },
    { $set: { passwordHash: await hashPassword(next), passwordChangedAt: new Date() }, $inc: { sessionVersion: 1 } },
    { returnDocument: "after", projection: { sessionVersion: 1 } },
  );
  return updated?.sessionVersion ?? 1;
}

// ---------------------------------------------------------------- people

export async function listPeople() {
  const { users } = await collections();
  return users.find({}, { projection: { passwordHash: 0 } }).sort({ createdAt: 1 }).toArray();
}

export const InviteInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(200),
  role: z.enum(["staff", "admin"]),
});

/** An admin adds a person; they choose their own password from the emailed link. */
export async function inviteUser(input: z.infer<typeof InviteInput>): Promise<void> {
  const email = input.email.toLowerCase();
  const { users } = await collections();
  const userId = newId();
  try {
    await users.insertOne({ _id: userId, email, name: input.name, role: input.role, status: "invited", sessionVersion: 0, createdAt: new Date() });
  } catch (e) {
    if (isDuplicate(e)) throw new AccountError("That email already has an account.");
    throw e;
  }
  const token = await issueToken("invite", userId);
  await sendEmail({ kind: "invite", to: email, ...inviteEmail(input.name, `${await appUrl()}/reset?token=${token}`) });
}

export async function setUserStatus(adminUid: string, userId: string, status: "active" | "disabled"): Promise<void> {
  if (adminUid === userId) throw new AccountError("You can't change your own access.");
  const { users } = await collections();
  const user = await users.findOne({ _id: userId });
  if (!user) throw new AccountError("Person not found.");
  if (status === "active" && !user.passwordHash) throw new AccountError("This person has not chosen a password yet. Send the invitation again instead.");
  await users.updateOne({ _id: userId }, { $set: { status }, ...(status === "disabled" ? { $inc: { sessionVersion: 1 } } : {}) });
}

export async function setUserRole(adminUid: string, userId: string, role: UserDoc["role"]): Promise<void> {
  if (adminUid === userId) throw new AccountError("You can't change your own role.");
  const { users } = await collections();
  // A role change signs the person out, so the new role applies from their next sign-in.
  const r = await users.updateOne({ _id: userId }, { $set: { role }, $inc: { sessionVersion: 1 } });
  if (!r.matchedCount) throw new AccountError("Person not found.");
}

/** Sends a fresh invitation link to someone who has not chosen a password yet. */
export async function resendInvite(userId: string): Promise<void> {
  const { users } = await collections();
  const user = await users.findOne({ _id: userId, status: "invited" });
  if (!user) throw new AccountError("Only invited people who have not signed in yet can get a new invitation.");
  const token = await issueToken("invite", user._id);
  await sendEmail({ kind: "invite", to: user.email, ...inviteEmail(user.name, `${await appUrl()}/reset?token=${token}`) });
}

export async function recentEmails(limit = 100) {
  const { outbox } = await collections();
  return outbox.find().sort({ createdAt: -1 }).limit(limit).toArray();
}
