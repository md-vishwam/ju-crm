import Link from "next/link";
import { Notes, one } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { FILE_KIND } from "@/lib/file-types";
import { contentsText, nightsText } from "@/lib/package-rules";
import { listPackages } from "@/lib/packages";

export default async function PackagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const q = one(sp.q)?.slice(0, 80);
  const rows = await listPackages({ q });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-navy">Packages</h1>
          <p className="mt-1 text-sm text-muted">Ready-made itineraries to send when someone asks about a place. No prices.</p>
        </div>
        <Link href="/packages/new" className="btn">
          + Add a package
        </Link>
      </div>
      <Notes note={one(sp.note)} error={one(sp.error)} />

      <form className="flex flex-wrap items-center gap-2" action="/packages">
        <input className="field w-full max-w-sm" type="search" name="q" defaultValue={q} placeholder="Search by name or place" aria-label="Search packages" />
        <button className="btn-line">Search</button>
        {q && (
          <Link href="/packages" className="text-sm text-muted underline">
            Clear
          </Link>
        )}
      </form>

      <div className="flex flex-col gap-2">
        {rows.map((p) => (
          <Link key={p._id} href={`/packages/${p._id}`} className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-card px-4 py-3 text-sm hover:border-navy ${p.active ? "" : "opacity-70"}`}>
            <span className="min-w-48 flex-1">
              <span className="font-semibold text-navy">{p.name}</span>
              <span className="block text-xs text-muted">{[p.destinations, nightsText(p.nights)].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="w-44 text-xs text-muted">{contentsText(p, (t) => FILE_KIND[t] ?? "File")}</span>
            {!p.active && <span className="pill bg-slate-200 text-slate-700">No longer offered</span>}
          </Link>
        ))}
        {rows.length === 0 && (
          <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">{q ? `No package matches "${q}".` : "No packages yet. Add the itineraries you send most often."}</p>
        )}
      </div>
    </div>
  );
}
