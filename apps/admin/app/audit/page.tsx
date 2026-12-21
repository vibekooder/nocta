'use client';

import { Button, Input } from '@nocta/ui';
import { ShieldCheck, ShieldX } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Loading, PageHeader, Table, td } from '@/components/shell';
import { api, errorText, when } from '@/lib/api';

interface Row { id: number; action: string; targetType: string | null; targetId: string | null; ip: string | null; details: unknown; createdAt: string; actor: string | null; hash: string }
interface Verify { ok: boolean; checked: number; firstBrokenId: number | null }

export default function Audit() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState('');
  const [filter, setFilter] = useState('');
  const [more, setMore] = useState(true);
  const [verify, setVerify] = useState<Verify | null>(null);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(async (before?: number) => {
    try {
      const q = new URLSearchParams({ ...(before ? { before: String(before) } : {}), ...(filter ? { action: filter } : {}) });
      const page = await api<Row[]>(`/v1/admin/audit?${q}`);
      setRows((r) => (before ? [...(r ?? []), ...page] : page));
      setMore(page.length === 100);
    } catch (e) { setError(errorText(e, 'Could not load the audit log')); }
  }, [filter]);
  useEffect(() => { setRows(null); void load(); }, [load]);

  async function runVerify() {
    setVerifying(true);
    try { setVerify(await api<Verify>('/v1/admin/audit/verify')); } catch (e) { setError(errorText(e)); } finally { setVerifying(false); }
  }

  return (
    <>
      <PageHeader title="Audit log" sub="Every staff action and security event, chained by hash. Rows cannot be edited or deleted.">
        <Button variant="secondary" loading={verifying} onClick={runVerify}>Verify chain</Button>
      </PageHeader>
      {verify && (
        <p role="status" className={`mb-4 flex items-center gap-2 rounded-input border px-3 py-2 text-sm ${verify.ok ? 'border-positive/30 bg-positive/10 text-positive' : 'border-negative/30 bg-negative/10 text-negative'}`}>
          {verify.ok ? <ShieldCheck size={16} /> : <ShieldX size={16} />}
          {verify.ok ? `Chain intact: ${verify.checked.toLocaleString()} rows checked.` : `Chain broken at row ${verify.firstBrokenId}. ${verify.checked.toLocaleString()} rows checked.`}
        </p>
      )}
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); setFilter(action.trim()); }}>
        <Input className="w-72" aria-label="Filter by action" placeholder="Action starts with, e.g. withdrawal." value={action} onChange={(e) => setAction(e.target.value)} />
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      {!rows ? <Loading error={error} /> : (
        <>
          <Table head={['#', 'When', 'Actor', 'Action', 'Target', 'Details', 'IP']} empty={rows.length === 0}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={`${td} font-mono text-xs text-ink-3`} title={r.hash}>{r.id}</td>
                <td className={`${td} whitespace-nowrap text-ink-2`}>{when(r.createdAt)}</td>
                <td className={td}>{r.actor ?? <span className="text-ink-3">system</span>}</td>
                <td className={`${td} font-mono text-xs`}>{r.action}</td>
                <td className={`${td} text-xs text-ink-2`}>{r.targetType ? `${r.targetType} ${r.targetId ?? ''}` : '—'}</td>
                <td className={`${td} max-w-sm break-all font-mono text-xs text-ink-2`}>{r.details ? JSON.stringify(r.details) : ''}</td>
                <td className={`${td} font-mono text-xs text-ink-3`}>{r.ip ?? ''}</td>
              </tr>
            ))}
          </Table>
          {more && rows.length > 0 && <div className="mt-4"><Button variant="secondary" onClick={() => load(rows[rows.length - 1]!.id)}>Load older</Button></div>}
        </>
      )}
    </>
  );
}
