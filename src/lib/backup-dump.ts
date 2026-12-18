import { gzipSync } from "node:zlib";
import { BSON } from "mongodb";
import { dbName, getClient } from "./db";

/** Not backed up: rate-limit counters and one-time tokens. */
export const SKIP = new Set(["rate_limits", "tokens"]);

/** Everything worth keeping, as one gzipped Extended JSON document. */
export async function dumpDatabase(): Promise<{ data: Buffer; counts: Record<string, number> }> {
  const db = (await getClient()).db(dbName());
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !SKIP.has(n) && !n.startsWith("system."));
  const collections: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const name of names.sort()) {
    const docs = await db.collection(name).find().toArray();
    collections[name] = docs;
    counts[name] = docs.length;
  }
  const doc = { app: "ju-crm", db: dbName(), takenAt: new Date(), collections };
  return { data: gzipSync(BSON.EJSON.stringify(doc, { relaxed: false })), counts };
}

