/**
 * Writes a backup file here, in the same format as the nightly one. Handy before a risky change.
 *   npm run db:backup -- --out before-migration.json.gz
 */
import { writeFileSync } from "node:fs";
import "./env";
import { dumpDatabase } from "../src/lib/backup-dump";
import { getClient } from "../src/lib/db";

async function main() {
  const i = process.argv.indexOf("--out");
  const out = i > -1 ? process.argv[i + 1] : `ju-crm-${new Date().toISOString().slice(0, 10)}.json.gz`;
  const { data, counts } = await dumpDatabase();
  writeFileSync(out, data);
  console.log(`Wrote ${out} (${Math.round(data.length / 1024)} KB):`, counts);
  await (await getClient()).close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
