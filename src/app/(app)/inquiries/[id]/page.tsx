import Link from "next/link";
import { notFound } from "next/navigation";
import { addNoteAction, followUpAction, inquiryNoteSeenAction, markLostAction, packagesSentAction, setStageAction } from "../actions";
import { CustomerVersions, SupplierRequests } from "./rounds";
import { TeamBox } from "./team";
import { TripDocsBox } from "./trip-docs";
import { TripMoneyBox } from "./trip-money";
import { PersonOptions } from "@/components/team";
import { InquiryLine } from "@/components/inquiry-row";
import { PendingButton } from "@/components/pending-button";
import { Notes, one, sydney } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { normalisePhone, whatsappLink } from "@/lib/contact";
import { staffLink } from "@/lib/customer-link";
import { emailEnabled } from "@/lib/email";
import { filesEnabled } from "@/lib/files";
import { customerInquiries, loadInquiry } from "@/lib/inquiries";
import {
  budgetText, datesText, daysInStage, daysText, FLIGHTS, followUpBucket, followUpText, formatDay, isOpen, KIND, LOST, nights, partyText, SOURCE, STAGE, STAGES, sydneyDay, TRIP_TYPE,
} from "@/lib/inquiry-rules";
import { nightsText, sortForInquiry } from "@/lib/package-rules";
import { listPackages } from "@/lib/packages";
import { waitingOn } from "@/lib/round-rules";
import { loadRounds } from "@/lib/rounds";
import { listSuppliers } from "@/lib/suppliers";
import { doneTasks, listTeam, openTasks } from "@/lib/team";
import { ownerLabel, ownerOf } from "@/lib/team-rules";
import { travellerLabel } from "@/lib/traveller-label";
import type { InquiryStage } from "@/lib/types";

