import "./env";
import { collections, getClient } from "../src/lib/db";
import { splitName } from "../src/lib/names";

/**
 * One-off, safe to run again: gives every customer, and every traveller, saved before names were
 * split a first and a last name, split at the last space of their name. Names as shown do not change.
 */
async function main() {
  const { customers } = await collections();
  const old = await customers.find({ firstName: { $exists: false } }, { projection: { name: 1 } }).toArray();
  for (const c of old) {
    const [firstName, lastName] = splitName(c.name);
    await customers.updateOne({ _id: c._id }, { $set: { firstName, ...(lastName ? { lastName } : {}) } });
  }
  console.log(`names split: ${old.length}`);
  // Travellers saved with one name box.
  const withTravellers = await customers.find({ travellers: { $elemMatch: { firstName: { $exists: false } } } }, { projection: { travellers: 1 } }).toArray();
  let travellers = 0;
  for (const c of withTravellers) {
    const next = c.travellers.map((tr) => {
      if (tr.firstName) return tr;
      travellers += 1;
      const [firstName, lastName] = splitName(tr.name);
      return { ...tr, firstName, ...(lastName ? { lastName } : {}) };
    });
    await customers.updateOne({ _id: c._id }, { $set: { travellers: next } });
  }
  console.log(`travellers split: ${travellers}`);
  await (await getClient()).close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
