import "server-only";
import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { alert } from "./alerts";
import { collections } from "./db";
import type { OutboxDoc } from "./types";

/**
 * Email through Resend (https://resend.com) when RESEND_API_KEY is set. Without a key nothing is
 * sent: the email is kept in the outbox (the outbox, in the database) so flows can be tested on a computer
 * without a key. Every email is logged in the outbox; bodies are kept only for ones that did not go out.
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

export async function sendEmail(e: Email): Promise<OutboxDoc["status"]> {
  const { outbox } = await collections();
  const base = { _id: randomBytes(12).toString("hex"), kind: e.kind, to: e.to, subject: e.subject, createdAt: new Date() };
  const key = env("RESEND_API_KEY");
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
      // Keep the body, so admin can still pass on a link that did not go out.
      await outbox.insertOne({ ...base, status: "failed", error: String(json.message ?? res.status).slice(0, 300), html: e.html, text: e.text });
      await alert("email", "An email did not go out", [`Resend refused a ${e.kind} email (HTTP ${res.status}): ${String(json.message ?? "").slice(0, 200)}`, "Check the email key in Vercel and the sending log in Resend. A customer's link can still be copied from the inquiry and sent by hand."]);
      return "failed";
    }
    await outbox.insertOne({ ...base, status: "sent", providerId: json.id });
    return "sent";
  } catch (err) {
    await outbox.insertOne({ ...base, status: "failed", error: (err as Error).message.slice(0, 300), html: e.html, text: e.text });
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

