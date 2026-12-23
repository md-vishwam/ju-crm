import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { TripLine } from "@/components/trip-row";
import { one, withParams } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { sydneyDay } from "@/lib/inquiry-rules";
import { listTeam } from "@/lib/team";
import { ownerLabel, ownerOf } from "@/lib/team-rules";
import { TRIP_TABS, tripStatus } from "@/lib/trip-rules";
import { listTrips } from "@/lib/trips";
import type { TripStatus } from "@/lib/types";

/** Every trip: won from an inquiry, or added directly. Money changes hands and bookings are made here. */
export default async function TripsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = one(sp.q)?.slice(0, 80);
  // A search with no tab chosen looks everywhere, so nothing is missed because it sits under another tab.
  const tab = TRIP_TABS.find((t) => t.key === one(sp.tab)) ?? TRIP_TABS.find((t) => t.key === (q ? "all" : "in_progress"))!;
  const noMoney = one(sp.money) === "none";
  const [all, team] = await Promise.all([listTrips({ q }), listTeam()]);
  const today = sydneyDay(new Date());
  // "who" is a person's id, or "nobody" for trips nobody is looking after.
  const who = one(sp.who);
  const mine = !who ? all : all.filter((r) => (who === "nobody" ? !ownerOf(r.doc, team) : ownerOf(r.doc, team)?._id === who));
  const rows = noMoney ? mine.filter((r) => !r.doc.money && !r.doc.cancelled) : mine;
  const count = (statuses: readonly TripStatus[]) => rows.filter((r) => statuses.includes(tripStatus(r.doc, today))).length;
  // The ones leaving soonest come first before they go; the latest back come first after.
  const shown = rows.filter((r) => (tab.statuses as readonly TripStatus[]).includes(tripStatus(r.doc, today)));
  if (tab.key === "in_progress" || tab.key === "in_transit") shown.reverse();
  const current = { q, tab: tab.key, who, money: noMoney ? "none" : undefined };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Trips"
        about="A trip starts when an inquiry is won, or is added directly. Its money, documents and bookings are kept here, and its status follows its dates."
        actions={
          <Link href="/trips/new" className="btn">
            + Add a past or booked trip
          </Link>
        }
      />

      <form className="flex flex-wrap items-center gap-2" action="/trips">
        {/* A tab chosen by hand is kept while searching; the counts on the other tabs show where else there are matches. */}
        {one(sp.tab) && <input type="hidden" name="tab" value={tab.key} />}
        {noMoney && <input type="hidden" name="money" value="none" />}
        <input className="field w-full max-w-sm" type="search" name="q" defaultValue={q} placeholder="Search by trip number, reference, name or place" aria-label="Search trips" />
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
        {(q || who || noMoney) && (
          <Link href={withParams("/trips", current, { q: undefined, who: undefined, money: undefined, tab: undefined })} className="text-sm text-muted underline">
            Clear
          </Link>
        )}
      </form>

      {noMoney && <p className="text-sm text-muted">Showing only trips with no trip money recorded.</p>}

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Which trips">
        {TRIP_TABS.map((t) => (
          <Link
            key={t.key}
            href={withParams("/trips", current, { tab: t.key })}
            className={`rounded-full px-4 py-1.5 ${t.key === tab.key ? "bg-navy text-sand" : "border border-line bg-card hover:border-navy"}`}
            aria-current={t.key === tab.key ? "page" : undefined}
          >
            {t.label} ({count(t.statuses)})
          </Link>
        ))}
      </nav>

      <div className="flex flex-col gap-2">
        {shown.map((r) => (
          <TripLine key={r.doc._id} row={r} today={today} owner={team.length > 1 && ownerOf(r.doc, team)?._id !== user.uid ? ownerLabel(r.doc, team) : undefined} />
        ))}
        {shown.length === 0 && (
          <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">
            {q ? `Nothing matches "${q}" here.` : all.length === 0 ? "No trips yet. A trip starts when an inquiry is won, or add one that is already booked with + Add a past or booked trip." : "Nothing here."}
          </p>
        )}
      </div>
    </div>
  );
}
