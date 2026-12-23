import Link from "next/link";
import { notFound } from "next/navigation";
import { saveTripAction } from "../../actions";
import { PageHeader } from "@/components/page-header";
import { PendingButton } from "@/components/pending-button";
import { Notes, one } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { SOURCE, sydneyDay, TRIP_TYPE } from "@/lib/inquiry-rules";
import { travellerLabel } from "@/lib/traveller-label";
import { loadTrip } from "@/lib/trips";

const Field = ({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) => (
  <label className={`flex flex-col gap-1 text-xs text-muted ${className}`}>
    {label}
    {children}
    {hint && <span>{hint}</span>}
  </label>
);

/** Changes a trip's details: where, when and who. Money, documents and the supplier are changed on the trip's own page. */
export default async function EditTripPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const found = await loadTrip(id);
  if (!found) notFound();
  const { trip: t, customer } = found;
  const today = sydneyDay(new Date());

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader back={{ href: `/trips/${t._id}`, label: t.tripNo }} title="Edit trip" about={`${customer.name} · ${t.tripNo}. Its money, documents and supplier are changed on the trip's page.`} />
      <Notes error={one(sp.error)} />
      <form action={saveTripAction} className="flex flex-col gap-5">
        <input type="hidden" name="id" value={t._id} />
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">The trip</h2>
          <Field label="Where">
            <input className="field" name="destinations" required minLength={2} maxLength={200} defaultValue={t.destinations} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Leaves on" hint="The status follows these dates.">
              <input className="field" type="date" name="dateFrom" required defaultValue={t.dateFrom} />
            </Field>
            <Field label="Back on">
              <input className="field" type="date" name="dateTo" required defaultValue={t.dateTo} />
            </Field>
          </div>
          <Field label="Leaving from (optional)" className="sm:max-w-xs">
            <input className="field" name="departureCity" maxLength={80} defaultValue={t.departureCity} placeholder="Sydney" />
          </Field>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field label="Adults">
              <input className="field" type="number" name="adults" min={0} max={99} inputMode="numeric" defaultValue={t.adults} />
            </Field>
            <Field label="Children">
              <input className="field" type="number" name="children" min={0} max={30} inputMode="numeric" defaultValue={t.children} />
            </Field>
            <Field label="Kind of trip">
              <select className="field" name="tripType" defaultValue={t.tripType}>
                {Object.entries(TRIP_TYPE).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {customer.travellers.length > 0 ? (
            <fieldset className="text-sm">
              <legend className="text-xs text-muted">Who is going</legend>
              <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
                {customer.travellers.map((x) => (
                  <label key={x.id} className="flex items-center gap-2">
                    <input type="checkbox" name="travellerIds" value={x.id} defaultChecked={t.travellerIds.includes(x.id)} /> {travellerLabel(x, today)}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="text-xs text-muted">
              To name who is going, add the travellers on{" "}
              <Link href={`/customers/${customer._id}`} className="text-navy underline">
                {customer.name}&apos;s page
              </Link>{" "}
              first, then tick them here.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="How they found Journeys Unlimited">
              <select className="field" name="source" defaultValue={t.source}>
                {Object.entries(SOURCE).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Who referred them" hint="Kept only for a referral.">
              <input className="field" name="referredBy" maxLength={120} defaultValue={t.referredBy} />
            </Field>
          </div>
          <Field label="Notes">
            <textarea className="field min-h-24" name="notes" maxLength={3000} defaultValue={t.notes} />
          </Field>
        </section>
        <div className="flex flex-wrap items-center gap-3">
          <PendingButton pendingLabel="Saving…">Save trip</PendingButton>
          <Link href={`/trips/${t._id}`} className="text-sm text-muted underline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
