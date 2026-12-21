'use client';

import { KycSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FormError, FormNotice } from '@/components/auth-card';
import { RequireAuth } from '@/components/require-auth';
import { useSession } from '@/components/session-provider';
import { SettingsNav } from '@/components/settings-nav';
import { api, ApiError, type FieldErrors, type Me } from '@/lib/api';
import { check, formatDate } from '@/lib/form';

interface KycCase { id: string; targetTier: number; status: string; provider: string; createdAt: string }

function Verification({ me }: { me: Me }) {
  const { refresh } = useSession();
  const [cases, setCases] = useState<KycCase[]>([]);
  const [form, setForm] = useState({ legalName: '', documentType: 'passport', documentNumber: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<KycCase[]>('/v1/me/kyc').then(setCases).catch(() => undefined); }, [me.kycTier]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const r = check(KycSchema, form);
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try { await api('/v1/me/kyc', { body: r.data }); await refresh(); }
    catch (e2) { if (e2 instanceof ApiError && Object.keys(e2.fields).length) setErrors(e2.fields); else setError(e2 instanceof ApiError ? e2.message : 'Submission failed'); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Identity verification</h2>
          <Badge tone={me.kycTier > 0 ? 'positive' : 'neutral'}>{me.kycTier > 0 ? `Level ${me.kycTier}` : 'Not verified'}</Badge>
        </div>
        <p className="mt-1 text-sm text-ink-2">
          Level 1 is needed for deposits and withdrawals. In the sandbox a mock provider approves instantly and no document data is stored. A licensed provider replaces it before launch.
        </p>
        {me.kycTier > 0 ? (
          <div className="mt-4"><FormNotice>Your identity is verified at level {me.kycTier}.</FormNotice></div>
        ) : !me.emailVerified ? (
          <p className="mt-4 text-sm">Verify your email first. <Link href="/dashboard" className="text-accent hover:underline">Resend the link from your dashboard.</Link></p>
        ) : (
          <form onSubmit={submit} className="mt-4 flex max-w-md flex-col gap-3" noValidate>
            <FormError message={error} />
            <Input label="Full legal name" value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} error={errors.legalName} />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="doctype" className="text-xs font-medium text-ink-2">Document type</label>
              <select id="doctype" value={form.documentType} onChange={(e) => setForm({ ...form, documentType: e.target.value })} className="h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink">
                <option value="passport">Passport</option><option value="id_card">National ID card</option><option value="driving_licence">Driving licence</option>
              </select>
            </div>
            <Input label="Document number" value={form.documentNumber} onChange={(e) => setForm({ ...form, documentNumber: e.target.value })} error={errors.documentNumber} hint="Sandbox: any 5 to 20 letters or digits. Not stored." />
            <Button type="submit" className="self-start" loading={busy}>Submit for verification</Button>
          </form>
        )}
      </Card>
      {cases.length > 0 && (
        <Card className="p-6">
          <h2 className="font-medium">History</h2>
          <ul className="mt-3 divide-y divide-subtle text-sm">
            {cases.map((c) => (
              <li key={c.id} className="flex justify-between py-2">
                <span>Level {c.targetTier} · {c.provider} provider</span>
                <span className="text-ink-2">{c.status} · {formatDate(c.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function VerificationPage() {
  return (
    <RequireAuth>{(me) => (
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-6 font-display text-3xl font-black tracking-[-0.04em]">Settings</h1>
        <SettingsNav />
        <Verification me={me} />
      </div>
    )}</RequireAuth>
  );
}
