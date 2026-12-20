'use client';

import { ForgotSchema } from '@nocta/contracts';
import { Button, Input } from '@nocta/ui';
import Link from 'next/link';
import { useState } from 'react';
import { AuthCard, FormError, FormNotice } from '@/components/auth-card';
import { api, ApiError } from '@/lib/api';
import { check } from '@/lib/form';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = check(ForgotSchema, { email });
    if (r.errors) return setFieldError(r.errors.email);
    setFieldError(undefined); setError(null); setBusy(true);
    try {
      const res = await api<{ message: string }>('/v1/auth/password/forgot', { body: r.data });
      setSent(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Reset your password" subtitle="We'll email you a link to choose a new one."
      footer={<Link href="/login" className="text-accent hover:underline">Back to sign in</Link>}>
      {sent ? (
        <div className="flex flex-col gap-3">
          <FormNotice>{sent}</FormNotice>
          <p className="text-sm text-ink-2">Sandbox: find the link in the <Link href="/sandbox/mailbox" className="text-accent hover:underline">sandbox mailbox</Link>.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormError message={error} />
          <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError} />
          <Button type="submit" size="lg" loading={busy}>Send reset link</Button>
        </form>
      )}
    </AuthCard>
  );
}
