import { inviteAction } from "../actions";
import { PageHeader } from "@/components/page-header";
import { PendingButton } from "@/components/pending-button";
import { Notes, one } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export default async function NewPersonPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("admin");
  const sp = await searchParams;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader back={{ href: "/admin/people", label: "People" }} title="Add a person" about="They get an email with a link to choose their password. Staff can do all the customer work; admins can also manage people, settings and backups." />
      <Notes error={one(sp.error)} />
      <form action={inviteAction} className="grid items-end gap-3 rounded-2xl border border-line bg-card p-5 sm:grid-cols-[1fr_1fr_9rem_auto]">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Name
          <input className="field" name="name" required minLength={2} maxLength={120} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Email
          <input className="field" type="email" name="email" required maxLength={200} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Role
          <select className="field" name="role" defaultValue="staff">
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <PendingButton pendingLabel="Sending…">Send invitation</PendingButton>
      </form>
    </div>
  );
}
