import "server-only";
import { z } from "zod";
import { CrmError, newId } from "./customers";
import { collections } from "./db";
import { type Actor, createInquiry, InquiryInput } from "./inquiries";
import { daysBetween, formatDay, isDay } from "./inquiry-rules";
import { addTask } from "./team";
import { saveTripMoney } from "./trip-money";
import { giveTripNo } from "./trip-no";
import type { TripMoney } from "./types";
import type { Session } from "./session";

/**
 * Trips customers took, or have already booked and paid, outside the inquiry route. A trip that
 * has ended is kept as Travelled; one that ends after today is kept as Approved (booked) and moves
 * to Travelled by itself the day after it ends (see ended-trips.ts). Neither is on Follow-ups.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const PastTripInput = z
  .object({
    destinations: z.string().trim().min(2, "Say where they went.").max(200, "Keep the places under 200 characters."),
    dateFrom: z.string().refine(isDay, "Give the day they left."),
    dateTo: z.string().refine(isDay, "Give the day they came back."),
    tripType: z.enum(["holiday", "family_visit", "wedding", "pilgrimage", "other"]).default("holiday"),
    adults: z.preprocess((v) => blank(v) ?? 0, z.coerce.number("Adults: type a number.").int().min(0).max(99)),
    children: z.preprocess((v) => blank(v) ?? 0, z.coerce.number("Children: type a number.").int().min(0).max(30)),
    source: z.enum(["whatsapp", "website", "phone", "referral", "other"], "Say how they found Journeys Unlimited."),
    referredBy: z.preprocess(blank, z.string().trim().max(120).optional()),
    supplierId: z.preprocess(blank, z.string().regex(/^[0-9a-f]{24}$/).optional()),
    /** The supplier's own booking reference. */
    supplierRef: z.preprocess((v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || undefined : v), z.string().max(60, "Keep the supplier's reference under 60 characters.").optional()),
    notes: z.preprocess(blank, z.string().trim().max(3000, "Keep the notes under 3,000 characters.").optional()),
    /** A day to get in touch again about a new trip: it becomes a task for whoever adds the trip. */
    contactOn: z.preprocess(blank, z.string().refine(isDay, "The day to contact them is not a real date.").optional()),
  })
  .refine((v) => daysBetween(v.dateFrom, v.dateTo) >= 0, { message: "They came back before they left. Check the dates.", path: ["dateTo"] })
  .refine((v) => v.adults + v.children > 0, { message: "Say how many travelled.", path: ["adults"] });
export type PastTripInput = z.infer<typeof PastTripInput>;

/** Keeps a past or booked trip for this customer, with its money. Returns the inquiry's id and whether it is still to come. */
export async function addPastTrip(user: Session, customerId: string, input: PastTripInput, money: Omit<TripMoney, "updatedAt" | "updatedBy">, today: string): Promise<{ id: string; booked: boolean }> {
  const booked = daysBetween(today, input.dateTo) > 0;
  if (input.contactOn && daysBetween(today, input.contactOn) < 0) throw new CrmError("The day to contact them again is in the past.");
  const { suppliers, inquiries, activity } = await collections();
  const supplier = input.supplierId ? await suppliers.findOne({ _id: input.supplierId }, { projection: { name: 1 } }) : null;
  if (input.supplierId && !supplier) throw new CrmError("That supplier is not on the list any more.");

  const details = InquiryInput.parse({
    source: input.source,
    referredBy: input.source === "referral" ? input.referredBy : undefined,
    kind: "custom",
    tripType: input.tripType,
    destinations: input.destinations,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    flights: "unsure",
    adults: input.adults,
    children: input.children,
    travellerIds: [],
    budgetPer: "total",
    notes: input.notes,
  });
  const actor: Actor = user;
  const id = await createInquiry(actor, customerId, details, {}, today);
  const now = new Date();
  // It starts as a closed trip: no follow-up, not on anyone's Follow-ups.
  await inquiries.updateOne({ _id: id }, { $set: { stage: booked ? "approved" : "travelled", stageSince: now, ...(input.supplierRef ? { supplierRef: input.supplierRef } : {}) } });
  await giveTripNo(id, now);
  const facts = [
    booked ? `Booked trip: travelling ${formatDay(input.dateFrom)} to ${formatDay(input.dateTo)}. It moves to Travelled the day after it ends.` : `Past trip: travelled ${formatDay(input.dateFrom)} to ${formatDay(input.dateTo)}.`,
    supplier ? `Supplier: ${supplier.name}.` : "",
    input.supplierRef ? `Supplier's reference: ${input.supplierRef}.` : "",
  ].filter(Boolean);
  const i = (await inquiries.findOne({ _id: id }, { projection: { customerId: 1 } }))!;
  await activity.insertOne({ _id: newId(), inquiryId: id, customerId: i.customerId, at: now, by: user.uid, byName: user.name, kind: "stage", text: facts.join(" ") });
  await saveTripMoney(user, id, money, supplier?._id ?? null);
  if (input.contactOn) {
    await addTask(user, { text: `Get in touch about a new trip (they went to ${input.destinations}).`.slice(0, 500), forId: user.uid, dueOn: input.contactOn, customerId }, today);
  }
  return { id, booked };
}
