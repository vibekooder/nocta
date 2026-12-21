'use client';

import { buttonClasses, Card, Input } from '@nocta/ui';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/shell';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const REPORTS = [
  { kind: 'daily-ggr', title: 'Daily GGR and NGR', body: 'Per UTC day and currency: rounds, players, staked, paid out, GGR, rewards paid and NGR after rewards.' },
  { kind: 'large-transactions', title: 'Large transactions (AML)', body: 'Deposits and withdrawals at or above a USD threshold, with player, country and KYC tier.' },
  { kind: 'self-exclusions', title: 'Self-exclusion register', body: 'Cooling-off periods and self-exclusions active at any time in the range.' },
  { kind: 'rg-limits', title: 'Responsible-gambling limits', body: 'Deposit, loss, wager and session limits set in the range, with when they took effect.' },
];

export default function Reports() {
  const [from, setFrom] = useState(day(-30));
  const [to, setTo] = useState(day(1));
  const [threshold, setThreshold] = useState('1000');
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from < to;
  const href = (kind: string) => `/api/v1/admin/reports/${kind}?${new URLSearchParams({ from, to, ...(kind === 'large-transactions' ? { threshold } : {}) })}`;
  return (
    <>
      <PageHeader title="Reports" sub="CSV exports built from the ledger and game records. Dates are UTC; the end date is not included. Up to 366 days per report." />
      <Card className="mb-6 flex flex-wrap items-start gap-3 p-5">
        <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To (not included)" type="date" value={to} onChange={(e) => setTo(e.target.value)} error={valid ? undefined : 'From must be before To'} />
        <Input label="Large-transaction threshold (USD)" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value.replace(/[^\d]/g, ''))} />
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {REPORTS.map((r) => (
          <Card key={r.kind} className="flex flex-col p-5">
            <h2 className="font-medium">{r.title}</h2>
            <p className="mt-1 flex-1 text-sm text-ink-2">{r.body}</p>
            <a href={valid ? href(r.kind) : undefined} aria-disabled={!valid} download
              className={buttonClasses({ variant: 'secondary', size: 'sm', className: `mt-4 self-start ${valid ? '' : 'pointer-events-none opacity-50'}` })}>
              <Download size={14} /> Download CSV
            </a>
          </Card>
        ))}
      </div>
    </>
  );
}
