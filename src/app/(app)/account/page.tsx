import { ChangePasswordForm } from "@/components/account-forms";
import { sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { collections } from "@/lib/db";

export default async function AccountPage() {
  const me = await requireUser();
  const { users } = await collections();
  const user = await users.findOne({ _id: me.uid }, { projection: { email: 1, name: 1, passwordChangedAt: 1 } });
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <h1 className="font-display text-3xl text-navy">Your account</h1>
      <dl className="grid grid-cols-[8rem_1fr] gap-y-2 rounded-2xl border border-line bg-card p-5 text-sm">
        <dt className="text-muted">Name</dt>
        <dd>{user?.name}</dd>
        <dt className="text-muted">Email</dt>
        <dd>{user?.email}</dd>
        <dt className="text-muted">Role</dt>
        <dd>{me.role === "admin" ? "Admin" : "Staff"}</dd>
        {user?.passwordChangedAt && (
          <>
            <dt className="text-muted">Password</dt>
            <dd>Changed {sydney(user.passwordChangedAt, false)}</dd>
          </>
        )}
      </dl>
      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="mb-4 font-display text-xl text-navy">Change password</h2>
        <ChangePasswordForm />
      </section>
    </div>
  );
}
