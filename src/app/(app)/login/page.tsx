import Link from "next/link";
import { redirect } from "next/navigation";
import { login } from "@/app/(app)/actions";
import { one } from "@/components/ui";
import { currentUser, HOME } from "@/lib/auth";

const MESSAGES: Record<string, string> = {
  limit: "Too many tries. Wait 15 minutes, or reset your password.",
  "code-expired": "That sign-in code has expired. Sign in again for a new one.",
  "code-locked": "Too many wrong codes. Sign in again for a new one.",
  "code-email": "We couldn't email your sign-in code. Try again in a minute.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (user) redirect(HOME);
  const sp = await searchParams;
  const error = one(sp.error);
  const reset = sp.reset !== undefined;

  return (
    <div className="mx-auto mt-12 w-full max-w-sm rounded-2xl border border-line bg-card p-8">
      <h1 className="font-display text-3xl text-navy">Sign in</h1>
      <p className="mt-1 text-sm text-muted">Journeys Unlimited CRM. Staff only.</p>
      {reset && <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Password saved. Sign in with your new password.</p>}
      <form action={login} className="mt-6 flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Email
          <input className="field" type="email" name="email" autoComplete="username" required />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Password
          <input className="field" type="password" name="password" autoComplete="current-password" required />
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {MESSAGES[error] ?? "That email and password do not match an active account."}
          </p>
        )}
        <button className="btn">Sign in</button>
      </form>
      <div className="mt-5 flex flex-col gap-2 text-sm">
        <Link href="/forgot" className="text-gold-ink underline">
          Forgot your password?
        </Link>
        <p className="text-muted">After your password, we email you a 6-digit code.</p>
      </div>
    </div>
  );
}
