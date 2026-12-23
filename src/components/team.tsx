import { PendingButton } from "@/components/pending-button";
import { sydney } from "@/components/ui";
import type { TaskRow } from "@/lib/team";
import { type Member, taskBucket, taskDueText } from "@/lib/team-rules";

const DUE_STYLE = { overdue: "font-semibold text-red-800", today: "font-semibold text-amber-800", later: "text-muted", none: "text-muted" } as const;

/** A person to pick, marked when it is you or someone who has not signed in yet. */
export function PersonOptions({ team, me }: { team: Member[]; me: string }) {
  return team.map((m) => (
    <option key={m._id} value={m._id}>
      {m._id === me ? `${m.name} (you)` : m.status === "invited" ? `${m.name} (not signed in yet)` : m.name}
    </option>
  ));
}

/** One open task, with a button to tick it done. `action` is the form action that ticks it. */
export function TaskLine({ row, today, me, action, hidden, showFor = true, showWhat = false }: {
  row: TaskRow; today: string; me: string; action: (f: FormData) => Promise<void>; hidden: Record<string, string>; showFor?: boolean; showWhat?: boolean;
}) {
  const t = row.task;
  const due = taskDueText(t, today);
  return (
    <li className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
      <form action={action} className="pt-0.5">
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input type="hidden" name="taskId" value={t._id} />
        <PendingButton pendingLabel="…" className="btn-line px-2 py-1 text-xs" aria-label={`Mark done: ${t.text}`}>
          Done
        </PendingButton>
      </form>
      <span className="min-w-0 flex-1">
        <span className="whitespace-pre-wrap">{t.text}</span>
        {showWhat && (row.trip || row.inquiry || row.customer) && (
          <a href={row.trip ? `/trips/${row.trip._id}` : row.inquiry ? `/inquiries/${row.inquiry._id}` : `/customers/${row.customer!._id}`} className="block text-xs text-navy underline">
            {row.trip ? `${row.trip.destinations} · ${row.trip.tripNo}` : row.inquiry ? `${row.inquiry.destinations} · ${row.inquiry.inquiryNo}` : ""}
            {(row.trip || row.inquiry) && row.customer ? " · " : ""}
            {row.customer?.name}
          </a>
        )}
        <span className="block text-xs text-muted">
          {showFor && (t.forId === me ? "For you" : `For ${row.forName}`)}
          {showFor && " · "}
          {t.createdBy === me ? "set by you" : `from ${t.createdByName}`}, {sydney(t.createdAt, false)}
          {due && (
            <>
              {" · "}
              <span className={DUE_STYLE[taskBucket(t, today)]}>{due}</span>
            </>
          )}
        </span>
      </span>
    </li>
  );
}
