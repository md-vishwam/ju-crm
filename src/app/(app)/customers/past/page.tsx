import Link from "next/link";
import { notFound } from "next/navigation";
import { PastForm } from "./past-form";
import { one } from "@/components/ui";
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
      <div>
        <Link href={customer ? `/customers/${customer._id}` : "/customers"} className="text-sm text-muted underline">
          ← {customer ? customer.name : "Customers"}
        </Link>
        <h1 className="mt-1 font-display text-3xl text-navy">{customer ? `Add a past trip for ${customer.name}` : "Add a past customer"}</h1>
        <p className="mt-1 text-sm text-muted">For a trip that has already happened. It is kept as Travelled and never shows on Follow-ups.</p>
      </div>
      <PastForm customer={customer ? { id: customer._id, name: customer.name } : undefined} suppliers={suppliers.map((s) => ({ id: s._id, name: s.name }))} today={sydneyDay(new Date())} />
    </div>
  );
}
