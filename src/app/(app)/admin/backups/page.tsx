import { backupNowAction } from "./actions";
import { PendingButton } from "@/components/pending-button";
import { one } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { backupsEnabled, listBackups } from "@/lib/backup";

const when = (d: Date) =>
  d.toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Sydney" });

export default async function BackupsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("admin");
  const sp = await searchParams;
  const enabled = backupsEnabled();
  // If storage does not answer, the screen still opens and says so.
  const backups = enabled ? await listBackups().catch(() => null) : [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        back={{ href: "/admin", label: "Admin" }}
        title="Backups"
        about="Every night at about 3am Sydney time, a copy of everything in JU Customers is saved to private storage and kept for 35 days. Uploaded files are stored separately and are not in the copy. If a backup fails, the problem-alert email says so."
        actions={
          enabled ? (
            <form action={backupNowAction}>
              <PendingButton pendingLabel="Backing up…">Back up now</PendingButton>
            </form>
          ) : undefined
        }
      />
      {one(sp.note) && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{one(sp.note)}</p>}
      {one(sp.error) && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {one(sp.error)}
        </p>
      )}
      {!enabled ? (
        <p className="rounded-2xl border border-line bg-card p-5 text-sm text-muted">Backups are not running here: file storage is not connected.</p>
      ) : backups === null ? (
        <p role="alert" className="rounded-2xl border border-line bg-card p-5 text-sm text-red-800">
          The list of backups could not be read just now: file storage did not answer. Try again in a minute.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-line bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-navy text-sand">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Taken</th>
                  <th className="px-4 py-2.5 font-semibold">Size</th>
                  <th className="px-4 py-2.5 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.name} className="border-t border-line">
                    <td className="px-4 py-2.5">{when(b.uploadedAt)}</td>
                    <td className="px-4 py-2.5">{Math.max(1, Math.round(b.bytes / 1024)).toLocaleString("en-AU")} KB</td>
                    <td className="px-4 py-2.5 text-right">
                      <a className="text-navy underline" href={`/admin/backups/file?name=${encodeURIComponent(b.name)}`}>
                        Download
                      </a>
                    </td>
                  </tr>
                ))}
                {backups.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-muted">
                      No backups yet. The first runs tonight, or press Back up now.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">To restore one, Maulik runs the restore command with the downloaded file (see the README).</p>
        </>
      )}
    </div>
  );
}
