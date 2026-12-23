'use client';

import { ChangePasswordSchema, ProfileSchema } from '@nocta/contracts';
import { Button, Card, Input } from '@nocta/ui';
import { useState } from 'react';
import { FormError, FormNotice } from '@/components/auth-card';
import { RequireAuth } from '@/components/require-auth';
import { useSession } from '@/components/session-provider';
import { SettingsNav } from '@/components/settings-nav';
import { api, ApiError, type FieldErrors, type Me } from '@/lib/api';
import { countryOptions } from '@/lib/countries';
import { check, formatDate } from '@/lib/form';

function Profile({ me }: { me: Me }) {
  const { refresh } = useSession();
  const [username, setUsername] = useState(me.username ?? '');
  const [err, setErr] = useState<string>();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const country = countryOptions().find((c) => c.code === me.countryCode)?.name ?? me.countryCode;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setOk(false);
    const r = check(ProfileSchema, { username });
    if (r.errors) return setErr(r.errors.username);
    setErr(undefined); setBusy(true);
    try { await api('/v1/me', { method: 'PATCH', body: r.data }); await refresh(); setOk(true); }
    catch (e2) { setErr(e2 instanceof ApiError ? (e2.fields.username ?? e2.message) : 'Could not save'); }
    finally { setBusy(false); }
  }

  return (
    <Card className="p-6">
      <h2 className="card-title">Profile</h2>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
        <div><dt className="text-ink-3">Email</dt><dd className="mt-0.5 truncate">{me.email}</dd></div>
        <div><dt className="text-ink-3">Date of birth</dt><dd className="mt-0.5">{me.dateOfBirth}</dd></div>
        <div><dt className="text-ink-3">Country</dt><dd className="mt-0.5">{country}</dd></div>
        <div><dt className="text-ink-3">Member since</dt><dd className="mt-0.5">{new Date(me.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</dd></div>
      </dl>
      <form onSubmit={save} className="mt-6 flex max-w-md flex-col gap-3" noValidate>
        <Input label="Public username" value={username} onChange={(e) => setUsername(e.target.value)} error={err}
          hint="Shown in bet feeds instead of your email. 3 to 20 letters, digits or underscores." />
        {ok && <FormNotice>Saved.</FormNotice>}
        <Button type="submit" className="self-start" loading={busy}>Save username</Button>
      </form>
    </Card>
  );
}

function Password() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setOk(false); setError(null);
    const r = check(ChangePasswordSchema, form);
    const next: FieldErrors = r.errors ?? {};
    if (form.newPassword !== form.confirm) next.confirm = 'Passwords do not match';
    setErrors(next);
    if (Object.keys(next).length || !r.data) return;
    setBusy(true);
    try {
      await api('/v1/me/password', { body: r.data });
      setOk(true); setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (e2) {
      if (e2 instanceof ApiError && Object.keys(e2.fields).length) setErrors(e2.fields);
      else setError(e2 instanceof ApiError ? e2.message : 'Could not change password');
    } finally { setBusy(false); }
  }

  return (
    <Card className="p-6">
      <h2 className="card-title">Password</h2>
      <p className="mt-1 text-sm text-ink-2">Changing it signs out your other sessions and emails you a notice.</p>
      <form onSubmit={save} className="mt-4 flex max-w-md flex-col gap-3" noValidate>
        <FormError message={error} />
        <Input label="Current password" type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} error={errors.currentPassword} />
        <Input label="New password" type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} error={errors.newPassword} />
        <Input label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} error={errors.confirm} />
        {ok && <FormNotice>Password changed. Other sessions were signed out.</FormNotice>}
        <Button type="submit" className="self-start" loading={busy}>Change password</Button>
      </form>
    </Card>
  );
}

export default function SettingsPage() {
  return (
    <RequireAuth>{(me) => (
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-6 page-title">Settings</h1>
        <SettingsNav />
        <div className="flex flex-col gap-4"><Profile me={me} /><Password /></div>
      </div>
    )}</RequireAuth>
  );
}
