'use client';

import { Badge, Button, Card, buttonClasses } from '@nocta/ui';
import { MailWarning, ShieldAlert, ShieldCheck, UserCheck, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RequireAuth } from '@/components/require-auth';
import { api, ApiError, type Me } from '@/lib/api';
import { EVENT_LABEL } from '@/lib/events';
import { formatDate } from '@/lib/form';
import { fmt, KIND_LABEL } from '@/lib/wallet';
import { EmptyState } from '@/components/empty-state';

interface Dashboard {
  balances: { currency: string; displayCode: string; decimals: number; available: string; locked: string; bonus: string }[];
  recentTransactions: { id: string; kind: string; displayCode: string; decimals: number; amount: string; createdAt: string }[];
}
interface SecurityEvent { id: string; kind: string; ip: string | null; createdAt: string }


function DashboardView({ me }: { me: Me }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [vip, setVip] = useState<string | null>(null);
  const [resend, setResend] = useState<'idle' | 'busy' | 'sent' | string>('idle');

  useEffect(() => {
    api<Dashboard>('/v1/me/dashboard').then(setData).catch(() => setData({ balances: [], recentTransactions: [] }));
    api<{ vip: { tier: { name: string } } }>('/v1/rewards').then((r) => setVip(r.vip.tier.name)).catch(() => undefined);
    api<SecurityEvent[]>('/v1/me/security-events').then((e) => setEvents(e.slice(0, 6))).catch(() => undefined);
  }, []);

  async function resendEmail() {
    setResend('busy');
    try { await api('/v1/me/verify-email/resend', { method: 'POST' }); setResend('sent'); }
    catch (err) { setResend(err instanceof ApiError ? err.message : 'Could not send'); }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="mt-1 text-sm text-ink-2">{me.username ?? me.email}</p>
        </div>
        <Badge tone="sandbox">Sandbox account</Badge>
      </div>

      {!me.emailVerified && (
        <Card className="mt-6 flex flex-wrap items-center gap-4 border-info/30 p-4">
          <MailWarning size={20} className="text-info" />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">Verify your email</div>
            <div className="text-ink-2">We sent a link to {me.email}. You need a verified email before identity verification and deposits.</div>
          </div>
          {resend === 'sent' ? <span className="text-sm text-positive">Sent. Check the <Link href="/sandbox/mailbox" className="underline">sandbox mailbox</Link>.</span>
            : <Button size="sm" variant="secondary" loading={resend === 'busy'} onClick={resendEmail}>Resend email</Button>}
          {resend !== 'idle' && resend !== 'busy' && resend !== 'sent' && <span className="w-full text-xs text-negative">{resend}</span>}
        </Card>
      )}

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        <Card className="p-5 md:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="card-title flex items-center gap-2"><Wallet size={16} className="text-accent" /> Balances</h2>
            <Link href="/wallet" className="text-xs text-ink-2 hover:text-ink">Open wallet</Link>
          </div>
          {data === null ? (
            <div className="mt-6 h-16 animate-pulse rounded-input bg-overlay" />
          ) : data.balances.length === 0 ? (
            <EmptyState art="chip" title="No funds yet" action={<Link href="/wallet?tab=deposit" className={buttonClasses({ size: 'sm' })}>Get test funds</Link>}>The faucet in your wallet gives you test funds to play with.</EmptyState>
          ) : (
            <table className="mt-4 w-full text-sm">
              <thead className="text-left text-xs text-ink-3"><tr><th className="py-2 font-medium">Currency</th><th className="font-medium">Available</th><th className="font-medium">Locked</th><th className="font-medium">Bonus</th></tr></thead>
              <tbody className="font-semibold tabular">
                {data.balances.map((b) => (
                  <tr key={b.currency} className="border-t border-subtle">
                    <td className="py-2.5">{b.displayCode}</td>
                    <td>{fmt(b.available, b.decimals)}</td><td>{fmt(b.locked, b.decimals)}</td><td>{fmt(b.bonus, b.decimals)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <h2 className="card-title">Account status</h2>
          <StatusRow ok={me.emailVerified} icon={MailWarning} label="Email" value={me.emailVerified ? 'Verified' : 'Not verified'} />
          <StatusRow ok={me.twoFactorEnabled} icon={me.twoFactorEnabled ? ShieldCheck : ShieldAlert} label="Two-factor" value={me.twoFactorEnabled ? 'On' : 'Off'} href="/settings/security" />
          <StatusRow ok={me.kycTier > 0} icon={UserCheck} label="Identity" value={me.kycTier > 0 ? `Level ${me.kycTier}` : 'Not verified'} href="/settings/verification" />
          <Link href="/rewards" className="mt-1 flex items-center justify-between border-t border-subtle pt-3 text-sm hover:text-ink">
            <span className="text-ink-2">VIP level</span><span className="text-accent">{vip ?? '…'} <span className="ml-1">→</span></span>
          </Link>
        </Card>
      </section>

      <section className="mt-4 grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="card-title">Recent transactions</h2>
          {data && data.recentTransactions.length > 0 ? (
            <ul className="mt-3 divide-y divide-subtle text-sm">
              {data.recentTransactions.map((t) => (
                <li key={`${t.id}${t.displayCode}`} className="flex items-center justify-between gap-4 py-2.5">
                  <span>{KIND_LABEL[t.kind] ?? t.kind}<span className="block text-xs text-ink-3">{formatDate(t.createdAt)}</span></span>
                  <span className={`text-right font-semibold tabular ${t.amount.startsWith('-') ? 'text-ink' : 'text-positive'}`}>{t.amount.startsWith('-') ? '' : '+'}{fmt(t.amount, t.decimals)} <span className="font-normal text-ink-3">{t.displayCode}</span></span>
                </li>
              ))}
            </ul>
          ) : data && <EmptyState art="coin" title="No transactions yet" action={<Link href="/wallet?tab=deposit" className={buttonClasses({ size: 'sm' })}>Get test funds</Link>}>Deposits, bets and prizes are listed here.</EmptyState>}
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="card-title">Security activity</h2>
            <Link href="/settings/security" className="text-xs text-ink-2 hover:text-ink">View all</Link>
          </div>
          <ul className="mt-3 divide-y divide-subtle text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex justify-between gap-4 py-2">
                <span>{EVENT_LABEL[e.kind] ?? e.kind}</span>
                <span className="shrink-0 text-ink-3">{formatDate(e.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}

function StatusRow({ ok, icon: Icon, label, value, href }: { ok: boolean; icon: typeof Wallet; label: string; value: string; href?: string }) {
  const body = (
    <div className="flex items-center justify-between text-sm">
      <span className="flex items-center gap-2 text-ink-2"><Icon size={15} className={ok ? 'text-positive' : 'text-ink-3'} />{label}</span>
      <span className={ok ? 'text-positive' : 'text-ink'}>{value}{href && !ok && <span className="ml-1 text-accent">→</span>}</span>
    </div>
  );
  return href && !ok ? <Link href={href} className="rounded-input hover:bg-overlay/50">{body}</Link> : body;
}

export default function DashboardPage() {
  return <RequireAuth>{(me) => <DashboardView me={me} />}</RequireAuth>;
}

