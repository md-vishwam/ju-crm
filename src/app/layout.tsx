import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";

// Staff only: nothing here should turn up in a search engine.
export const metadata: Metadata = { title: "JU Customers", robots: { index: false, follow: false } };

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="theme-staff flex min-h-full flex-col">
        {/* Everything reads the session or the database per request, so it streams in under Suspense. */}
        <Suspense fallback={<p className="p-6 text-sm text-muted">Loading…</p>}>{children}</Suspense>
      </body>
    </html>
  );
}
