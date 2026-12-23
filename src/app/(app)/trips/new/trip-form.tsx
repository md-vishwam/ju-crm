"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveDirectTripAction, type TripFormState } from "./actions";
import { TripMoneyFields } from "@/components/trip-money-fields";

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="flex flex-col gap-1 text-xs text-muted">
    {label}
    {children}
    {hint && <span>{hint}</span>}
  </label>
);

/** A trip that was booked or taken outside the inquiry route, and its customer. With `customer` set, the trip is added to them. */
export function TripForm({ customer, suppliers, today }: { customer?: { id: string; name: string }; suppliers: { id: string; name: string; currency?: string }[]; today: string }) {
  const [state, action, pending] = useActionState(saveDirectTripAction, { n: 0 } as TripFormState);
  const v = (k: string, d = "") => state.values?.[k] ?? d;
  const [source, setSource] = useState(v("source", ""));
  const [dateTo, setDateTo] = useState(v("dateTo"));
  const [supplierId, setSupplierId] = useState(v("supplierId"));
  const line = (f: string) => ({ amount: v(`${f}Amount`), currency: v(`${f}Currency`) || undefined, rate: v(`${f}Rate`), rateSource: v(`${f}RateSource`), rateDate: v(`${f}RateDate`) });

  return (
    <form action={action} key={state.n} className="flex flex-col gap-5">
      {customer && <input type="hidden" name="customerId" value={customer.id} />}
      {state.error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {state.error}
        </p>
      )}

      {state.dup && (
        <section role="alert" className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
          <h2 className="font-display text-xl">This looks like someone already on file</h2>
          {state.dup.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="min-w-56 flex-1">
                <Link href={`/customers/${d.id}`} target="_blank" className="font-semibold underline">
                  {d.name}
                </Link>
                <span className="block text-xs">
                  {[d.phone, d.email].filter(Boolean).join(" · ")} · {d.all === 1 ? "1 trip or inquiry" : `${d.all} trips or inquiries`}
                </span>
              </span>
              <button name="dupChoice" value={`use:${d.id}`} className="btn" disabled={pending}>
                Add this trip to {d.name}
              </button>
            </div>
          ))}
          <div>
            <button name="dupChoice" value="new" className="btn-line" disabled={pending}>
              It&apos;s a different person: add as a new customer
            </button>
          </div>
        </section>
      )}

      {!customer && (
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Customer</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name">
              <input className="field" name="firstName" required maxLength={60} defaultValue={v("firstName")} />
            </Field>
            <Field label="Last name">
              <input className="field" name="lastName" maxLength={60} defaultValue={v("lastName")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone or WhatsApp">
              <input className="field" type="tel" name="phone" maxLength={40} defaultValue={v("phone")} />
            </Field>
            <Field label="Email">
              <input className="field" type="email" name="email" maxLength={200} defaultValue={v("email")} />
            </Field>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">The trip</h2>
        <Field label="Where they went or are going">
          <input className="field" name="destinations" required minLength={2} maxLength={200} placeholder="Kerala and Goa" defaultValue={v("destinations")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Leaves or left on">
            <input className="field" type="date" name="dateFrom" required defaultValue={v("dateFrom")} />
          </Field>
          <Field label="Back on">
            <input className="field" type="date" name="dateTo" required value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Adults">
            <input className="field" type="number" name="adults" min={0} max={99} inputMode="numeric" defaultValue={v("adults", "2")} />
          </Field>
          <Field label="Children">
            <input className="field" type="number" name="children" min={0} max={30} inputMode="numeric" defaultValue={v("children", "0")} />
          </Field>
          <Field label="Kind of trip">
            <select className="field" name="tripType" defaultValue={v("tripType", "holiday")}>
              <option value="holiday">Holiday</option>
              <option value="family_visit">Family visit</option>
              <option value="wedding">Wedding</option>
              <option value="pilgrimage">Pilgrimage</option>
              <option value="other">Other</option>
            </select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="How they found Journeys Unlimited">
            <select className="field" name="source" required value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="" disabled>
                Choose
              </option>
              <option value="referral">Referral</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="phone">Phone</option>
              <option value="website">Website</option>
              <option value="other">Other</option>
            </select>
          </Field>
          {source === "referral" && (
            <Field label="Who referred them">
              <input className="field" name="referredBy" maxLength={120} defaultValue={v("referredBy")} />
            </Field>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier used (optional)">
            <select className="field" name="supplierId" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">None or not on the list</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Supplier's reference (optional)" hint="Their booking number. Documents like the invoice are added on the trip's page, which opens after saving.">
            <input className="field" name="supplierRef" maxLength={60} defaultValue={v("supplierRef")} />
          </Field>
        </div>
        <Field label="Notes (optional)" hint="What they liked, what to do differently next time, family details worth remembering.">
          <textarea className="field min-h-24" name="notes" maxLength={3000} defaultValue={v("notes")} />
        </Field>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <div>
          <h2 className="font-display text-xl text-navy">Money</h2>
          <p className="text-xs text-muted">Each amount in the currency it was paid in. The AUD value is worked out with the exchange rate for the day they came back.</p>
        </div>
        <TripMoneyFields
          day={dateTo || undefined}
          costCurrency={suppliers.find((s) => s.id === supplierId)?.currency}
          start={{ revenue: line("revenue"), cost: v("costAmount") || v("costCurrency") ? line("cost") : undefined, commission: line("commission") }}
          paidTo={v("paidTo") === "supplier" ? "supplier" : undefined}
        />
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">Get in touch again</h2>
        <Field label="On (optional)" hint="Becomes a task for you on that day, to ask about their next trip.">
          <input className="field max-w-56" type="date" name="contactOn" min={today} defaultValue={v("contactOn")} />
        </Field>
      </section>

      {!state.dup && (
        <div>
          <button className="btn disabled:opacity-60" disabled={pending}>
            {pending ? "Saving…" : "Add trip"}
          </button>
        </div>
      )}
    </form>
  );
}
