'use client';

import { DepositReleaseSchema, PaymentControlSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { Loading, Notice, PageHeader, Table, can, td, useStaff } from '@/components/shell';
import { api, errorText, fmt, useApi, when } from '@/lib/api';
import { check } from '@/lib/form';
import { FLAG_LABEL } from '@/lib/labels';

interface Control { network: string; name: string; depositsPaused: boolean; withdrawalsPaused: boolean; reason: string | null; updatedBy: string | null; updatedAt: string }
interface Held { id: string; userId: string; email: string; country: string; amount: string; decimals: number; displayCode: string; network: string; holdReasons: string[]; detectedAt: string }
interface Open { id: string; status: string; nonce: number; lastError: string | null; createdAt: string; txHash: string | null }
interface Payments {
  controls: Control[]; held: Held[];
  payouts: { enabled: boolean; waiting: string | null; lastError: string | null; wallet: { address: string; eth: string; usdc: string } | null; open: Open[] };
  watcher: { enabled: boolean; lastBlock: string | null; lastScanAt: string | null; lastError: string | null };
}
type Msg = { ok: boolean; text: string } | null;
const PAYOUT_LABEL: Record<string, string> = { created: 'Waiting for signature', signed: 'Signed', submitted: 'Sent, confirming' };

function Switches({ c, editable, done }: { c: Control; editable: boolean; done: (m: Msg) => void }) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function save(next: { depositsPaused: boolean; withdrawalsPaused: boolean }) {
    const r = check(PaymentControlSchema, { ...next, reason });
    if (r.errors) return setErr(r.errors.reason);
    setErr(undefined); setBusy(true);
    try { await api(`/v1/admin/payments/controls/${c.network}`, { method: 'PUT', body: r.data }); setReason(''); done({ ok: true, text: `${c.name} updated.` }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-2 text-sm font-medium">{c.name}</span>
        <Badge tone={c.depositsPaused ? 'negative' : 'positive'}>Deposits {c.depositsPaused ? 'paused' : 'open'}</Badge>
        <Badge tone={c.withdrawalsPaused ? 'negative' : 'positive'}>Withdrawals {c.withdrawalsPaused ? 'paused' : 'open'}</Badge>
      </div>
      {c.reason && <p className="mt-1.5 text-xs text-ink-2">{c.reason} <span className="text-ink-3">({c.updatedBy ?? 'automatic safety check'}, {when(c.updatedAt)})</span></p>}
      {editable && (
        <div className="mt-2 flex flex-wrap items-start gap-2">
          <Input className="w-72" aria-label={`Reason for changing ${c.name}`} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} error={err} />
          <Button size="sm" variant="secondary" className="mt-1" loading={busy} onClick={() => save({ depositsPaused: !c.depositsPaused, withdrawalsPaused: c.withdrawalsPaused })}>{c.depositsPaused ? 'Resume' : 'Pause'} deposits</Button>
          <Button size="sm" variant="secondary" className="mt-1" loading={busy} onClick={() => save({ depositsPaused: c.depositsPaused, withdrawalsPaused: !c.withdrawalsPaused })}>{c.withdrawalsPaused ? 'Resume' : 'Pause'} withdrawals</Button>
        </div>
      )}
    </li>
  );
}

function Release({ d, own, done }: { d: Held; own: boolean; done: (m: Msg) => void }) {
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (own) return <p className="text-xs text-ink-3">This is your own deposit. Another staff member has to decide.</p>;
  async function release() {
    const r = check(DepositReleaseSchema, { note });
    if (r.errors) return setErr(r.errors.note);
    setErr(undefined); setBusy(true);
    try { await api(`/v1/admin/payments/deposits/${d.id}/release`, { body: r.data }); done({ ok: true, text: "Released. The deposit is in the player's balance." }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Input className="w-72" aria-label="Why it can be released" placeholder="Why it can be released" value={note} onChange={(e) => setNote(e.target.value)} error={err} />
      <Button size="sm" className="mt-1" loading={busy} onClick={release}>Add to balance</Button>
    </div>
  );
}

export default function PaymentsPage() {
  const staff = useStaff();
  const { data, error, reload } = useApi<Payments>('/v1/admin/payments');
  const [msg, setMsg] = useState<Msg>(null);
  const done = (m: Msg) => { setMsg(m); reload(); };
  const decide = can(staff, 'withdrawals.approve');
  if (!data) return <Loading error={error} />;
  const { payouts, watcher } = data;
  return (
    <>
      <PageHeader title="Payments" sub="Deposits and withdrawals on public test networks. Testnet coins have no value."><Button variant="secondary" onClick={reload}>Refresh</Button></PageHeader>
      <Notice msg={msg} />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-sm font-medium">Hot wallet on Sepolia</h2>
          {!payouts.enabled ? <p className="mt-2 text-sm text-ink-2">Withdrawals are off: no signer is set up.</p> : !payouts.wallet ? <p className="mt-2 text-sm text-negative">The signer or the network does not answer. {payouts.lastError}</p> : (
            <>
              <p className="mt-2 break-all font-mono text-xs text-ink-2">{payouts.wallet.address}</p>
              <p className="mt-2 text-sm tabular">{fmt(payouts.wallet.eth, 18)} ETH, {fmt(payouts.wallet.usdc, 6)} USDC</p>
            </>
          )}
          {payouts.waiting && <p className="mt-2 text-sm text-negative">Withdrawals are waiting. {payouts.waiting}.</p>}
          {payouts.wallet && payouts.lastError && <p className="mt-2 text-sm text-negative">Last error: {payouts.lastError}</p>}
          <h2 className="mt-5 text-sm font-medium">Deposit watcher</h2>
          <p className="mt-2 text-sm text-ink-2">{!watcher.enabled ? 'Off: no extended public key is set up.' : watcher.lastError ? `Error: ${watcher.lastError}` : `Block ${watcher.lastBlock ?? '…'}, scanned ${when(watcher.lastScanAt)}`}</p>
        </Card>
        <Card className="p-5">
          <h2 className="text-sm font-medium">Pause switches</h2>
          <ul className="mt-1 divide-y divide-subtle">{data.controls.filter((c) => c.network !== 'simulated').map((c) => <Switches key={c.network} c={c} editable={decide} done={done} />)}</ul>
          {data.controls.every((c) => c.network === 'simulated') && <p className="mt-2 text-sm text-ink-2">No test network is on.</p>}
        </Card>
      </div>
      <h2 className="mb-2 text-sm font-medium">Held deposits</h2>
      <Table head={['Player', 'Amount', 'Why it is held', 'Arrived']} empty={data.held.length === 0}>
        {data.held.map((d) => (
          <Fragment key={d.id}>
            <tr>
              <td className={td}><Link href={`/players/${d.userId}`} className="hover:text-accent">{d.email}</Link><div className="text-xs text-ink-3">{d.country}</div></td>
              <td className={`${td} font-mono`}>{fmt(d.amount, d.decimals)} {d.displayCode}</td>
              <td className={td}>{d.holdReasons.map((r) => <Badge key={r} tone="accent" className="mr-1">{FLAG_LABEL[r] ?? r}</Badge>)}</td>
              <td className={`${td} text-ink-2`}>{when(d.detectedAt)}</td>
            </tr>
            {decide && <tr><td colSpan={4} className="bg-overlay/30 px-3 py-2.5"><Release d={d} own={d.userId === staff.id} done={done} /></td></tr>}
          </Fragment>
        ))}
      </Table>
      <h2 className="mb-2 mt-6 text-sm font-medium">Withdrawals under way</h2>
      <Table head={['Transaction', 'Status', 'Started']} empty={payouts.open.length === 0}>
        {payouts.open.map((p) => (
          <tr key={p.id}>
            <td className={`${td} font-mono text-xs`}>{p.txHash ? <a className="hover:text-accent" href={`https://eth-sepolia.blockscout.com/tx/${p.txHash}`} target="_blank" rel="noopener noreferrer">{p.txHash.slice(0, 18)}…</a> : `Nonce ${p.nonce}`}</td>
            <td className={td}><Badge tone="info">{PAYOUT_LABEL[p.status] ?? p.status}</Badge>{p.lastError && <div className="mt-1 text-xs text-negative">{p.lastError}</div>}</td>
            <td className={`${td} text-ink-2`}>{when(p.createdAt)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
