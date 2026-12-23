import { collections } from "./db";
import { tripNoFormat } from "./trip-ref-rules";

// No "server-only" here: the db:move-ended script runs this too.

/**
 * Gives a trip its JU number once it is booked or has happened (Approved or Travelled), by the
 * year it was booked (Sydney time). Does nothing if it already has one. Returns the number.
 */
export async function giveTripNo(inquiryId: string, now = new Date()): Promise<string | undefined> {
  const { inquiries, counters } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { stage: 1, tripNo: 1 } });
  if (!i || i.tripNo) return i?.tripNo;
  if (i.stage !== "approved" && i.stage !== "travelled") return undefined;
  const year = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric" }).format(now));
  const r = await counters.findOneAndUpdate({ _id: `trip-${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  const tripNo = tripNoFormat(year, r!.seq);
  const set = await inquiries.updateOne({ _id: inquiryId, tripNo: { $exists: false } }, { $set: { tripNo } });
  // Two saves at once: the other one won, keep its number.
  return set.modifiedCount ? tripNo : (await inquiries.findOne({ _id: inquiryId }, { projection: { tripNo: 1 } }))?.tripNo;
}
