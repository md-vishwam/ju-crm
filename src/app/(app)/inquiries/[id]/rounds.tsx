import Link from "next/link";
import { AddFileForm } from "./add-file-form";
import { askSupplierAction, cancelRequestAction, customerAnswerAction, discardVersionAction, emailVersionAction, supplierAnswerAction, versionSentAction } from "../actions";
import { CopyField } from "@/components/copy-field";
import { PendingButton } from "@/components/pending-button";
import { FILE_ACCEPT, FILE_KIND, fileSizeText, opensInBrowser } from "@/lib/file-types";
import { formatDay } from "@/lib/inquiry-rules";
import { costLine, optionLine } from "@/lib/quote-rules";
import { whatsappLink } from "@/lib/contact";
import { customerWord, whatsappMessage } from "@/lib/link-rules";
import { PURPOSE, REQUEST_STATUS, requestLine, supplierFileName, usualAddKind, usualPurpose, VERSION_STATUS, versionLine, versionName } from "@/lib/round-rules";
import type { InquiryStage, StoredFile, SupplierDoc, SupplierRequestDoc, VersionDoc } from "@/lib/types";

const FILE_INPUT = "field file:mr-3 file:rounded-md file:border-0 file:bg-navy/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-navy";
const NO_FILES = "Files can't be added here yet: file storage is not connected to the live site.";

/** A stored file's name with Open (when the browser can show it) and Download. */
function FileLinks({ href, file }: { href: string; file: StoredFile }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-medium text-navy">{file.name}</span>
      <span className="text-xs text-muted">
        {FILE_KIND[file.type] ?? "File"}, {fileSizeText(file.size)}
      </span>
      {opensInBrowser(file.type) && (
        <a href={href} target="_blank" rel="noreferrer" className="text-navy underline">
          Open
        </a>
      )}
      <a href={`${href}?download=1`} className="text-navy underline">
        Download
      </a>
    </span>
  );
}

function FileField({ label, enabled }: { label: string; enabled: boolean }) {
  if (!enabled) return <p className="text-xs text-muted">{NO_FILES}</p>;
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <input className={FILE_INPUT} type="file" name="file" accept={FILE_ACCEPT} />
      <span className="text-xs font-normal text-muted">A PDF, a Word file (.docx) or a picture, up to 4 MB.</span>
    </label>
  );
}

interface Common {
  inquiryId: string;
  /** False once the inquiry is won or lost: the lists stay, the forms go. */
  open: boolean;
  stage: InquiryStage;
  today: string;
  filesEnabled: boolean;
}

