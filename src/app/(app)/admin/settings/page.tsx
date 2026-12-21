import Link from "next/link";
import { saveSettingsAction, testAlertAction } from "./actions";
import { Notes, one, sydney } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { collections } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { listTeam } from "@/lib/team";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("admin");
  const sp = await searchParams;
  const [s, team] = await Promise.all([getSettings(), listTeam()]);
  const by = s.updatedBy ? await (await collections()).users.findOne({ _id: s.updatedBy }, { projection: { name: 1 } }) : null;

  return (
    <form action={saveSettingsAction} className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl text-navy">Settings</h1>
        {s.updatedAt && (
          <p className="mt-1 text-sm text-muted">
            Last saved {sydney(s.updatedAt)}
            {by ? ` by ${by.name}` : ""}.
          </p>
        )}
      </div>
      <Notes note={one(sp.note)} error={one(sp.error)} />

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <div>
          <h2 className="font-display text-xl text-navy">Problem alerts</h2>
          <p className="mt-1 text-sm text-muted">
            When something breaks (an email doesn&apos;t go out, a page fails, the nightly backup fails), JU Customers emails these addresses. At most one email per problem every 6
            hours. Leave it empty to email every admin.
          </p>
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Email addresses, separated by commas (up to 5)
          <input className="field" name="alertEmails" defaultValue={(s.alertEmails ?? []).join(", ")} placeholder="you@example.com" />
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button formAction={testAlertAction} formNoValidate className="btn-line">
            Send a test alert
          </button>
          <span className="text-xs text-muted">Goes to the saved addresses. Save first if you changed them.</span>
          <Link href="/admin/backups" className="text-sm text-navy underline">
            Nightly backups
          </Link>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <div>
          <h2 className="font-display text-xl text-navy">Usual markup</h2>
          <p className="mt-1 text-sm text-muted">
            The percentage added on top of what the supplier charges. Every new quote starts with it and can change it. Changing it here does not touch quotes already priced.
          </p>
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Markup, as a percentage
          <input className="field max-w-40" name="markupPct" inputMode="decimal" defaultValue={s.markupPct ?? ""} placeholder="12" autoComplete="off" />
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <div>
          <h2 className="font-display text-xl text-navy">Website inquiries</h2>
          <p className="mt-1 text-sm text-muted">
            Inquiries from the form at <Link href="/plan-a-trip" className="text-navy underline">/plan-a-trip</Link> are looked after by this person, who can hand them over. With nobody chosen they show on everyone&apos;s Follow-ups.
          </p>
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Looked after by
          <select className="field max-w-sm" name="websiteOwnerId" defaultValue={team.some((m) => m._id === s.websiteOwnerId) ? s.websiteOwnerId : ""}>
            <option value="">Nobody: show on everyone&apos;s Follow-ups</option>
            {team.map((m) => (
              <option key={m._id} value={m._id}>
                {m.status === "invited" ? `${m.name} (not signed in yet)` : m.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <div>
        <button className="btn">Save settings</button>
      </div>
    </form>
  );
}
