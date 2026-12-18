"use client";

import { useEffect } from "react";

/** Shown when a page fails to load (usually a moment's trouble reaching the database). */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-line bg-card p-6 text-center">
      <h1 className="font-display text-2xl text-navy">That didn&apos;t load</h1>
      <p className="text-sm text-muted">Usually a moment&apos;s trouble reaching the database. If you were saving something, check it went through.</p>
      <button className="btn" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
