"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveInquiryAction, type InquiryFormState } from "@/app/(app)/inquiries/actions";
import { FLIGHTS, KIND, SOURCE, TRIP_TYPE } from "@/lib/inquiry-rules";

type Values = Record<string, string | string[] | undefined>;

const Field = ({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) => (
  <label className={`flex flex-col gap-1 text-sm font-medium ${className}`}>
    {label}
    {children}
    {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
  </label>
);

const options = (o: Record<string, string>) =>
  Object.entries(o).map(([k, label]) => (
    <option key={k} value={k}>
      {label}
    </option>
  ));

interface Props {
  mode: "new" | "edit";
  /** Editing: the inquiry. */
  inquiryId?: string;
  /** New, for a customer who is already on file. */
  customer?: { id: string; name: string };
  travellers: { id: string; label: string }[];
  initial: Values;
  cancelHref: string;
}

/**
 * The inquiry form, for adding (with the customer's details) and for editing.
 * What was typed comes back from the server with any problem, so nothing has to be typed twice.
 */
export function InquiryForm({ mode, inquiryId, customer, travellers, initial, cancelHref }: Props) {
  const [state, action, pending] = useActionState(saveInquiryAction, { n: 0 } as InquiryFormState);
  const values: Values = state.values ?? initial;
  const v = (k: string) => {
    const x = values[k];
    return typeof x === "string" ? x : "";
  };
  const picked = new Set(Array.isArray(values.travellerIds) ? values.travellerIds : typeof values.travellerIds === "string" ? [values.travellerIds] : []);

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="mode" value={mode} />
      {inquiryId && <input type="hidden" name="inquiryId" value={inquiryId} />}
      {customer && <input type="hidden" name="customerId" value={customer.id} />}

      {/* Remounting on each answer from the server puts back what was typed. */}
      <div key={state.n} className="flex flex-col gap-5">
        {mode === "new" && (
          <section className="rounded-2xl border border-line bg-card p-5">
            <h2 className="font-display text-xl text-navy">Customer</h2>
            {customer ? (
              <p className="mt-2 text-sm">
                For{" "}
                <Link href={`/customers/${customer.id}`} className="font-semibold text-navy underline">
                  {customer.name}
                </Link>
                , who is already a customer.
              </p>
            ) : (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Field label="First name">
                  <input className="field" name="firstName" defaultValue={v("firstName")} required maxLength={60} autoComplete="off" />
                </Field>
                <Field label="Last name">
                  <input className="field" name="lastName" defaultValue={v("lastName")} maxLength={60} autoComplete="off" />
                </Field>
                <Field label="Phone" hint="Phone or email: at least one.">
                  <input className="field" name="phone" defaultValue={v("phone")} maxLength={40} inputMode="tel" autoComplete="off" />
                </Field>
                <Field label="Email">
                  <input className="field" type="email" name="email" defaultValue={v("email")} maxLength={200} autoComplete="off" />
                </Field>
              </div>
            )}
          </section>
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
                  {" · "}
                  {[d.phone, d.email].filter(Boolean).join(" · ")}
                  {" · "}
                  {d.all === 0 ? "no inquiries yet" : `${d.all} ${d.all === 1 ? "inquiry" : "inquiries"}, ${d.open} open`}
                </span>
                <button name="dupChoice" value={`use:${d.id}`} className="btn" disabled={pending}>
                  Add this inquiry to {d.name}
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

        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">The trip</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-6">
            <Field label="What they wrote" hint="Paste their WhatsApp message or email here. Optional." className="sm:col-span-6">
              <textarea className="field min-h-24" name="message" defaultValue={v("message")} maxLength={5000} />
            </Field>
            <Field label="Where to" hint="Countries, cities or a hotel." className="sm:col-span-6">
              <input className="field" name="destinations" defaultValue={v("destinations")} required minLength={2} maxLength={200} placeholder="Kerala and Goa" />
            </Field>
            <Field label="How it came in" className="sm:col-span-2">
              <select className="field" name="source" defaultValue={v("source") || "whatsapp"}>
                {options(SOURCE)}
              </select>
            </Field>
            <Field label="Referred by" hint="If it was a referral." className="sm:col-span-2">
              <input className="field" name="referredBy" defaultValue={v("referredBy")} maxLength={120} />
            </Field>
            <Field label="Kind of trip" className="sm:col-span-2">
              <select className="field" name="tripType" defaultValue={v("tripType") || "holiday"}>
                {options(TRIP_TYPE)}
              </select>
            </Field>
            <Field label="What they want" className="sm:col-span-3">
              <select className="field" name="kind" defaultValue={v("kind") || "ideas"}>
                {options(KIND)}
              </select>
            </Field>
            <Field label="Flights needed" className="sm:col-span-3">
              <select className="field" name="flights" defaultValue={v("flights") || "unsure"}>
                {options(FLIGHTS)}
              </select>
            </Field>
            <Field label="From" hint="Rough dates are fine." className="sm:col-span-2">
              <input className="field" type="date" name="dateFrom" defaultValue={v("dateFrom")} />
            </Field>
            <Field label="To" className="sm:col-span-2">
              <input className="field" type="date" name="dateTo" defaultValue={v("dateTo")} />
            </Field>
            <Field label="About the dates" className="sm:col-span-2">
              <input className="field" name="datesNote" defaultValue={v("datesNote")} maxLength={120} placeholder="Flexible, school holidays" />
            </Field>
            <Field label="Leaving from" className="sm:col-span-2">
              <input className="field" name="departureCity" defaultValue={v("departureCity")} maxLength={80} placeholder="Sydney" />
            </Field>
            <Field label="Adults" className="sm:col-span-2">
              <input className="field" type="number" name="adults" defaultValue={v("adults")} min={0} max={99} inputMode="numeric" />
            </Field>
            <Field label="Children" className="sm:col-span-2">
              <input className="field" type="number" name="children" defaultValue={v("children")} min={0} max={30} inputMode="numeric" />
            </Field>
            {travellers.length > 0 && (
              <fieldset className="flex flex-col gap-2 text-sm sm:col-span-6">
                <legend className="font-medium">Who is going</legend>
                <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
                  {travellers.map((t) => (
                    <label key={t.id} className="flex items-center gap-2">
                      <input type="checkbox" name="travellerIds" value={t.id} defaultChecked={picked.has(t.id)} /> {t.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <Field label="Budget (AUD)" className="sm:col-span-2">
              <input className="field" type="number" name="budgetAmount" defaultValue={v("budgetAmount")} min={1} step={1} inputMode="numeric" placeholder="12000" />
            </Field>
            <Field label="Budget is" className="sm:col-span-2">
              <select className="field" name="budgetPer" defaultValue={v("budgetPer") || "total"}>
                <option value="total">In total</option>
                <option value="person">Per person</option>
              </select>
            </Field>
            <Field label="Notes" hint="Anything else worth knowing." className="sm:col-span-6">
              <textarea className="field min-h-20" name="notes" defaultValue={v("notes")} maxLength={2000} />
            </Field>
          </div>
        </section>

        {mode === "new" && (
          <section className="rounded-2xl border border-line bg-card p-5">
            <h2 className="font-display text-xl text-navy">Next follow-up</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-6">
              <Field label="When" hint="Leave empty for none." className="sm:col-span-2">
                <input className="field" type="date" name="followUpOn" defaultValue={v("followUpOn")} />
              </Field>
              <Field label="What to do" className="sm:col-span-4">
                <input className="field" name="followUpNote" defaultValue={v("followUpNote")} maxLength={300} placeholder="Send packages" />
              </Field>
            </div>
          </section>
        )}
      </div>

      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-4">
        {!state.dup && (
          <button className="btn disabled:opacity-60" disabled={pending}>
            {pending ? "Saving…" : mode === "new" ? "Add inquiry" : "Save changes"}
          </button>
        )}
        <Link href={cancelHref} className="text-sm text-muted underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