/** What was asked of each supplier for this inquiry, and what came back. */
export function SupplierRequests({ inquiryId, open, stage, today, filesEnabled, requests, suppliers }: Common & { requests: SupplierRequestDoc[]; suppliers: SupplierDoc[] }) {
  return (
    <section id="suppliers" className="order-1 min-w-0 scroll-mt-4 rounded-2xl border border-line bg-card p-5 lg:order-none">
      <h2 className="font-display text-xl text-navy">Suppliers</h2>
      <p className="mt-1 text-xs text-muted">What you asked each supplier, and what they sent. The customer never sees these.</p>
      {requests.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Nothing asked yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-4">
          {requests.map((r) => (
            <li key={r._id} className={`flex flex-col gap-1.5 border-t border-line pt-3 first:border-t-0 first:pt-0 ${r.status === "cancelled" ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <Link href={`/suppliers/${r.supplierId}`} className="font-semibold text-navy underline">
                  {r.supplierName}
                </Link>
                <span className="text-muted">
                  {r.unasked ? `sent ${r.purpose === "price" ? "a quote" : "an itinerary"}` : `asked for ${r.purpose === "price" ? "a price" : "an itinerary"}`}
                </span>
                <span className={`pill ${REQUEST_STATUS[r.status].className}`}>{r.unasked ? "Received" : REQUEST_STATUS[r.status].label}</span>
              </div>
              <p className="text-xs text-muted">{requestLine(r, today)}</p>
              {(r.title || r.ref) && <p className="text-sm">{[r.title, r.ref ? `Their reference: ${r.ref}` : ""].filter(Boolean).join(" · ")}</p>}
              {r.asked && <p className="whitespace-pre-line text-sm">You asked: {r.asked}</p>}
              {r.answerNote && (
                <p className="whitespace-pre-line text-sm">
                  {r.unasked ? "What is in it: " : "Came back: "}
                  {r.answerNote}
                </p>
              )}
              {r.file && <FileLinks href={`/inquiries/${inquiryId}/requests/${r._id}/file`} file={r.file} />}
              {r.status === "open" && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm text-navy underline">Record their answer</summary>
                  <form action={supplierAnswerAction} className="mt-3 flex flex-col gap-3 rounded-xl bg-navy/5 p-3">
                    <input type="hidden" name="id" value={inquiryId} />
                    <input type="hidden" name="requestId" value={r._id} />
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      The day it came back
                      <input className="field max-w-xs" type="date" name="backOn" defaultValue={today} min={r.sentOn} max={today} required />
                    </label>
                    <FileField label="Their file" enabled={filesEnabled} />
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      Their reference (optional)
                      <input className="field max-w-xs" name="ref" maxLength={60} autoComplete="off" placeholder="TD-4471" />
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      What came back, in a line or two
                      <textarea className="field" name="note" rows={2} maxLength={2000} placeholder="Two hotel options, price for 4 people." />
                    </label>
                    <div>
                      <PendingButton pendingLabel="Saving…" className="btn">
                        Save their answer
                      </PendingButton>
                    </div>
                  </form>
                  <form action={cancelRequestAction} className="mt-2">
                    <input type="hidden" name="id" value={inquiryId} />
                    <input type="hidden" name="requestId" value={r._id} />
                    <PendingButton pendingLabel="Cancelling…" className="text-xs text-red-800 underline">
                      Cancel this request
                    </PendingButton>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {open &&
        (suppliers.length === 0 ? (
          <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
            There are no suppliers on the list yet.{" "}
            <Link href="/suppliers" className="text-navy underline">
              Add one
            </Link>
          </p>
        ) : (
          <details className="mt-4 border-t border-line pt-3" open={requests.length === 0}>
            <summary className="cursor-pointer text-sm font-semibold text-navy">Ask a supplier</summary>
            <form action={askSupplierAction} className="mt-3 flex flex-col gap-3">
              <input type="hidden" name="id" value={inquiryId} />
              <p className="text-xs text-muted">Send your message to the supplier yourself. This records that you asked, and the inquiry moves to waiting on them.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
                  Supplier
                  <select className="field" name="supplierId" required defaultValue="">
                    <option value="" disabled>
                      Choose…
                    </option>
                    {suppliers.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
                        {s.covers ? ` (${s.covers})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
                  What you asked for
                  <select className="field" name="purpose" defaultValue={usualPurpose(stage)}>
                    <option value="itinerary">{PURPOSE.itinerary}</option>
                    <option value="price">{PURPOSE.price}</option>
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1 text-sm font-medium">
                What you asked, in a line or two
                <textarea className="field" name="asked" rows={2} maxLength={2000} placeholder="12 nights from 26 Dec, 4 people, 2 rooms, 4-star hotels." />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                The day you asked
                <input className="field max-w-xs" type="date" name="sentOn" defaultValue={today} max={today} required />
              </label>
              <div>
                <PendingButton pendingLabel="Saving…" className="btn-line">
                  Save
                </PendingButton>
              </div>
            </form>
          </details>
        ))}
      {open && suppliers.length > 0 && (
        <p className="mt-3 text-xs text-muted">
          Already have a file from a supplier?{" "}
          <a href="#versions" className="text-navy underline">
            Add it with &quot;Add an itinerary or quote&quot;
          </a>{" "}
          below, as a Supplier itinerary or Supplier quote.
        </p>
      )}
    </section>
  );
}

/** The form that emails a version's private link to the customer. */
function EmailLink({ inquiryId, versionId, to, button, emailOn }: { inquiryId: string; versionId: string; to?: string; button: string; emailOn: boolean }) {
  if (!emailOn) return <p className="text-xs text-muted">Email is not set up on this site yet, so copy the link and send it yourself.</p>;
  return (
    <details>
      <summary className="cursor-pointer text-sm text-navy underline">Email it to the customer</summary>
      <form action={emailVersionAction} className="mt-3 flex flex-col gap-3 rounded-xl bg-navy/5 p-3">
        <input type="hidden" name="id" value={inquiryId} />
        <input type="hidden" name="versionId" value={versionId} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          Their email address
          <input className="field" type="email" name="to" defaultValue={to ?? ""} required maxLength={200} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          A line from you (optional)
          <textarea className="field" name="message" rows={2} maxLength={1500} placeholder="As we discussed on the phone, here are the two hotel options." />
        </label>
        <p className="text-xs text-muted">It goes from operations@journeysunlimited.au with a private link. They open the file there and can accept or ask for changes.</p>
        <div>
          <PendingButton pendingLabel="Sending…" className="btn">
            {button}
          </PendingButton>
        </div>
      </form>
    </details>
  );
}

export interface StaffLink {
  url: string;
  lastDay: string;
  live: boolean;
}

/** Each itinerary or quote made for the customer, newest first, and what they said about it. */
export function CustomerVersions({
  inquiryId, open, stage, today, filesEnabled, versions, requests, suppliers, title, links, customer, emailOn, madeId, sentId,
}: Common & {
  versions: VersionDoc[];
  requests: SupplierRequestDoc[];
  /** The suppliers on the list, to say which one sent a file. */
  suppliers: SupplierDoc[];
  /** Offered as the title of the first version. */
  title: string;
  /** The customer's private link for each version that is with them. */
  links: Record<string, StaffLink | null | undefined>;
  /** Who the link goes to: their first name for the message, their email, and their number when WhatsApp can be opened for it. */
  customer: { firstName: string; email?: string; phone?: { key: string; display: string } | null };
  /** False where the site has no email key yet. */
  emailOn: boolean;
  /** A supplier's file saved a moment ago: the add form opens ready for our version of it. */
  madeId?: string;
  /** A version sent a moment ago: its link is picked out. */
  sentId?: string;
}) {
  const answered = requests.filter((r) => r.status === "answered");
  const madeFrom = (id: string | undefined) => {
    const r = id ? requests.find((x) => x._id === id) : undefined;
    return r ? `Made from ${supplierFileName(r)}${r.backOn ? ` of ${formatDay(r.backOn)}` : ""}` : null;
  };
  const latest = versions.find((v) => v.status !== "discarded");
  const canWhatsApp = !!customer.phone && !!whatsappLink(customer.phone);
  // What the add form starts on: our version of the supplier's file just saved, or the supplier's file being waited for, or ours.
  const made = answered.find((r) => r._id === madeId);
  const usual = usualAddKind(stage, requests);
  const start = {
    kind: made ? (made.purpose === "price" ? ("quote" as const) : ("itinerary" as const)) : usual.kind,
    supplierId: suppliers.some((s) => s._id === usual.supplierId) ? usual.supplierId! : "",
    fromRequestId: made?._id ?? "",
    title: latest?.title ?? made?.title ?? title,
    open: !!made || (versions.length === 0 && answered.length > 0),
  };
  return (
    <section id="versions" className="order-1 min-w-0 scroll-mt-4 rounded-2xl border border-line bg-card p-5 lg:order-none">
      <h2 className="font-display text-xl text-navy">Versions for the customer</h2>
      <p className="mt-1 text-xs text-muted">Each itinerary or quote you send. A sent version never changes: the next round is a new version.</p>
      {versions.length === 0 ? (
        <p className="mt-2 text-sm text-muted">None made yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-4">
          {versions.map((v) => (
            <li key={v._id} className={`flex flex-col gap-1.5 border-t border-line pt-3 first:border-t-0 first:pt-0 ${v.status === "discarded" || v.status === "replaced" ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-semibold text-navy">{versionName(v)}</span>
                <span className="min-w-0 break-words">{v.title}</span>
                <span className={`pill ${VERSION_STATUS[v.status].className}`}>{VERSION_STATUS[v.status].label}</span>
              </div>
              <p className="text-xs text-muted">{[versionLine(v, today), madeFrom(v.fromRequestId)].filter(Boolean).join(" · ")}</p>
              {v.note && <p className="whitespace-pre-line text-sm">Note: {v.note}</p>}
              {v.file && <FileLinks href={`/inquiries/${inquiryId}/versions/${v._id}/file`} file={v.file} />}
              {v.kind === "quote" && (v.options?.length ?? 0) > 0 && (
                <ul className="flex flex-col gap-1.5 rounded-xl bg-navy/5 p-3 text-sm">
                  {v.options!.map((o) => (
                    <li key={o.id}>
                      <span className="font-medium">{o.name}:</span> {optionLine(o, v.currency ?? "AUD")}
                      {v.acceptedOptionId === o.id && <span className="pill ml-2 bg-emerald-100 text-emerald-900">Chosen</span>}
                      {costLine(o, v.currency ?? "AUD") && <span className="block text-xs text-muted">{costLine(o, v.currency ?? "AUD")}</span>}
                    </li>
                  ))}
                  {v.markupPct !== undefined && <li className="text-xs text-muted">Priced with a {v.markupPct}% markup.</li>}
                </ul>
              )}
              {v.answer && (
                <p className="whitespace-pre-line text-sm">
                  {v.status === "accepted" ? "They said: " : "They want: "}
                  {v.answer}
                </p>
              )}
              {open && v.status === "draft" && (
                <div className="mt-1 flex flex-wrap items-end gap-x-4 gap-y-2">
                  {v.kind === "quote" && (
                    <Link href={`/inquiries/${inquiryId}/versions/${v._id}/prices`} className={v.options?.length ? "py-2 text-sm text-navy underline" : "btn"}>
                      {v.options?.length ? "Change the prices" : "Set the prices"}
                    </Link>
                  )}
                  {v.kind === "quote" && !v.options?.length ? (
                    <span className="py-2 text-xs text-muted">A quote needs its prices before it can be marked as sent.</span>
                  ) : (
                  <form action={versionSentAction} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={inquiryId} />
                    <input type="hidden" name="versionId" value={v._id} />
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      The day you sent it
                      <input className="field" type="date" name="sentOn" defaultValue={today} max={today} required />
                    </label>
                    <PendingButton pendingLabel="Saving…" className="btn">
                      Mark as sent
                    </PendingButton>
                  </form>
                  )}
                  <form action={discardVersionAction}>
                    <input type="hidden" name="id" value={inquiryId} />
                    <input type="hidden" name="versionId" value={v._id} />
                    <PendingButton pendingLabel="Discarding…" className="py-2 text-xs text-red-800 underline">
                      Discard it
                    </PendingButton>
                  </form>
                </div>
              )}
              {open && v.status === "sent" && links[v._id]?.live && (
                <div id={v._id === sentId ? "send" : undefined} className={`mt-1 flex scroll-mt-4 flex-col gap-2 rounded-xl border p-3 ${v._id === sentId ? "border-navy bg-navy/5" : "border-line"}`}>
                  <p className="text-sm font-medium">The customer&apos;s private link</p>
                  <CopyField value={links[v._id]!.url} label={`The customer's link for ${versionName(v)}`} />
                  <p className="text-xs text-muted">
                    Send it by WhatsApp or email. They open the file there and can accept{v.kind === "quote" && (v.options?.length ?? 0) > 1 ? " an option" : ""} or ask for changes. It works until {links[v._id]!.lastDay}, or until they answer.
                    {v.sentTo ? ` Emailed to ${v.sentTo}.` : ""}
                  </p>
                  {canWhatsApp ? (
                    <div>
                      <a
                        href={whatsappLink(customer.phone!, whatsappMessage({ firstName: customer.firstName, word: customerWord(v.kind), title: v.title, url: links[v._id]!.url, lastDay: links[v._id]!.lastDay }))!}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-line"
                      >
                        Send on WhatsApp
                      </a>
                      <span className="mt-1 block text-xs text-muted">Opens WhatsApp on {customer.phone!.display} with the message and link ready. You press send there.</span>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">To send it on WhatsApp from here, the customer needs a mobile number with its country code (+61…) on their page.</p>
                  )}
                  <EmailLink inquiryId={inquiryId} versionId={v._id} to={v.sentTo ?? customer.email} button={v.sentTo ? "Email the link again" : "Email the link"} emailOn={emailOn} />
                </div>
              )}
              {open && v.status === "draft" && (v.kind === "itinerary" || (v.options?.length ?? 0) > 0) && emailOn && (
                <EmailLink inquiryId={inquiryId} versionId={v._id} to={customer.email} button="Email it and mark as sent today" emailOn />
              )}
              {open && v.status === "sent" && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm text-navy underline">Record the customer&apos;s answer</summary>
                  <form action={customerAnswerAction} className="mt-3 flex flex-col gap-3 rounded-xl bg-navy/5 p-3">
                    <input type="hidden" name="id" value={inquiryId} />
                    <input type="hidden" name="versionId" value={v._id} />
                    <fieldset className="flex flex-col gap-1.5 text-sm">
                      <legend className="font-medium">What did they say?</legend>
                      <label className="mt-1 flex items-center gap-2">
                        <input type="radio" name="answer" value="accepted" required /> They accepted it
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="radio" name="answer" value="changes" required /> They asked for changes
                      </label>
                    </fieldset>
                    {(v.options?.length ?? 0) > 1 && (
                      <fieldset className="flex flex-col gap-1.5 text-sm">
                        <legend className="font-medium">If they accepted, which option?</legend>
                        {v.options!.map((o) => (
                          <label key={o.id} className="mt-1 flex items-start gap-2">
                            <input type="radio" name="optionId" value={o.id} className="mt-1" />
                            <span>
                              {o.name}: {optionLine(o, v.currency ?? "AUD")}
                            </span>
                          </label>
                        ))}
                      </fieldset>
                    )}
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      What they said or want changed
                      <textarea className="field" name="text" rows={2} maxLength={2000} placeholder="Swap the Munnar hotel, one night less in Kochi." />
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      The day they answered
                      <input className="field max-w-xs" type="date" name="on" defaultValue={today} min={v.sentOn} max={today} required />
                    </label>
                    <div>
                      <PendingButton pendingLabel="Saving…" className="btn">
                        Save their answer
                      </PendingButton>
                    </div>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <AddFileForm
          // Made afresh whenever something was added, so it starts on what comes next.
          key={`${start.kind}:${start.fromRequestId}:${requests.length}:${versions.length}`}
          inquiryId={inquiryId}
          today={today}
          filesEnabled={filesEnabled}
          accept={FILE_ACCEPT}
          suppliers={suppliers.map((s) => ({ id: s._id, name: s.name }))}
          recorded={answered.map((r) => ({ id: r._id, label: `${supplierFileName(r)}${r.title ? `: ${r.title}` : ""}, received ${r.backOn ? formatDay(r.backOn) : ""}` }))}
          start={start}
          customer={{ email: customer.email, emailOn, whatsapp: canWhatsApp }}
        />
      )}
    </section>
  );
}
