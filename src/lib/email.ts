import "server-only";
import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { alert } from "./alerts";
import { collections } from "./db";
import type { OutboxDoc } from "./types";

/**
 * Email through Resend (https://resend.com) when RESEND_API_KEY is set.
 *
 * Every email leaves a short record in the outbox, for audit: who it went to, what kind, when, and
 * whether it went out (with the error if not). With a key (the live site) the record never holds
 * the message, its links or a sign-in code: Resend has the message itself. Without a key (a
 * computer used for testing) nothing is sent and the whole email is kept, so tests can follow it.
 * Records are deleted after 90 days (an index on the outbox, see scripts/indexes.ts).
 */
export interface Email {
  kind: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Shown as the sender's name. The address is always EMAIL_FROM. */
  fromName?: string;
  replyTo?: string;
}

const env = (k: string) => process.env[k]?.trim() || undefined;
export const emailEnabled = () => !!env("RESEND_API_KEY");

/** Display names can't carry quotes or angle brackets in a From header. */
const cleanName = (s: string) => s.replace(/["<>\r\n]/g, "").slice(0, 80).trim();

/** A subject fit to keep: a sign-in code in it is hidden. */
export const keptSubject = (subject: string) => subject.replace(/\b\d{6}\b/g, "······");

export async function sendEmail(e: Email): Promise<OutboxDoc["status"]> {
  const { outbox } = await collections();
  const key = env("RESEND_API_KEY");
  const base = { _id: randomBytes(12).toString("hex"), kind: e.kind, to: e.to, subject: key ? keptSubject(e.subject) : e.subject, createdAt: new Date() };
  if (!key) {
    await outbox.insertOne({ ...base, status: "not_sent", html: e.html, text: e.text });
    return "not_sent";
  }
  const from = `${cleanName(e.fromName ?? env("EMAIL_FROM_NAME") ?? "Journeys Unlimited")} <${env("EMAIL_FROM") ?? "onboarding@resend.dev"}>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [e.to], subject: e.subject, html: e.html, text: e.text, ...(e.replyTo ? { reply_to: e.replyTo } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      await outbox.insertOne({ ...base, status: "failed", error: String(json.message ?? res.status).slice(0, 300) });
      await alert("email", "An email did not go out", [`Resend refused a ${e.kind} email (HTTP ${res.status}): ${String(json.message ?? "").slice(0, 200)}`, "Check the email key in Vercel and the sending log in Resend. A customer's link can still be copied from the inquiry and sent by hand."]);
      return "failed";
    }
    await outbox.insertOne({ ...base, status: "sent", providerId: json.id });
    return "sent";
  } catch (err) {
    await outbox.insertOne({ ...base, status: "failed", error: (err as Error).message.slice(0, 300) });
    await alert("email", "An email did not go out", [`Sending a ${e.kind} email failed: ${(err as Error).message.slice(0, 200)}`, "Check the email key in Vercel and the sending log in Resend. A customer's link can still be copied from the inquiry and sent by hand."]);
    return "failed";
  }
}

/** Where links in emails point: APP_URL if set, otherwise the host this request came in on. */
export async function appUrl(): Promise<string> {
  const fixed = env("APP_URL");
  if (fixed) return fixed.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

