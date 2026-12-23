import "server-only";
import { randomBytes } from "node:crypto";
import type { Filter } from "mongodb";
import { z } from "zod";
import { normaliseEmail, normalisePhone } from "./contact";
import { fullName, splitName } from "./names";
import { collections } from "./db";
import { isOpen } from "./inquiry-rules";
import type { Session } from "./session";
import type { CustomerDoc, Traveller } from "./types";

/** A rule the person broke; the message is shown to them. */
export class CrmError extends Error {}

export const newId = () => randomBytes(12).toString("hex");
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/**
 * A customer's details. The name comes as a first and a last name; a single `name` (older forms,
 * scripts) is split at its last space. `name` in the result is the two joined.
 */
export const CustomerInput = z
  .preprocess(
    (raw) => {
      if (!raw || typeof raw !== "object") return raw;
      const r = raw as Record<string, unknown>;
      if (blank(r.firstName) === undefined && typeof r.name === "string" && r.name.trim()) {
        const [firstName, lastName] = splitName(r.name);
        return { ...r, firstName, lastName };
      }
      return r;
    },
    z.object({
      firstName: z.string("Enter the customer's first name.").trim().min(1, "Enter the customer's first name.").max(60, "Keep the first name under 60 characters."),
      lastName: z.preprocess(blank, z.string().trim().max(60, "Keep the last name under 60 characters.").optional()),
      phone: z.preprocess(blank, z.string().trim().max(40).optional()),
      email: z.preprocess(blank, z.email("That email address doesn't look right.").max(200).optional()),
      suburb: z.preprocess(blank, z.string().trim().max(120).optional()),
      notes: z.preprocess(blank, z.string().trim().max(2000).optional()),
    }),
  )
  .transform((v) => ({ ...v, name: fullName(v.firstName, v.lastName) }));
export type CustomerInput = z.infer<typeof CustomerInput>;

export interface Contact {
  phone?: string;
  phoneKey?: string;
  email?: string;
}

/** The phone and email as they are stored and compared. */
export function contactOf(input: Pick<CustomerInput, "phone" | "email">): Contact {
  const out: Contact = {};
  if (input.phone) {
    const p = normalisePhone(input.phone);
    if (!p) throw new CrmError("That phone number doesn't look right. Check the digits.");
    out.phone = p.display;
    out.phoneKey = p.key;
  }
  if (input.email) out.email = normaliseEmail(input.email);
  return out;
}

