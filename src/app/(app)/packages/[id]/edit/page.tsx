import Link from "next/link";
import { notFound } from "next/navigation";
import { PackageForm } from "@/components/package-form";
import { requireUser } from "@/lib/auth";
import { FILE_KIND, fileSizeText } from "@/lib/file-types";
import { filesEnabled } from "@/lib/files";
import { loadPackage } from "@/lib/packages";

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const p = await loadPackage(id);
  if (!p) notFound();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div>
        <Link href={`/packages/${p._id}`} className="text-sm text-muted underline">
          ← {p.name}
        </Link>
        <h1 className="font-display text-3xl text-navy">Edit package</h1>
        <p className="mt-1 text-sm text-muted">A field left empty is cleared. Inquiries that were already sent this package keep the name it had then.</p>
      </div>
      <PackageForm
        mode="edit"
        packageId={p._id}
        initial={{ name: p.name, destinations: p.destinations, nights: p.nights?.toString(), summary: p.summary, notes: p.notes, active: p.active ? "yes" : "no" }}
        days={p.days}
        currentFile={p.file ? `${p.file.name} (${FILE_KIND[p.file.type] ?? "File"}, ${fileSizeText(p.file.size)})` : undefined}
        filesEnabled={filesEnabled()}
        cancelHref={`/packages/${p._id}`}
      />
    </div>
  );
}
