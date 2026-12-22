import { inviteAction, resendInviteAction, setRoleAction, setStatusAction } from "./actions";
import { PendingButton } from "@/components/pending-button";
import { Notes, one, sydney } from "@/components/ui";
import { listPeople } from "@/lib/accounts";
import { requireUser } from "@/lib/auth";

const STATUS: Record<string, { label: string; className: string }> = {
  active: { label: "Can sign in", className: "bg-emerald-100 text-emerald-900" },
  invited: { label: "Invited", className: "bg-amber-100 text-amber-900" },
  disabled: { label: "No access", className: "bg-slate-200 text-slate-700" },
};

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireUser("admin");
  const sp = await searchParams;
  const people = await listPeople();

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl text-navy">People</h1>
        <p className="mt-1 text-sm text-muted">
          Who can sign in to JU Customers. Nobody can sign up by themselves: add each person here and they choose their own password from an emailed link. Admins can also manage
          people, settings and backups.
        </p>
      </div>
      <Notes note={one(sp.note)} error={one(sp.error)} />

      {/* Shut until pressed, like the other add buttons. */}
      <details id="add">
        <summary className="btn w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden">+ Add a person</summary>
        <section className="mt-3 rounded-2xl border border-line bg-card p-5">
          <h2 className="font-display text-xl text-navy">Add a person</h2>
          <form action={inviteAction} className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_1fr_9rem_auto]">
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
        </section>
      </details>

      <div className="overflow-x-auto rounded-2xl border border-line bg-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-navy text-sand">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Name</th>
              <th className="px-4 py-2.5 font-semibold">Email</th>
              <th className="px-4 py-2.5 font-semibold">Role</th>
              <th className="px-4 py-2.5 font-semibold">Access</th>
              <th className="px-4 py-2.5 font-semibold">Last signed in</th>
              <th className="px-4 py-2.5 font-semibold" />
            </tr>
          </thead>
          <tbody>
            {people.map((p) => {
              const self = p._id === me.uid;
              return (
                <tr key={p._id} className="border-t border-line align-middle">
                  <td className="px-4 py-2.5 font-medium text-navy">
                    {p.name}
                    {self && <span className="font-normal text-muted"> (you)</span>}
                  </td>
                  <td className="px-4 py-2.5">{p.email}</td>
                  <td className="px-4 py-2.5">
                    {self ? (
                      p.role === "admin" ? "Admin" : "Staff"
                    ) : (
                      <form action={setRoleAction} className="flex items-center gap-2">
                        <input type="hidden" name="id" value={p._id} />
                        <select className="field py-1" name="role" defaultValue={p.role} aria-label={`Role for ${p.name}`}>
                          <option value="staff">Staff</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button className="text-xs text-navy underline">Change</button>
                      </form>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`pill ${STATUS[p.status].className}`}>{STATUS[p.status].label}</span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{p.lastLoginAt ? sydney(p.lastLoginAt) : "Never"}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    {p.status === "invited" && (
                      <form action={resendInviteAction} className="inline">
                        <input type="hidden" name="id" value={p._id} />
                        <button className="text-navy underline">Send invitation again</button>
                      </form>
                    )}
                    {!self && p.status !== "disabled" && (
                      <form action={setStatusAction} className="ml-3 inline">
                        <input type="hidden" name="id" value={p._id} />
                        <input type="hidden" name="status" value="disabled" />
                        <button className="text-red-800 underline">Remove access</button>
                      </form>
                    )}
                    {!self && p.status === "disabled" && (
                      <form action={setStatusAction} className="inline">
                        <input type="hidden" name="id" value={p._id} />
                        <input type="hidden" name="status" value="active" />
                        <button className="text-navy underline">Give access back</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

    </div>
  );
}
