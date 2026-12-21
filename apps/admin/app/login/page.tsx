'use client';

import { AdminLoginSchema } from '@nocta/contracts';
import { Button, Card, Input, RaikaMark } from '@nocta/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, ApiError, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';

function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') && next !== '/login' ? next : '/';
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    const r = check(AdminLoginSchema, form);
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try {
      await api('/v1/admin/auth/login', { body: r.data });
      router.replace(safeNext(params.get('next')));
    } catch (err) {
      setError(err instanceof ApiError
        ? err.code === 'admin_2fa_required' ? 'Staff accounts need two-factor sign-in. Turn on 2FA in your player settings first, then try again.' : err.message
        : 'Something went wrong. Try again.');
      setForm((f) => ({ ...f, code: '' }));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-20 w-full max-w-sm px-4">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <RaikaMark size={56} />
        <h1 className="font-display text-xl font-bold uppercase tracking-tight">Raika admin</h1>
        <p className="text-sm text-ink-2">Staff only. Every action is recorded in the audit log.</p>
      </div>
      <Card className="p-6">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {error && <p role="alert" className="rounded-input border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">{error}</p>}
          <Input label="Email" type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} />
          <Input label="Password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} />
          <Input label="Two-factor code" inputMode="numeric" autoComplete="one-time-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} error={errors.code} hint="From your authenticator app" />
          <Button type="submit" loading={busy}>Sign in</Button>
        </form>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
