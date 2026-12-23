import "server-only";
import { CrmError, newId } from "./customers";
import { collections } from "./db";
import { ecbRate } from "./fx";
import { type MoneyField, moneyHistory, readLine } from "./money-rules";
import type { Session } from "./session";
import type { PaidTo, TripMoney } from "./types";

/**
 * Reads the three trip amounts from a form. A currency other than AUD with no typed rate gets the
 * European Central Bank's rate for `day` (the day the trip ended). Throws a plain message.
 */
export async function readTripMoney(get: (key: string) => string, day: string, today: string): Promise<Omit<TripMoney, "updatedAt" | "updatedBy">> {
  const out: Partial<Record<MoneyField, TripMoney["revenue"]>> = {};
  const paidTo: PaidTo = get("paidTo") === "supplier" ? "supplier" : "ju";
  // Paid to the supplier directly: what went to the supplier is what the customer paid, so it isn't typed twice.
  const fields: MoneyField[] = paidTo === "supplier" ? ["revenue", "commission"] : ["revenue", "cost", "commission"];
  for (const field of fields) {
    const line = { amount: get(`${field}Amount`), currency: get(`${field}Currency`) || "AUD", rate: get(`${field}Rate`), rateSource: get(`${field}RateSource`), rateDate: get(`${field}RateDate`) };
    let lookup: { rate: number; date: string } | null = null;
    // Ask the bank only when it is needed: another currency, an amount, and no rate typed.
    if (line.currency !== "AUD" && line.amount.trim() && (!line.rate.trim() || line.rateSource === "ecb")) lookup = await ecbRate(line.currency, day, today);
    const r = readLine(field, line, { required: true, signed: field === "commission", lookupRate: lookup?.rate, lookupDate: lookup?.date });
    if (!r.ok) throw new CrmError(r.error);
    if (r.value) out[field] = r.value;
  }
  return { paidTo, revenue: out.revenue!, cost: paidTo === "supplier" ? { ...out.revenue! } : out.cost!, commission: out.commission! };
}

/** Saves a trip's money (and, when given, the supplier used), and writes it in the history. */
export async function saveTripMoney(user: Pick<Session, "uid" | "name">, inquiryId: string, m: Omit<TripMoney, "updatedAt" | "updatedBy">, supplierId?: string | null): Promise<void> {
  const { inquiries, suppliers, activity } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { customerId: 1, stage: 1 } });
  if (!i) throw new CrmError("Inquiry not found.");
  if (i.stage !== "travelled" && i.stage !== "approved") throw new CrmError("Trip money is kept for trips that are booked (Approved) or have happened (Travelled).");
  const now = new Date();
  const set: Record<string, unknown> = { money: { ...m, updatedAt: now, updatedBy: user.uid }, updatedAt: now, updatedBy: user.uid };
  const unset: Record<string, ""> = {};
  if (supplierId !== undefined) {
    if (supplierId) {
      const s = await suppliers.findOne({ _id: supplierId }, { projection: { name: 1 } });
      if (!s) throw new CrmError("That supplier is not on the list any more.");
      set.supplierId = s._id;
      set.supplierName = s.name;
    } else {
      unset.supplierId = "";
      unset.supplierName = "";
    }
  }
  await inquiries.updateOne({ _id: inquiryId }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  await activity.insertOne({ _id: newId(), inquiryId, customerId: i.customerId, at: now, by: user.uid, byName: user.name, kind: "edited", text: moneyHistory(m) });
}
