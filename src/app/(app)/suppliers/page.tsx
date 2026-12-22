import Link from "next/link";
import { addSupplierAction } from "./actions";
import { PendingButton } from "@/components/pending-button";
import { SupplierFields } from "@/components/supplier-fields";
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
      <div>
        <h1 className="font-display text-3xl text-navy">Suppliers</h1>
        <p className="mt-1 text-sm text-muted">The partner agents and companies that provide itineraries and prices.</p>
      </div>
      <Notes note={one(sp.note)} error={one(sp.error)} />

      {/* Shut until pressed, like the other add buttons. */}
      <details id="add">
        <summary className="btn w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden">+ Add a supplier</summary>
        <section className="mt-3 rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Add a supplier</h2>
          <form action={addSupplierAction} className="mt-3 flex flex-col gap-4">
            <SupplierFields />
            <div>
              <PendingButton pendingLabel="Adding…">Add supplier</PendingButton>
            </div>
          </form>
        </section>
      </details>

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
        <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">{q ? `No supplier matches "${q}".` : "No suppliers yet. Add the first one with the button above."}</p>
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
