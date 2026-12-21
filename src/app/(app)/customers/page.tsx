import Link from "next/link";
import { one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listCustomers } from "@/lib/customers";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const q = one(sp.q)?.slice(0, 80);
  const rows = await listCustomers(q);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-navy">Customers</h1>
          <p className="mt-1 text-sm text-muted">Everyone who has inquired or travelled with us. A customer is added with their first inquiry, or as a past customer.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/customers/past" className="btn-line">
            + Add a past customer
          </Link>
          <Link href="/inquiries/new" className="btn">
            + Add an inquiry
          </Link>
        </div>
      </div>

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
        <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">{q ? `Nobody matches "${q}".` : "No customers yet. They appear here when you add an inquiry."}</p>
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
                <th className="px-4 py-2.5 font-semibold">Last inquiry</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ doc: c, inquiries, open, lastInquiryAt }) => (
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
                    {inquiries}
                    {open > 0 && <span className="pill ml-2 bg-sky-100 text-sky-900">{open} open</span>}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted">{lastInquiryAt ? sydney(lastInquiryAt, false) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
