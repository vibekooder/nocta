'use client';

import { ResetSchema } from '@nocta/contracts';
import { Button, Input, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthCard, FormError, FormNotice } from '@/components/auth-card';
import { api, ApiError } from '@/lib/api';
import { check } from '@/lib/form';

function Reset() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const r = check(ResetSchema, { token, password });
    const next: typeof errors = {};
    if (r.errors) { if (r.errors.token) return setError('This link is incomplete. Request a new one.'); next.password = r.errors.password; }
    if (password !== confirm) next.confirm = 'Passwords do not match';
    setErrors(next);
    if (next.password || next.confirm || !r.data) return;
    setBusy(true);
    try {
      await api('/v1/auth/password/reset', { body: r.data });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Choose a new password" subtitle="Every session will be signed out.">
      {done ? (
        <div className="flex flex-col gap-4">
          <FormNotice>Password updated. Sign in with your new password.</FormNotice>
          <Link href="/login" className={buttonClasses({ className: 'w-full' })}>Sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormError message={error} />
          <Input label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 10 characters." />
          <Input label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
          <Button type="submit" size="lg" loading={busy}>Update password</Button>
        </form>
      )}
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><Reset /></Suspense>;
}
