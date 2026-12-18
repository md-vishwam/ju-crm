/**
 * First-time setup: the settings record and the first people.
 * Safe to run again: existing settings and people are left alone.
 *
 * People come from SEED_STAFF in crm.env.local, e.g.
 *   SEED_STAFF=Pathik <pathik@example.com>, Maulik <maulik@example.com>
 * They are added as admins with no password. Each chooses their own:
 *   - on the live site, open /forgot and ask for a link by email;
 *   - on a computer with no email key, run with --links to print one-time links here.
 */
import { createHash, randomBytes } from "node:crypto";
import "./env";
import { collections, getClient } from "../src/lib/db";
import { parseStaff } from "../src/lib/seed-staff";

const printLinks = process.argv.includes("--links");
const newId = () => randomBytes(12).toString("hex");
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

async function main() {
  const c = await collections();
  const now = new Date();

  const alertEmails = (process.env.ALERT_EMAIL ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  await c.settings.updateOne({ _id: "settings" }, { $setOnInsert: { _id: "settings" as const, alertEmails, updatedAt: now } }, { upsert: true });
  console.log(`settings: ok (problem alerts go to ${(await c.settings.findOne({ _id: "settings" }))?.alertEmails?.join(", ") || "every admin"})`);

  const staff = parseStaff(process.env.SEED_STAFF ?? "");
  if (!staff.length) console.log("people: none added (set SEED_STAFF in crm.env.local, see .env.example)");
  const base = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
  for (const p of staff) {
    const r = await c.users.updateOne(
      { email: p.email },
      { $setOnInsert: { _id: newId(), email: p.email, name: p.name, role: "admin" as const, status: "invited" as const, sessionVersion: 0, createdAt: now } },
      { upsert: true },
    );
    const user = await c.users.findOne({ email: p.email });
    console.log(`person: ${p.name} <${p.email}> ${r.upsertedCount ? "added" : `already there (${user?.status})`}`);
    if (printLinks && user && user.status === "invited") {
      // A one-time link to choose a password, for a computer where no email goes out.
      await c.tokens.deleteMany({ userId: user._id, type: "invite", usedAt: { $exists: false } });
      const token = randomBytes(32).toString("base64url");
      await c.tokens.insertOne({ _id: sha(token), type: "invite", userId: user._id, createdAt: now, expiresAt: new Date(now.getTime() + 7 * 24 * 3600 * 1000) });
      console.log(`  choose a password: ${base}/reset?token=${token}`);
    }
  }
  if (staff.length && !printLinks) console.log("Each person chooses a password from /forgot (emailed link), or run again with --links to print one-time links.");

  await (await getClient()).close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
