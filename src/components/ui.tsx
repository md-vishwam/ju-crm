/** Keeps the current filters and changes one of them. */
export function withParams(base: string, current: Record<string, string | undefined>, change: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...change })) if (v) p.set(k, v);
  const qs = p.toString();
  return qs ? `${base}?${qs}` : base;
}

/** The first value of a query-string field, or undefined when it is empty. */
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** The green note and red problem lines that pages show after an action. */
export function Notes({ note, error }: { note?: string; error?: string }) {
  return (
    <>
      {note && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{note}</p>}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
    </>
  );
}

/** A date and time in Sydney, where the business is. */
export const sydney = (d: Date | string, withTime = true) =>
  new Date(d).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}), timeZone: "Australia/Sydney" });
