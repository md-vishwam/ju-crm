import "server-only";
import { type TripFigures } from "./analytics-rules";
import { collections } from "./db";
import { isLive } from "./trip-rules";

/** Every trip with its money recorded, for Analytics. Each counts in the month it ends. */
export async function tripFigures(today: string): Promise<TripFigures[]> {
  const { trips } = await collections();
  const found = await trips.find({ money: { $exists: true } }, { projection: { dateFrom: 1, dateTo: 1, cancelled: 1, destinations: 1, supplierName: 1, money: 1 } }).limit(20000).toArray();
  return found.map((t) => ({ day: t.dateTo, booked: isLive(t, today), cancelled: !!t.cancelled, destinations: t.destinations, supplierName: t.supplierName, money: t.money! }));
}

/** How many trips (not cancelled) have no money recorded: they are missing from Analytics. */
export async function tripsWithoutMoney(): Promise<number> {
  const { trips } = await collections();
  return trips.countDocuments({ money: { $exists: false }, cancelled: { $exists: false } });
}
