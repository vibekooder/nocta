'use client';

import { WithdrawalRejectSchema } from '@nocta/contracts';
import { Badge, Button, Input } from '@nocta/ui';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { Filter, Loading, Notice, PageHeader, Table, can, td, useStaff } from '@/components/shell';
import { api, errorText, fmt, useApi, when } from '@/lib/api';
import { check } from '@/lib/form';
import { FLAG_LABEL, WITHDRAWAL_TONE } from '@/lib/labels';

interface W {
  id: string; userId: string; email: string; displayCode: string; decimals: number; network: string; toAddress: string; amount: string; fee: string;
  status: string; riskFlags: string[] | null; reviewNote: string | null; reviewedBy: string | null; txHash: string | null; createdAt: string;
}

function Decide({ w, staffId, done }: { w: W; staffId: string; done: (m: { ok: boolean; text: string }) => void }) {
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const own = w.userId === staffId;
  async function approve() {
    setBusy('a');
    try { await api(`/v1/admin/withdrawals/${w.id}/approve`, { body: note.trim() ? { note: note.trim() } : {} }); done({ ok: true, text: w.network === 'simulated' ? 'Approved. The simulated chain will send and confirm it.' : 'Approved. It goes out on the test network with the next pass. Follow it on the Payments page.' }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  async function reject() {
    const r = check(WithdrawalRejectSchema, { note });
    if (r.errors) return setErr(r.errors.note);
    setErr(undefined); setBusy('r');
    try { await api(`/v1/admin/withdrawals/${w.id}/reject`, { body: r.data }); done({ ok: true, text: 'Rejected. The funds went back to the player\'s available balance.' }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  if (own) return <p className="text-xs text-ink-3">This is your own withdrawal. Another staff member has to review it.</p>;
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Input className="w-72" aria-label="Review note" placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} error={err} />
      {w.status === 'review' && <Button size="sm" className="mt-1" loading={busy === 'a'} onClick={approve}>Approve</Button>}
      <Button size="sm" className="mt-1" variant="danger" loading={busy === 'r'} onClick={reject}>Reject</Button>
    </div>
  );
}

export default function Withdrawals() {
  const staff = useStaff();
  const [status, setStatus] = useState('review');
  const { data, error, reload } = useApi<W[]>(`/v1/admin/withdrawals?status=${status}`);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const decide = can(staff, 'withdrawals.approve');

  return (
    <>
      <PageHeader title="Withdrawals" sub="Withdrawals over the auto-approve threshold, or with risk flags, wait here for a second pair of eyes.">
        <Filter value={status} onChange={setStatus} options={[['review', 'In review'], ['approved', 'Approved'], ['broadcast', 'Sent'], ['completed', 'Completed'], ['rejected', 'Rejected'], ['failed', 'Failed'], ['', 'All']]} />
      </PageHeader>
      <Notice msg={msg} />
      {!data ? <Loading error={error} /> : (
        <Table head={['Player', 'Amount', 'Destination', 'Risk', 'Status', 'Requested']} empty={data.length === 0}>
          {data.map((w) => (
            <Fragment key={w.id}>
              <tr>
                <td className={td}><Link href={`/players/${w.userId}`} className="hover:text-accent">{w.email}</Link></td>
                <td className={`${td} font-mono`}>{fmt(w.amount, w.decimals)} {w.displayCode}<div className="text-xs text-ink-3">fee {fmt(w.fee, w.decimals)}</div></td>
                <td className={`${td} max-w-60`}><div className="truncate font-mono text-xs" title={w.toAddress}>{w.toAddress}</div><div className="text-xs text-ink-3">{w.network}</div>{w.txHash && w.network === 'ethereum-sepolia' && <a href={`https://eth-sepolia.blockscout.com/tx/${w.txHash}`} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline">View transaction</a>}</td>
                <td className={td}>{w.riskFlags?.length ? w.riskFlags.map((f) => <Badge key={f} tone="negative" className="mr-1">{FLAG_LABEL[f] ?? f}</Badge>) : <span className="text-ink-3">—</span>}</td>
                <td className={td}><Badge tone={WITHDRAWAL_TONE[w.status] ?? 'neutral'}>{w.status}</Badge>{w.reviewedBy && <div className="mt-1 text-xs text-ink-3">by {w.reviewedBy}</div>}</td>
                <td className={`${td} text-ink-2`}>{when(w.createdAt)}</td>
              </tr>
              {decide && (w.status === 'review' || w.status === 'pending') && (
                <tr><td colSpan={6} className="bg-overlay/30 px-3 py-2.5"><Decide w={w} staffId={staff.id} done={(m) => { setMsg(m); reload(); }} /></td></tr>
              )}
              {w.reviewNote && <tr><td colSpan={6} className="px-3 pb-2.5 text-xs text-ink-3">Note: {w.reviewNote}</td></tr>}
            </Fragment>
          ))}
        </Table>
      )}
    </>
  );
}
