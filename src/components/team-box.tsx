import { PendingButton } from "@/components/pending-button";
import { PersonOptions, TaskLine } from "@/components/team";
import { sydney } from "@/components/ui";
import type { TaskRow } from "@/lib/team";
import { type Member, ownerLabel, ownerOf } from "@/lib/team-rules";

type Action = (f: FormData) => Promise<void>;

/**
 * Who looks after an inquiry or a trip, handing it over, and its tasks. `i` is the inquiry or the
 * trip; `actions` are its own form actions. `open` is false once it is closed: the lists stay, the
 * forms go.
 */
export function TeamBox({ i, team, me, open, today, tasks, done, actions }: {
  i: { _id: string; ownerId?: string }; team: Member[]; me: string; open: boolean; today: string; tasks: TaskRow[]; done: TaskRow[]; actions: { handOver: Action; addTask: Action; taskDone: Action };
}) {
  const owner = ownerOf(i, team);
  const others = team.filter((m) => m._id !== owner?._id);
  return (
    <section id="team" className="scroll-mt-4 rounded-2xl border border-line bg-card p-5">
      <h2 className="font-display text-xl text-navy">Looked after by</h2>
      <p className="mt-1 text-sm">
        <span className="font-semibold">{owner?._id === me ? `${owner.name} (you)` : ownerLabel(i, team)}</span>
      </p>
      {open && others.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-navy underline">{owner ? "Hand over" : "Give it to someone"}</summary>
          <form action={actions.handOver} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="id" value={i._id} />
            <label className="flex flex-col gap-1 text-xs text-muted">
              To
              <select className="field" name="to" required defaultValue={others.length === 1 ? others[0]._id : ""}>
                <option value="" disabled>
                  Choose who
                </option>
                <PersonOptions team={others} me={me} />
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Where things stand (optional)
              <textarea className="field min-h-16" name="note" maxLength={1000} placeholder="Quote v2 sent on Monday. They want an answer on the Munnar hotel." />
            </label>
            <div>
              <PendingButton pendingLabel="Handing over…" className="btn-line">
                Hand over
              </PendingButton>
            </div>
          </form>
        </details>
      )}

      <h3 className="mt-5 border-t border-line pt-4 font-display text-lg text-navy">Tasks</h3>
      {tasks.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-2">
          {tasks.map((r) => (
            <TaskLine key={r.task._id} row={r} today={today} me={me} action={actions.taskDone} hidden={{ id: i._id }} />
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-muted">No open tasks.</p>
      )}
      {open && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-navy underline">Add a task</summary>
          <form action={actions.addTask} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="id" value={i._id} />
            <label className="flex flex-col gap-1 text-xs text-muted">
              What to do
              <textarea className="field min-h-16" name="text" required minLength={2} maxLength={500} placeholder="Ask Travel Dilse for the Munnar hotel options" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              For
              <select className="field" name="forId" defaultValue={me} required>
                <PersonOptions team={team} me={me} />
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
      )}
      {done.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted underline">Done ({done.length})</summary>
          <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
            {done.map((r) => (
              <li key={r.task._id}>
                <span className="line-through">{r.task.text}</span> · {r.task.doneByName} {r.task.doneAt ? sydney(r.task.doneAt, false) : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
