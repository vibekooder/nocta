'use client';

import { RgBreakSchema, RgLimitSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input, cn } from '@nocta/ui';
import { useCallback, useEffect, useState } from 'react';
import { FormError, FormNotice } from '@/components/auth-card';
import { RequireAuth } from '@/components/require-auth';
import { SettingsNav } from '@/components/settings-nav';
import { api, ApiError, type FieldErrors } from '@/lib/api';
import { check, formatDate } from '@/lib/form';
import { useCatalogue } from '@/lib/games';
import { fmt } from '@/lib/wallet';

interface Limit { kind: string; period: string; currency: string | null; amount: string | null; effectiveAt: string }
interface RgStatus {
  limits: Limit[]; pending: Limit[];
  usage: { currency: string; period: string; wagered: string; lost: string; deposited: string }[];
  exclusion: { kind: string; startsAt: string; endsAt: string | null } | null;
  realityCheckMinutes: number | null; sessionStartedAt: string | null;
}
const PERIOD = { day: 'Daily (24 h)', week: 'Weekly (7 days)', month: 'Monthly (30 days)', session: 'Per session' } as const;
const KIND = { deposit: 'Deposit', loss: 'Loss', wager: 'Wager', session_minutes: 'Session time' } as const;
const select = 'h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink';

