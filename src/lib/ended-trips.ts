import { randomBytes } from "node:crypto";
import { collections } from "./db";
import { formatDay } from "./inquiry-rules";
import { giveTripNo } from "./trip-no";

// No "server-only" here: the db:move-ended script runs this too.

/**
 * The day after a booked (Approved) trip ends, it becomes Travelled, with a line in its history.
 * Run by the nightly job; safe to run again. Returns how many trips moved.
 */
export async function moveEndedTrips(today: string): Promise<number> {
  const { inquiries, activity } = await collections();
  const ended = await inquiries.find({ stage: "approved", dateTo: { $lt: today } }, { projection: { customerId: 1, dateTo: 1 } }).toArray();
  const now = new Date();
  let moved = 0;
  for (const i of ended) {
    const r = await inquiries.updateOne({ _id: i._id, stage: "approved" }, { $set: { stage: "travelled", stageSince: now, updatedAt: now } });
    if (!r.modifiedCount) continue;
    moved += 1;
    await giveTripNo(i._id, now);
    await activity.insertOne({ _id: randomBytes(12).toString("hex"), inquiryId: i._id, customerId: i.customerId, at: now, by: "system", byName: "JU Customers", kind: "stage", text: `The trip ended on ${formatDay(i.dateTo!)}, so it moved to Travelled.` });
  }
  return moved;
}
