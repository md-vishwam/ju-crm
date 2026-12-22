import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Notes, one } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listSuppliers } from "@/lib/suppliers";

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const q = one(sp.q)?.slice(0, 80);
  const rows = await listSuppliers({ q });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Suppliers"
        about="The partner agents and companies that provide itineraries and prices."
        actions={
          <Link href="/suppliers/new" className="btn">
            + Add a supplier
          </Link>
        }
      />
      <Notes note={one(sp.note)} error={one(sp.error)} />


      <form className="flex flex-wrap items-center gap-2" action="/suppliers">
        <input className="field w-full max-w-sm" type="search" name="q" defaultValue={q} placeholder="Search by name, country or place" aria-label="Search suppliers" />
        <button className="btn-line">Search</button>
        {q && (
          <Link href="/suppliers" className="text-sm text-muted underline">
            Clear
          </Link>
        )}
      </form>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">{q ? `No supplier matches "${q}".` : "No suppliers yet. Add the first one with + Add a supplier."}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-navy text-sand">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Name</th>
                <th className="px-4 py-2.5 font-semibold">Covers</th>
                <th className="px-4 py-2.5 font-semibold">Contact</th>
                <th className="px-4 py-2.5 font-semibold">Phone</th>
                <th className="px-4 py-2.5 font-semibold">Quotes in</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s._id} className={`border-t border-line ${s.active ? "" : "text-muted"}`}>
                  <td className="px-4 py-2.5">
                    <Link href={`/suppliers/${s._id}`} className="font-medium text-navy underline">
                      {s.name}
                    </Link>
                    {!s.active && <span className="pill ml-2 bg-slate-200 text-slate-700">No longer used</span>}
                    {s.country && <span className="block text-xs text-muted">{s.country}</span>}
                  </td>
                  <td className="px-4 py-2.5">{s.covers ?? "–"}</td>
                  <td className="px-4 py-2.5">
                    {s.contactName ?? "–"}
                    {s.email && <span className="block text-xs text-muted">{s.email}</span>}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{s.phone ?? "–"}</td>
                  <td className="px-4 py-2.5">{s.currency ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
