'use client';

import { Card, StatTile } from '@nocta/ui';
import Link from 'next/link';
import { useState } from 'react';
import { Filter, Loading, PageHeader, Table, can, td, useStaff } from '@/components/shell';
import { fmt, useApi, when } from '@/lib/api';

interface Money { currency: string; displayCode: string; decimals: number; window: string; deposits: string; withdrawals: string; staked: string; paid: string; ggr: string; rewardsPaid: string }
interface Dash { counts: Record<string, number>; money: Money[]; reconciliation: { id: number; ok: boolean; finishedAt: string; issues: number } | null }

export default function Overview() {
  const staff = useStaff();
  const allowed = can(staff, 'analytics.read');
  const { data, error } = useApi<Dash>(allowed ? '/v1/admin/dashboard' : null);
  const [win, setWin] = useState('24h');

  if (!allowed) {
    return (
      <>
        <PageHeader title="Welcome" sub={`Signed in as ${staff.email}.`} />
        <p className="text-sm text-ink-2">Pick a section from the menu.</p>
      </>
    );
  }
  if (!data) return <Loading error={error} />;
  const c = data.counts;
  const queue = [
    { label: 'Withdrawals in review', value: c.withdrawalsInReview, href: '/withdrawals' },
    { label: 'Open risk flags', value: c.openFlags, href: '/risk' },
    { label: 'Open support tickets', value: c.openTickets, href: '/support' },
    { label: 'Adjustments to approve', value: c.adjustmentsPending, href: '/approvals' },
  ];
  const rec = data.reconciliation;
  return (
    <>
      <PageHeader title="Overview" sub="Live numbers from the sandbox database. Demo funds only." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Players" value={c.players!.toLocaleString()} hint={`${c.newPlayers24h} new today, ${c.newPlayers7d} this week`} />
        <StatTile label="Active players (24h)" value={c.activePlayers24h!.toLocaleString()} />
        <StatTile label="Active bonuses" value={c.activeBonuses!.toLocaleString()} />
        <Link href="/reconciliation">
          <StatTile label="Ledger reconciliation" value={rec ? (rec.ok ? 'Balanced' : `${rec.issues} issues`) : 'Not run yet'} hint={rec ? `Last run ${when(rec.finishedAt)}` : 'Runs daily'} className={rec && !rec.ok ? 'border-negative/60' : ''} />
        </Link>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {queue.map((q) => (
          <Link key={q.href} href={q.href}>
            <Card className="flex items-center justify-between p-4 hover:border-accent/40">
              <span className="text-sm text-ink-2">{q.label}</span>
              <span className={`font-display text-xl font-bold ${q.value ? 'text-accent' : 'text-ink-3'}`}>{q.value}</span>
            </Card>
          </Link>
        ))}
      </div>
      <div className="mb-3 mt-8 flex items-center justify-between">
        <h2 className="font-medium">Money by currency</h2>
        <Filter value={win} onChange={setWin} options={[['24h', 'Last 24 hours'], ['7d', 'Last 7 days']]} />
      </div>
      <Table head={['Currency', 'Deposits', 'Withdrawals', 'Staked', 'Paid out', 'GGR', 'Rewards paid']}>
        {data.money.filter((m) => m.window === win).map((m) => (
          <tr key={m.currency}>
            <td className={`${td} font-medium`}>{m.displayCode}</td>
            {[m.deposits, m.withdrawals, m.staked, m.paid].map((v, i) => <td key={i} className={`${td} font-mono`}>{fmt(v, m.decimals)}</td>)}
            <td className={`${td} font-mono ${BigInt(m.ggr) < 0n ? 'text-negative' : ''}`}>{fmt(m.ggr, m.decimals)}</td>
            <td className={`${td} font-mono`}>{fmt(m.rewardsPaid, m.decimals)}</td>
          </tr>
        ))}
      </Table>
      <p className="mt-2 text-xs text-ink-3">GGR is stakes minus payouts on settled rounds. Withdrawals count completed ones only.</p>
    </>
  );
}
