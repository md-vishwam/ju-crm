"use client";

import { useFormStatus } from "react-dom";

/**
 * A submit button that shows it is working and can't be pressed twice. With `name` and `value` it
 * also tells the form which button was pressed, for forms that have two.
 */
export function PendingButton({ children, pendingLabel, className = "btn", name, value }: { children: React.ReactNode; pendingLabel: string; className?: string; name?: string; value?: string }) {
  const { pending, data } = useFormStatus();
  // In a form with two buttons, only the one that was pressed says it is working.
  const mine = !name || data?.get(name) === value;
  return (
    <button className={`${className} disabled:opacity-60`} disabled={pending} aria-busy={pending} name={name} value={value}>
      {pending && mine ? pendingLabel : children}
    </button>
  );
}
