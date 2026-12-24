"use client";

import { useActionState, useState } from "react";
import { type AddFileState, addFileAction } from "../actions";
import { ADD_KIND, ADD_KINDS, type AddKind, isSupplierKind, type SendVia } from "@/lib/round-rules";

const FILE_INPUT = "field file:mr-3 file:rounded-md file:border-0 file:bg-navy/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-navy";
const label = "flex min-w-0 flex-col gap-1 text-sm font-medium";
const hint = "text-xs font-normal text-muted";

export interface AddFileStart {
  kind: AddKind;
  /** The supplier being waited on, chosen already for a supplier's file. */
  supplierId: string;
  /** The supplier's file our version is made from, chosen already (straight after that file was saved). */
  fromRequestId: string;
  title: string;
  open: boolean;
}

/**
 * Adds one itinerary or quote to the inquiry: a supplier's, or ours for the customer. The fields
 * follow what it is. When the form is refused, nothing is saved and what was typed stays (the
 * file has to be chosen again: a browser will not keep it).
 */
export function AddFileForm({ inquiryId, today, filesEnabled, accept, suppliers, recorded, start, customer }: {
  inquiryId: string;
  today: string;
  filesEnabled: boolean;
  accept: string;
  suppliers: { id: string; name: string }[];
  /** Suppliers' files already saved on this inquiry, to say which one ours was made from. */
  recorded: { id: string; label: string }[];
  start: AddFileStart;
  /** Where the customer's link can go: their email, whether the site can send email, and whether WhatsApp can be opened for them. */
  customer: { email?: string; emailOn: boolean; whatsapp: boolean };
}) {
  const [state, action, pending] = useActionState(addFileAction, { n: 0 } as AddFileState);
  const v = (k: string, d = "") => state.values?.[k] ?? d;
  const [kind, setKind] = useState<AddKind>(start.kind);
  const [send, setSend] = useState(false);
  const [via, setVia] = useState<SendVia | "">("");
  const [isOpen, setOpen] = useState(start.open);
  const theirs = isSupplierKind(kind);
  const ways: { via: SendVia; text: string; off?: string }[] = [
    { via: "email", text: customer.emailOn && customer.email ? `Email it to ${customer.email}` : "Email it", off: !customer.emailOn ? "Email is not set up on this site yet." : customer.email ? undefined : "No email address on file for this customer." },
    { via: "whatsapp", text: "WhatsApp: open it with the message ready, and I press send", off: customer.whatsapp ? undefined : "No mobile number with a country code on file for this customer." },
    { via: "link", text: "I will copy the link and send it myself" },
  ];

  return (
    <details className="mt-4 border-t border-line pt-3" open={isOpen || !!state.error} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold text-navy">Add an itinerary or quote</summary>
      <form action={action} key={state.n} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="id" value={inquiryId} />
        <p className="text-xs text-muted">One file each time: what a supplier sent you, or what you made for the customer. A supplier&apos;s file is kept under Suppliers and the customer never sees it.</p>
        {state.error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            {state.error} Nothing was saved. What you typed is still here{filesEnabled ? ", but choose the file again" : ""}.
          </p>
        )}
        <label className={label}>
          What it is
          <select className="field sm:max-w-sm" name="kind" value={kind} onChange={(e) => setKind(e.target.value as AddKind)}>
            {ADD_KINDS.map((k) => (
              <option key={k} value={k}>
                {ADD_KIND[k]}
              </option>
            ))}
          </select>
        </label>

        {theirs ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>
              Which supplier sent it
              <select className="field" name="supplierId" required defaultValue={v("supplierId", start.supplierId)}>
                <option value="" disabled>
                  Choose…
                </option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {suppliers.length === 0 && <span className={hint}>There are no suppliers on the list yet. Add this one under Suppliers first.</span>}
            </label>
            <label className={label}>
              The day it arrived
              <input className="field" type="date" name="backOn" defaultValue={v("backOn", today)} max={today} required />
            </label>
          </div>
        ) : (
          <label className={label}>
            Made from
            <select className="field" name="fromRequestId" defaultValue={v("fromRequestId", start.fromRequestId)}>
              <option value="">Our own work: not from a supplier&apos;s file</option>
              {recorded.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            {recorded.length === 0 && <span className={hint}>To say it was made from a supplier&apos;s file, add that file first: choose Supplier itinerary or Supplier quote above.</span>}
          </label>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            {theirs ? "Title (optional)" : "Title"}
            {/* Made afresh when it changes between theirs and ours, so our usual title is not left on a supplier's file. */}
            <input key={theirs ? "theirs" : "ours"} className="field" name="title" defaultValue={v("title", theirs ? "" : start.title)} maxLength={160} required={!theirs} placeholder={theirs ? "Kerala 12 nights, 4-star" : undefined} />
          </label>
          {theirs && (
            <label className={label}>
              Their reference (optional)
              <input className="field" name="ref" defaultValue={v("ref")} maxLength={60} autoComplete="off" placeholder="TD-4471" />
              <span className={hint}>The number on their itinerary or quote, so it is clear which document is meant.</span>
            </label>
          )}
        </div>

        {filesEnabled ? (
          <label className={label}>
            {theirs ? "The file they sent" : "The file for the customer"}
            <input className={FILE_INPUT} type="file" name="file" accept={accept} />
            <span className={hint}>A PDF, a Word file (.docx) or a picture, up to 4 MB.</span>
          </label>
        ) : (
          <p className="text-xs text-muted">Files can&apos;t be added here yet: file storage is not connected to the live site.</p>
        )}
        <label className={label}>
          {theirs ? "What is in it, in a line or two" : "What is in it, or what changed"}
          <textarea className="field" name="note" rows={2} maxLength={2000} defaultValue={v("note")} placeholder={theirs ? "Two hotel options, price for 4 people." : "Option 2 hotels, Kochi shortened to 3 nights."} />
        </label>

        {kind === "itinerary" && (
          <fieldset className="flex flex-col gap-2 rounded-xl bg-navy/5 p-3 text-sm">
            <label className="flex items-start gap-2 font-medium">
              <input type="checkbox" name="send" value="yes" className="mt-1" checked={send} onChange={(e) => setSend(e.target.checked)} /> Send this to the customer now
            </label>
            <p className={hint}>They get a private link to a page with the file, where they can accept it or ask for changes. Left unticked, it is saved as not sent yet.</p>
            {send && (
              <>
                {ways.map((w) => (
                  <label key={w.via} className={`flex items-start gap-2 ${w.off ? "text-muted" : ""}`}>
                    <input type="radio" name="via" value={w.via} className="mt-1" required disabled={!!w.off} checked={via === w.via} onChange={() => setVia(w.via)} />
                    <span>
                      {w.text}
                      {w.off && <span className="block text-xs">{w.off}</span>}
                    </span>
                  </label>
                ))}
                {via === "email" && (
                  <label className={label}>
                    A line from you (optional)
                    <textarea className="field" name="message" rows={2} maxLength={1500} defaultValue={v("message")} placeholder="As we discussed on the phone, here are the two hotel options." />
                    <span className={hint}>It goes from operations@journeysunlimited.au as soon as you press Save.</span>
                  </label>
                )}
              </>
            )}
          </fieldset>
        )}
        {kind === "quote" && <p className="text-xs text-muted">A quote goes on to its prices first. You send it from there, or from this page once it has its prices.</p>}

        <div>
          <button className="btn disabled:opacity-60" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : send && kind === "itinerary" ? "Save and send" : "Save"}
          </button>
        </div>
      </form>
    </details>
  );
}
