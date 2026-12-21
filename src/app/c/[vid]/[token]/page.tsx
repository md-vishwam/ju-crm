import type { Metadata } from "next";
import { connection } from "next/server";
import { answerLinkAction } from "../../actions";
import { PendingButton } from "@/components/pending-button";
import { openLink } from "@/lib/customer-link";
import { FILE_KIND, fileSizeText, opensInBrowser } from "@/lib/file-types";
import { formatDay } from "@/lib/inquiry-rules";
import { customerWord, firstName } from "@/lib/link-rules";
import { optionLine } from "@/lib/quote-rules";

// Private to one customer: never in a search engine, and the address is not passed on to other sites.
export const metadata: Metadata = { title: "Journeys Unlimited", robots: { index: false, follow: false }, referrer: "no-referrer" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-brand flex flex-1 flex-col">
      <header className="bg-navy px-4 py-4 text-sand sm:px-6">
        <p className="mx-auto max-w-2xl font-display text-xl">Journeys Unlimited</p>
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

/** One page for every link that is not live, so it gives nothing away about why. */
function Gone() {
  return (
    <Shell>
      <section className="rounded-2xl border border-line bg-card p-5">
        <h1 className="font-display text-2xl text-navy">This link is not valid any more</h1>
        <p className="mt-2 text-sm">It may have been replaced by a newer one, or it may be past its last day. Please contact Journeys Unlimited and we will send you a new link.</p>
      </section>
    </Shell>
  );
}

/**
 * What a customer sees on their private link: the itinerary or quote they were sent, and two things
 * they can do with it. Nothing for staff is shown here: no supplier amounts, no margin, no notes.
 */
export default async function CustomerLinkPage({ params, searchParams }: { params: Promise<{ vid: string; token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { vid, token } = await params;
  const sp = await searchParams;
  const link = await openLink(vid, token);
  if (!link) return <Gone />;
  const { version: v, state } = link;
  const word = customerWord(v.kind);
  const currency = v.currency ?? "AUD";
  const options = v.kind === "quote" ? (v.options ?? []) : [];
  const chosen = options.find((o) => o.id === v.acceptedOptionId);
  const fileHref = `/c/${vid}/${token}/file`;
  const error = one(sp.error);

  return (
    <Shell>
      <div>
        <p className="text-sm text-muted">
          {link.customerName ? `For ${firstName(link.customerName)} · ` : ""}Your {word}, version {v.no}
          {v.sentOn ? ` · sent ${formatDay(v.sentOn)}` : ""}
        </p>
        <h1 className="font-display text-3xl text-navy">{v.title}</h1>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </p>
      )}

      {state === "accepted" && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
          <h2 className="font-display text-xl">Thank you: you accepted this {word}</h2>
          <p className="mt-1 text-sm">
            {chosen ? `You chose ${chosen.name}: ${optionLine(chosen, currency)}. ` : ""}
            {v.answeredOn ? `Recorded on ${formatDay(v.answeredOn)}. ` : ""}We will be in touch with the next steps.
          </p>
        </section>
      )}
      {state === "changes" && (
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Thank you: we have your changes</h2>
          {v.answer && <p className="mt-2 whitespace-pre-line text-sm">You asked for: {v.answer}</p>}
          <p className="mt-2 text-sm">We will send you a new version with its own link.</p>
        </section>
      )}
      {state === "replaced" && (
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">A newer version has replaced this one</h2>
          <p className="mt-2 text-sm">Please use the latest link we sent you. If you can&apos;t find it, contact Journeys Unlimited.</p>
        </section>
      )}

      {(state === "open" || state === "accepted") && v.file && (
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Your {word}</h2>
          <p className="mt-1 text-sm text-muted">
            {v.file.name} · {FILE_KIND[v.file.type] ?? "File"}, {fileSizeText(v.file.size)}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {opensInBrowser(v.file.type) && (
              <a href={fileHref} target="_blank" rel="noreferrer" className="btn">
                Open it
              </a>
            )}
            <a href={`${fileHref}?download=1`} className="btn-line">
              Download
            </a>
          </div>
        </section>
      )}

      {state === "open" && (
        <>
          <form action={answerLinkAction} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
            <input type="hidden" name="vid" value={vid} />
            <input type="hidden" name="token" value={token} />
            <h2 className="font-display text-xl text-navy">{options.length > 1 ? "Choose an option and accept" : `Accept this ${word}`}</h2>
            {options.length > 1 && (
              <fieldset className="flex flex-col gap-2 text-sm">
                <legend className="sr-only">Options</legend>
                {options.map((o) => (
                  <label key={o.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-navy has-[:checked]:bg-navy/5">
                    <input type="radio" name="optionId" value={o.id} required className="mt-1" />
                    <span>
                      <span className="font-semibold text-navy">{o.name}</span>
                      <span className="block">{optionLine(o, currency)}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            {options.length === 1 && (
              <p className="text-sm">
                <span className="font-semibold text-navy">{options[0].name}:</span> {optionLine(options[0], currency)}
              </p>
            )}
            <label className="flex flex-col gap-1 text-sm font-medium">
              Anything to add? (optional)
              <textarea className="field" name="text" rows={2} maxLength={2000} />
            </label>
            <div>
              <PendingButton pendingLabel="Sending…" className="btn" name="answer" value="accepted">
                {options.length > 1 ? "Accept the option I chose" : `Accept this ${word}`}
              </PendingButton>
            </div>
          </form>

          <form action={answerLinkAction} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
            <input type="hidden" name="vid" value={vid} />
            <input type="hidden" name="token" value={token} />
            <h2 className="font-display text-xl text-navy">Or ask for changes</h2>
            <label className="flex flex-col gap-1 text-sm font-medium">
              What would you like changed?
              <textarea className="field" name="text" rows={3} maxLength={2000} required />
            </label>
            <div>
              <PendingButton pendingLabel="Sending…" className="btn-line" name="answer" value="changes">
                Ask for changes
              </PendingButton>
            </div>
          </form>

          <p className="text-xs text-muted">This page is private to you. It works until {link.lastDay}, or until you answer. Questions? Contact Journeys Unlimited.</p>
        </>
      )}
    </Shell>
  );
}
