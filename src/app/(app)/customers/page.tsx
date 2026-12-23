import Link from "next/link";
import { one, sydney } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { listCustomers } from "@/lib/customers";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const q = one(sp.q)?.slice(0, 80);
  const rows = await listCustomers(q);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Customers"
        about="Everyone who has inquired or travelled with us. A customer comes in with their first inquiry (Inquiries › + Add an inquiry), or with a trip that is already booked or taken."
        actions={
          <Link href="/trips/new" className="btn">
            + Add a past or booked trip
          </Link>
        }
      />

      <form className="flex flex-wrap items-center gap-2" action="/customers">
        <input className="field w-full max-w-sm" type="search" name="q" defaultValue={q} placeholder="Search by name, phone or email" aria-label="Search customers" />
        <button className="btn-line">Search</button>
        {q && (
          <Link href="/customers" className="text-sm text-muted underline">
            Clear
          </Link>
        )}
      </form>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">{q ? `Nobody matches "${q}".` : "No customers yet. They appear here when you add an inquiry, or a past or booked trip."}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-navy text-sand">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Name</th>
                <th className="px-4 py-2.5 font-semibold">Phone</th>
                <th className="px-4 py-2.5 font-semibold">Email</th>
                <th className="px-4 py-2.5 font-semibold">Travellers</th>
                <th className="px-4 py-2.5 font-semibold">Inquiries</th>
                <th className="px-4 py-2.5 font-semibold">Trips</th>
                <th className="px-4 py-2.5 font-semibold">Latest</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ doc: c, inquiries, open, trips, lastAt }) => (
                <tr key={c._id} className="border-t border-line">
                  <td className="px-4 py-2.5">
                    <Link href={`/customers/${c._id}`} className="font-medium text-navy underline">
                      {c.name}
                    </Link>
                    {c.suburb && <span className="block text-xs text-muted">{c.suburb}</span>}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{c.phone ?? "–"}</td>
                  <td className="px-4 py-2.5">{c.email ?? "–"}</td>
                  <td className="px-4 py-2.5">{c.travellers.length || "–"}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    {inquiries || "–"}
                    {open > 0 && <span className="pill ml-2 bg-sky-100 text-sky-900">{open} open</span>}
                  </td>
                  <td className="px-4 py-2.5">{trips || "–"}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted">{lastAt ? sydney(lastAt, false) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
