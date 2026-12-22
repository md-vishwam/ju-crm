import "server-only";
import { randomBytes } from "node:crypto";
import { collections } from "./db";

/**
 * Problem alerts by email, so nobody has to read logs to learn something broke.
 * Sent straight through Resend (not the outbox) so an alert still goes out when the database is the
 * problem. Each kind of alert goes out at most once every few hours, and at most 12 a day in all.
 */
const env = (k: string) => process.env[k]?.trim() || undefined;
const HOURS = 6;
const DAILY_CAP = 12;

// Per server instance, for when the database can't be asked.
const recent = new Map<string, number>();

async function allowed(kind: string, force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && (recent.get(kind) ?? 0) > now - HOURS * 3_600_000) return false;
  recent.set(kind, now);
  try {
    const { rateLimits } = await collections();
    const bump = async (id: string, windowMs: number) => {
      const reset = new Date(now + windowMs);
      const doc = await rateLimits.findOneAndUpdate(
        { _id: id },
        [
          {
            $set: {
              count: { $cond: [{ $lt: [{ $ifNull: ["$resetAt", new Date(0)] }, new Date(now)] }, 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }] },
              resetAt: { $cond: [{ $lt: [{ $ifNull: ["$resetAt", new Date(0)] }, new Date(now)] }, reset, "$resetAt"] },
            },
          },
        ],
        { upsert: true, returnDocument: "after" },
      );
      return doc?.count ?? 1;
    };
    if ((await bump(`alert:${kind}`, HOURS * 3_600_000)) > 1 && !force) return false;
    return (await bump("alert:all", 24 * 3_600_000)) <= DAILY_CAP;
  } catch {
    return true; // The database is down: that is worth hearing about, and the in-memory check still limits it.
  }
}

/** Who gets alerts: Settings › Problem alerts, else ALERT_EMAIL, else every active admin. */
async function recipients(): Promise<string[]> {
  try {
    const { settings, users } = await collections();
    const s = await settings.findOne({ _id: "settings" }, { projection: { alertEmails: 1 } });
    if (s?.alertEmails?.length) return s.alertEmails;
    const fixed = env("ALERT_EMAIL");
    if (fixed) return fixed.split(",").map((x) => x.trim()).filter(Boolean);
    return (await users.find({ role: "admin", status: "active" }, { projection: { email: 1 } }).toArray()).map((u) => u.email);
  } catch {
    const fixed = env("ALERT_EMAIL");
    return fixed ? fixed.split(",").map((x) => x.trim()).filter(Boolean) : [];
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export interface AlertResult {
  status: "sent" | "skipped" | "failed";
  to: string[];
  /** Why it was skipped or failed, for the test button. */
  reason?: string;
}

/**
 * Sends a problem alert. Never throws: alerting must not break the page that hit the problem.
 * `kind` groups repeats (one email per kind every six hours); `force` skips that, not the daily cap.
 */
export async function alert(kind: string, subject: string, lines: string[], opts: { force?: boolean } = {}): Promise<AlertResult> {
  try {
    const where = env("VERCEL_ENV") ?? "local";
    console.error(`[alert] ${kind}: ${subject} | ${lines.join(" | ")}`);
    // Only production emails; elsewhere the console line is enough.
    if (where !== "production" && !env("ALERTS_EVERYWHERE")) return { status: "skipped", to: [], reason: "Alerts are only emailed from the live site." };
    if (!(await allowed(kind, opts.force))) return { status: "skipped", to: [], reason: `Held back: this kind of alert already went out in the last ${HOURS} hours, or today's ${DAILY_CAP} are used up.` };
    const key = env("RESEND_API_KEY");
    const to = await recipients();
    if (!key) return { status: "skipped", to, reason: "Email is not set up on this server (no Resend key)." };
    if (to.length === 0) return { status: "skipped", to, reason: "Nobody to send it to." };
    const text = [...lines, "", `Repeats of this problem are held back for ${HOURS} hours.`, `Sent by ju-crm (${where}).`].join("\n");
    const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5">${lines.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join("")}<p style="color:#667;margin-top:16px">Repeats of this problem are held back for ${HOURS} hours. Sent by ju-crm (${where}).</p></div>`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `ju-crm alerts <${env("EMAIL_FROM") ?? "onboarding@resend.dev"}>`, to, subject: `[ju-crm] ${subject}`, text, html }),
      signal: AbortSignal.timeout(10_000),
    });
    const ok = res.ok;
    const refused = ok ? undefined : String(((await res.json().catch(() => ({}))) as { message?: string }).message ?? `HTTP ${res.status}`).slice(0, 200);
    try {
      const { outbox } = await collections();
      for (const t of to)
        await outbox.insertOne({ _id: randomBytes(12).toString("hex"), kind: `alert_${kind}`, to: t, subject: `[ju-crm] ${subject}`, createdAt: new Date(), status: ok ? "sent" : "failed", ...(ok ? {} : { error: refused }) });
    } catch {
      // Logging the alert is a nice-to-have.
    }
    return ok ? { status: "sent", to } : { status: "failed", to, reason: `Resend refused it: ${refused}` };
  } catch (e) {
    console.error("[alert] could not send", e);
    return { status: "failed", to: [], reason: (e as Error).message.slice(0, 200) };
  }
}
