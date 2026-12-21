'use client';

import { AffiliateJoinSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input, StatTile } from '@nocta/ui';
import { Check, Copy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { RequireAuth } from '@/components/require-auth';
import { api, ApiError } from '@/lib/api';
import { check } from '@/lib/form';
import { fmt, newIdempotencyKey } from '@/lib/wallet';

interface Earning { currency: string; displayCode: string; decimals: number; activePlayers: number; ggr: string; cost: string; ngr: string; earned: string; paid: string; due: string }
interface Stats {
  affiliate: { code: string; commissionPct: number; createdAt: string; clicks: number; clicks30: number; referrals: number } | null;
  earnings?: Earning[];
}

function Join({ onJoined }: { onJoined: (s: Stats) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    const r = check(AffiliateJoinSchema, code.trim() ? { code } : {});
    if (r.errors) return setError(r.errors.code ?? 'Invalid code');
    setBusy(true);
    try { onJoined(await api<Stats>('/v1/affiliate', { body: r.data })); }
    catch (err) { setError(err instanceof ApiError ? err.message : 'Could not join'); }
    finally { setBusy(false); }
  }
  return (
    <Card className="mt-6 p-6">
      <h2 className="font-medium">Join the affiliate programme</h2>
      <p className="mt-1 max-w-2xl text-sm text-ink-2">
        Share your link. You earn 25% of the net gaming revenue from players who sign up through it: their losses minus their wins, rewards and completed bonuses. If that total goes negative it carries over, so commission is only paid on lifetime net revenue.
      </p>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1"><Input label="Your code (optional)" value={code} onChange={(e) => setCode(e.target.value)} error={error ?? undefined} hint="4 to 20 lowercase letters or digits. Leave empty for a random one." /></div>
        <Button type="submit" loading={busy}>Join</Button>
      </form>
    </Card>
  );
}

function Dashboard({ s, reload }: { s: Stats; reload: () => void }) {
  const a = s.affiliate!;
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setLink(`${window.location.origin}/r/${a.code}`), [a.code]);

  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setMsg({ ok: false, text: 'Copy failed. Select the link and copy it by hand.' }); }
  }
  async function claim(e: Earning) {
    setBusy(e.currency); setMsg(null);
    try {
      await api('/v1/affiliate/claim', { body: { currency: e.currency }, idempotencyKey: newIdempotencyKey() });
      setMsg({ ok: true, text: `${fmt(e.due, e.decimals)} ${e.displayCode} paid to your available balance.` });
      window.dispatchEvent(new Event('nocta:wallet'));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Claim failed' });
    } finally { setBusy(null); reload(); }
  }
  const rows = (s.earnings ?? []).filter((e) => e.activePlayers > 0 || BigInt(e.paid) > 0n);

  return (
    <>
      <Card className="mt-6 p-5">
        <div className="text-xs text-ink-3">Your referral link</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-input border border-subtle bg-overlay px-3 py-2 font-mono text-sm" data-testid="ref-link">{link}</code>
          <Button variant="secondary" onClick={copy}>{copied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy</>}</Button>
        </div>
        <p className="mt-2 text-xs text-ink-3">Commission {a.commissionPct}% of net gaming revenue. Signing up through your own link does not count, and accounts sharing your device are refused.</p>
      </Card>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <StatTile label="Link visits" value={a.clicks.toLocaleString()} hint={`${a.clicks30} in the last 30 days`} />
        <StatTile label="Sign-ups" value={a.referrals.toLocaleString()} />
        <StatTile label="Players who bet" value={Math.max(0, ...(s.earnings ?? []).map((e) => e.activePlayers)).toLocaleString()} hint="in any one currency" />
      </div>
      {msg && <p className={`mt-4 text-sm ${msg.ok ? 'text-positive' : 'text-negative'}`} role="status">{msg.text}</p>}
      <Card className="mt-4 p-5">
        <h2 className="text-sm font-medium">Commission by currency</h2>
        {rows.length === 0 ? <p className="mt-3 text-sm text-ink-2">No referred play yet. Commission appears here once players you referred place bets.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-ink-3"><tr><th className="py-1.5 font-medium">Currency</th><th className="font-medium">GGR</th><th className="font-medium">Costs</th><th className="font-medium">NGR</th><th className="font-medium">Paid</th><th className="font-medium">Due</th><th /></tr></thead>
              <tbody className="font-mono tabular">
                {rows.map((e) => (
                  <tr key={e.currency} className="border-t border-subtle">
                    <td className="py-2 font-sans">{e.displayCode}</td>
                    <td>{fmt(e.ggr, e.decimals)}</td><td>{fmt(e.cost, e.decimals)}</td><td>{fmt(e.ngr, e.decimals)}</td><td>{fmt(e.paid, e.decimals)}</td><td>{fmt(e.due, e.decimals)}</td>
                    <td className="text-right font-sans"><Button size="sm" disabled={BigInt(e.due) <= 0n} loading={busy === e.currency} onClick={() => claim(e)}>Claim</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function AffiliateView() {
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<Stats>('/v1/affiliate').then(setS).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load')), []);
  useEffect(() => { void load(); }, [load]);
  if (error) return <p className="mt-6 text-sm text-negative">{error}</p>;
  if (!s) return <div className="mt-6 h-40 animate-pulse rounded-card bg-overlay" />;
  return s.affiliate ? <Dashboard s={s} reload={load} /> : <Join onJoined={setS} />;
}

export default function AffiliatePage() {
  return (
    <RequireAuth>
      {() => (
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h1 className="font-display text-3xl font-black tracking-[-0.04em]">Affiliate</h1>
            <Badge tone="sandbox">Sandbox commission</Badge>
          </div>
          <AffiliateView />
        </div>
      )}
    </RequireAuth>
  );
}
