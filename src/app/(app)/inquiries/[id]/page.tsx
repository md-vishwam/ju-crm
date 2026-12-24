import Link from "next/link";
import { notFound } from "next/navigation";
import { addInquiryTaskAction, addNoteAction, followUpAction, handOverAction, inquiryNoteSeenAction, inquiryTaskDoneAction, markLostAction, packagesSentAction, setStageAction, startTripAction } from "../actions";
import { CustomerVersions, SupplierRequests } from "./rounds";
import { History } from "@/components/history";
import { InquiryLine } from "@/components/inquiry-row";
import { PageHeader } from "@/components/page-header";
import { PendingButton } from "@/components/pending-button";
import { TeamBox } from "@/components/team-box";
import { Notes, one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { normalisePhone, whatsappLink } from "@/lib/contact";
import { staffLink } from "@/lib/customer-link";
import { emailEnabled } from "@/lib/email";
import { filesEnabled } from "@/lib/files";
import { customerInquiries, loadInquiry } from "@/lib/inquiries";
import {
  budgetText, datesText, daysInStage, daysText, FLIGHTS, followUpBucket, followUpText, formatDay, isOpen, KIND, LOST, nights, partyText, SOURCE, STAGE, STAGES, sydneyDay, TRIP_TYPE,
} from "@/lib/inquiry-rules";
import { firstName } from "@/lib/link-rules";
import { nightsText, sortForInquiry } from "@/lib/package-rules";
import { listPackages } from "@/lib/packages";
import { waitingOn } from "@/lib/round-rules";
import { loadRounds } from "@/lib/rounds";
import { listSuppliers } from "@/lib/suppliers";
import { doneTasks, listTeam, openTasks } from "@/lib/team";
import { ownerLabel, ownerOf } from "@/lib/team-rules";
import { travellerLabel } from "@/lib/traveller-label";
import type { InquiryStage } from "@/lib/types";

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
  const won = i.stage === "won";
  // The stage offered first is the next one along; a lost inquiry reopens at New. Won is not in the list: starting the trip does that.
  const order: InquiryStage[] = STAGES.filter((s) => s !== "lost" && s !== "won");
  const nextStage = open ? (order[order.indexOf(i.stage) + 1] ?? order[order.indexOf(i.stage) - 1]) : "new";
  // The supplier offered when the trip starts: the one whose answer the accepted quote was made from, or the only one asked.
  const accepted = rounds.versions.filter((v) => v.kind === "quote" && v.status === "accepted").sort((a, b) => b.no - a.no)[0];
  const asked = [...new Set(rounds.requests.filter((r) => r.status !== "cancelled").map((r) => r.supplierId))];
  const likelySupplier = rounds.requests.find((r) => r._id === accepted?.fromRequestId)?.supplierId ?? (asked.length === 1 ? asked[0] : "");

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
      <PageHeader
        back={{ href: "/inquiries", label: "Inquiries" }}
        title={i.destinations}
        badge={<span className={`pill ${stage.className}`}>{stage.label}</span>}
        about={
          <>
            {i.inquiryNo} · added {sydney(i.createdAt)} · looked after by {owner?._id === user.uid ? "you" : ownerLabel(i, team)}
            {open && ` · ${waiting === "us" ? "your move" : waiting === "supplier" ? "waiting on supplier" : "waiting on customer"} ${days === 0 ? "since today" : `for ${daysText(days)}`}`}
          </>
        }
        actions={
          won ? undefined : (
            <Link href={`/inquiries/${i._id}/edit`} className="btn-line">
              Edit
            </Link>
          )
        }
      />

      <Notes note={one(sp.note)} error={one(sp.error)} />

      {won && i.tripId && (
        <p className="rounded-xl border border-lime-300 bg-lime-50 px-4 py-3 text-sm text-lime-950">
          Won. This inquiry became trip {i.tripNo}, and is kept as it was. Money, documents and bookings are on the trip.{" "}
          <Link href={`/trips/${i.tripId}`} className="font-semibold underline">
            Open trip {i.tripNo}
          </Link>
        </p>
      )}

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
          <CustomerVersions inquiryId={i._id} open={open} stage={i.stage} today={today} filesEnabled={filesEnabled()} versions={rounds.versions} requests={rounds.requests} suppliers={suppliers} title={i.destinations} links={links} customer={{ firstName: firstName(customer.name), email: customer.email, phone }} emailOn={emailEnabled()} madeId={one(sp.made)} sentId={one(sp.sent)} />

          <History id={i._id} history={history} team={team} me={user.uid} actions={{ addNote: addNoteAction, noteSeen: inquiryNoteSeenAction }} placeholder="Called, left a message. Wants to add Munnar." />
        </div>

        <div className="order-2 flex min-w-0 flex-col gap-5 lg:order-none">
          {open && (
            <section id="won" className="scroll-mt-4 rounded-2xl border border-line bg-card p-5">
              <h2 className="font-display text-xl text-navy">Won?</h2>
              <p className="mt-1 text-sm text-muted">
                {i.stage === "quote_accepted" ? "The customer has accepted the quote. " : ""}
                When the customer goes ahead and the invoice is raised, start the trip. This inquiry closes as Won, and the money, documents and bookings are kept on the trip from then on.
              </p>
              <details className="mt-3" open={i.stage === "quote_accepted"}>
                <summary className="cursor-pointer text-sm text-navy underline">Won: start the trip</summary>
                <form action={startTripAction} className="mt-3 flex flex-col gap-3">
                  <input type="hidden" name="id" value={i._id} />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                      Leaves on
                      <input className="field" type="date" name="dateFrom" required defaultValue={i.dateFrom} />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                      Back on
                      <input className="field" type="date" name="dateTo" required defaultValue={i.dateTo} />
                    </label>
                  </div>
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    Supplier (optional)
                    <select className="field" name="supplierId" defaultValue={suppliers.some((s) => s._id === likelySupplier) ? likelySupplier : ""}>
                      <option value="">None or not on the list</option>
                      {suppliers.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-muted">
                    Supplier&apos;s reference (optional)
                    <input className="field" name="supplierRef" maxLength={60} placeholder="Their booking number" />
                  </label>
                  <div>
                    <PendingButton pendingLabel="Starting the trip…">Won: start the trip</PendingButton>
                  </div>
                </form>
              </details>
            </section>
          )}
          <TeamBox i={i} team={team} me={user.uid} open={open} today={today} tasks={tasks} done={done} actions={{ handOver: handOverAction, addTask: addInquiryTaskAction, taskDone: inquiryTaskDoneAction }} />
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
              <p className="mt-1 text-sm text-muted">This inquiry is closed, so there is nothing to follow up.{won ? " Anything still to do is a task on the trip." : ""}</p>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-card p-5">
            <h2 className="font-display text-xl text-navy">Stage</h2>
            <p className="mt-1 text-sm text-muted">
              {stage.hint}
              {i.stage === "lost" && i.lost && ` ${LOST[i.lost.reason]}.${i.lost.note ? ` ${i.lost.note}` : ""}`}
            </p>
            {!won && (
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
            )}
            {open && (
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
