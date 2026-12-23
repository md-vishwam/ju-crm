import Link from "next/link";
import { InquiryLine } from "@/components/inquiry-row";
import { one, withParams } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { DEFAULT_TAB, listInquiries, TABS } from "@/lib/inquiries";
import { STAGE, sydneyDay } from "@/lib/inquiry-rules";
import { listTeam } from "@/lib/team";
import { ownerLabel, ownerOf } from "@/lib/team-rules";
import type { InquiryStage } from "@/lib/types";

export default async function InquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = one(sp.q)?.slice(0, 80);
  // A search with no tab chosen looks everywhere, so nothing is missed because it sits under another tab.
  const tab = TABS.find((t) => t.key === one(sp.tab)) ?? TABS.find((t) => t.key === (q ? "all" : DEFAULT_TAB))!;
  const stage = one(sp.stage);
  const [all, team] = await Promise.all([listInquiries({ q }), listTeam()]);
  // "who" is a person's id, or "nobody" for inquiries nobody is looking after.
  const who = one(sp.who);
  const rows = !who ? all : all.filter((r) => (who === "nobody" ? !ownerOf(r.doc, team) : ownerOf(r.doc, team)?._id === who));
  const inTab = rows.filter((r) => (tab.stages as readonly InquiryStage[]).includes(r.doc.stage));
  const shown = stage ? inTab.filter((r) => r.doc.stage === stage) : inTab;
  const count = (stages: readonly InquiryStage[]) => rows.filter((r) => stages.includes(r.doc.stage)).length;
  const now = new Date();
  const today = sydneyDay(now);
  const current = { q, tab: tab.key, stage, who };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Inquiries"
        about="Every trip request, from the first message to the quote. New: nothing done yet. Open: being worked on. Won: it became a trip. No money changes hands here; that is on the trip."
        actions={
          <Link href="/inquiries/new" className="btn">
            + Add an inquiry
          </Link>
        }
      />

      <form className="flex flex-wrap items-center gap-2" action="/inquiries">
        {/* A tab chosen by hand is kept while searching; the counts on the other tabs show where else there are matches. */}
        {one(sp.tab) && <input type="hidden" name="tab" value={tab.key} />}
        <input className="field w-full max-w-sm" type="search" name="q" defaultValue={q} placeholder="Search by name, phone, place or number" aria-label="Search inquiries" />
        {team.length > 1 && (
          <select className="field w-auto" name="who" defaultValue={who ?? ""} aria-label="Looked after by">
            <option value="">Anyone looking after it</option>
            {team.map((m) => (
              <option key={m._id} value={m._id}>
                {m._id === user.uid ? "You" : m.name}
              </option>
            ))}
            <option value="nobody">Nobody yet</option>
          </select>
        )}
        <button className="btn-line">Search</button>
        {(q || who) && (
          <Link href={withParams("/inquiries", current, { q: undefined, stage: undefined, who: undefined, tab: undefined })} className="text-sm text-muted underline">
            Clear
          </Link>
        )}
      </form>

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Which inquiries">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={withParams("/inquiries", current, { tab: t.key, stage: undefined })}
            className={`rounded-full px-4 py-1.5 ${t.key === tab.key ? "bg-navy text-sand" : "border border-line bg-card hover:border-navy"}`}
          >
            {t.label} ({count(t.stages)})
          </Link>
        ))}
      </nav>

      {tab.stages.length > 1 && inTab.length > 0 && (
        <nav className="flex flex-wrap gap-2 text-xs" aria-label="Status">
          {tab.stages
            .filter((s) => count([s]) > 0)
            .map((s) => (
              <Link
                key={s}
                href={withParams("/inquiries", current, { stage: stage === s ? undefined : s })}
                className={`pill ${STAGE[s].className} ${stage === s ? "ring-2 ring-navy" : ""}`}
                aria-current={stage === s ? "true" : undefined}
              >
                {STAGE[s].label} ({count([s])})
              </Link>
            ))}
        </nav>
      )}

      <div className="flex flex-col gap-2">
        {shown.map((r) => (
          <InquiryLine key={r.doc._id} row={r} today={today} now={now} owner={team.length > 1 && ownerOf(r.doc, team)?._id !== user.uid ? ownerLabel(r.doc, team) : undefined} />
        ))}
        {shown.length === 0 && (
          <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">
            {q ? `Nothing matches "${q}" here.` : rows.length === 0 ? "No inquiries yet. Add the next trip request as soon as it comes in." : "Nothing here."}
          </p>
        )}
      </div>
    </div>
  );
}
