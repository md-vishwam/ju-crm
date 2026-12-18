import Link from "next/link";
import { forgotAction } from "@/app/(app)/auth-actions";

export default async function ForgotPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sent = (await searchParams).sent !== undefined;
  return (
    <div className="mx-auto mt-12 w-full max-w-sm rounded-2xl border border-line bg-card p-8">
      <h1 className="font-display text-3xl text-navy">Reset password</h1>
      {sent ? (
        <div className="mt-4 flex flex-col gap-3 text-sm">
          <p>If that email has an account, we&apos;ve sent a link to choose a new password. It works for 60 minutes.</p>
          <p className="text-muted">No email after a few minutes? Check spam, or try again.</p>
        </div>
      ) : (
        <form action={forgotAction} className="mt-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Email
            <input className="field" type="email" name="email" autoComplete="username" required maxLength={200} />
          </label>
          <button className="btn">Email me a link</button>
        </form>
      )}
      <Link href="/login" className="mt-5 inline-block text-sm text-gold-ink underline">
        Back to sign in
      </Link>
    </div>
  );
}
