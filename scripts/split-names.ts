import "./env";
import { collections, getClient } from "../src/lib/db";
import { splitName } from "../src/lib/names";

/**
 * One-off, safe to run again: gives every customer saved before names were split a first and a
 * last name, split at the last space of their name. Their name as shown does not change.
 */
async function main() {
  const { customers } = await collections();
  const old = await customers.find({ firstName: { $exists: false } }, { projection: { name: 1 } }).toArray();
  for (const c of old) {
    const [firstName, lastName] = splitName(c.name);
    await customers.updateOne({ _id: c._id }, { $set: { firstName, ...(lastName ? { lastName } : {}) } });
  }
  console.log(`names split: ${old.length}`);
  await (await getClient()).close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
