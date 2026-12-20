'use client';

import { LoginSchema } from '@nocta/contracts';
import { Button, Input } from '@nocta/ui';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthCard, FormError } from '@/components/auth-card';
import { useSession } from '@/components/session-provider';
import { api, ApiError, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';

function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useSession();
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const [needsCode, setNeedsCode] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const r = check(LoginSchema, { ...form, code: needsCode ? form.code : undefined });
    if (r.errors) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    try {
      await api('/v1/auth/login', { body: r.data });
      await refresh();
      router.replace(safeNext(params.get('next')));
    } catch (err) {
      if (err instanceof ApiError && err.requires2fa) {
        if (needsCode) setErrors({ code: err.message });
        setNeedsCode(true);
      } else setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={needsCode ? 'Two-factor code' : 'Sign in'}
      subtitle={needsCode ? 'Enter the 6-digit code from your authenticator app, or a recovery code.' : 'Welcome back to Nocta.'}
      footer={<>New here? <Link href="/register" className="text-accent hover:underline">Create an account</Link></>}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />
        {!needsCode ? (
          <>
            <Input label="Email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} />
            <Input label="Password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} />
            <Link href="/forgot-password" className="-mt-1 self-end text-xs text-ink-2 hover:text-ink">Forgot password?</Link>
          </>
        ) : (
          <Input label="Code" autoFocus inputMode="numeric" autoComplete="one-time-code" value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })} error={errors.code} className="font-mono" />
        )}
        <Button type="submit" size="lg" loading={busy}>{needsCode ? 'Verify and sign in' : 'Sign in'}</Button>
        {needsCode && <Button type="button" variant="ghost" onClick={() => { setNeedsCode(false); setForm({ ...form, code: '' }); }}>Back</Button>}
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
