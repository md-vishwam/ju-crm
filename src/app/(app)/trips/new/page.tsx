import { notFound } from "next/navigation";
import { TripForm } from "./trip-form";
import { PageHeader } from "@/components/page-header";
import { one } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadCustomer } from "@/lib/customers";
import { sydneyDay } from "@/lib/inquiry-rules";
import { listSuppliers } from "@/lib/suppliers";

/** Adds a trip that was booked or taken outside the inquiry route: for a new customer, or for one on file. */
export default async function NewTripPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const id = one(sp.customer);
  const customer = id && /^[0-9a-f]{24}$/.test(id) ? await loadCustomer(id) : null;
  if (id && !customer) notFound();
  const suppliers = await listSuppliers({ activeOnly: true });
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        back={customer ? { href: `/customers/${customer._id}`, label: customer.name } : { href: "/trips", label: "Trips" }}
        title={customer ? `Add a past or booked trip for ${customer.name}` : "Add a past or booked trip"}
        about="For a trip that has happened, or is already booked and paid, with no inquiry to go with it. It is added as a trip straight away, and its status follows its dates. A trip that comes from an inquiry starts on the inquiry instead, with Won: start the trip."
      />
      <TripForm customer={customer ? { id: customer._id, name: customer.name } : undefined} suppliers={suppliers.map((s) => ({ id: s._id, name: s.name, currency: s.currency }))} today={sydneyDay(new Date())} />
    </div>
  );
}
