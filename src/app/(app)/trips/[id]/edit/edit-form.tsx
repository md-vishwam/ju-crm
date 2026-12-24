"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveTripAction, type TripEditState } from "../../actions";

const Field = ({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) => (
  <label className={`flex flex-col gap-1 text-xs text-muted ${className}`}>
    {label}
    {children}
    {hint && <span>{hint}</span>}
  </label>
);

export interface TripEditStart {
  id: string;
  destinations: string;
  dateFrom: string;
  dateTo: string;
  tripType: string;
  departureCity: string;
  adults: string;
  children: string;
  source: string;
  referredBy: string;
  notes: string;
  travellerIds: string[];
}

/** The trip's details. When the form is refused (dates the wrong way round, say), what was typed stays in the boxes. */
export function EditTripForm({ start, travellers, customer, tripTypes, sources }: { start: TripEditStart; travellers: { id: string; label: string }[]; customer: { id: string; name: string }; tripTypes: [string, string][]; sources: [string, string][] }) {
  const [state, action, pending] = useActionState(saveTripAction, { n: 0 } as TripEditState);
  const v = (k: Exclude<keyof TripEditStart, "id" | "travellerIds">) => state.values?.[k] ?? start[k];
  const ticked = state.values ? state.values.travellerIds.split(",").filter(Boolean) : start.travellerIds;

  return (
    <form action={action} key={state.n} className="flex flex-col gap-5">
      <input type="hidden" name="id" value={start.id} />
      {state.error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {state.error} Nothing was saved. What you typed is still below.
        </p>
      )}
      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">The trip</h2>
        <Field label="Where">
          <input className="field" name="destinations" required minLength={2} maxLength={200} defaultValue={v("destinations")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Leaves on" hint="The status follows these dates.">
            <input className="field" type="date" name="dateFrom" required defaultValue={v("dateFrom")} />
          </Field>
          <Field label="Back on">
            <input className="field" type="date" name="dateTo" required defaultValue={v("dateTo")} />
          </Field>
        </div>
        <Field label="Leaving from (optional)" className="sm:max-w-xs">
          <input className="field" name="departureCity" maxLength={80} defaultValue={v("departureCity")} placeholder="Sydney" />
        </Field>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Adults">
            <input className="field" type="number" name="adults" min={0} max={99} inputMode="numeric" defaultValue={v("adults")} />
          </Field>
          <Field label="Children">
            <input className="field" type="number" name="children" min={0} max={30} inputMode="numeric" defaultValue={v("children")} />
          </Field>
          <Field label="Kind of trip">
            <select className="field" name="tripType" defaultValue={v("tripType")}>
              {tripTypes.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {travellers.length > 0 ? (
          <fieldset className="text-sm">
            <legend className="text-xs text-muted">Who is going</legend>
            <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
              {travellers.map((x) => (
                <label key={x.id} className="flex items-center gap-2">
                  <input type="checkbox" name="travellerIds" value={x.id} defaultChecked={ticked.includes(x.id)} /> {x.label}
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <p className="text-xs text-muted">
            To name who is going, add the travellers on{" "}
            <Link href={`/customers/${customer.id}`} className="text-navy underline">
              {customer.name}&apos;s page
            </Link>{" "}
            first, then tick them here.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="How they found Journeys Unlimited">
            <select className="field" name="source" defaultValue={v("source")}>
              {sources.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Who referred them" hint="Kept only for a referral.">
            <input className="field" name="referredBy" maxLength={120} defaultValue={v("referredBy")} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="field min-h-24" name="notes" maxLength={3000} defaultValue={v("notes")} />
        </Field>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn disabled:opacity-60" disabled={pending}>
          {pending ? "Saving…" : "Save trip"}
        </button>
        <Link href={`/trips/${start.id}`} className="text-sm text-muted underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
