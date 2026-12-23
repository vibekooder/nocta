'use client';

import { ComplianceGateSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { Loading, Notice, PageHeader, can, selectClass, useStaff } from '@/components/shell';
import { api, errorText, useApi, when } from '@/lib/api';
import { check } from '@/lib/form';

interface Gate { code: string; title: string; description: string; owner: string; status: string; evidence: string | null; updatedAt: string | null; updatedBy: string | null }
interface Testnet { network: string; enabled: boolean; lastBlock: string | null; lastScanAt: string | null; lastError: string | null }
interface Readiness { mode: string; realMoney: boolean; met: number; total: number; gates: Gate[]; blockers: { code: string; message: string }[]; testnets: Testnet[] }
const LABEL: Record<string, string> = { not_started: 'Not started', in_progress: 'In progress', met: 'Met' };
const TONE: Record<string, 'neutral' | 'accent' | 'positive'> = { not_started: 'neutral', in_progress: 'accent', met: 'positive' };

function GateCard({ g, editable, done }: { g: Gate; editable: boolean; done: (m: { ok: boolean; text: string }) => void }) {
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState(g.status);
  const [evidence, setEvidence] = useState(g.evidence ?? '');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function save() {
    const r = check(ComplianceGateSchema, { status, evidence: evidence.trim() || undefined });
    if (r.errors) return setErr(r.errors.evidence);
    setErr(undefined); setBusy(true);
    try { await api(`/v1/admin/compliance/gates/${g.code}`, { method: 'PUT', body: r.data }); setEditing(false); done({ ok: true, text: `${g.title}: ${LABEL[status]}.` }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">{g.title}</h3>
          <p className="mt-1 text-sm text-ink-2">{g.description}</p>
          <p className="mt-1 text-xs text-ink-3">Delivered by: {g.owner}</p>
        </div>
        <Badge tone={TONE[g.status]}>{LABEL[g.status]}</Badge>
      </div>
      {g.evidence && !editing && <p className="mt-3 rounded-input bg-overlay px-3 py-2 text-xs text-ink-2">Evidence: {g.evidence}</p>}
      {g.updatedBy && !editing && <p className="mt-2 text-xs text-ink-3">Updated by {g.updatedBy}, {when(g.updatedAt)}</p>}
      {editable && !editing && <Button size="sm" variant="secondary" className="mt-3" onClick={() => setEditing(true)}>Update</Button>}
      {editing && (
        <div className="mt-3 flex flex-col gap-3">
          <select aria-label={`${g.title} status`} className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            {Object.entries(LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <Input label="Evidence (document, certificate or report reference)" value={evidence} onChange={(e) => setEvidence(e.target.value)} error={err} />
          <div className="flex gap-2"><Button size="sm" loading={busy} onClick={save}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button></div>
        </div>
      )}
    </Card>
  );
}

export default function Compliance() {
  const staff = useStaff();
  const { data, error, reload } = useApi<Readiness>('/v1/admin/compliance');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageHeader title="Go-live readiness" sub="The outside approvals a real-money launch would need. Tracking them here prepares the launch; it cannot switch real money on." />
      <Card className="mb-6 flex flex-wrap items-center gap-4 border-sandbox/30 bg-sandbox/5 p-5">
        <Lock className="text-sandbox" size={22} />
        <div className="min-w-0 flex-1">
          <div className="font-medium">This build is sandbox-only: {data.met} of {data.total} gates met.</div>
          <p className="text-sm text-ink-2">Real-money mode is locked in this code. The API refuses to start in any mode but sandbox, and mainnet networks cannot be stored. Going live needs a separate, reviewed release after every gate below is met.</p>
        </div>
        <div className="h-2 w-48 overflow-hidden rounded-full bg-overlay"><div className="h-full bg-positive" style={{ width: `${(data.met / data.total) * 100}%` }} /></div>
      </Card>
      <Card className="mb-6 p-5">
        <h2 className="text-sm font-medium">What stops real money now</h2>
        <p className="mt-1 text-xs text-ink-2">Real-money mode refuses to start while any of these is open.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-2">{data.blockers.filter((b) => !b.code.startsWith('gate_')).map((b) => <li key={b.code}>{b.message}</li>)}</ul>
      </Card>
      <Card className="mb-6 p-5">
        <h2 className="text-sm font-medium">Testnet deposit watchers</h2>
        <p className="mt-1 text-xs text-ink-2">The API holds an extended public key, so it can see deposits but not move them. Withdrawals are signed by a separate testnet signer. Testnet coins have no value.</p>
        <ul className="mt-3 divide-y divide-subtle text-sm">
          {data.testnets.map((t) => (
            <li key={t.network} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="font-mono">{t.network}</span>
              {!t.enabled ? <Badge tone="neutral">Off (no xpub configured)</Badge> : t.lastError ? <Badge tone="negative">Error: {t.lastError.slice(0, 80)}</Badge> : (
                <span className="text-ink-2">Block {t.lastBlock ?? '…'}{t.lastScanAt ? `, scanned ${when(t.lastScanAt)}` : ''}</span>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Notice msg={msg} />
      <div className="grid gap-4 lg:grid-cols-2">
        {data.gates.map((g) => <GateCard key={`${g.code}-${g.status}-${g.updatedAt}`} g={g} editable={can(staff, 'compliance.manage')} done={(m) => { setMsg(m); reload(); }} />)}
      </div>
    </>
  );
}
