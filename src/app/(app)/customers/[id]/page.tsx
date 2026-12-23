import Link from "next/link";
import { notFound } from "next/navigation";
import { addCustomerTaskAction, addTravellerAction, customerTaskDoneAction, handOverCustomerAction, saveCustomerAction, saveTravellerAction } from "../actions";
import { PersonOptions, TaskLine } from "@/components/team";
import { InquiryLine } from "@/components/inquiry-row";
import { PendingButton } from "@/components/pending-button";
import { TripLine } from "@/components/trip-row";
import { Notes, one, sydney } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { normalisePhone, whatsappLink } from "@/lib/contact";
import { loadCustomer } from "@/lib/customers";
import { customerInquiries } from "@/lib/inquiries";
import { ageNow, formatDay, isOpen, sydneyDay } from "@/lib/inquiry-rules";
import { nameParts } from "@/lib/names";
import { listTeam, openTasks } from "@/lib/team";
import { ownerLabel } from "@/lib/team-rules";
import { isLive } from "@/lib/trip-rules";
import { customerTrips } from "@/lib/trips";

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const c = await loadCustomer(id);
  if (!c) notFound();
  const now = new Date();
  const today = sydneyDay(now);
  const [inquiries, trips, team] = await Promise.all([customerInquiries(c._id), customerTrips(c._id), listTeam()]);
  const tasks = await openTasks({ customerId: c._id }, today, team);
  const openOnes = inquiries.filter((i) => isOpen(i.stage));
  // Trips that have not finished still have someone looking after them.
  const liveTrips = trips.filter((t) => isLive(t, today));
  const inHand = openOnes.length + liveTrips.length;
  const owners = [...new Set([...openOnes, ...liveTrips].map((x) => ownerLabel(x, team)))];
  const phone = c.phoneKey && c.phone ? { key: c.phoneKey, display: c.phone } : c.phone ? normalisePhone(c.phone) : null;
  const wa = phone ? whatsappLink(phone) : null;
  const [first, last] = nameParts(c);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <PageHeader
        back={{ href: "/customers", label: "Customers" }}
        title={c.name}
        about={
          <>
            Customer since {sydney(c.createdAt, false)}
            {wa && (
              <>
                {" · "}
                <a href={wa} target="_blank" rel="noreferrer" className="text-gold-ink underline">
                  Open WhatsApp
                </a>
              </>
            )}
            {c.email && (
              <>
                {" · "}
                <a href={`mailto:${c.email}`} className="text-gold-ink underline">
                  Email
                </a>
              </>
            )}
          </>
        }
        actions={
          <>
            <Link href={`/trips/new?customer=${c._id}`} className="btn-line">
              + Add a past or booked trip
            </Link>
            <Link href={`/inquiries/new?customer=${c._id}`} className="btn">
              + Add an inquiry
            </Link>
          </>
        }
      />

      <Notes note={one(sp.note)} error={one(sp.error)} />

      <section className="flex flex-col gap-2">
        <h2 className="font-display text-xl text-navy">
          Inquiries <span className="font-sans text-sm text-muted">({inquiries.length})</span>
        </h2>
        {inquiries.map((i) => (
          <InquiryLine key={i._id} row={{ doc: i, customer: c }} today={today} now={now} showCustomer={false} />
        ))}
        {inquiries.length === 0 && <p className="rounded-2xl border border-line bg-card px-4 py-3 text-sm text-muted">No inquiries.</p>}
      </section>

      <section id="trips" className="flex scroll-mt-4 flex-col gap-2">
        <h2 className="font-display text-xl text-navy">
          Trips <span className="font-sans text-sm text-muted">({trips.length})</span>
        </h2>
        {trips.map((t) => (
          <TripLine key={t._id} row={{ doc: t, customer: c }} today={today} showCustomer={false} />
        ))}
        {trips.length === 0 && <p className="rounded-2xl border border-line bg-card px-4 py-3 text-sm text-muted">No trips. A trip starts when an inquiry is won, or add one that is already booked with + Add a past or booked trip.</p>}
      </section>

      <section id="team" className="scroll-mt-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">Team</h2>
        <p className="mt-1 text-sm">
          {inHand === 0 ? "No open inquiries or unfinished trips, so nobody is looking after this customer right now." : `Looked after by ${owners.join(" and ")}.`}
        </p>
        {inHand > 0 && team.length > 1 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm text-navy underline">Hand over this customer</summary>
            <form action={handOverCustomerAction} className="mt-3 flex max-w-md flex-col gap-3">
              <input type="hidden" name="id" value={c._id} />
              <p className="text-xs text-muted">
                {inHand === 1 ? "Their open inquiry or unfinished trip goes" : `All ${inHand} of their open inquiries and unfinished trips go`} to the person you choose, with your note in each history.
              </p>
              <label className="flex flex-col gap-1 text-xs text-muted">
                To
                <select className="field" name="to" required defaultValue="">
                  <option value="" disabled>
                    Choose who
                  </option>
                  <PersonOptions team={team} me={user.uid} />
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">
                Where things stand (optional)
                <textarea className="field min-h-16" name="note" maxLength={1000} placeholder="Prefers WhatsApp after 6pm. Waiting on the Kerala quote." />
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
              <TaskLine key={r.task._id} row={r} today={today} me={user.uid} action={customerTaskDoneAction} hidden={{ id: c._id }} showWhat={!!r.inquiry || !!r.trip} />
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">No open tasks for this customer.</p>
        )}
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-navy underline">Add a task</summary>
          <form action={addCustomerTaskAction} className="mt-3 flex max-w-md flex-col gap-3">
            <input type="hidden" name="id" value={c._id} />
            <label className="flex flex-col gap-1 text-xs text-muted">
              What to do
              <textarea className="field min-h-16" name="text" required minLength={2} maxLength={500} placeholder="Call to ask about their parents' travel dates" />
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

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Details</h2>
          <form action={saveCustomerAction} className="mt-3 grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={c._id} />
            <label className="flex flex-col gap-1 text-sm font-medium">
              First name
              <input className="field" name="firstName" defaultValue={first} required maxLength={60} autoComplete="off" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Last name
              <input className="field" name="lastName" defaultValue={last} maxLength={60} autoComplete="off" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Phone
              <input className="field" name="phone" defaultValue={c.phone} maxLength={40} inputMode="tel" autoComplete="off" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Email
              <input className="field" type="email" name="email" defaultValue={c.email} maxLength={200} autoComplete="off" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
              Where they live
              <input className="field" name="suburb" defaultValue={c.suburb} maxLength={120} placeholder="Parramatta" autoComplete="off" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
              Notes
              <textarea className="field min-h-20" name="notes" defaultValue={c.notes} maxLength={2000} placeholder="Vegetarian. Prefers calls after 6pm." />
            </label>
            <div className="sm:col-span-2">
              <PendingButton pendingLabel="Saving…">Save details</PendingButton>
            </div>
          </form>
        </section>

        <section className="min-w-0 self-start rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Travellers</h2>
          <p className="mt-1 text-xs text-muted">The people who travel with {first}. Add {first} too if they travel. Pick who is going on each inquiry.</p>
          <div className="mt-3 flex flex-col gap-3">
            {c.travellers.map((t) => {
              const age = ageNow(t, today);
              return (
                <form key={t.id} action={saveTravellerAction} className="grid grid-cols-2 items-end gap-2 border-b border-line pb-3">
                  <input type="hidden" name="id" value={c._id} />
                  <input type="hidden" name="travellerId" value={t.id} />
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    First name
                    <input className="field" name="firstName" defaultValue={nameParts(t)[0]} required maxLength={60} autoComplete="off" />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    Last name
                    <input className="field" name="lastName" defaultValue={nameParts(t)[1]} maxLength={60} autoComplete="off" />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    Relation
                    <input className="field" name="relation" defaultValue={t.relation} maxLength={60} autoComplete="off" />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    Age
                    <input className="field" type="number" name="age" defaultValue={t.age} min={0} max={110} inputMode="numeric" />
                  </label>
                  <div className="col-span-2 flex flex-wrap items-center gap-3 text-xs">
                    <button className="text-navy underline">Save</button>
                    <button name="remove" value="1" formNoValidate className="text-red-800 underline">
                      Remove
                    </button>
                    {t.age !== undefined && t.ageNotedOn && (
                      <span className="text-muted">
                        Age given on {formatDay(t.ageNotedOn)}
                        {age !== t.age && `, so about ${age} now`}
                      </span>
                    )}
                  </div>
                </form>
              );
            })}
            <form action={addTravellerAction} className="grid grid-cols-2 items-end gap-2">
              <input type="hidden" name="id" value={c._id} />
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                First name
                <input className="field" name="firstName" required maxLength={60} autoComplete="off" />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Last name
                <input className="field" name="lastName" maxLength={60} autoComplete="off" />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Relation
                <input className="field" name="relation" maxLength={60} placeholder="Wife" autoComplete="off" />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Age
                <input className="field" type="number" name="age" min={0} max={110} inputMode="numeric" />
              </label>
              <div className="col-span-2">
                <PendingButton pendingLabel="Adding…" className="btn-line">
                  Add traveller
                </PendingButton>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