const KIND_STYLE: Record<string, string> = {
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
const KIND_LABEL: Record<string, string> = { created: "Added", stage: "Stage", follow_up: "Follow-up", note: "Note", edited: "Edit", packages: "Packages", supplier: "Supplier", version: "Version", handover: "Handover", task: "Task" };

/** One package to tick, with a link to open it. */
function PackageChoice({ id, name, about, match }: { id: string; name: string; about: string; match: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <label className="flex items-center gap-2">
        <input type="checkbox" name="packageIds" value={id} />
        <span className="font-medium">{name}</span>
      </label>
      <span className="text-xs text-muted">{about}</span>
      {match && <span className="pill bg-emerald-100 text-emerald-900">Same place</span>}
      <Link href={`/packages/${id}`} target="_blank" className="text-xs text-navy underline">
        Open
      </Link>
    </span>
  );
}

export default async function InquiryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const found = await loadInquiry(id);
  if (!found) notFound();
  const { inquiry: i, customer, history } = found;
  const [theirs, library, rounds, suppliers, team] = await Promise.all([customerInquiries(customer._id), listPackages({ activeOnly: true }), loadRounds(i._id), listSuppliers({ activeOnly: true }), listTeam()]);
  const others = theirs.filter((o) => o._id !== i._id);
  // Packages for the same places come first. A long library is folded away after them.
  const choices = sortForInquiry(library, i.destinations);
  const shown = choices.some((c) => c.match) ? choices.filter((c) => c.match) : choices.slice(0, 6);
  const folded = choices.filter((c) => !shown.includes(c));
  const sent = i.packagesSent ?? [];
  const now = new Date();
  const today = sydneyDay(now);
  const stage = STAGE[i.stage];
  const open = isOpen(i.stage);
  const waiting = waitingOn(i);
  // The private link for each version that is with the customer, to copy or email.
  const links = Object.fromEntries(await Promise.all(rounds.versions.filter((v) => v.status === "sent").map(async (v) => [v._id, await staffLink(v)] as const)));
  const days = daysInStage(i.stageSince, now);
  const [tasks, done] = await Promise.all([openTasks({ inquiryId: i._id }, today, team), doneTasks({ inquiryId: i._id }, team)]);
  const owner = ownerOf(i, team);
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
    ...(i.supplierName ? ([["Supplier used", i.supplierName]] as [string, string][]) : []),
    ["Came in by", `${SOURCE[i.source]}${i.referredBy ? ` (${i.referredBy})` : ""}`],
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <PageHeader
        back={{ href: "/inquiries", label: "Inquiries" }}
        title={i.destinations}
        badge={<span className={`pill ${stage.className}`}>{stage.label}</span>}
        about={
          <>
            {i.tripNo ? `${i.tripNo} · ` : ""}
            {i.inquiryNo}
            {i.supplierRef ? ` · supplier ref ${i.supplierRef}` : ""} · added {sydney(i.createdAt)} · looked after by {owner?._id === user.uid ? "you" : ownerLabel(i, team)}
            {open && ` · ${waiting === "us" ? "your move" : waiting === "supplier" ? "waiting on supplier" : "waiting on customer"} ${days === 0 ? "since today" : `for ${daysText(days)}`}`}
          </>
        }
        actions={
          <Link href={`/inquiries/${i._id}/edit`} className="btn-line">
            Edit
          </Link>
        }
      />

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

          <section className="order-1 min-w-0 rounded-2xl border border-line bg-card p-5 lg:order-none">
            <h2 className="font-display text-xl text-navy">Packages</h2>
            {sent.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {sent.map((s, n) => (
                  <li key={n}>
                    <Link href={`/packages/${s.packageId}`} className="font-medium text-navy underline">
                      {s.name}
                    </Link>
                    <span className="text-muted"> · sent {sydney(s.at, false)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">None sent yet.</p>
            )}
            {open && choices.length > 0 && (
              <form action={packagesSentAction} className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
                <input type="hidden" name="id" value={i._id} />
                <fieldset className="flex flex-col gap-2 text-sm">
                  <legend className="text-xs text-muted">Send the packages yourself for now (each has a file to download), then tick the ones you sent.</legend>
                  <div className="mt-2 flex flex-col gap-2">
                    {shown.map(({ pkg, match }) => (
                      <PackageChoice key={pkg._id} id={pkg._id} name={pkg.name} about={[pkg.destinations, nightsText(pkg.nights)].filter(Boolean).join(" · ")} match={match} />
                    ))}
                  </div>
                  {folded.length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-navy underline">
                        Show the other {folded.length} package{folded.length === 1 ? "" : "s"}
                      </summary>
                      <div className="mt-2 flex flex-col gap-2">
                        {folded.map(({ pkg }) => (
                          <PackageChoice key={pkg._id} id={pkg._id} name={pkg.name} about={[pkg.destinations, nightsText(pkg.nights)].filter(Boolean).join(" · ")} match={false} />
                        ))}
                      </div>
                    </details>
                  )}
                </fieldset>
                <div>
                  <PendingButton pendingLabel="Saving…" className="btn-line">
                    Mark as sent
                  </PendingButton>
                </div>
              </form>
            )}
            {open && choices.length === 0 && (
              <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
                There are no packages in the library yet.{" "}
                <Link href="/packages/new" className="text-navy underline">
                  Add one
                </Link>
              </p>
            )}
          </section>

          <SupplierRequests inquiryId={i._id} open={open} stage={i.stage} today={today} filesEnabled={filesEnabled()} requests={rounds.requests} suppliers={suppliers} />
          <CustomerVersions inquiryId={i._id} open={open} stage={i.stage} today={today} filesEnabled={filesEnabled()} versions={rounds.versions} requests={rounds.requests} title={i.destinations} links={links} customerEmail={customer.email} emailOn={emailEnabled()} />

          <section id="history" className="order-3 min-w-0 scroll-mt-4 rounded-2xl border border-line bg-card p-5 lg:order-none">
            <h2 className="font-display text-xl text-navy">History</h2>
            <form action={addNoteAction} className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="id" value={i._id} />
              <textarea className="field min-h-20" name="text" required minLength={2} maxLength={2000} placeholder="Called, left a message. Wants to add Munnar." aria-label="Note" />
              <div className="flex flex-wrap items-center gap-3">
                <PendingButton pendingLabel="Adding…" className="btn-line">
                  Add note
                </PendingButton>
                {team.length > 1 && (
                  <label className="flex items-center gap-2 text-xs text-muted">
                    For
                    <select className="field py-1 text-sm" name="forId" defaultValue="" aria-label="Who the note is for">
                      <option value="">Everyone</option>
                      <PersonOptions team={team.filter((m) => m._id !== user.uid)} me={user.uid} />
                    </select>
                  </label>
                )}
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
                      {h.forId && (
                        <>
                          {" · "}
                          <span className={h.forId === user.uid && !h.seenAt ? "font-semibold text-navy" : ""}>
                            {`For ${h.forId === user.uid ? "you" : h.forName}${h.seenAt ? `, seen ${sydney(h.seenAt)}` : ", not seen yet"}`}
                          </span>
                        </>
                      )}
                    </span>
                    {h.forId === user.uid && !h.seenAt && (
                      <form action={inquiryNoteSeenAction} className="mt-1">
                        <input type="hidden" name="id" value={i._id} />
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
        </div>

        <div className="order-2 flex min-w-0 flex-col gap-5 lg:order-none">
          {(i.stage === "travelled" || i.stage === "approved") && <TripMoneyBox i={i} suppliers={suppliers} today={today} />}
          <TripDocsBox i={i} isAdmin={user.role === "admin"} filesOn={filesEnabled()} />
          <TeamBox i={i} team={team} me={user.uid} open={open} today={today} tasks={tasks} done={done} />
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
