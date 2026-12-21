'use client';

import { FlagResolveSchema } from '@nocta/contracts';
import { Badge, Button, Input } from '@nocta/ui';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { Filter, Loading, Notice, PageHeader, Table, td } from '@/components/shell';
import { api, errorText, useApi, when } from '@/lib/api';
import { check } from '@/lib/form';

interface Flag { id: number; userId: string; email: string; kind: string; detail: unknown; status: string; resolutionNote: string | null; resolvedBy: string | null; createdAt: string; resolvedAt: string | null }

function Resolve({ f, done }: { f: Flag; done: (m: { ok: boolean; text: string }) => void }) {
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  async function go(status: 'resolved' | 'dismissed') {
    const r = check(FlagResolveSchema, { status, note });
    if (r.errors) return setErr(r.errors.note);
    setErr(undefined); setBusy(status);
    try { await api(`/v1/admin/flags/${f.id}/resolve`, { body: r.data }); done({ ok: true, text: `Flag ${status}.` }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Input className="w-80" aria-label="Resolution note" placeholder="What did you check?" value={note} onChange={(e) => setNote(e.target.value)} error={err} />
      <Button size="sm" className="mt-1" loading={busy === 'resolved'} onClick={() => go('resolved')}>Resolve</Button>
      <Button size="sm" className="mt-1" variant="secondary" loading={busy === 'dismissed'} onClick={() => go('dismissed')}>Dismiss</Button>
    </div>
  );
}

export default function Risk() {
  const [status, setStatus] = useState('open');
  const { data, error, reload } = useApi<Flag[]>(`/v1/admin/flags?status=${status}`);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <>
      <PageHeader title="Risk flags" sub="Raised automatically: shared devices, self-referral attempts, unusual withdrawals and similar.">
        <Filter value={status} onChange={setStatus} options={[['open', 'Open'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed'], ['', 'All']]} />
      </PageHeader>
      <Notice msg={msg} />
      {!data ? <Loading error={error} /> : (
        <Table head={['Player', 'Kind', 'Detail', 'Status', 'Raised']} empty={data.length === 0}>
          {data.map((f) => (
            <Fragment key={f.id}>
              <tr>
                <td className={td}><Link href={`/players/${f.userId}`} className="hover:text-accent">{f.email}</Link></td>
                <td className={td}>{f.kind.replaceAll('_', ' ')}</td>
                <td className={`${td} max-w-md break-all font-mono text-xs text-ink-2`}>{JSON.stringify(f.detail)}</td>
                <td className={td}><Badge tone={f.status === 'open' ? 'negative' : 'neutral'}>{f.status}</Badge>{f.resolvedBy && <div className="mt-1 text-xs text-ink-3">by {f.resolvedBy}, {when(f.resolvedAt)}</div>}</td>
                <td className={`${td} text-ink-2`}>{when(f.createdAt)}</td>
              </tr>
              {f.status === 'open'
                ? <tr><td colSpan={5} className="bg-overlay/30 px-3 py-2.5"><Resolve f={f} done={(m) => { setMsg(m); reload(); }} /></td></tr>
                : f.resolutionNote && <tr><td colSpan={5} className="px-3 pb-2.5 text-xs text-ink-3">Note: {f.resolutionNote}</td></tr>}
            </Fragment>
          ))}
        </Table>
      )}
    </>
  );
}
