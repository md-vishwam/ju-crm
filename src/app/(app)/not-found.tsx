import Link from "next/link";

/** Shown when a customer, inquiry or page does not exist. */
export default function NotFound() {
  return (
    <div className="mx-auto mt-10 flex max-w-md flex-col gap-3 rounded-2xl border border-line bg-card p-8">
      <h1 className="font-display text-2xl text-navy">We couldn&apos;t find that</h1>
      <p className="text-sm text-muted">The link may be old or mistyped, or the record is no longer there.</p>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link href="/" className="text-navy underline">
          Follow-ups
        </Link>
        <Link href="/inquiries" className="text-navy underline">
          Inquiries
        </Link>
        <Link href="/customers" className="text-navy underline">
          Customers
        </Link>
      </div>
    </div>
  );
}
