import type { TripDocumentKind } from "./types";

/** JU-2026-001: the year the trip was booked, then its number that year. */
export const tripNoFormat = (year: number, seq: number) => `JU-${year}-${String(seq).padStart(3, "0")}`;

/** JU-2026-001 → { year: 2026, seq: 1 }, or null when it isn't a trip number. */
export function readTripNo(tripNo: string): { year: number; seq: number } | null {
  const m = /^JU-(\d{4})-(\d{3,})$/.exec(tripNo);
  return m ? { year: Number(m[1]), seq: Number(m[2]) } : null;
}

export const DOC_KIND: Record<TripDocumentKind, string> = {
  quote: "Quote",
  invoice: "Invoice",
  receipt: "Receipt",
  ticket: "Ticket",
  itinerary: "Itinerary",
  other: "Other",
};
export const DOC_KINDS = Object.keys(DOC_KIND) as TripDocumentKind[];

/** The supplier's booking reference as typed: trimmed, at most 60 characters, nothing when blank. */
export function readSupplierRef(raw: string): string | undefined {
  const v = raw.replace(/\s+/g, " ").trim();
  if (!v) return undefined;
  if (v.length > 60) throw new Error("Keep the supplier's reference under 60 characters.");
  return v;
}
