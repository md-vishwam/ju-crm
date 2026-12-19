import Link from "next/link";
import { notFound } from "next/navigation";
import { Notes, one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { FILE_KIND, fileSizeText, opensInBrowser } from "@/lib/file-types";
import { nightsText } from "@/lib/package-rules";
import { loadPackage } from "@/lib/packages";

export default async function PackagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const p = await loadPackage(id);
  if (!p) notFound();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link href="/packages" className="text-sm text-muted underline">
          ← Packages
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-3xl text-navy">{p.name}</h1>
          {!p.active && <span className="pill bg-slate-200 text-slate-700">No longer offered</span>}
          <Link href={`/packages/${p._id}/edit`} className="btn-line ml-auto">
            Edit
          </Link>
        </div>
        <p className="text-sm text-muted">
          {[p.destinations, nightsText(p.nights)].filter(Boolean).join(" · ")} · last changed {sydney(p.updatedAt, false)}
        </p>
      </div>
      <Notes note={one(sp.note)} error={one(sp.error)} />

      {p.file && (
        <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-card p-5 text-sm">
          <span className="min-w-48 flex-1">
            <span className="font-medium text-navy">{p.file.name}</span>
            <span className="block text-xs text-muted">
              {FILE_KIND[p.file.type] ?? "File"}, {fileSizeText(p.file.size)}, added {sydney(p.file.uploadedAt, false)}
            </span>
          </span>
          {opensInBrowser(p.file.type) && (
            <a href={`/packages/${p._id}/file`} target="_blank" rel="noreferrer" className="btn-line">
              Open
            </a>
          )}
          <a href={`/packages/${p._id}/file?download=1`} className="btn">
            Download to send
          </a>
        </section>
      )}

      {(p.summary || p.days.length > 0) && (
        <section className="rounded-2xl border border-line bg-card p-5">
          {p.summary && <p className="text-sm whitespace-pre-wrap">{p.summary}</p>}
          {p.days.length > 0 && (
            <ol className={`flex flex-col gap-4 ${p.summary ? "mt-5 border-t border-line pt-5" : ""}`}>
              {p.days.map((d, i) => (
                <li key={i}>
                  <h2 className="font-display text-lg text-navy">
                    Day {i + 1}
                    {d.title && `: ${d.title}`}
                  </h2>
                  {d.text && <p className="mt-1 text-sm whitespace-pre-wrap">{d.text}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {!p.file && !p.summary && p.days.length === 0 && (
        <p className="rounded-2xl border border-line bg-card p-5 text-sm text-muted">Nothing in this package yet. Edit it to type the days or add a file.</p>
      )}

      {p.notes && (
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="text-xs text-muted">Notes for staff</h2>
          <p className="mt-1 text-sm whitespace-pre-wrap">{p.notes}</p>
        </section>
      )}
    </div>
  );
}
