import { daysBetween, formatDay } from "./inquiry-rules";
import type { InquiryDoc, TaskDoc } from "./types";

/**
 * Who looks after what, with no database here, so it can be tested.
 *
 * Each inquiry is looked after by one person. An inquiry with nobody, or with someone who no longer
 * has access, counts as everyone's, so it can't drop out of sight.
 */

export interface Member {
  _id: string;
  name: string;
  /** Invited people can be given work before they first sign in. */
  status: "invited" | "active";
}

/** The person looking after it, if they are still on the team. */
export function ownerOf(i: Pick<InquiryDoc, "ownerId">, team: Member[]): Member | undefined {
  return i.ownerId ? team.find((m) => m._id === i.ownerId) : undefined;
}

/** Whether it belongs on this person's own Follow-ups: theirs, or nobody's. */
export const isMine = (i: Pick<InquiryDoc, "ownerId">, uid: string, team: Member[]) => i.ownerId === uid || !ownerOf(i, team);

/** "Maulik", "Maulik (not signed in yet)", or "Nobody yet". */
export function ownerLabel(i: Pick<InquiryDoc, "ownerId">, team: Member[]): string {
  const o = ownerOf(i, team);
  if (!o) return "Nobody yet";
  return o.status === "invited" ? `${o.name} (not signed in yet)` : o.name;
}

/** The history line for a handover. `self` is when the person taking it pressed the button. */
export function handoverLine(o: { from?: string; to: string; self: boolean; note?: string }): string {
  const what = !o.from ? (o.self ? `${o.to} took this on.` : `Given to ${o.to}.`) : o.self ? `${o.to} took this over from ${o.from}.` : `Handed over from ${o.from} to ${o.to}.`;
  return o.note ? `${what} ${o.note}` : what;
}

export type TaskBucket = "overdue" | "today" | "later" | "none";

export function taskBucket(t: Pick<TaskDoc, "dueOn">, today: string): TaskBucket {
  if (!t.dueOn) return "none";
  const d = daysBetween(today, t.dueOn);
  return d < 0 ? "overdue" : d === 0 ? "today" : "later";
}

/** "Due today", "2 days late", "Due Fri, 25 Dec 2026", or nothing when there is no day. */
export function taskDueText(t: Pick<TaskDoc, "dueOn">, today: string): string {
  if (!t.dueOn) return "";
  const d = daysBetween(today, t.dueOn);
  if (d < -1) return `${-d} days late`;
  if (d === -1) return "1 day late";
  if (d === 0) return "Due today";
  if (d === 1) return "Due tomorrow";
  return `Due ${formatDay(t.dueOn, { weekday: true })}`;
}

const ORDER: Record<TaskBucket, number> = { overdue: 0, today: 1, later: 2, none: 3 };

/** Late first, then today, then by day, then those with no day, oldest first within each. */
export function sortTasks<T extends Pick<TaskDoc, "dueOn" | "createdAt">>(tasks: T[], today: string): T[] {
  return [...tasks].sort(
    (a, b) => ORDER[taskBucket(a, today)] - ORDER[taskBucket(b, today)] || (a.dueOn ?? "").localeCompare(b.dueOn ?? "") || a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

/** The history line when a task is set: "Task for Maulik: call the hotel (by Fri, 25 Dec 2026)." */
export function taskLine(t: { forName: string; text: string; dueOn?: string }): string {
  return `Task for ${t.forName}: ${t.text}${t.dueOn ? ` (by ${formatDay(t.dueOn, { weekday: true })})` : ""}.`.replace(/([.!?])\.$/, "$1");
}
