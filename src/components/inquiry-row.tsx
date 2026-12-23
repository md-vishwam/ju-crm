import Link from "next/link";
import { daysInStage, daysText, followUpBucket, followUpText, formatDay, isOpen, STAGE } from "@/lib/inquiry-rules";
import { waitingOn } from "@/lib/round-rules";
import type { InquiryRow } from "@/lib/inquiries";

const FOLLOW_UP_STYLE = { overdue: "text-red-800 font-semibold", today: "text-amber-800 font-semibold", later: "text-muted", none: "text-muted" } as const;

/** One inquiry as a line in a list: who, where, what stage, and what happens next. */
export function InquiryLine({ row, today, now, showCustomer = true, owner }: { row: InquiryRow; today: string; now: Date; showCustomer?: boolean; owner?: string }) {
  const i = row.doc;
  const stage = STAGE[i.stage];
  const bucket = followUpBucket(i.followUpOn, today);
  const waiting = waitingOn(i);
  const days = daysInStage(i.stageSince, now);
  return (
    <Link href={`/inquiries/${i._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-card px-4 py-3 text-sm hover:border-navy">
      <span className="w-24 text-xs text-muted">
        {i.tripNo ?? i.inquiryNo}
        {i.tripNo && <span className="block">{i.inquiryNo}</span>}
        {i.supplierRef && <span className="block">Ref {i.supplierRef}</span>}
      </span>
      <span className="min-w-48 flex-1">
        <span className="font-semibold text-navy">{i.destinations}</span>
        {showCustomer && <span className="text-muted"> · {row.customer?.name ?? "Customer missing"}</span>}
        {owner && <span className={`block text-xs ${owner === "Nobody yet" ? "font-semibold text-amber-800" : "text-muted"}`}>Looked after by {owner === "Nobody yet" ? "nobody yet" : owner}</span>}
        {i.followUpNote && isOpen(i.stage) && <span className="block text-xs text-muted">{i.followUpNote}</span>}
      </span>
      {isOpen(i.stage) && (
        <span className={`w-36 text-xs ${FOLLOW_UP_STYLE[bucket]}`}>
          {i.followUpOn ? (
            <>
              {followUpText(i.followUpOn, today)}
              <span className="block font-normal text-muted">{formatDay(i.followUpOn, { weekday: true })}</span>
            </>
          ) : (
            "No follow-up date"
          )}
        </span>
      )}
      <span className="w-36 text-xs text-muted">
        {isOpen(i.stage) ? (
          <>
            {waiting === "us" ? "Your move" : waiting === "supplier" ? "Waiting on supplier" : "Waiting on customer"}
            <span className="block">{days === 0 ? "since today" : `for ${daysText(days)}`}</span>
          </>
        ) : (
          formatDay(i.stageSince.toISOString().slice(0, 10))
        )}
      </span>
      <span className={`pill ${stage.className}`}>{stage.label}</span>
    </Link>
  );
}
