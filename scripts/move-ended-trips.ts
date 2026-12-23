import "./env";
import { getClient } from "../src/lib/db";
import { sydneyDay } from "../src/lib/inquiry-rules";
import { moveEndedTrips } from "../src/lib/ended-trips";

/** Moves booked (Approved) trips that have ended to Travelled, as the nightly job does. Safe to run again. */
async function main() {
  console.log(`trips moved to Travelled: ${await moveEndedTrips(sydneyDay(new Date()))}`);
  await (await getClient()).close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
