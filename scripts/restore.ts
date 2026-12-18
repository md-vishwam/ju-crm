/**
 * Restores a nightly backup (Admin › Backups › Download) into a database.
 *
 *   npm run db:restore -- --file ju-crm-2026-12-20.json.gz                 # shows what is in it
 *   npm run db:restore -- --file ju-crm-2026-12-20.json.gz --into jucrm_restored --yes
 *   npm run db:restore -- --file ju-crm-2026-12-20.json.gz --into jucrm --replace --yes
 *
 * --into names the database (on the MONGODB_URI cluster). Restoring into the live database needs
 * --replace, which empties each backed-up collection before loading it. Rate limits
 * and sign-in tokens are not in backups and are left alone.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BSON } from "mongodb";
import "./env";
import { getClient } from "../src/lib/db";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const file = arg("file");
  if (!file) throw new Error("Give the backup file: --file ju-crm-YYYY-MM-DD.json.gz");
  const doc = BSON.EJSON.parse(gunzipSync(readFileSync(file)).toString("utf8"), { relaxed: false }) as {
    app: string;
    db: string;
    takenAt: Date;
    collections: Record<string, Record<string, unknown>[]>;
  };
  if (doc.app !== "ju-crm") throw new Error("That is not a ju-crm backup.");
  console.log(`Backup of "${doc.db}" taken ${doc.takenAt.toISOString()}:`);
  for (const [name, docs] of Object.entries(doc.collections)) console.log(`  ${name}: ${docs.length}`);

  const into = arg("into");
  if (!into) return console.log("\nNothing restored. Add --into <database> --yes to restore.");
  if (!flag("yes")) return console.log(`\nNothing restored. Add --yes to restore into "${into}".`);

  const client = await getClient();
  try {
    const db = client.db(into);
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
    const clash = Object.keys(doc.collections).filter((n) => existing.has(n));
    if (clash.length && !flag("replace"))
      throw new Error(`"${into}" already has ${clash.join(", ")}. Restore into a new database, or add --replace to empty those first.`);
    for (const [name, docs] of Object.entries(doc.collections)) {
      const c = db.collection(name);
      if (flag("replace")) await c.deleteMany({});
      if (docs.length) await c.insertMany(docs as never[], { ordered: false });
      console.log(`  restored ${name}: ${docs.length}`);
    }
    console.log(`Done. Indexes: run MONGODB_DB=${into} npm run db:indexes if this is a new database.`);
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
