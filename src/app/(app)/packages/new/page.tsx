import { PackageForm } from "@/components/package-form";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { filesEnabled } from "@/lib/files";

export default async function NewPackagePage() {
  await requireUser();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <PageHeader back={{ href: "/packages", label: "Packages" }} title="Add a package" about="A ready-made itinerary to send when someone asks about a place. No prices." />
      <PackageForm mode="new" initial={{}} days={[]} filesEnabled={filesEnabled()} cancelHref="/packages" />
    </div>
  );
}
