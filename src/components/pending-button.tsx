"use client";

import { useFormStatus } from "react-dom";

/** A submit button that shows it is working and can't be pressed twice. */
export function PendingButton({ children, pendingLabel, className = "btn" }: { children: React.ReactNode; pendingLabel: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={`${className} disabled:opacity-60`} disabled={pending} aria-busy={pending}>
      {pending ? pendingLabel : children}
    </button>
  );
}
