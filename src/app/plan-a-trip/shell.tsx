/** The plain Journeys Unlimited frame for pages the public sees. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-brand flex flex-1 flex-col">
      <header className="bg-navy px-4 py-4 text-sand sm:px-6">
        <p className="mx-auto max-w-2xl font-display text-xl">Journeys Unlimited</p>
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
