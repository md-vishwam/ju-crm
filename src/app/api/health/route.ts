import { connection } from "next/server";
import { allOrNothing, collections, dbName, getClient } from "@/lib/db";
import { storageKind } from "@/lib/files";
import { r2Misconfigured } from "@/lib/r2";

/** What the database user can reach: "limited to jucrm" when every role is read or readWrite on this database. */
async function databaseAccess(): Promise<string> {
  try {
    const status = await (await getClient()).db("admin").command({ connectionStatus: 1 });
    const roles: { role: string; db: string }[] = status?.authInfo?.authenticatedUserRoles ?? [];
    if (!roles.length) return "unknown";
    return roles.every((r) => r.db === dbName() && ["read", "readWrite"].includes(r.role)) ? `limited to ${dbName()}` : "wider than needed";
  } catch {
    return "unknown";
  }
}

/** Whether this database user can save several things as one (used when a trip is started, added, cancelled or undone). Reads only: nothing is changed. */
async function savesTogether(): Promise<string> {
  try {
    const { settings } = await collections();
    await allOrNothing((session) => settings.findOne({ _id: "settings" }, { projection: { _id: 1 }, session }));
    return "working";
  } catch (e) {
    return `not working (${e instanceof Error ? e.name : "unknown"})`;
  }
}

const set = (k: string) => (process.env[k]?.trim().length ?? 0) > 0;

/**
 * Deployment check. Says whether each part is in place, never a value that is secret:
 * the database, its user's reach, email, the nightly job's secret, where files go, and the address.
 */
export async function GET() {
  await connection();
  try {
    const { users, settings } = await collections();
    const [hasUsers, hasSettings] = await Promise.all([users.countDocuments({}, { limit: 1 }), settings.countDocuments({ _id: "settings" }, { limit: 1 })]);
    return Response.json({
      database: "reachable",
      databaseNameLooksRight: dbName() === "jucrm",
      setUp: hasUsers > 0 && hasSettings > 0,
      databaseAccess: await databaseAccess(),
      savesTogether: await savesTogether(),
      sessionSecretSet: (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32,
      email: set("RESEND_API_KEY") && set("EMAIL_FROM") ? "set up" : "off",
      emailFrom: process.env.EMAIL_FROM?.trim() || null,
      nightlyJobSecretSet: (process.env.CRON_SECRET?.trim().length ?? 0) >= 16,
      appUrl: process.env.APP_URL?.trim() || null,
      // "r2" once the bucket settings are in place; "off" means uploads and backups are not running here.
      fileStorage: r2Misconfigured() ? "the bucket address is not right" : storageKind(),
    });
  } catch (e) {
    return Response.json({ database: "unreachable", reason: e instanceof Error ? e.name : "unknown" }, { status: 503 });
  }
}
