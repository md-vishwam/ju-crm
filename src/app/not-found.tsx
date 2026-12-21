import Link from "next/link";

/** Shown for an address that is not part of the CRM. */
export default function NotFound() {
  return (
    <main className="mx-auto mt-16 flex w-full max-w-md flex-col gap-3 rounded-2xl border border-line bg-card p-8">
      <h1 className="font-display text-2xl text-navy">We couldn&apos;t find that page</h1>
      <p className="text-sm text-muted">The link may be old or mistyped.</p>
      <Link href="/" className="text-sm text-navy underline">
        Go to JU Customers
      </Link>
    </main>
  );
}
