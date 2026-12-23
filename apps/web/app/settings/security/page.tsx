'use client';

import { Badge, Button, Card, Input } from '@nocta/ui';
import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { FormError, FormNotice } from '@/components/auth-card';
import { RequireAuth } from '@/components/require-auth';
import { useSession } from '@/components/session-provider';
import { SettingsNav } from '@/components/settings-nav';
import { api, ApiError, type Me } from '@/lib/api';
import { EVENT_LABEL } from '@/lib/events';
import { formatDate } from '@/lib/form';

interface Session { id: string; device: string; ip: string | null; createdAt: string; lastUsedAt: string; current: boolean }
interface Device { id: string; label: string; firstSeenAt: string; lastSeenAt: string; lastIp: string | null }
interface SecurityEvent { id: string; kind: string; ip: string | null; createdAt: string }

function TwoFactor({ me }: { me: Me }) {
  const { refresh } = useSession();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setError(null); setBusy(true);
    try {
      const r = await api<{ secret: string; otpauthUri: string }>('/v1/me/2fa/setup', { method: 'POST' });
      setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauthUri, { margin: 1, width: 192, color: { dark: '#0b0d10', light: '#f2f4f7' } }) });
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not start setup'); }
    finally { setBusy(false); }
  }

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code from your app.');
    setError(null); setBusy(true);
    try {
      const r = await api<{ recoveryCodes: string[] }>('/v1/me/2fa/enable', { body: { code: code.trim() } });
      setCodes(r.recoveryCodes); setSetup(null); setCode(''); await refresh();
    } catch (e2) { setError(e2 instanceof ApiError ? e2.message : 'Could not enable'); }
    finally { setBusy(false); }
  }

  async function disable(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || !password) return setError('Enter a code and your password.');
    setError(null); setBusy(true);
    try { await api('/v1/me/2fa/disable', { body: { code: code.trim(), password } }); setDisabling(false); setCode(''); setPassword(''); await refresh(); }
    catch (e2) { setError(e2 instanceof ApiError ? e2.message : 'Could not disable'); }
    finally { setBusy(false); }
  }

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between">
        <h2 className="card-title">Two-factor authentication</h2>
        <Badge tone={me.twoFactorEnabled ? 'positive' : 'neutral'}>{me.twoFactorEnabled ? 'On' : 'Off'}</Badge>
      </div>
      <p className="mt-1 text-sm text-ink-2">Use an authenticator app (1Password, Google Authenticator, Authy) for a code at every sign-in.</p>
      <div className="mt-4 flex flex-col gap-4">
        <FormError message={error} />
        {codes && (
          <div className="rounded-card border border-accent/30 bg-accent/5 p-4">
            <div className="text-sm font-medium">Save your recovery codes</div>
            <p className="mt-1 text-xs text-ink-2">Each works once if you lose your device. They won't be shown again.</p>
            <ul className="mt-3 grid grid-cols-2 gap-1.5 font-mono text-sm">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => setCodes(null)}>I've saved them</Button>
          </div>
        )}
        {!me.twoFactorEnabled && !setup && !codes && <Button className="self-start" onClick={start} loading={busy}>Set up two-factor</Button>}
        {setup && (
          <form onSubmit={enable} className="flex flex-col gap-4 md:flex-row md:items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR code for your authenticator app" width={192} height={192} className="rounded-card" />
            <div className="flex flex-1 flex-col gap-3">
              <p className="text-sm text-ink-2">Scan the code, or enter this key manually:</p>
              <code className="break-all rounded-input bg-overlay px-3 py-2 font-mono text-sm">{setup.secret}</code>
              <Input label="6-digit code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
              <div className="flex gap-2">
                <Button type="submit" loading={busy}>Turn on</Button>
                <Button type="button" variant="ghost" onClick={() => setSetup(null)}>Cancel</Button>
              </div>
            </div>
          </form>
        )}
        {me.twoFactorEnabled && !disabling && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm text-ink-2">{me.recoveryCodesLeft} recovery codes left</span>
            <Button variant="danger" size="sm" onClick={() => setDisabling(true)}>Turn off</Button>
          </div>
        )}
        {disabling && (
          <form onSubmit={disable} className="flex max-w-md flex-col gap-3">
            <Input label="Authenticator or recovery code" value={code} onChange={(e) => setCode(e.target.value)} />
            <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="flex gap-2">
              <Button type="submit" variant="danger" loading={busy}>Turn off two-factor</Button>
              <Button type="button" variant="ghost" onClick={() => setDisabling(false)}>Cancel</Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

function Sessions() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Session[]>('/v1/me/sessions').then(setSessions).catch(() => undefined);
    api<Device[]>('/v1/me/devices').then(setDevices).catch(() => undefined);
    api<SecurityEvent[]>('/v1/me/security-events').then(setEvents).catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  async function revoke(id: string) {
    await api(`/v1/me/sessions/${id}`, { method: 'DELETE' }).catch(() => undefined);
    load();
  }
  const [all, setAll] = useState(false);
  async function revokeOthers() {
    const r = await api<{ revoked: number }>('/v1/me/sessions/revoke-others', { method: 'POST' }).catch(() => ({ revoked: 0 }));
    setNotice(`Signed out ${r.revoked} other session${r.revoked === 1 ? '' : 's'}.`);
    load();
  }

  return (
    <>
      <Card className="p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="card-title">Active sessions</h2>
          {sessions.length > 1 && <Button size="sm" variant="secondary" onClick={revokeOthers}>Sign out other sessions</Button>}
        </div>
        {notice && <div className="mt-3"><FormNotice>{notice}</FormNotice></div>}
        <ul className="mt-3 divide-y divide-subtle">
          {(all ? sessions : sessions.slice(0, 5)).map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 py-3 text-sm">
              <div>
                <div className="flex items-center gap-2">{s.device}{s.current && <Badge tone="accent">This device</Badge>}</div>
                <div className="text-xs text-ink-3">{s.ip ?? 'Unknown IP'} · last active {formatDate(s.lastUsedAt)}</div>
              </div>
              {!s.current && <Button size="sm" variant="ghost" onClick={() => revoke(s.id)}>Sign out</Button>}
            </li>
          ))}
        </ul>
        {!all && sessions.length > 5 && <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll(true)}>Show all {sessions.length}</Button>}
      </Card>
      <Card className="p-6">
        <h2 className="card-title">Known devices</h2>
        <ul className="mt-3 divide-y divide-subtle text-sm">
          {devices.map((d) => (
            <li key={d.id} className="flex justify-between gap-4 py-2.5">
              <span>{d.label}</span>
              <span className="text-xs text-ink-3">first seen {formatDate(d.firstSeenAt)} · last {formatDate(d.lastSeenAt)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-6">
        <h2 className="card-title">Security log</h2>
        <ul className="mt-3 divide-y divide-subtle text-sm">
          {events.map((e) => (
            <li key={e.id} className="flex justify-between gap-4 py-2">
              <span className={e.kind === 'login_failed' ? 'text-negative' : undefined}>{EVENT_LABEL[e.kind] ?? e.kind}</span>
              <span className="text-xs text-ink-3">{e.ip ? `${e.ip} · ` : ''}{formatDate(e.createdAt)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

export default function SecurityPage() {
  return (
    <RequireAuth>{(me) => (
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-6 page-title">Settings</h1>
        <SettingsNav />
        <div className="flex flex-col gap-4"><TwoFactor me={me} /><Sessions /></div>
      </div>
    )}</RequireAuth>
  );
}
