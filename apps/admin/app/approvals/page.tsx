'use client';

import { WithdrawalRejectSchema } from '@nocta/contracts';
import { Badge, Button, Input } from '@nocta/ui';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { Filter, Loading, Notice, PageHeader, Table, td, useStaff } from '@/components/shell';
import { api, errorText, fmt, useApi, when } from '@/lib/api';
import { check } from '@/lib/form';

interface Req {
  id: string; userId: string; email: string; displayCode: string; decimals: number; direction: string; amount: string; usd: number; reason: string; status: string;
  requestedBy: string; requestedById: string; decidedBy: string | null; decidedAt: string | null; decisionNote: string | null; createdAt: string;
}
type Msg = { ok: boolean; text: string } | null;

function Decide({ r, staffId, done }: { r: Req; staffId: string; done: (m: Msg) => void }) {
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  if (r.requestedById === staffId) return <p className="text-xs text-ink-3">You requested this one. A second staff member with adjustment rights has to decide.</p>;
  if (r.userId === staffId) return <p className="text-xs text-ink-3">This adjusts your own balance, so someone else has to decide.</p>;
  async function approve() {
    setBusy('a');
    try { await api(`/v1/admin/adjustments/${r.id}/approve`, { body: note.trim() ? { note: note.trim() } : {} }); done({ ok: true, text: 'Approved and posted to the ledger.' }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  async function reject() {
    const c = check(WithdrawalRejectSchema, { note });
    if (c.errors) return setErr(c.errors.note);
    setErr(undefined); setBusy('r');
    try { await api(`/v1/admin/adjustments/${r.id}/reject`, { body: c.data }); done({ ok: true, text: 'Rejected. Nothing was posted.' }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Input className="w-72" aria-label="Decision note" placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} error={err} />
      <Button size="sm" className="mt-1" loading={busy === 'a'} onClick={approve}>Approve and post</Button>
      <Button size="sm" className="mt-1" variant="danger" loading={busy === 'r'} onClick={reject}>Reject</Button>
    </div>
  );
}

export default function Approvals() {
  const staff = useStaff();
  const [status, setStatus] = useState('pending');
  const { data, error, reload } = useApi<Req[]>(`/v1/admin/adjustments?status=${status}`);
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <>
      <PageHeader title="Adjustment approvals" sub="Manual balance adjustments worth $250 or more are held here until a second staff member approves them.">
        <Filter value={status} onChange={setStatus} options={[['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['', 'All']]} />
      </PageHeader>
      <Notice msg={msg} />
      {!data ? <Loading error={error} /> : (
        <Table head={['Player', 'Adjustment', 'Reason', 'Requested', 'Status']} empty={data.length === 0}>
          {data.map((r) => (
            <Fragment key={r.id}>
              <tr>
                <td className={td}><Link href={`/players/${r.userId}`} className="hover:text-accent">{r.email}</Link></td>
                <td className={`${td} font-mono`}>{r.direction === 'debit' ? '−' : '+'}{fmt(r.amount, r.decimals)} {r.displayCode}<div className="text-xs text-ink-3">≈ ${r.usd.toLocaleString()}</div></td>
                <td className={`${td} max-w-xs text-ink-2`}>{r.reason}</td>
                <td className={td}>{r.requestedBy}<div className="text-xs text-ink-3">{when(r.createdAt)}</div></td>
                <td className={td}><Badge tone={r.status === 'approved' ? 'positive' : r.status === 'rejected' ? 'negative' : 'accent'}>{r.status}</Badge>{r.decidedBy && <div className="mt-1 text-xs text-ink-3">by {r.decidedBy}</div>}</td>
              </tr>
              {r.status === 'pending' && <tr><td colSpan={5} className="bg-overlay/30 px-3 py-2.5"><Decide r={r} staffId={staff.id} done={(m) => { setMsg(m); reload(); }} /></td></tr>}
              {r.decisionNote && <tr><td colSpan={5} className="px-3 pb-2.5 text-xs text-ink-3">Note: {r.decisionNote}</td></tr>}
            </Fragment>
          ))}
        </Table>
      )}
    </>
  );
}
