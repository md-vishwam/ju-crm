import { PendingButton } from "@/components/pending-button";
import { PersonOptions } from "@/components/team";
import { sydney } from "@/components/ui";
import type { Member } from "@/lib/team-rules";
import type { ActivityDoc } from "@/lib/types";

const KIND_STYLE: Record<ActivityDoc["kind"], string> = {
  created: "bg-sky-100 text-sky-900",
  stage: "bg-indigo-100 text-indigo-900",
  follow_up: "bg-amber-100 text-amber-900",
  note: "bg-emerald-100 text-emerald-900",
  edited: "bg-slate-200 text-slate-700",
  packages: "bg-violet-100 text-violet-900",
  supplier: "bg-amber-100 text-amber-900",
  version: "bg-teal-100 text-teal-900",
  handover: "bg-rose-100 text-rose-900",
  task: "bg-lime-100 text-lime-900",
};
const KIND_LABEL: Record<ActivityDoc["kind"], string> = { created: "Added", stage: "Stage", follow_up: "Follow-up", note: "Note", edited: "Edit", packages: "Packages", supplier: "Supplier", version: "Version", handover: "Handover", task: "Task" };

type Action = (f: FormData) => Promise<void>;

/**
 * The history of an inquiry or a trip, newest first, with the box to add a note (for everyone, or
 * for one person, who then sees it on their Follow-ups until they press Seen). `id` is the
 * inquiry's or the trip's; `stageWord` is what a change of stage is called there.
 */
export function History({ id, history, team, me, actions, placeholder, stageWord = "Stage" }: {
  id: string; history: ActivityDoc[]; team: Member[]; me: string; actions: { addNote: Action; noteSeen: Action }; placeholder: string; stageWord?: string;
}) {
  return (
    <section id="history" className="order-3 min-w-0 scroll-mt-4 rounded-2xl border border-line bg-card p-5 lg:order-none">
      <h2 className="font-display text-xl text-navy">History</h2>
      <form action={actions.addNote} className="mt-3 flex flex-col gap-2">
        <input type="hidden" name="id" value={id} />
        <textarea className="field min-h-20" name="text" required minLength={2} maxLength={2000} placeholder={placeholder} aria-label="Note" />
        <div className="flex flex-wrap items-center gap-3">
          <PendingButton pendingLabel="Adding…" className="btn-line">
            Add note
          </PendingButton>
          {team.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-muted">
              For
              <select className="field py-1 text-sm" name="forId" defaultValue="" aria-label="Who the note is for">
                <option value="">Everyone</option>
                <PersonOptions team={team.filter((m) => m._id !== me)} me={me} />
              </select>
            </label>
          )}
        </div>
      </form>
      <ol className="mt-4 flex flex-col gap-3">
        {history.map((h) => (
          <li key={h._id} className="flex gap-3 text-sm">
            <span className={`pill h-fit ${KIND_STYLE[h.kind]}`}>{h.kind === "stage" ? stageWord : KIND_LABEL[h.kind]}</span>
            <span className="flex-1">
              <span className="whitespace-pre-wrap">{h.text}</span>
              <span className="block text-xs text-muted">
                {sydney(h.at)} · {h.byName}
                {h.forId && (
                  <>
                    {" · "}
                    <span className={h.forId === me && !h.seenAt ? "font-semibold text-navy" : ""}>{`For ${h.forId === me ? "you" : h.forName}${h.seenAt ? `, seen ${sydney(h.seenAt)}` : ", not seen yet"}`}</span>
                  </>
                )}
              </span>
              {h.forId === me && !h.seenAt && (
                <form action={actions.noteSeen} className="mt-1">
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="noteId" value={h._id} />
                  <PendingButton pendingLabel="…" className="btn-line px-2 py-1 text-xs">
                    Seen
                  </PendingButton>
                </form>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
