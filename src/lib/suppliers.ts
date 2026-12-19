import "server-only";
import type { Filter } from "mongodb";
import { z } from "zod";
import { contactOf, CrmError, newId } from "./customers";
import { collections } from "./db";
import type { Session } from "./session";
import type { SupplierDoc } from "./types";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const text = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());

export const SupplierInput = z.object({
  name: z.string().trim().min(2, "Enter the supplier's name.").max(120),
  country: text(80),
  covers: text(200),
  contactName: text(120),
  phone: text(40),
  email: z.preprocess(blank, z.email("That email address doesn't look right.").max(200).optional()),
  currency: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim().toUpperCase() : undefined),
    z.string().regex(/^[A-Z]{3}$/, "The currency is a three-letter code, like INR or USD.").optional(),
  ),
  notes: text(2000),
});
export type SupplierInput = z.infer<typeof SupplierInput>;

/** The currencies offered first. Any three-letter code can be typed. */
export const COMMON_CURRENCIES = ["INR", "LKR", "IDR", "SGD", "THB", "MYR", "AED", "USD", "EUR", "GBP", "NZD", "AUD"];

const fieldsOf = (input: SupplierInput) => ({
  name: input.name,
  country: input.country,
  covers: input.covers,
  contactName: input.contactName,
  ...{ phone: undefined, phoneKey: undefined, email: undefined },
  ...contactOf(input),
  currency: input.currency,
  notes: input.notes,
});

export async function createSupplier(user: Session, input: SupplierInput): Promise<string> {
  const { suppliers } = await collections();
  const now = new Date();
  const doc: SupplierDoc = { _id: newId(), ...fieldsOf(input), active: true, createdAt: now, createdBy: user.uid, updatedAt: now };
  // Blank fields are left out of the record (the driver would otherwise store them as null).
  await suppliers.insertOne(doc, { ignoreUndefined: true });
  return doc._id;
}

/** Replaces the details with what the form says now: a blank field clears what was there. */
export async function updateSupplier(user: Session, id: string, input: SupplierInput, active: boolean): Promise<void> {
  const { suppliers } = await collections();
  const set: Record<string, unknown> = { active, updatedAt: new Date(), updatedBy: user.uid };
  const unset: Record<string, ""> = {};
  for (const [k, v] of Object.entries(fieldsOf(input))) {
    if (v === undefined) unset[k] = "";
    else set[k] = v;
  }
  const r = await suppliers.updateOne({ _id: id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  if (!r.matchedCount) throw new CrmError("Supplier not found.");
}

export async function loadSupplier(id: string): Promise<SupplierDoc | null> {
  if (!/^[0-9a-f]{24}$/.test(id)) return null;
  const { suppliers } = await collections();
  return suppliers.findOne({ _id: id });
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Suppliers by name. The search matches the name, the country, the places they cover or the contact. */
export async function listSuppliers(opts: { q?: string; activeOnly?: boolean } = {}): Promise<SupplierDoc[]> {
  const { suppliers } = await collections();
  const q = (opts.q ?? "").trim().slice(0, 80);
  const filter: Filter<SupplierDoc> = opts.activeOnly ? { active: true } : {};
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    filter.$or = [{ name: rx }, { country: rx }, { covers: rx }, { contactName: rx }];
  }
  return suppliers.find(filter).collation({ locale: "en", strength: 2 }).sort({ active: -1, name: 1 }).limit(500).toArray();
}
