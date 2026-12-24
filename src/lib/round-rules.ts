import { daysBetween, daysText, formatDay, isDay, WAITING_ON } from "./inquiry-rules";
import type { InquiryDoc, InquiryStage, SupplierRequestDoc, VersionDoc } from "./types";

/**
 * Rules for the rounds on an inquiry: what is asked of suppliers, and the versions made for the
 * customer. No database here, so it can be tested.
 */

/**
 * Whose move it is. The stage gives the usual answer. Once requests and versions are being recorded
 * they sharpen it: when every supplier asked has answered, or the customer has answered every
 * version sent, the move is back with us even though the stage has not changed.
 */
export function waitingOn(i: Pick<InquiryDoc, "stage" | "openRequests" | "openVersions">): "us" | "supplier" | "customer" | null {
  const usual = WAITING_ON[i.stage];
  if (usual === "supplier" && i.openRequests === 0) return "us";
  // "Packages sent" is about packages, not versions.
  if (usual === "customer" && i.stage !== "packages_sent" && i.openVersions === 0) return "us";
  return usual;
}

export const PURPOSE: Record<SupplierRequestDoc["purpose"], string> = { itinerary: "An itinerary", price: "A price for the agreed itinerary" };
export const PURPOSE_SHORT: Record<SupplierRequestDoc["purpose"], string> = { itinerary: "itinerary", price: "price" };
export const VERSION_KIND: Record<VersionDoc["kind"], string> = { itinerary: "Itinerary", quote: "Quote" };

export const VERSION_STATUS: Record<VersionDoc["status"], { label: string; className: string }> = {
  draft: { label: "Not sent yet", className: "bg-slate-200 text-slate-700" },
  sent: { label: "With the customer", className: "bg-violet-100 text-violet-900" },
  accepted: { label: "Accepted", className: "bg-emerald-100 text-emerald-900" },
  changes: { label: "Changes asked", className: "bg-amber-100 text-amber-900" },
  replaced: { label: "Replaced by a newer one", className: "bg-slate-200 text-slate-500" },
  discarded: { label: "Discarded", className: "bg-slate-200 text-slate-500" },
};

export const REQUEST_STATUS: Record<SupplierRequestDoc["status"], { label: string; className: string }> = {
  open: { label: "Waiting", className: "bg-amber-100 text-amber-900" },
  answered: { label: "Answered", className: "bg-emerald-100 text-emerald-900" },
  cancelled: { label: "Cancelled", className: "bg-slate-200 text-slate-500" },
};

/** The stage an inquiry moves to when something is asked of a supplier. */
export const stageOnRequest = (purpose: SupplierRequestDoc["purpose"]): InquiryStage => (purpose === "price" ? "quote_requested" : "with_supplier");
/** ...when a version goes to the customer. */
export const stageOnSent = (kind: VersionDoc["kind"]): InquiryStage => (kind === "quote" ? "quote_sent" : "with_customer");
/** ...when the customer says yes to it. */
export const stageOnAccepted = (kind: VersionDoc["kind"]): InquiryStage => (kind === "quote" ? "quote_accepted" : "itinerary_agreed");

/** Once the itinerary is agreed, the next thing asked of a supplier is a price, and the next version is a quote. */
const PRICING: InquiryStage[] = ["itinerary_agreed", "quote_requested", "quote_sent", "quote_accepted"];
export const usualPurpose = (stage: InquiryStage): SupplierRequestDoc["purpose"] => (PRICING.includes(stage) ? "price" : "itinerary");
export const usualKind = (stage: InquiryStage): VersionDoc["kind"] => (PRICING.includes(stage) ? "quote" : "itinerary");

/**
 * Checks a day something happened on. It must be a real date, not in the future, and not before
 * `notBefore` (the day the thing it answers was sent). Returns what is wrong, or null.
 */
export function dayProblem(label: string, day: string, today: string, notBefore?: { day: string; label: string }): string | null {
  if (!isDay(day)) return `${label} is not a real date.`;
  if (daysBetween(today, day) > 0) return `${label} can't be in the future.`;
  if (notBefore && daysBetween(notBefore.day, day) < 0) return `${label} can't be before ${notBefore.label} (${formatDay(notBefore.day)}).`;
  return null;
}

