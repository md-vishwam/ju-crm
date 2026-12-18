import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/header";

export const metadata: Metadata = {
  title: "Journeys Unlimited CRM",
  description: "Customer CRM for Journeys Unlimited staff.",
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="min-h-14 bg-navy" />}>
        <Header />
      </Suspense>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>{children}</Suspense>
      </main>
    </>
  );
}
