import { notFound } from "next/navigation";
import { PastForm } from "./past-form";
import { one } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { loadCustomer } from "@/lib/customers";
import { sydneyDay } from "@/lib/inquiry-rules";
import { listSuppliers } from "@/lib/suppliers";

/** Adds a customer who travelled with Journeys Unlimited before JU Customers, or another past trip for one on file. */
export default async function PastTripPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const id = one(sp.customer);
  const customer = id && /^[0-9a-f]{24}$/.test(id) ? await loadCustomer(id) : null;
  if (id && !customer) notFound();
  const suppliers = await listSuppliers({ activeOnly: true });
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        back={customer ? { href: `/customers/${customer._id}`, label: customer.name } : { href: "/customers", label: "Customers" }}
        title={customer ? `Add a past or booked trip for ${customer.name}` : "Add a past or booked trip"}
        about="For a trip that has happened, or is booked and paid. A past trip is kept as Travelled. A booked trip is kept as Approved and moves to Travelled the day after it ends. Neither shows on Follow-ups."
      />
      <PastForm customer={customer ? { id: customer._id, name: customer.name } : undefined} suppliers={suppliers.map((s) => ({ id: s._id, name: s.name, currency: s.currency }))} today={sydneyDay(new Date())} />
    </div>
  );
}