function Limits() {
  const cat = useCatalogue();
  const [st, setSt] = useState<RgStatus | null>(null);
  const load = useCallback(() => api<RgStatus>('/v1/rg').then(setSt).catch(() => undefined), []);
  useEffect(() => { void load(); }, [load]);
  const cur = (code: string | null) => cat?.limits.find((l) => l.currency === code);
  const show = (l: Limit) => l.kind === 'session_minutes' ? `${l.amount} min` : l.amount === null ? 'No limit' : `${fmt(l.amount, cur(l.currency)?.decimals ?? 6)} ${cur(l.currency)?.displayCode ?? l.currency}`;
  const used = (l: Limit) => {
    const u = st?.usage.find((x) => x.currency === l.currency && x.period === l.period);
    if (!u || l.kind === 'session_minutes') return null;
    const v = l.kind === 'deposit' ? u.deposited : l.kind === 'wager' ? u.wagered : (BigInt(u.lost) > 0n ? u.lost : '0');
    return fmt(v, cur(l.currency)?.decimals ?? 6);
  };

  // ---- money limit form
  const [form, setForm] = useState({ kind: 'loss', period: 'day', currency: 'USDT', amount: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [busy, setBusy] = useState(false);
  async function submit(body: unknown) {
    setMsg({});
    const r = check(RgLimitSchema, body);
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try {
      const res = await api<{ applied: 'now' | 'scheduled'; effectiveAt: string }>('/v1/rg/limits', { method: 'PUT', body: r.data });
      setMsg({ ok: res.applied === 'now' ? 'Limit applied now.' : `Higher limits and removals wait 24 hours. This change applies on ${formatDate(res.effectiveAt)}.` });
      setForm((f) => ({ ...f, amount: '' }));
      await load();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields); else setMsg({ err: e instanceof ApiError ? e.message : 'Could not save' });
    } finally { setBusy(false); }
  }

  // ---- session and reality check
  const [minutes, setMinutes] = useState('');
  const sessionLimit = st?.limits.find((l) => l.kind === 'session_minutes');
  async function reality(v: string) {
    await api('/v1/rg/reality-check', { method: 'PUT', body: { minutes: v === 'off' ? null : Number(v) } }).catch(() => undefined);
    window.dispatchEvent(new Event('nocta:rg'));
    await load();
  }

  // ---- breaks
  const [brk, setBrk] = useState({ kind: 'cooling_off', duration: '24h', password: '', confirm: false });
  const [brkErrors, setBrkErrors] = useState<FieldErrors>({});
  const [brkMsg, setBrkMsg] = useState<string | null>(null);
  async function takeBreak(e: React.FormEvent) {
    e.preventDefault();
    setBrkMsg(null);
    const r = check(RgBreakSchema, brk);
    if (r.errors) return setBrkErrors(r.errors);
    if (!brk.confirm) return setBrkErrors({ confirm: 'Tick the box to confirm you understand this cannot be undone.' });
    setBrkErrors({}); setBusy(true);
    try { await api('/v1/rg/break', { body: r.data }); setBrk({ ...brk, password: '', confirm: false }); await load(); }
    catch (e2) { if (e2 instanceof ApiError && Object.keys(e2.fields).length) setBrkErrors(e2.fields); else setBrkMsg(e2 instanceof ApiError ? e2.message : 'Could not start the break'); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      {st?.exclusion && (
        <Card className="border-sandbox/40 bg-sandbox/10 p-5">
          <h2 className="font-medium">{st.exclusion.kind === 'cooling_off' ? 'You are on a break' : 'You have self-excluded'}</h2>
          <p className="mt-1 text-sm text-ink-2">
            Play and deposits are paused {st.exclusion.endsAt ? `until ${formatDate(st.exclusion.endsAt)}` : 'permanently'}. You can still sign in and withdraw your balance.
          </p>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="font-medium">Money limits</h2>
        <p className="mt-1 text-sm text-ink-2">Limits use rolling periods and apply per currency. Lower limits apply at once. Raising or removing one waits 24 hours.</p>
        <FormError message={msg.err ?? null} />
        {msg.ok && <div className="mt-3"><FormNotice>{msg.ok}</FormNotice></div>}
        <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_1.2fr_auto] sm:items-end" noValidate
          onSubmit={(e) => { e.preventDefault(); void submit({ ...form, amount: form.amount.trim() }); }}>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Type
            <select className={select} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="loss">Loss</option><option value="wager">Wager</option><option value="deposit">Deposit</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Period
            <select className={select} value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })}>
              <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Currency
            <select className={select} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {cat?.limits.map((l) => <option key={l.currency} value={l.currency}>{l.displayCode}</option>)}
            </select>
          </label>
          <Input label="Amount" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={errors.amount} className="font-mono" />
          <Button type="submit" loading={busy}>Set limit</Button>
        </form>

        <div className="mt-6 overflow-x-auto">
          {!st ? <div className="h-10 animate-pulse rounded-input bg-overlay" /> : st.limits.length === 0 ? <p className="text-sm text-ink-3">No limits set.</p> : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-3"><tr><th className="py-2 font-medium">Limit</th><th className="font-medium">Amount</th><th className="font-medium">Used</th><th /></tr></thead>
              <tbody>
                {st.limits.map((l) => (
                  <tr key={`${l.kind}${l.period}${l.currency}`} className="border-t border-subtle">
                    <td className="py-2">{KIND[l.kind as keyof typeof KIND]} · {PERIOD[l.period as keyof typeof PERIOD]}</td>
                    <td className="font-mono">{show(l)}</td>
                    <td className="font-mono text-ink-2">{used(l) ?? '–'}</td>
                    <td className="text-right">
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void submit(l.kind === 'session_minutes'
                        ? { kind: l.kind, period: 'session', minutes: null } : { kind: l.kind, period: l.period, currency: l.currency, amount: null })}>Remove</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {st && st.pending.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-ink-3">Scheduled changes</h3>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {st.pending.map((l) => (
                  <li key={`${l.kind}${l.period}${l.currency}${l.effectiveAt}`} className="flex justify-between">
                    <span>{KIND[l.kind as keyof typeof KIND]} · {PERIOD[l.period as keyof typeof PERIOD]}: {l.amount === null ? 'remove' : show(l)}</span>
                    <span className="text-ink-2">{formatDate(l.effectiveAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="font-medium">Session time</h2>
        <p className="mt-1 text-sm text-ink-2">
          A session starts when you sign in. {sessionLimit ? `Your limit is ${sessionLimit.amount} minutes; play stops after that until you sign in again.` : 'No session limit set.'}
          {st?.sessionStartedAt && ` This session started ${formatDate(st.sessionStartedAt)}.`}
        </p>
        <form className="mt-4 flex flex-wrap items-end gap-3" noValidate onSubmit={(e) => { e.preventDefault(); void submit({ kind: 'session_minutes', period: 'session', minutes: Number(minutes) }); }}>
          <Input label="Session limit (minutes, 10 to 1440)" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.trim())} error={errors.minutes} className="w-56 font-mono" />
          <Button type="submit" variant="secondary" loading={busy} disabled={!/^\d+$/.test(minutes)}>Set session limit</Button>
        </form>
        <label className="mt-5 flex max-w-xs flex-col gap-1.5 text-xs font-medium text-ink-2">Reality check reminder
          <select className={select} value={st?.realityCheckMinutes ?? 'off'} onChange={(e) => void reality(e.target.value)}>
            <option value="off">Off</option><option value="15">Every 15 minutes</option><option value="30">Every 30 minutes</option>
            <option value="60">Every hour</option><option value="120">Every 2 hours</option>
          </select>
        </label>
      </Card>

      <Card className="p-6">
        <h2 className="font-medium">Take a break</h2>
        <p className="mt-1 text-sm text-ink-2">Pauses play and deposits. Neither can be shortened or lifted once started. You can still withdraw.</p>
        {brkMsg && <div className="mt-3"><FormError message={brkMsg} /></div>}
        <form onSubmit={takeBreak} className="mt-4 flex max-w-xl flex-col gap-4" noValidate>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind of break">
            {(['cooling_off', 'self_exclusion'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={brk.kind === k}
                onClick={() => setBrk({ ...brk, kind: k, duration: k === 'cooling_off' ? '24h' : '6m' })}
                className={cn('rounded-card border p-3 text-left text-sm', brk.kind === k ? 'border-accent bg-accent/5' : 'border-subtle bg-raised hover:border-strong')}>
                <div className="font-medium">{k === 'cooling_off' ? 'Cooling-off' : 'Self-exclusion'}</div>
                <div className="mt-0.5 text-xs text-ink-2">{k === 'cooling_off' ? '24 hours to 30 days' : '6 months to permanent'}</div>
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Duration
            <select className={select} value={brk.duration} onChange={(e) => setBrk({ ...brk, duration: e.target.value })}>
              {(brk.kind === 'cooling_off' ? [['24h', '24 hours'], ['7d', '7 days'], ['30d', '30 days']] : [['6m', '6 months'], ['1y', '1 year'], ['5y', '5 years'], ['permanent', 'Permanent']])
                .map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <Input label="Password" type="password" autoComplete="current-password" value={brk.password} onChange={(e) => setBrk({ ...brk, password: e.target.value })} error={brkErrors.password} />
          <label className="flex items-start gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={brk.confirm} onChange={(e) => setBrk({ ...brk, confirm: e.target.checked })} className="mt-0.5 accent-[var(--color-accent)]" />
            I understand this cannot be undone or shortened.
          </label>
          {brkErrors.confirm && <p className="-mt-2 text-xs text-negative">{brkErrors.confirm}</p>}
          <Button type="submit" variant="danger" loading={busy} className="self-start">Start {brk.kind === 'cooling_off' ? 'cooling-off' : 'self-exclusion'}</Button>
        </form>
        {st?.exclusion && <Badge tone="sandbox" className="mt-4">A break is already active; a new one runs alongside it</Badge>}
      </Card>
    </div>
  );
}

export default function LimitsPage() {
  return (
    <RequireAuth>{() => (
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-6 font-display text-3xl font-black tracking-[-0.04em]">Settings</h1>
        <SettingsNav />
        <Limits />
      </div>
    )}</RequireAuth>
  );
}
