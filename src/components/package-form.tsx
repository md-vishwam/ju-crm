"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { savePackageAction, type PackageFormState } from "@/app/(app)/packages/actions";
import { FILE_ACCEPT, MAX_FILE_BYTES } from "@/lib/file-types";

interface Day {
  id: number;
  title: string;
  text: string;
}

interface Props {
  mode: "new" | "edit";
  packageId?: string;
  initial: { name?: string; destinations?: string; nights?: string; summary?: string; notes?: string; active?: string };
  days: { title?: string; text: string }[];
  /** The file it has now: its name and size, in words. */
  currentFile?: string;
  /** False where file storage is not connected. */
  filesEnabled: boolean;
  cancelHref: string;
}

const Field = ({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) => (
  <label className={`flex min-w-0 flex-col gap-1 text-sm font-medium ${className}`}>
    {label}
    {children}
    {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
  </label>
);

/** The package form: its details, the days typed one by one, and one file. */
export function PackageForm({ mode, packageId, initial, days: initialDays, currentFile, filesEnabled, cancelHref }: Props) {
  const [state, action, pending] = useActionState(savePackageAction, { n: 0 } as PackageFormState);
  const v = (k: keyof Props["initial"]) => state.values?.[k] ?? initial[k] ?? "";
  // The days are kept here, so they survive a problem with another field.
  const [days, setDays] = useState<Day[]>(() => initialDays.map((d, i) => ({ id: i, title: d.title ?? "", text: d.text })));
  const [nextId, setNextId] = useState(initialDays.length);
  const [fileProblem, setFileProblem] = useState<string | null>(null);

  const change = (id: number, patch: Partial<Day>) => setDays((all) => all.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  const move = (index: number, by: number) =>
    setDays((all) => {
      const to = index + by;
      if (to < 0 || to >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[to]] = [copy[to], copy[index]];
      return copy;
    });

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="mode" value={mode} />
      {packageId && <input type="hidden" name="packageId" value={packageId} />}

      {/* Remounting on each answer from the server puts back what was typed. */}
      <section key={state.n} className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">About the package</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-6">
          <Field label="Name" className="sm:col-span-4">
            <input className="field" name="name" defaultValue={v("name")} required minLength={2} maxLength={120} autoComplete="off" placeholder="Kerala Backwaters and Hills" />
          </Field>
          <Field label="Nights" className="sm:col-span-2">
            <input className="field" type="number" name="nights" defaultValue={v("nights")} min={0} max={90} inputMode="numeric" />
          </Field>
          <Field label="Places" hint="Inquiries for these places show this package first." className="sm:col-span-6">
            <input className="field" name="destinations" defaultValue={v("destinations")} required minLength={2} maxLength={200} autoComplete="off" placeholder="Kochi, Munnar, Alleppey" />
          </Field>
          <Field label="Summary" hint="A few lines a customer could read first. No prices." className="sm:col-span-6">
            <textarea className="field min-h-20" name="summary" defaultValue={v("summary")} maxLength={600} />
          </Field>
          <Field label="Notes for staff" hint="Customers never see this." className="sm:col-span-6">
            <textarea className="field min-h-16" name="notes" defaultValue={v("notes")} maxLength={2000} placeholder="Best October to March." />
          </Field>
          {mode === "edit" && (
            <Field label="Still offered?" className="sm:col-span-3">
              <select className="field" name="active" defaultValue={v("active") || "yes"}>
                <option value="yes">Yes</option>
                <option value="no">No longer offered (hidden from pick lists)</option>
              </select>
            </Field>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">Day by day</h2>
        <p className="mt-1 text-xs text-muted">Type the days here, add a file below, or both. No prices.</p>
        <div className="mt-3 flex flex-col gap-4">
          {days.map((d, i) => (
            <div key={d.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              {/* On a phone: the day number and its buttons on one line, the heading below. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="text-sm font-semibold text-navy">Day {i + 1}</span>
                <input className="field order-last w-full sm:order-none sm:w-auto sm:flex-1" name="dayTitle" value={d.title} onChange={(e) => change(d.id, { title: e.target.value })} maxLength={120} placeholder="Arrive in Kochi" aria-label={`Day ${i + 1} heading`} />
                <span className="ml-auto flex gap-3 text-xs sm:ml-0">
                  <button type="button" className="text-navy underline disabled:text-muted disabled:no-underline" onClick={() => move(i, -1)} disabled={i === 0}>
                    Move up
                  </button>
                  <button type="button" className="text-navy underline disabled:text-muted disabled:no-underline" onClick={() => move(i, 1)} disabled={i === days.length - 1}>
                    Move down
                  </button>
                  <button type="button" className="text-red-800 underline" onClick={() => setDays((all) => all.filter((x) => x.id !== d.id))}>
                    Remove
                  </button>
                </span>
              </div>
              <textarea className="field min-h-24" name="dayText" value={d.text} onChange={(e) => change(d.id, { text: e.target.value })} maxLength={4000} placeholder="What happens that day." aria-label={`Day ${i + 1}`} />
            </div>
          ))}
          <div>
            <button
              type="button"
              className="btn-line"
              onClick={() => {
                setDays((all) => [...all, { id: nextId, title: "", text: "" }]);
                setNextId((n) => n + 1);
              }}
            >
              + Add a day
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-display text-xl text-navy">File</h2>
        {filesEnabled ? (
          <div className="mt-2 flex flex-col gap-3 text-sm">
            {currentFile && (
              <p>
                Now: <span className="font-medium">{currentFile}</span>
              </p>
            )}
            <label className="flex flex-col gap-1 font-medium">
              {currentFile ? "Replace it with" : "The package as a file"}
              <input
                className="field file:mr-3 file:rounded-md file:border-0 file:bg-navy/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-navy"
                type="file"
                name="file"
                accept={FILE_ACCEPT}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && f.size > MAX_FILE_BYTES) {
                    setFileProblem(`${f.name} is ${(f.size / 1024 / 1024).toFixed(1)} MB. The limit is 4 MB.`);
                    e.target.value = "";
                  } else setFileProblem(null);
                }}
              />
              <span className="text-xs font-normal text-muted">A PDF, a Word file (.docx) or a picture, up to 4 MB.</span>
            </label>
            {fileProblem && (
              <p role="alert" className="text-xs text-red-800">
                {fileProblem}
              </p>
            )}
            {currentFile && (
              <label className="flex items-center gap-2">
                <input type="checkbox" name="removeFile" value="1" /> Take the file away
              </label>
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">Files can&apos;t be added here yet: file storage is not connected to the live site. Type the days above for now.</p>
        )}
      </section>

      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
          {filesEnabled && " If you had chosen a file, choose it again."}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button className="btn disabled:opacity-60" disabled={pending}>
          {pending ? "Saving…" : mode === "new" ? "Add package" : "Save changes"}
        </button>
        <Link href={cancelHref} className="text-sm text-muted underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
