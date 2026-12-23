import Link from "next/link";
import { homeAddTaskAction, homeNoteSeenAction, homeTaskDoneAction } from "./team-actions";
import { InquiryLine } from "@/components/inquiry-row";
import { PendingButton } from "@/components/pending-button";
import { PersonOptions, TaskLine } from "@/components/team";
import { Notes, one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { followUps, type InquiryRow } from "@/lib/inquiries";
import { formatDay, sydneyDay } from "@/lib/inquiry-rules";
import { listTeam, notesFor, openTasks, type TaskRow } from "@/lib/team";
import { isMine, ownerLabel, ownerOf } from "@/lib/team-rules";

/**
 * Home: what needs doing today, and what is waiting on someone else. It shows your own work, and
 * anything nobody is looking after, with a switch to see everyone's.
 */
export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const all = one(sp.who) === "all";
  const now = new Date();
  const today = sydneyDay(now);
  const team = await listTeam();
  const [f, notes, tasks, given] = await Promise.all([
    followUps(today, all ? undefined : (i) => isMine(i, user.uid, team)),
    notesFor(user.uid),
    openTasks(all ? {} : { forId: user.uid }, today, team),
    all ? Promise.resolve([] as TaskRow[]) : openTasks({ createdBy: user.uid, notForId: user.uid }, today, team),
  ]);
  const open = new Set([...f.overdue, ...f.today, ...f.later, ...f.supplier, ...f.customer, ...f.undated].map((r) => r.doc._id)).size;
  // On someone else's inquiry, or one nobody has, the line says who looks after it.
  const ownerText = (r: InquiryRow) => (ownerOf(r.doc, team)?._id === user.uid ? undefined : ownerLabel(r.doc, team));
  const hidden = all ? { who: "all" } : ({} as Record<string, string>);

  const sections: { title: string; hint: string; rows: InquiryRow[]; empty?: string }[] = [
    { title: "Overdue", hint: "The follow-up day has passed.", rows: f.overdue },
    { title: "Due today", hint: "Follow up today.", rows: f.today, empty: "Nothing is due today." },
    { title: "Waiting on supplier", hint: "A supplier has the itinerary or the quote request. Longest wait first.", rows: f.supplier },
    { title: "Waiting on customer", hint: "The customer has packages, an itinerary or a quote. Longest wait first.", rows: f.customer },
    { title: "Your move, no follow-up date", hint: "Nothing is waiting on anyone else and no day is set, so these are easy to forget.", rows: f.undated },
    { title: "Coming up", hint: "Follow-ups on later days, soonest first.", rows: f.later },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-navy">Follow-ups</h1>
          <p className="mt-1 text-sm text-muted">
            {formatDay(today, { weekday: true })} · Hello {user.name.split(" ")[0]} · {open === 0 ? "no open inquiries" : `${open} open ${open === 1 ? "inquiry" : "inquiries"}`}
            {all ? " for the whole team" : ""}
          </p>
        </div>
        <Link href="/inquiries/new" className="btn">
          + Add an inquiry
        </Link>
      </div>

      {team.length > 1 && (
        <nav className="flex flex-wrap gap-2 text-sm" aria-label="Whose work">
          {[
            { href: "/", label: "Yours", on: !all },
            { href: "/?who=all", label: "Everyone's", on: all },
          ].map((t) => (
            <Link key={t.href} href={t.href} className={`rounded-full px-4 py-1.5 ${t.on ? "bg-navy text-sand" : "border border-line bg-card hover:border-navy"}`} aria-current={t.on ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}

      <Notes note={one(sp.note)} error={one(sp.error)} />

      {notes.length > 0 && (
        <section id="notes" className="flex scroll-mt-4 flex-col gap-2">
          <div>
            <h2 className="font-display text-xl text-navy">
              Notes for you <span className="font-sans text-sm text-muted">({notes.length})</span>
            </h2>
            <p className="text-xs text-muted">Press Seen once you have read one, and it leaves this list.</p>
          </div>
          <ul className="flex flex-col gap-2">
            {notes.map(({ note, inquiry, trip, customer }) => (
              <li key={note._id} className="flex items-start gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-sm">
                <form action={homeNoteSeenAction} className="pt-0.5">
                  {all && <input type="hidden" name="who" value="all" />}
                  <input type="hidden" name="noteId" value={note._id} />
                  <PendingButton pendingLabel="…" className="btn-line px-2 py-1 text-xs">
                    Seen
                  </PendingButton>
                </form>
                <span className="min-w-0 flex-1">
                  <span className="whitespace-pre-wrap">{note.text}</span>
                  <Link href={note.tripId ? `/trips/${note.tripId}#history` : `/inquiries/${note.inquiryId}#history`} className="block text-xs text-navy underline">
                    {trip ? `${trip.destinations} · ${trip.tripNo}` : inquiry ? `${inquiry.destinations} · ${inquiry.inquiryNo}` : note.tripId ? "The trip" : "The inquiry"}
                    {customer ? ` · ${customer.name}` : ""}
                  </Link>
                  <span className="block text-xs text-muted">
                    From {note.byName} · {sydney(note.at)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="tasks" className="flex scroll-mt-4 flex-col gap-2">
        <div>
          <h2 className="font-display text-xl text-navy">
            {all ? "Everyone's tasks" : "Your tasks"} <span className="font-sans text-sm text-muted">({tasks.length})</span>
          </h2>
          <p className="text-xs text-muted">Late ones first, then today&apos;s, then by day. Press Done when it is done.</p>
        </div>
        {tasks.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {tasks.map((r) => (
              <TaskLine key={r.task._id} row={r} today={today} me={user.uid} action={homeTaskDoneAction} hidden={hidden} showFor={all} showWhat />
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-line bg-card px-4 py-3 text-sm text-muted">{all ? "Nobody has an open task." : "No tasks for you."}</p>
        )}
        <details className="rounded-2xl border border-line bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm text-navy underline">Add a task</summary>
          <p className="mt-2 text-xs text-muted">For a task about one customer, inquiry or trip, add it on their page instead, so it is linked to them.</p>
          <form action={homeAddTaskAction} className="mt-3 flex max-w-md flex-col gap-3">
            {all && <input type="hidden" name="who" value="all" />}
            <label className="flex flex-col gap-1 text-xs text-muted">
              What to do
              <textarea className="field min-h-16" name="text" required minLength={2} maxLength={500} placeholder="Call Travel Dilse about next year's rates" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              For
              <select className="field" name="forId" defaultValue={user.uid} required>
                <PersonOptions team={team} me={user.uid} />
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              By (optional)
              <input className="field" type="date" name="dueOn" min={today} />
            </label>
            <div>
              <PendingButton pendingLabel="Adding…" className="btn-line">
                Add task
              </PendingButton>
            </div>
          </form>
        </details>
      </section>

      {open === 0 && (
        <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">
          {all
            ? "Nothing to follow up. When an inquiry comes in, add it straight away: paste the WhatsApp message and set the day to get back to them."
            : "None of your inquiries need following up. Inquiries you add, or that are handed to you, show here."}
        </p>
      )}

      {sections
        .filter((s) => s.rows.length > 0 || (s.empty && open > 0))
        .map((s) => (
          <section key={s.title} className="flex flex-col gap-2">
            <div>
              <h2 className="font-display text-xl text-navy">
                {s.title} <span className="font-sans text-sm text-muted">({s.rows.length})</span>
              </h2>
              <p className="text-xs text-muted">{s.hint}</p>
            </div>
            {s.rows.map((r) => (
              <InquiryLine key={r.doc._id} row={r} today={today} now={now} owner={ownerText(r)} />
            ))}
            {s.rows.length === 0 && <p className="rounded-2xl border border-line bg-card px-4 py-3 text-sm text-muted">{s.empty}</p>}
          </section>
        ))}

      {given.length > 0 && (
        <section className="flex flex-col gap-2">
          <div>
            <h2 className="font-display text-xl text-navy">
              Tasks you gave others <span className="font-sans text-sm text-muted">({given.length})</span>
            </h2>
            <p className="text-xs text-muted">Still open. They leave this list when the other person ticks them done.</p>
          </div>
          <ul className="flex flex-col gap-2">
            {given.map((r) => (
              <TaskLine key={r.task._id} row={r} today={today} me={user.uid} action={homeTaskDoneAction} hidden={hidden} showWhat />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
