import Link from "next/link";

/**
 * The top of every page, so they all look and work the same (see DESIGN.md):
 * an optional back link, the title (with an optional status pill), one line on what the page is
 * for or the key facts, and the page's actions on the right. The main action is the solid button,
 * last on the right; others are outlined. On a phone the actions drop below the title.
 */
export function PageHeader({
  title,
  about,
  back,
  badge,
  actions,
}: {
  title: React.ReactNode;
  about?: React.ReactNode;
  back?: { href: string; label: string };
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 sm:flex-nowrap">
      {/* On a phone the title block takes the whole width, so the actions drop below it instead of squeezing it. */}
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
        {back && (
          <Link href={back.href} className="text-sm text-muted underline">
            ← {back.label}
          </Link>
        )}
        <div className={`flex flex-wrap items-center gap-2 ${back ? "mt-1" : ""}`}>
          <h1 className="font-display text-3xl text-navy">{title}</h1>
          {badge}
        </div>
        {about && <p className="mt-1 text-sm text-muted">{about}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap gap-2 sm:shrink-0">{actions}</div>}
    </div>
  );
}