/**
 * What the one "Add an itinerary or quote" form takes: a file a supplier sent, or ours for the
 * customer. The two supplier kinds are saved under Suppliers; the other two are versions.
 */
export const ADD_KINDS = ["supplier_itinerary", "supplier_quote", "itinerary", "quote"] as const;
export type AddKind = (typeof ADD_KINDS)[number];
export const ADD_KIND: Record<AddKind, string> = { supplier_itinerary: "Supplier itinerary", supplier_quote: "Supplier quote", itinerary: "Our itinerary (no prices)", quote: "Our quote (with prices)" };
export const isSupplierKind = (k: string): k is "supplier_itinerary" | "supplier_quote" => k === "supplier_itinerary" || k === "supplier_quote";

/** How a version goes to the customer when "send" is ticked. Each sends their private link, never the file itself. */
export const SEND_VIA = ["email", "whatsapp", "link"] as const;
export type SendVia = (typeof SEND_VIA)[number];

/** A supplier's file in a few words: "Travel Dilse's quote TD-4471". */
export const supplierFileName = (r: Pick<SupplierRequestDoc, "supplierName" | "purpose" | "ref">) => `${r.supplierName}'s ${r.purpose === "price" ? "quote" : "itinerary"}${r.ref ? ` ${r.ref}` : ""}`;

/**
 * What the add form starts on: the supplier's file when one is being waited for (the one asked
 * first), with that supplier chosen; otherwise our own file for where the inquiry is up to.
 */
export function usualAddKind(stage: InquiryStage, requests: Pick<SupplierRequestDoc, "status" | "purpose" | "supplierId" | "sentOn">[]): { kind: AddKind; supplierId?: string } {
  const waiting = requests.filter((r) => r.status === "open").sort((a, b) => a.sentOn.localeCompare(b.sentOn))[0];
  if (waiting) return { kind: waiting.purpose === "price" ? "supplier_quote" : "supplier_itinerary", supplierId: waiting.supplierId };
  return { kind: usualKind(stage) };
}

export const versionName = (v: Pick<VersionDoc, "no" | "kind">) => `${VERSION_KIND[v.kind]} v${v.no}`;

/** "Sent 12 Dec 2026 · waiting 3 days", "Sent 12 Dec 2026 · answered 15 Dec 2026 (3 days)". */
export function requestLine(r: Pick<SupplierRequestDoc, "status" | "sentOn" | "backOn" | "unasked">, today: string): string {
  // Their file was added with no request made here first.
  if (r.unasked && r.backOn) return `Received ${formatDay(r.backOn)} · not asked for here`;
  const sent = `Sent ${formatDay(r.sentOn)}`;
  if (r.status === "cancelled") return `${sent} · cancelled`;
  if (r.status === "answered" && r.backOn) {
    const took = daysBetween(r.sentOn, r.backOn);
    return `${sent} · answered ${formatDay(r.backOn)} (${took === 0 ? "same day" : daysText(took)})`;
  }
  const waited = Math.max(0, daysBetween(r.sentOn, today));
  return `${sent} · waiting ${waited === 0 ? "since today" : daysText(waited)}`;
}

/** "Not sent yet", "Sent 12 Dec 2026 · waiting 3 days", "Sent 12 Dec 2026 · accepted 15 Dec 2026". */
export function versionLine(v: Pick<VersionDoc, "status" | "sentOn" | "answeredOn" | "answeredBy">, today: string): string {
  if (v.status === "discarded") return "Discarded before it was sent";
  if (v.status === "draft" || !v.sentOn) return "Not sent yet";
  const sent = `Sent ${formatDay(v.sentOn)}`;
  if (v.status === "sent") {
    const waited = Math.max(0, daysBetween(v.sentOn, today));
    return `${sent} · waiting ${waited === 0 ? "since today" : daysText(waited)}`;
  }
  if (v.status === "replaced") return `${sent} · replaced by a newer version before they answered`;
  const on = v.answeredOn ? ` ${formatDay(v.answeredOn)}` : "";
  return `${sent} · ${v.status === "accepted" ? "accepted" : "changes asked"}${on}${v.answeredBy === "customer" ? " by the customer on their link" : ""}`;
}
