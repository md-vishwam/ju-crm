import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "../shell";

export const metadata: Metadata = { title: "Thank you · Journeys Unlimited", robots: { index: false, follow: false } };

export default async function ThanksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.no) ? sp.no[0] : sp.no;
  const no = raw && /^INQ-\d{4,7}$/.test(raw) ? raw : undefined;
  return (
    <PublicShell>
      <section className="rounded-2xl border border-line bg-card p-6">
        <h1 className="font-display text-3xl text-navy">Thank you</h1>
        <p className="mt-3 text-sm">We have your inquiry and will get back to you within a day.</p>
        {no && <p className="mt-2 text-sm text-muted">Your reference is {no}, if you need to contact us about it.</p>}
        <p className="mt-4 text-sm">
          <Link href="https://journeysunlimited.au/" className="text-navy underline">
            Back to journeysunlimited.au
          </Link>
        </p>
      </section>
    </PublicShell>
  );
}
