import Link from "next/link";
import { formatDay } from "@/lib/inquiry-rules";
import { TRIP_STATUS, tripStatus, tripWhen } from "@/lib/trip-rules";
import type { TripRow } from "@/lib/trips";

/** One trip as a line in a list: its number, where, who, when, and its status. */
export function TripLine({ row, today, showCustomer = true, owner }: { row: TripRow; today: string; showCustomer?: boolean; owner?: string }) {
  const t = row.doc;
  const status = tripStatus(t, today);
  return (
    <Link href={`/trips/${t._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-card px-4 py-3 text-sm hover:border-navy">
      <span className="w-28 text-xs text-muted">
        <span className="whitespace-nowrap">{t.tripNo}</span>
        {t.supplierRef && <span className="block break-words">Ref {t.supplierRef}</span>}
      </span>
      <span className="min-w-48 flex-1">
        <span className="font-semibold text-navy">{t.destinations}</span>
        {showCustomer && <span className="text-muted"> · {row.customer?.name ?? "Customer missing"}</span>}
        {owner && <span className={`block text-xs ${owner === "Nobody yet" ? "font-semibold text-amber-800" : "text-muted"}`}>Looked after by {owner === "Nobody yet" ? "nobody yet" : owner}</span>}
        {!t.money && status !== "cancelled" && <span className="block text-xs font-semibold text-amber-800">No trip money recorded</span>}
      </span>
      <span className="w-44 text-xs text-muted">
        {tripWhen(t, today)}
        <span className="block">
          {formatDay(t.dateFrom)} to {formatDay(t.dateTo)}
        </span>
      </span>
      <span className={`pill ${TRIP_STATUS[status].className}`}>{TRIP_STATUS[status].label}</span>
    </Link>
  );
}
