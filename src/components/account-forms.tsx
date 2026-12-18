"use client";

import { useActionState } from "react";
import { changePasswordAction, resetAction, type FormState } from "@/app/(app)/auth-actions";

function Problem({ state }: { state: FormState }) {
  if (!state.error) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      {state.error}
    </p>
  );
}

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="flex flex-col gap-1 text-sm font-medium">
    {label}
    {children}
    {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
  </label>
);

export function ResetForm({ token, inviting }: { token: string; inviting: boolean }) {
  const [state, action, pending] = useActionState(resetAction, {} as FormState);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <Field label={inviting ? "Choose a password" : "New password"} hint="At least 10 characters.">
        <input className="field" type="password" name="password" required minLength={10} maxLength={200} autoComplete="new-password" />
      </Field>
      <Field label="Password again">
        <input className="field" type="password" name="confirm" required minLength={10} maxLength={200} autoComplete="new-password" />
      </Field>
      <Problem state={state} />
      <button className="btn" disabled={pending}>
        {pending ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, {} as FormState);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Current password">
        <input className="field" type="password" name="current" required maxLength={200} autoComplete="current-password" />
      </Field>
      <Field label="New password" hint="At least 10 characters. Other devices will be signed out.">
        <input className="field" type="password" name="password" required minLength={10} maxLength={200} autoComplete="new-password" />
      </Field>
      <Field label="New password again">
        <input className="field" type="password" name="confirm" required minLength={10} maxLength={200} autoComplete="new-password" />
      </Field>
      <Problem state={state} />
      {state.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Password changed. Other devices are signed out.</p>}
      <button className="btn self-start" disabled={pending}>
        {pending ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}
