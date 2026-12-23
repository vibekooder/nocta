'use client';

import { Badge, Button, Card } from '@nocta/ui';
import { ShieldCheck, ShieldX } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Loading, Notice, PageHeader, Table, td } from '@/components/shell';
import { api, errorText, useApi, when } from '@/lib/api';

interface Run {
  id: number; startedAt: string; finishedAt: string; ok: boolean; accountsChecked: number; transactionsChecked: number;
  issues: { check: string; detail: Record<string, unknown> }[]; triggeredBy: string | null;
}

const CHECKS: [string, string][] = [
  ['balance_matches_entries', 'Every cached balance equals the sum of its ledger entries'],
  ['transaction_balanced', 'Every transaction sums to zero in each currency'],
  ['transaction_has_two_legs', 'Every transaction has at least two entries'],
  ['no_negative_balance', 'No player or house account is below zero where that is not allowed'],
  ['currency_sums_to_zero', 'All balances of a currency sum to zero (nothing created or lost)'],
  ['locked_matches_open_withdrawals', 'Locked funds equal open withdrawals plus fees, per player'],
  ['withdrawal_matches_payout', 'Every withdrawal closed on a test network has one payout with the same result'],
  ['payout_not_stuck', 'No payout has been under way for more than six hours'],
  ['deposit_on_chain', 'Recent deposits exist on the chain with the same amount'],
  ['withdrawal_on_chain', 'Recent withdrawals exist on the chain with the same amount and address'],
  ['unknown_wallet_use', 'Nothing left the hot wallet that Raika did not record'],
  ['deposit_posted_once', 'Every credited deposit was posted exactly once'],
];

export default function Reconciliation() {
  const { data, error, reload } = useApi<Run[]>('/v1/admin/reconciliation');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  async function runNow() {
    setBusy(true); setMsg(null);
    try {
      const r = await api<Run>('/v1/admin/reconciliation/run', { body: {} });
      setMsg(r.ok ? { ok: true, text: `Balanced: ${r.accountsChecked.toLocaleString()} accounts and ${r.transactionsChecked.toLocaleString()} transactions checked.` } : { ok: false, text: `${r.issues.length} issue(s) found. Details below; the failure is also in the audit log.` });
      if (!r.ok) setOpen(r.id);
      reload();
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Ledger reconciliation" sub="Recomputes every balance from the append-only ledger and compares it with the test network. Runs once a day on its own. A difference with the chain pauses withdrawals.">
        <Button loading={busy} onClick={runNow}>Run now</Button>
      </PageHeader>
      <Notice msg={msg} />
      <Card className="mb-6 p-4">
        <h2 className="mb-2 text-sm font-medium">What each run checks</h2>
        <ul className="grid gap-1 text-sm text-ink-2 md:grid-cols-2">{CHECKS.map(([k, v]) => <li key={k}>• {v}</li>)}</ul>
      </Card>
      {!data ? <Loading error={error} /> : (
        <Table head={['Run', 'Result', 'Checked', 'Started by', 'Finished']} empty={data.length === 0}>
          {data.map((r) => (
            <Fragment key={r.id}>
              <tr className={r.ok ? '' : 'cursor-pointer hover:bg-overlay/50'} onClick={() => !r.ok && setOpen(open === r.id ? null : r.id)}>
                <td className={`${td} font-mono text-xs`}>#{r.id}</td>
                <td className={td}>{r.ok
                  ? <Badge tone="positive"><ShieldCheck size={12} /> Balanced</Badge>
                  : <Badge tone="negative"><ShieldX size={12} /> {r.issues.length} issue{r.issues.length === 1 ? '' : 's'}</Badge>}</td>
                <td className={`${td} text-ink-2`}>{r.accountsChecked.toLocaleString()} accounts, {r.transactionsChecked.toLocaleString()} transactions</td>
                <td className={td}>{r.triggeredBy ?? <span className="text-ink-3">schedule</span>}</td>
                <td className={`${td} text-ink-2`}>{when(r.finishedAt)} <span className="text-xs text-ink-3">({new Date(r.finishedAt).getTime() - new Date(r.startedAt).getTime()} ms)</span></td>
              </tr>
              {open === r.id && (
                <tr><td colSpan={5} className="bg-overlay/30 px-3 py-3">
                  {r.issues.map((i, k) => <div key={k} className="font-mono text-xs"><span className="text-negative">{i.check}</span> {JSON.stringify(i.detail)}</div>)}
                </td></tr>
              )}
            </Fragment>
          ))}
        </Table>
      )}
    </>
  );
}
