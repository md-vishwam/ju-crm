import "./env";
import { randomBytes } from "node:crypto";
import { collections, getClient } from "../src/lib/db";
import { sydneyDay } from "../src/lib/inquiry-rules";
import { tripNoFormat } from "../src/lib/trip-ref-rules";
import type { TripDoc } from "../src/lib/types";

/**
 * One-off, safe to run again: inquiries that were Approved or Travelled under the old stages become
 * trips, now that trips are kept apart from inquiries.
 *
 * - One added with the past or booked trip form (nothing was sent or asked on it) was never an
 *   inquiry. It becomes a trip with the same history, money, documents and tasks, and the inquiry
 *   record goes. When no inquiries are left, numbering starts again at INQ-1001.
 * - One that went through the inquiry route keeps its inquiry, which becomes Won and points to the trip.
 */
async function main() {
  const c = await collections();
  // The old stages and the old trip fields are no longer in the types, so this reads the records as they are.
  const raw = c.db.collection<Record<string, unknown> & { _id: string }>("inquiries");
  const old = await raw.find({ stage: { $in: ["approved", "travelled"] } }).toArray();
  const now = new Date();
  let direct = 0;
  let won = 0;
  for (const i of old) {
    const id = i._id;
    const customerId = i.customerId as string;
    const worked = ((i.packagesSent as unknown[] | undefined)?.length ?? 0) > 0 || (await c.supplierRequests.countDocuments({ inquiryId: id })) > 0 || (await c.versions.countDocuments({ inquiryId: id })) > 0;
    let tripNo = i.tripNo as string | undefined;
    if (!tripNo) {
      const year = Number(sydneyDay((i.stageSince as Date) ?? now).slice(0, 4));
      const r = await c.counters.findOneAndUpdate({ _id: `trip-${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
      tripNo = tripNoFormat(year, r!.seq);
    }
    const dateFrom = (i.dateFrom as string | undefined) ?? (i.dateTo as string | undefined) ?? sydneyDay((i.stageSince as Date) ?? now);
    const trip: TripDoc = {
      // A trip that was never an inquiry keeps its id, so its history and tasks follow it.
      _id: worked ? randomBytes(12).toString("hex") : id,
      tripNo,
      customerId,
      ...(worked ? { inquiryId: id, inquiryNo: i.inquiryNo as string } : {}),
      destinations: i.destinations as string,
      dateFrom,
      dateTo: (i.dateTo as string | undefined) ?? dateFrom,
      tripType: i.tripType as TripDoc["tripType"],
      departureCity: i.departureCity as string | undefined,
      adults: i.adults as number | undefined,
      children: i.children as number | undefined,
      travellerIds: (i.travellerIds as string[] | undefined) ?? [],
      source: i.source as TripDoc["source"],
      referredBy: i.referredBy as string | undefined,
      notes: i.notes as string | undefined,
      supplierId: i.supplierId as string | undefined,
      supplierName: i.supplierName as string | undefined,
      supplierRef: i.supplierRef as string | undefined,
      money: i.money as TripDoc["money"],
      documents: i.documents as TripDoc["documents"],
      ownerId: i.ownerId as string | undefined,
      createdAt: i.createdAt as Date,
      createdBy: i.createdBy as string,
      updatedAt: now,
    };
    if (await c.trips.findOne({ tripNo }, { projection: { _id: 1 } })) {
      console.log(`  ${i.inquiryNo}: trip ${tripNo} is already there, left alone`);
      continue;
    }
    await c.trips.insertOne(trip, { ignoreUndefined: true });
    const line = { _id: randomBytes(12).toString("hex"), tripId: trip._id, customerId, at: now, by: "system", byName: "JU Customers", kind: "created" as const };
    if (worked) {
      await raw.updateOne({ _id: id }, { $set: { stage: "won", stageSince: now, tripId: trip._id, tripNo, updatedAt: now }, $unset: { money: "", documents: "", supplierRef: "", supplierId: "", supplierName: "", followUpOn: "", followUpNote: "" } });
      await c.activity.insertOne({ ...line, text: `Trip started from ${i.inquiryNo}. Trips are now kept apart from inquiries.` });
      await c.activity.insertOne({ ...line, _id: randomBytes(12).toString("hex"), tripId: undefined, inquiryId: id, kind: "stage", text: `Won. Trip ${tripNo} holds its money and documents from now on.` }, { ignoreUndefined: true });
      won += 1;
    } else {
      await c.activity.updateMany({ inquiryId: id }, { $set: { tripId: trip._id }, $unset: { inquiryId: "" } });
      await c.tasks.updateMany({ inquiryId: id }, { $set: { tripId: trip._id }, $unset: { inquiryId: "" } });
      // A budget belongs to an inquiry, not a trip: it is written here so nothing typed is lost.
      const budget = i.budget as { amount: number; per: "person" | "total" } | undefined;
      const was = budget ? ` Budget noted then: AUD ${budget.amount.toLocaleString("en-AU")} ${budget.per === "person" ? "per person" : "in total"}.` : "";
      await c.activity.insertOne({ ...line, text: `Moved to Trips: trips are now kept apart from inquiries. It was listed as ${i.inquiryNo} before.${was}` });
      await raw.deleteOne({ _id: id });
      direct += 1;
    }
    console.log(`  ${i.inquiryNo} -> trip ${tripNo}${worked ? " (inquiry kept as Won)" : " (was never an inquiry)"}`);
  }
  if (direct && (await raw.countDocuments({})) === 0) {
    await c.counters.deleteOne({ _id: "inquiry" });
    console.log("  no inquiries left: numbering starts again at INQ-1001");
  }
  console.log(`trips made: ${direct + won} (added directly: ${direct}, won from an inquiry: ${won})`);
  await (await getClient()).close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
