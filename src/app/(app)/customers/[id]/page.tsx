import Link from "next/link";
import { notFound } from "next/navigation";
import { addTravellerAction, saveCustomerAction, saveTravellerAction } from "../actions";
import { InquiryLine } from "@/components/inquiry-row";
import { PendingButton } from "@/components/pending-button";
import { Notes, one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { normalisePhone, whatsappLink } from "@/lib/contact";
import { loadCustomer } from "@/lib/customers";
import { customerInquiries } from "@/lib/inquiries";
import { ageNow, formatDay, sydneyDay } from "@/lib/inquiry-rules";

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const c = await loadCustomer(id);
  if (!c) notFound();
  const inquiries = await customerInquiries(c._id);
  const now = new Date();
  const today = sydneyDay(now);
  const phone = c.phoneKey && c.phone ? { key: c.phoneKey, display: c.phone } : c.phone ? normalisePhone(c.phone) : null;
  const wa = phone ? whatsappLink(phone) : null;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link href="/customers" className="text-sm text-muted underline">
          ← Customers
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl text-navy">{c.name}</h1>
          <Link href={`/inquiries/new?customer=${c._id}`} className="btn ml-auto">
            + Add an inquiry
          </Link>
        </div>
        <p className="text-sm text-muted">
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
        </p>
      </div>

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

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Details</h2>
          <form action={saveCustomerAction} className="mt-3 grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={c._id} />
            <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
              Name
              <input className="field" name="name" defaultValue={c.name} required minLength={2} maxLength={120} autoComplete="off" />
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

        <section className="min-w-0 rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Travellers</h2>
          <p className="mt-1 text-xs text-muted">The people who travel with {c.name.split(" ")[0]}. Add {c.name.split(" ")[0]} too if they travel. Pick who is going on each inquiry.</p>
          <div className="mt-3 flex flex-col gap-3">
            {c.travellers.map((t) => {
              const age = ageNow(t, today);
              return (
                <form key={t.id} action={saveTravellerAction} className="grid grid-cols-[minmax(0,1fr)_6.5rem_4.5rem] items-end gap-2 border-b border-line pb-3">
                  <input type="hidden" name="id" value={c._id} />
                  <input type="hidden" name="travellerId" value={t.id} />
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    Name
                    <input className="field" name="name" defaultValue={t.name} required minLength={2} maxLength={120} autoComplete="off" />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    Relation
                    <input className="field" name="relation" defaultValue={t.relation} maxLength={60} autoComplete="off" />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    Age
                    <input className="field" type="number" name="age" defaultValue={t.age} min={0} max={110} inputMode="numeric" />
                  </label>
                  <div className="col-span-3 flex flex-wrap items-center gap-3 text-xs">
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
            <form action={addTravellerAction} className="grid grid-cols-[minmax(0,1fr)_6.5rem_4.5rem] items-end gap-2">
              <input type="hidden" name="id" value={c._id} />
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Name
                <input className="field" name="name" required minLength={2} maxLength={120} autoComplete="off" />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Relation
                <input className="field" name="relation" maxLength={60} placeholder="Wife" autoComplete="off" />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Age
                <input className="field" type="number" name="age" min={0} max={110} inputMode="numeric" />
              </label>
              <div className="col-span-3">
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
