import Link from "next/link";
import { notFound } from "next/navigation";
import { addTripNoteAction, addTripTaskAction, cancelTripAction, handOverTripAction, restoreTripAction, tripNoteSeenAction, tripTaskDoneAction, undoStartTripAction } from "../actions";
import { TripDocsBox } from "./trip-docs";
import { TripMoneyBox } from "./trip-money";
import { History } from "@/components/history";
import { PageHeader } from "@/components/page-header";
import { PendingButton } from "@/components/pending-button";
import { TeamBox } from "@/components/team-box";
import { TripLine } from "@/components/trip-row";
import { Notes, one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { normalisePhone, whatsappLink } from "@/lib/contact";
import { filesEnabled } from "@/lib/files";
import { datesText, nights, partyText, SOURCE, sydneyDay, TRIP_TYPE } from "@/lib/inquiry-rules";
import { optionLine } from "@/lib/quote-rules";
import { versionName } from "@/lib/round-rules";
import { listSuppliers } from "@/lib/suppliers";
import { doneTasks, listTeam, openTasks } from "@/lib/team";
import { ownerLabel, ownerOf } from "@/lib/team-rules";
import { travellerLabel } from "@/lib/traveller-label";
import { CANCEL_MONEY, canUndoStart, TRIP_STATUS, tripStatus, tripWhen } from "@/lib/trip-rules";
import type { CancelMoney } from "@/lib/types";
import { customerTrips, loadTrip } from "@/lib/trips";

/** One trip: its details, money, documents, who looks after it, its tasks and its history. */
export default async function TripPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const found = await loadTrip(id);
  if (!found) notFound();
  const { trip: t, customer, history, inquiry, quote } = found;
  const today = sydneyDay(new Date());
  const [suppliers, team, theirs] = await Promise.all([listSuppliers({ activeOnly: true }), listTeam(), customerTrips(customer._id)]);
  const [tasks, done] = await Promise.all([openTasks({ tripId: t._id }, today, team), doneTasks({ tripId: t._id }, team)]);
  const status = tripStatus(t, today);
  const s = TRIP_STATUS[status];
  const owner = ownerOf(t, team);
  const n = nights(t);
  const going = customer.travellers.filter((x) => t.travellerIds.includes(x.id));
  const phone = customer.phoneKey && customer.phone ? { key: customer.phoneKey, display: customer.phone } : customer.phone ? normalisePhone(customer.phone) : null;
  const wa = phone ? whatsappLink(phone) : null;
  const option = quote?.options?.find((o) => o.id === quote.acceptedOptionId);
  const others = theirs.filter((o) => o._id !== t._id);
  const when = tripWhen(t, today);
  // What the cancelled box says about the money, by what was said when it was cancelled.
  const afterCancel: Record<CancelMoney, string> = {
    refunded: "Everything was refunded, so the trip money is 0. Analytics counts it as a cancelled trip with no money.",
    kept: "Nothing was refunded, so the trip money is as it was, and Analytics still counts it.",
    change: "Part was kept. The trip money should show what was kept: Analytics counts what it shows.",
  };

  const facts: [string, React.ReactNode][] = [
    ["Dates", `${datesText(t)}${n !== undefined ? ` (${n} night${n === 1 ? "" : "s"})` : ""}`],
    ["Travellers", `${partyText(t)}${going.length ? `: ${going.map((x) => travellerLabel(x, today)).join("; ")}` : ""}`],
    ["Kind of trip", TRIP_TYPE[t.tripType]],
    ...(t.departureCity ? ([["Leaving from", t.departureCity]] as [string, React.ReactNode][]) : []),
    ["Supplier", t.supplierName ?? "Not recorded"],
    ["Supplier's reference", t.supplierRef ?? "Not recorded"],
    ["How they found us", `${SOURCE[t.source]}${t.referredBy ? ` (${t.referredBy})` : ""}`],
    [
      "Came from",
      inquiry ? (
        <Link href={`/inquiries/${inquiry._id}`} className="text-navy underline">
          Inquiry {inquiry.inquiryNo}
        </Link>
      ) : (
        "Added directly, with no inquiry"
      ),
    ],
    ...(quote
      ? ([
          [
            "Quote accepted",
            <Link key="q" href={`/inquiries/${quote.inquiryId}#versions`} className="text-navy underline">
              {versionName(quote)}
              {option && quote.currency ? ` · ${option.name}: ${optionLine(option, quote.currency)}` : ""}
            </Link>,
          ],
        ] as [string, React.ReactNode][])
      : []),
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <PageHeader
        back={{ href: "/trips", label: "Trips" }}
        title={t.destinations}
        badge={<span className={`pill ${s.className}`}>{s.label}</span>}
        about={
          <>
            {t.tripNo}
            {t.supplierRef ? ` · supplier ref ${t.supplierRef}` : ""} · {when[0].toLowerCase() + when.slice(1)} · looked after by {owner?._id === user.uid ? "you" : ownerLabel(t, team).replace("Nobody yet", "nobody yet")}
          </>
        }
        actions={
          <Link href={`/trips/${t._id}/edit`} className="btn-line">
            Edit
          </Link>
        }
      />

      <Notes note={one(sp.note)} error={one(sp.error)} />

      {/* On a phone the order is: the trip, its money and documents, then status and team, then the history. */}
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
            {t.notes && (
              <div className="mt-4">
                <h3 className="text-xs text-muted">Notes</h3>
                <p className="mt-1 text-sm whitespace-pre-wrap">{t.notes}</p>
              </div>
            )}
          </section>

          <TripMoneyBox t={t} suppliers={suppliers} ended={status === "travelled"} open={one(sp.money) === "open"} />
          <TripDocsBox t={t} isAdmin={user.role === "admin"} filesOn={filesEnabled()} />
          <History id={t._id} history={history} team={team} me={user.uid} actions={{ addNote: addTripNoteAction, noteSeen: tripNoteSeenAction }} placeholder="Hotel in Munnar confirmed. Balance due 10 Dec." stageWord="Status" />
        </div>

        <div className="order-2 flex min-w-0 flex-col gap-5 lg:order-none">
          <section id="status" className="scroll-mt-4 rounded-2xl border border-line bg-card p-5">
            <h2 className="font-display text-xl text-navy">Status</h2>
            <p className="mt-1 text-sm">
              <span className={`pill ${s.className}`}>{s.label}</span> <span className="text-muted">{tripWhen(t, today)}</span>
            </p>
            {t.cancelled ? (
              <>
                <p className="mt-2 text-sm">
                  {t.cancelled.reason}
                  <span className="block text-xs text-muted">
                    {t.cancelled.byName}, {sydney(t.cancelled.at)}
                  </span>
                </p>
                <p className="mt-2 text-xs text-muted">
                  The trip stays on record. {t.cancelled.money ? afterCancel[t.cancelled.money] : t.money ? "Analytics counts the trip money as it shows: change it if some was refunded." : "It has no money recorded, so Analytics leaves it out."}
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-navy underline">Cancelled by mistake?</summary>
                  <form action={restoreTripAction} className="mt-3 flex flex-col gap-2">
                    <input type="hidden" name="id" value={t._id} />
                    {t.cancelled.moneyBefore && <p className="text-xs text-muted">The trip money goes back to what it was before the cancellation.</p>}
                    <div>
                      <PendingButton pendingLabel="Saving…" className="btn-line">
                        Undo the cancellation
                      </PendingButton>
                    </div>
                  </form>
                </details>
              </>
            ) : (
              <>
                <p className="mt-2 text-xs text-muted">The status follows the dates: In progress until they leave, In transit while they travel, Travelled once they are back.</p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-red-800 underline">Cancel this trip</summary>
                  <form action={cancelTripAction} className="mt-3 flex flex-col gap-3">
                    <input type="hidden" name="id" value={t._id} />
                    <label className="flex flex-col gap-1 text-xs text-muted">
                      Why it was cancelled
                      <input className="field" name="reason" required minLength={3} maxLength={300} placeholder="Visa refused. Deposit kept by the supplier." />
                    </label>
                    {t.money && (
                      <fieldset className="flex flex-col gap-2 text-sm">
                        <legend className="text-xs text-muted">What happened to the money? Analytics counts whatever the trip money says.</legend>
                        {(Object.keys(CANCEL_MONEY) as CancelMoney[]).map((k) => (
                          <label key={k} className="mt-1 flex items-start gap-2">
                            <input type="radio" name="money" value={k} required className="mt-1" /> <span>{CANCEL_MONEY[k].label}</span>
                          </label>
                        ))}
                      </fieldset>
                    )}
                    <div>
                      <PendingButton pendingLabel="Cancelling…" className="btn-line">
                        Cancel the trip
                      </PendingButton>
                    </div>
                  </form>
                </details>
              </>
            )}
            {inquiry && canUndoStart(t) && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-navy underline">Started by mistake?</summary>
                <form action={undoStartTripAction} className="mt-3 flex flex-col gap-2">
                  <input type="hidden" name="id" value={t._id} />
                  <p className="text-xs text-muted">
                    This removes trip {t.tripNo} and opens inquiry {inquiry.inquiryNo} again as it was before Won. The trip&apos;s notes, history and tasks move back to the inquiry. It can be done only while the trip has no money and no documents.
                  </p>
                  <div>
                    <PendingButton pendingLabel="Undoing…" className="btn-line">
                      Undo: back to an inquiry
                    </PendingButton>
                  </div>
                </form>
              </details>
            )}
          </section>

          <TeamBox i={t} team={team} me={user.uid} open today={today} tasks={tasks} done={done} actions={{ handOver: handOverTripAction, addTask: addTripTaskAction, taskDone: tripTaskDoneAction }} />
        </div>
      </div>

      {others.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-display text-xl text-navy">Other trips of {customer.name}</h2>
          {others.map((o) => (
            <TripLine key={o._id} row={{ doc: o, customer }} today={today} showCustomer={false} />
          ))}
        </section>
      )}
    </div>
  );
}
