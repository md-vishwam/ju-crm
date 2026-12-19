import Link from "next/link";
import { PackageForm } from "@/components/package-form";
import { requireUser } from "@/lib/auth";
import { filesEnabled } from "@/lib/files";

export default async function NewPackagePage() {
  await requireUser();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div>
        <Link href="/packages" className="text-sm text-muted underline">
          ← Packages
        </Link>
        <h1 className="font-display text-3xl text-navy">Add a package</h1>
        <p className="mt-1 text-sm text-muted">A ready-made itinerary to send when someone asks about a place. No prices.</p>
      </div>
      <PackageForm mode="new" initial={{}} days={[]} filesEnabled={filesEnabled()} cancelHref="/packages" />
    </div>
  );
}
