import "server-only";
import { type TripFigures } from "./analytics-rules";
import { collections } from "./db";
import { sydneyDay } from "./inquiry-rules";

/** Every trip that has happened and has its money recorded, for Analytics. */
export async function tripFigures(): Promise<TripFigures[]> {
  const { inquiries } = await collections();
  const found = await inquiries
    .find({ stage: { $in: ["travelled", "approved"] }, money: { $exists: true } }, { projection: { stage: 1, dateTo: 1, stageSince: 1, destinations: 1, supplierName: 1, money: 1 } })
    .limit(20000)
    .toArray();
  return found.map((i) => ({ day: i.dateTo ?? sydneyDay(i.stageSince), booked: i.stage === "approved", destinations: i.destinations, supplierName: i.supplierName, money: i.money! }));
}

/** How many trips have happened with no money recorded: they are missing from Analytics. */
export async function tripsWithoutMoney(): Promise<number> {
  const { inquiries } = await collections();
  return inquiries.countDocuments({ stage: "travelled", money: { $exists: false } });
}
