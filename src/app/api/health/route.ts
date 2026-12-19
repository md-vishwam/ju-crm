import { connection } from "next/server";
import { collections, dbName } from "@/lib/db";
import { storageKind } from "@/lib/files";
import { r2Misconfigured } from "@/lib/r2";

/** Deployment check. Says whether the database is reachable and set up and where files go, nothing more. */
export async function GET() {
  await connection();
  try {
    const { users, settings } = await collections();
    const [hasUsers, hasSettings] = await Promise.all([users.countDocuments({}, { limit: 1 }), settings.countDocuments({ _id: "settings" }, { limit: 1 })]);
    return Response.json({
      database: "reachable",
      databaseNameLooksRight: dbName() === "jucrm",
      setUp: hasUsers > 0 && hasSettings > 0,
      sessionSecretSet: (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32,
      // "r2" once the bucket settings are in place; "off" means uploads and backups are not running here.
      fileStorage: r2Misconfigured() ? "the bucket address is not right" : storageKind(),
    });
  } catch (e) {
    return Response.json({ database: "unreachable", reason: e instanceof Error ? e.name : "unknown" }, { status: 503 });
  }
}
