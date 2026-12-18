import Link from "next/link";
import { notFound } from "next/navigation";
import { addNoteAction, followUpAction, markLostAction, setStageAction } from "../actions";
import { InquiryLine } from "@/components/inquiry-row";
import { PendingButton } from "@/components/pending-button";
import { Notes, one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { normalisePhone, whatsappLink } from "@/lib/contact";
import { customerInquiries, loadInquiry } from "@/lib/inquiries";
import {
  budgetText, datesText, daysInStage, daysText, FLIGHTS, followUpBucket, followUpText, formatDay, isOpen, KIND, LOST, nights, partyText, SOURCE, STAGE, STAGES, sydneyDay, TRIP_TYPE, WAITING_ON,
} from "@/lib/inquiry-rules";
import { travellerLabel } from "@/lib/traveller-label";
import type { InquiryStage } from "@/lib/types";

const KIND_STYLE: Record<string, string> = {
  created: "bg-sky-100 text-sky-900",
  stage: "bg-indigo-100 text-indigo-900",
  follow_up: "bg-amber-100 text-amber-900",
  note: "bg-emerald-100 text-emerald-900",
  edited: "bg-slate-200 text-slate-700",
};
const KIND_LABEL: Record<string, string> = { created: "Added", stage: "Stage", follow_up: "Follow-up", note: "Note", edited: "Edit" };

export default async function InquiryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const found = await loadInquiry(id);
  if (!found) notFound();
  const { inquiry: i, customer, history } = found;
  const others = (await customerInquiries(customer._id)).filter((o) => o._id !== i._id);
  const now = new Date();
  const today = sydneyDay(now);
  const stage = STAGE[i.stage];
  const open = isOpen(i.stage);
  const waiting = WAITING_ON[i.stage];
  const days = daysInStage(i.stageSince, now);
  const n = nights(i);
  const going = customer.travellers.filter((t) => i.travellerIds.includes(t.id));
  const phone = customer.phoneKey && customer.phone ? { key: customer.phoneKey, display: customer.phone } : customer.phone ? normalisePhone(customer.phone) : null;
  const wa = phone ? whatsappLink(phone) : null;
  const bucket = followUpBucket(i.followUpOn, today);
  // The stage offered first is the next one along; a closed inquiry reopens at New.
  const order: InquiryStage[] = STAGES.filter((s) => s !== "lost");
  const nextStage = open ? (order[order.indexOf(i.stage) + 1] ?? "approved") : "new";

  const facts: [string, string][] = [
    ["Dates", `${datesText(i)}${n !== undefined ? ` (${n} night${n === 1 ? "" : "s"})` : ""}`],
    ["Travellers", `${partyText(i)}${going.length ? `: ${going.map((t) => travellerLabel(t, today)).join("; ")}` : ""}`],
    ["Budget", budgetText(i)],
    ["Leaving from", i.departureCity ?? "Not known yet"],
    ["Flights needed", FLIGHTS[i.flights]],
    ["Kind of trip", TRIP_TYPE[i.tripType]],
    ["What they want", KIND[i.kind]],
    ["Came in by", `${SOURCE[i.source]}${i.referredBy ? ` (${i.referredBy})` : ""}`],
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link href="/inquiries" className="text-sm text-muted underline">
          ← Inquiries
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-3xl text-navy">{i.destinations}</h1>
          <span className={`pill ${stage.className}`}>{stage.label}</span>
          <Link href={`/inquiries/${i._id}/edit`} className="btn-line ml-auto">
            Edit
          </Link>
        </div>
        <p className="text-sm text-muted">
          {i.inquiryNo} · added {sydney(i.createdAt)}
          {open && ` · ${waiting === "us" ? "your move" : waiting === "supplier" ? "waiting on supplier" : "waiting on customer"} ${days === 0 ? "since today" : `for ${daysText(days)}`}`}
        </p>
      </div>

      <Notes note={one(sp.note)} error={one(sp.error)} />

      {/* On a phone the order is: the trip, then the follow-up and stage, then the history. */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-5">
          <section className="order-1 min-w-0 rounded-2xl border border-line bg-card p-5 lg:order-none">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="font-display text-xl text-navy">
                <Link href={`/customers/${customer._id}`} className="underline">
                  {customer.name}
                </Link>
              </h2>
              <span className="text-sm">
                {customer.phone}
                {wa && (
                  <>
                    {" "}
                    <a href={wa} target="_blank" rel="noreferrer" className="text-gold-ink underline">
                      WhatsApp
                    </a>
                  </>
                )}
              </span>
              {customer.email && (
                <a href={`mailto:${customer.email}`} className="text-sm text-gold-ink underline">
                  {customer.email}
                </a>
              )}
            </div>
            <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {i.message && (
              <div className="mt-4">
                <h3 className="text-xs text-muted">What they wrote</h3>
                <p className="mt-1 rounded-lg bg-sand px-3 py-2 text-sm whitespace-pre-wrap">{i.message}</p>
              </div>
            )}
            {i.notes && (
              <div className="mt-4">
                <h3 className="text-xs text-muted">Notes</h3>
                <p className="mt-1 text-sm whitespace-pre-wrap">{i.notes}</p>
              </div>
            )}
          </section>

          <section className="order-3 min-w-0 rounded-2xl border border-line bg-card p-5 lg:order-none">
            <h2 className="font-display text-xl text-navy">History</h2>
            <form action={addNoteAction} className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="id" value={i._id} />
              <textarea className="field min-h-20" name="text" required minLength={2} maxLength={2000} placeholder="Called, left a message. Wants to add Munnar." aria-label="Note" />
              <div>
                <PendingButton pendingLabel="Adding…" className="btn-line">
                  Add note
                </PendingButton>
              </div>
            </form>
            <ol className="mt-4 flex flex-col gap-3">
              {history.map((h) => (
                <li key={h._id} className="flex gap-3 text-sm">
                  <span className={`pill h-fit ${KIND_STYLE[h.kind]}`}>{KIND_LABEL[h.kind]}</span>
                  <span className="flex-1">
                    <span className="whitespace-pre-wrap">{h.text}</span>
                    <span className="block text-xs text-muted">
                      {sydney(h.at)} · {h.byName}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="order-2 flex min-w-0 flex-col gap-5 lg:order-none">
          <section className="rounded-2xl border border-line bg-card p-5">
            <h2 className="font-display text-xl text-navy">Next follow-up</h2>
            {open ? (
              <>
                <p className={`mt-1 text-sm ${bucket === "overdue" ? "font-semibold text-red-800" : bucket === "today" ? "font-semibold text-amber-800" : "text-muted"}`}>
                  {i.followUpOn ? `${followUpText(i.followUpOn, today)} · ${formatDay(i.followUpOn, { weekday: true })}` : "No day set."}
                </p>
                <form action={followUpAction} className="mt-3 flex flex-col gap-3">
                  <input type="hidden" name="id" value={i._id} />
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    When
                    <input className="field" type="date" name="on" defaultValue={i.followUpOn} min={today} required />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    What to do
                    <input className="field" name="note" defaultValue={i.followUpNote} maxLength={300} placeholder="Chase the supplier" />
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <PendingButton pendingLabel="Saving…">Save follow-up</PendingButton>
                    {i.followUpOn && (
                      <button name="clear" value="1" formNoValidate className="text-sm text-muted underline">
                        Clear
                      </button>
                    )}
                  </div>
                </form>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted">This inquiry is closed, so there is nothing to follow up.</p>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-card p-5">
            <h2 className="font-display text-xl text-navy">Stage</h2>
            <p className="mt-1 text-sm text-muted">
              {stage.hint}
              {i.stage === "lost" && i.lost && ` ${LOST[i.lost.reason]}.${i.lost.note ? ` ${i.lost.note}` : ""}`}
            </p>
            <form action={setStageAction} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={i._id} />
              <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs text-muted">
                {open ? "Move to" : "Reopen at"}
                <select className="field" name="stage" defaultValue={nextStage}>
                  {order
                    .filter((s) => s !== i.stage)
                    .map((s) => (
                    <option key={s} value={s}>
                      {STAGE[s].label}
                    </option>
                  ))}
                </select>
              </label>
              <PendingButton pendingLabel="Moving…" className="btn-line">
                {open ? "Move" : "Reopen"}
              </PendingButton>
            </form>
            {i.stage !== "lost" && (
              <form action={markLostAction} className="mt-5 flex flex-col gap-2 border-t border-line pt-4">
                <input type="hidden" name="id" value={i._id} />
                <label className="flex flex-col gap-1 text-xs text-muted">
                  Not going ahead? Say why
                  <select className="field" name="reason" defaultValue="" required>
                    <option value="" disabled>
                      Choose a reason
                    </option>
                    {Object.entries(LOST).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <input className="field" name="note" maxLength={300} placeholder="A few words (optional)" aria-label="More about why" />
                <div>
                  <button className="text-sm text-red-800 underline">Mark as lost</button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>

      {others.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-display text-xl text-navy">Other inquiries from {customer.name}</h2>
          {others.map((o) => (
            <InquiryLine key={o._id} row={{ doc: o, customer }} today={today} now={now} showCustomer={false} />
          ))}
        </section>
      )}
    </div>
  );
}
