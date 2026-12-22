import { addSupplierAction } from "../actions";
import { PageHeader } from "@/components/page-header";
import { PendingButton } from "@/components/pending-button";
import { SupplierFields } from "@/components/supplier-fields";
import { Notes, one } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export default async function NewSupplierPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader back={{ href: "/suppliers", label: "Suppliers" }} title="Add a supplier" about="A partner agent or company that provides itineraries and prices." />
      <Notes error={one(sp.error)} />
      <form action={addSupplierAction} className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
        <SupplierFields />
        <div>
          <PendingButton pendingLabel="Adding…">Add supplier</PendingButton>
        </div>
      </form>
    </div>
  );
}
