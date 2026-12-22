"use client";

import { useActionState } from "react";
import { sendWebInquiryAction, type WebFormState } from "./actions";

const Field = ({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) => (
  <label className={`flex flex-col gap-1 text-sm font-medium ${className}`}>
    {label}
    {children}
    {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
  </label>
);

const KINDS = [
  ["ideas", "Ideas for a destination"],
  ["custom", "A trip planned for us"],
  ["group", "To join a group tour"],
  ["single", "Just a hotel or one service"],
] as const;
const TRIPS = [
  ["holiday", "Holiday"],
  ["family_visit", "Visiting family"],
  ["wedding", "Wedding"],
  ["pilgrimage", "Pilgrimage"],
  ["other", "Something else"],
] as const;

/** The website form. What was typed stays if something needs fixing. */
export function WebForm({ stamp, today }: { stamp: string; today: string }) {
  const [state, action, pending] = useActionState(sendWebInquiryAction, { n: 0 } as WebFormState);
  const v = (k: string, d = "") => state.values?.[k] ?? d;
  // A new key each time an answer comes back, so the boxes show what was sent.
  const key = state.n;

  return (
    <form action={action} key={key} className="flex flex-col gap-5">
      <input type="hidden" name="stamp" value={stamp} />
      {/* People never see this box; robots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {state.error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {state.error}
        </p>
      )}

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">About you</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name">
            <input className="field" name="firstName" required maxLength={60} autoComplete="given-name" defaultValue={v("firstName")} />
          </Field>
          <Field label="Last name">
            <input className="field" name="lastName" maxLength={60} autoComplete="family-name" defaultValue={v("lastName")} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone or WhatsApp" hint="With the country code if you are outside Australia.">
            <input className="field" type="tel" name="phone" maxLength={40} autoComplete="tel" defaultValue={v("phone")} />
          </Field>
          <Field label="Email">
            <input className="field" type="email" name="email" maxLength={200} autoComplete="email" defaultValue={v("email")} />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-muted">A phone number or an email is enough. Both is best.</p>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">Your trip</h2>
        <Field label="Where would you like to go?" hint="Anywhere in the world. One place or several.">
          <input className="field" name="destinations" required minLength={2} maxLength={200} placeholder="Kerala and Goa" defaultValue={v("destinations")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What are you looking for?">
            <select className="field" name="kind" required defaultValue={v("kind", "custom")}>
              {KINDS.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="What kind of trip?">
            <select className="field" name="tripType" required defaultValue={v("tripType", "holiday")}>
              {TRIPS.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From (if you know)">
            <input className="field" type="date" name="dateFrom" min={today} defaultValue={v("dateFrom")} />
          </Field>
          <Field label="To (if you know)">
            <input className="field" type="date" name="dateTo" min={today} defaultValue={v("dateTo")} />
          </Field>
        </div>
        <Field label="Or roughly when" hint="Like “April school holidays” or “about 2 weeks in October”.">
          <input className="field" name="datesNote" maxLength={120} defaultValue={v("datesNote")} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Adults">
            <input className="field" type="number" name="adults" min={0} max={99} inputMode="numeric" defaultValue={v("adults", "2")} />
          </Field>
          <Field label="Children (under 18)">
            <input className="field" type="number" name="children" min={0} max={30} inputMode="numeric" defaultValue={v("children", "0")} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Flying from">
            <input className="field" name="departureCity" maxLength={80} placeholder="Sydney" defaultValue={v("departureCity")} />
          </Field>
          <Field label="Do you need flights?">
            <select className="field" name="flights" defaultValue={v("flights", "unsure")}>
              <option value="yes">Yes</option>
              <option value="no">No</option>
              <option value="unsure">Not sure yet</option>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <Field label="Budget in AUD (optional)">
            <input className="field" name="budgetAmount" inputMode="decimal" maxLength={12} placeholder="8000" defaultValue={v("budgetAmount")} />
          </Field>
          <select className="field w-auto" name="budgetPer" defaultValue={v("budgetPer", "total")} aria-label="Budget is">
            <option value="total">in total</option>
            <option value="person">per person</option>
          </select>
        </div>
        <Field label="Anything else we should know?" hint="What you would love to see, how you like to travel, hotels you prefer, food needs.">
          <textarea className="field min-h-28" name="message" maxLength={3000} defaultValue={v("message")} />
        </Field>
      </section>

      <div className="flex flex-col gap-2">
        <div>
          <button className="btn" disabled={pending} aria-busy={pending}>
            {pending ? "Sending…" : "Send"}
          </button>
        </div>
        <p className="text-xs text-muted">We use these details only to plan your trip and to reply to you.</p>
      </div>
    </form>
  );
}