/** Customers who already have this phone or this email. */
export async function findByContact(c: Contact, exceptId?: string): Promise<CustomerDoc[]> {
  const or: Filter<CustomerDoc>[] = [];
  if (c.phoneKey) or.push({ phoneKey: c.phoneKey });
  if (c.email) or.push({ email: c.email });
  if (!or.length) return [];
  const { customers } = await collections();
  return customers.find({ $or: or, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).sort({ createdAt: 1 }).limit(5).toArray();
}

export async function createCustomer(user: Pick<Session, "uid">, input: CustomerInput): Promise<string> {
  const { customers } = await collections();
  const now = new Date();
  const doc: CustomerDoc = { _id: newId(), name: input.name, firstName: input.firstName, lastName: input.lastName, ...contactOf(input), suburb: input.suburb, notes: input.notes, travellers: [], createdAt: now, createdBy: user.uid, updatedAt: now };
  // Blank fields are left out of the record (the driver would otherwise store them as null).
  await customers.insertOne(doc, { ignoreUndefined: true });
  return doc._id;
}

/** Replaces the details with what the form says now: a blank field clears what was there. */
export async function updateCustomer(user: Session, id: string, input: CustomerInput): Promise<void> {
  const { customers } = await collections();
  const optional: Record<string, unknown> = { ...{ phone: undefined, phoneKey: undefined, email: undefined }, ...contactOf(input), lastName: input.lastName, suburb: input.suburb, notes: input.notes };
  const set: Record<string, unknown> = { name: input.name, firstName: input.firstName, updatedAt: new Date(), updatedBy: user.uid };
  const unset: Record<string, ""> = {};
  for (const [k, v] of Object.entries(optional)) {
    if (v === undefined) unset[k] = "";
    else set[k] = v;
  }
  const r = await customers.updateOne({ _id: id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  if (!r.matchedCount) throw new CrmError("Customer not found.");
}

export async function loadCustomer(id: string): Promise<CustomerDoc | null> {
  if (!/^[0-9a-f]{24}$/.test(id)) return null;
  const { customers } = await collections();
  return customers.findOne({ _id: id });
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The filter for a search box: matches the name, the email, or the digits of the phone. */
export function customerSearch(q: string): Filter<CustomerDoc> {
  const text = q.trim().slice(0, 80);
  if (!text) return {};
  const or: Filter<CustomerDoc>[] = [{ name: { $regex: escapeRegex(text), $options: "i" } }, { email: { $regex: escapeRegex(text.toLowerCase()) } }];
  // A local number (0412...) is stored with its country code, so search on the digits after the leading zero.
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length >= 3) or.push({ phoneKey: { $regex: digits } });
  return { $or: or };
}

export interface CustomerRow {
  doc: CustomerDoc;
  inquiries: number;
  open: number;
  trips: number;
  /** The latest of their inquiries and trips. */
  lastAt?: Date;
}

export async function listCustomers(q = "", limit = 200): Promise<CustomerRow[]> {
  const { customers, inquiries, trips } = await collections();
  const docs = await customers.find(customerSearch(q)).sort({ updatedAt: -1 }).limit(limit).toArray();
  if (!docs.length) return [];
  const of = { customerId: { $in: docs.map((d) => d._id) } };
  const [theirs, theirTrips] = await Promise.all([
    inquiries.find(of, { projection: { customerId: 1, stage: 1, createdAt: 1 } }).toArray(),
    trips.find(of, { projection: { customerId: 1, createdAt: 1 } }).toArray(),
  ]);
  return docs.map((doc) => {
    const mine = theirs.filter((i) => i.customerId === doc._id);
    const went = theirTrips.filter((t) => t.customerId === doc._id);
    const times = [...mine, ...went].map((x) => x.createdAt.getTime());
    return {
      doc,
      inquiries: mine.length,
      open: mine.filter((i) => isOpen(i.stage)).length,
      trips: went.length,
      lastAt: times.length ? new Date(Math.max(...times)) : undefined,
    };
  });
}

// ---------------------------------------------------------------- travellers

export const TravellerInput = z
  .preprocess(
    (raw) => {
      if (!raw || typeof raw !== "object") return raw;
      const r = raw as Record<string, unknown>;
      // A full name alone (older forms, scripts) is split at the last space.
      if (blank(r.firstName) === undefined && typeof r.name === "string" && r.name.trim()) {
        const [firstName, lastName] = splitName(r.name);
        return { ...r, firstName, lastName };
      }
      return r;
    },
    z.object({
      firstName: z.string("Enter the traveller's first name.").trim().min(1, "Enter the traveller's first name.").max(60, "Keep the first name under 60 characters."),
      lastName: z.preprocess(blank, z.string().trim().max(60, "Keep the last name under 60 characters.").optional()),
      relation: z.preprocess(blank, z.string().trim().max(60).optional()),
      age: z.preprocess(blank, z.coerce.number("Age is a number of years.").int("Age is a whole number of years.").min(0).max(110).optional()),
    }),
  )
  .transform((t) => ({ ...t, name: fullName(t.firstName, t.lastName) }));
export type TravellerInput = z.infer<typeof TravellerInput>;

const MAX_TRAVELLERS = 30;

export async function addTraveller(user: Session, customerId: string, input: TravellerInput, today: string): Promise<void> {
  const { customers } = await collections();
  const t: Traveller = { id: newId().slice(0, 12), name: input.name, firstName: input.firstName, ...(input.lastName ? { lastName: input.lastName } : {}), ...(input.relation ? { relation: input.relation } : {}), ...(input.age !== undefined ? { age: input.age, ageNotedOn: today } : {}) };
  const r = await customers.updateOne(
    { _id: customerId, [`travellers.${MAX_TRAVELLERS - 1}`]: { $exists: false } },
    { $push: { travellers: t }, $set: { updatedAt: new Date(), updatedBy: user.uid } },
  );
  if (!r.matchedCount) throw new CrmError((await loadCustomer(customerId)) ? `A customer can have up to ${MAX_TRAVELLERS} travellers.` : "Customer not found.");
}

export async function updateTraveller(user: Session, customerId: string, travellerId: string, input: TravellerInput, today: string): Promise<void> {
  const customer = await loadCustomer(customerId);
  const old = customer?.travellers.find((t) => t.id === travellerId);
  if (!customer || !old) throw new CrmError("Traveller not found.");
  // The date the age was told only moves when the age itself is changed.
  const age = input.age === undefined ? {} : input.age === old.age && old.ageNotedOn ? { age: old.age, ageNotedOn: old.ageNotedOn } : { age: input.age, ageNotedOn: today };
  const next: Traveller = { id: old.id, name: input.name, firstName: input.firstName, ...(input.lastName ? { lastName: input.lastName } : {}), ...(input.relation ? { relation: input.relation } : {}), ...age };
  const { customers } = await collections();
  await customers.updateOne({ _id: customerId, "travellers.id": travellerId }, { $set: { "travellers.$": next, updatedAt: new Date(), updatedBy: user.uid } });
}

/** Removes the traveller from the customer and from any inquiry they were picked for. */
export async function removeTraveller(user: Session, customerId: string, travellerId: string): Promise<void> {
  const { customers, inquiries } = await collections();
  const r = await customers.updateOne({ _id: customerId }, { $pull: { travellers: { id: travellerId } }, $set: { updatedAt: new Date(), updatedBy: user.uid } });
  if (!r.modifiedCount) throw new CrmError("Traveller not found.");
  await inquiries.updateMany({ customerId, travellerIds: travellerId }, { $pull: { travellerIds: travellerId } });
}
