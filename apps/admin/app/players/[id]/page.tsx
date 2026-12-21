'use client';

import { AdjustmentSchema, CURRENCIES, KycDecisionSchema, PlayerNoteSchema, PlayerStatusSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Loading, Notice, Table, can, selectClass, td, textareaClass, useStaff } from '@/components/shell';
import { api, errorText, fmt, useApi, when, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';
import { PLAYER_TONE, TICKET_TONE, WITHDRAWAL_TONE } from '@/lib/labels';

type Amount = { decimals: number; displayCode: string };
interface Player {
  id: string; email: string; username: string | null; status: string; kycTier: number; country: string; dateOfBirth: string;
  emailVerifiedAt: string | null; createdAt: string; twoFactor: boolean; roles: string[] | null;
  balances: (Amount & { currency: string; available: string; locked: string; bonus: string })[];
  transactions: (Amount & { id: string; kind: string; memo: string | null; createdAt: string; amount: string; account: string })[];
  rounds: (Amount & { id: string; game: string; stake: string; payout: string; status: string; createdAt: string })[];
  withdrawals: (Amount & { id: string; amount: string; status: string; toAddress: string; createdAt: string })[];
  deposits: (Amount & { id: string; amount: string; status: string; confirmations: number; createdAt: string })[];
  kyc: { id: string; targetTier: number; status: string; provider: string; note: string | null; createdAt: string }[];
  limits: { kind: string; period: string; currency: string | null; amount: string | null; effectiveAt: string }[];
  exclusions: { kind: string; startsAt: string; endsAt: string | null }[];
  devices: { id: string; label: string | null; firstSeenAt: string; lastSeenAt: string }[];
  flags: { id: number; kind: string; detail: unknown; status: string; createdAt: string }[];
  notes: { id: number; body: string; createdAt: string; author: string }[];
  bonuses: (Amount & { id: string; code: string; amount: string; wagered: string; wageringRequired: string; status: string })[];
  tickets: { id: string; subject: string; status: string; updatedAt: string }[];
  adjustments: (Amount & { id: string; direction: string; amount: string; usd: number; reason: string; status: string; requestedBy: string; decidedBy: string | null; createdAt: string })[];
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="mb-2 flex items-center justify-between"><h2 className="font-medium">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><div className="text-[11px] uppercase tracking-wider text-ink-3">{label}</div><div className="mt-0.5 text-sm">{children}</div></div>;
}

type Msg = { ok: boolean; text: string } | null;

function StatusForm({ p, done }: { p: Player; done: (m: Msg) => void }) {
  const target = p.status === 'suspended' ? 'active' : 'suspended';
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (p.status !== 'active' && p.status !== 'suspended') return <p className="text-sm text-ink-3">This account is {p.status.replace('_', ' ')}; its status cannot be changed here.</p>;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = check(PlayerStatusSchema, { status: target, reason });
    if (r.errors) return setErr(r.errors.reason);
    setErr(undefined); setBusy(true);
    try { await api(`/v1/admin/players/${p.id}/status`, { body: r.data }); setReason(''); done({ ok: true, text: target === 'suspended' ? 'Player suspended and signed out everywhere.' : 'Player reinstated.' }); }
    catch (e2) { done({ ok: false, text: errorText(e2) }); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Input label="Reason (recorded in the audit log)" value={reason} onChange={(e) => setReason(e.target.value)} error={err} />
      <div><Button type="submit" variant={target === 'suspended' ? 'danger' : 'primary'} loading={busy}>{target === 'suspended' ? 'Suspend player' : 'Reinstate player'}</Button></div>
    </form>
  );
}

function KycForm({ p, done }: { p: Player; done: (m: Msg) => void }) {
  const [tier, setTier] = useState(String(p.kycTier));
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = check(KycDecisionSchema, { tier: Number(tier), reason });
    if (r.errors) return setErr(r.errors.reason);
    setErr(undefined); setBusy(true);
    try { await api(`/v1/admin/players/${p.id}/kyc`, { body: r.data }); setReason(''); done({ ok: true, text: `KYC tier set to ${tier}.` }); }
    catch (e2) { done({ ok: false, text: errorText(e2) }); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="tier" className="text-xs font-medium text-ink-2">Verification tier</label>
        <select id="tier" className={selectClass} value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="0">0: email only</option><option value="1">1: identity verified</option><option value="2">2: address verified</option>
        </select>
      </div>
      <Input label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} error={err} />
      <div><Button type="submit" variant="secondary" loading={busy}>Set tier</Button></div>
    </form>
  );
}

function AdjustForm({ p, done }: { p: Player; done: (m: Msg) => void }) {
  const [form, setForm] = useState({ currency: 'USDT', direction: 'credit', amount: '', reason: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = check(AdjustmentSchema, form);
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try {
      const res = await api<{ pending: boolean; usd?: number; threshold?: number }>(`/v1/admin/players/${p.id}/adjust`, { body: r.data, idempotencyKey: crypto.randomUUID() });
      setForm({ ...form, amount: '', reason: '' });
      done({ ok: true, text: res.pending
        ? `Worth about $${res.usd}, which is over the $${res.threshold} limit, so it now waits for a second staff member under Adjustment approvals.`
        : `${form.direction === 'credit' ? 'Credited' : 'Debited'} ${form.amount} ${form.currency}.` });
    } catch (e2) { done({ ok: false, text: errorText(e2) }); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <select aria-label="Currency" className={selectClass} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Direction" className={selectClass} value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
          <option value="credit">Credit</option><option value="debit">Debit</option>
        </select>
      </div>
      <Input label="Amount" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={errors.amount} />
      <Input label="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} error={errors.reason} />
      <div><Button type="submit" variant="secondary" loading={busy}>Post adjustment</Button></div>
      <p className="text-xs text-ink-3">Posts a balanced ledger entry against the house bankroll. Amounts worth $250 or more need a second staff member to approve. Sandbox funds only.</p>
    </form>
  );
}

function NoteForm({ p, done }: { p: Player; done: (m: Msg) => void }) {
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = check(PlayerNoteSchema, { body });
    if (r.errors) return setErr(r.errors.body);
    setErr(undefined); setBusy(true);
    try { await api(`/v1/admin/players/${p.id}/notes`, { body: r.data }); setBody(''); done({ ok: true, text: 'Note added.' }); }
    catch (e2) { done({ ok: false, text: errorText(e2) }); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <textarea aria-label="New note" rows={3} className={textareaClass} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Internal note. Players never see these. Notes cannot be edited or deleted." />
      {err && <p className="text-xs text-negative">{err}</p>}
      <div><Button type="submit" size="sm" variant="secondary" loading={busy}>Add note</Button></div>
    </form>
  );
}

export default function PlayerPage() {
  const { id } = useParams<{ id: string }>();
  const staff = useStaff();
  const { data: p, error, reload } = useApi<Player>(`/v1/admin/players/${id}`);
  const [msg, setMsg] = useState<Msg>(null);
  const done = (m: Msg) => { setMsg(m); reload(); };
  if (!p) return <Loading error={error} />;
  const self = p.id === staff.id;

  return (
    <>
      <Link href="/players" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} /> Players</Link>
      <div className="mb-5 mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-xl font-bold tracking-tight">{p.email}</h1>
        <Badge tone={PLAYER_TONE[p.status] ?? 'neutral'}>{p.status.replace('_', ' ')}</Badge>
        {p.roles?.length ? <Badge tone="accent">staff: {p.roles.join(', ')}</Badge> : null}
      </div>
      <Notice msg={msg} />

      <Card className="grid gap-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
        <Field label="Username">{p.username ?? '—'}</Field>
        <Field label="Country">{p.country}</Field>
        <Field label="Date of birth">{p.dateOfBirth}</Field>
        <Field label="Email verified">{p.emailVerifiedAt ? when(p.emailVerifiedAt) : 'No'}</Field>
        <Field label="2FA">{p.twoFactor ? 'On' : 'Off'}</Field>
        <Field label="Joined">{when(p.createdAt)}</Field>
      </Card>

      <Section title="Balances">
        <Table head={['Currency', 'Available', 'Locked', 'Bonus']}>
          {p.balances.map((b) => (
            <tr key={b.currency}><td className={`${td} font-medium`}>{b.displayCode}</td>
              {[b.available, b.locked, b.bonus].map((v, i) => <td key={i} className={`${td} font-mono`}>{fmt(v, b.decimals)}</td>)}</tr>
          ))}
        </Table>
      </Section>

      {!self && (
        <div className="mt-7 grid gap-4 lg:grid-cols-3">
          {can(staff, 'users.restrict') && <Card className="p-5"><h3 className="mb-3 font-medium">Account status</h3><StatusForm p={p} done={done} /></Card>}
          {can(staff, 'kyc.review') && <Card className="p-5"><h3 className="mb-3 font-medium">KYC tier <span className="text-ink-3">(now {p.kycTier})</span></h3><KycForm p={p} done={done} /></Card>}
          {can(staff, 'ledger.adjust') && <Card className="p-5"><h3 className="mb-3 font-medium">Balance adjustment</h3><AdjustForm p={p} done={done} /></Card>}
        </div>
      )}
      {self && <p className="mt-6 text-sm text-ink-3">This is your own account. Status changes and balance adjustments on yourself are blocked.</p>}

      <Section title="Notes">
        <Card className="p-4">
          <NoteForm p={p} done={done} />
          <div className="mt-4 divide-y divide-subtle">
            {p.notes.map((n) => <div key={n.id} className="py-2.5"><div className="text-xs text-ink-3">{n.author} · {when(n.createdAt)}</div><div className="whitespace-pre-line text-sm">{n.body}</div></div>)}
            {p.notes.length === 0 && <p className="py-2 text-sm text-ink-3">No notes yet.</p>}
          </div>
        </Card>
      </Section>

      {p.adjustments.length > 0 && (
        <Section title="Large adjustments (four-eyes)">
          <Table head={['Amount', 'Reason', 'Requested by', 'Decided by', 'Status']}>
            {p.adjustments.map((a) => <tr key={a.id}><td className={`${td} font-mono`}>{a.direction === 'debit' ? '−' : '+'}{fmt(a.amount, a.decimals)} {a.displayCode}<div className="text-xs text-ink-3">≈ ${a.usd}</div></td><td className={`${td} text-ink-2`}>{a.reason}</td><td className={td}>{a.requestedBy}<div className="text-xs text-ink-3">{when(a.createdAt)}</div></td><td className={td}>{a.decidedBy ?? '—'}</td><td className={td}><Badge tone={a.status === 'approved' ? 'positive' : a.status === 'rejected' ? 'negative' : 'accent'}>{a.status}</Badge></td></tr>)}
          </Table>
        </Section>
      )}

      <Section title="Risk flags">
        <Table head={['Kind', 'Detail', 'Status', 'Raised']} empty={p.flags.length === 0}>
          {p.flags.map((f) => <tr key={f.id}><td className={td}>{f.kind}</td><td className={`${td} font-mono text-xs text-ink-2`}>{JSON.stringify(f.detail)}</td><td className={td}><Badge tone={f.status === 'open' ? 'negative' : 'neutral'}>{f.status}</Badge></td><td className={td}>{when(f.createdAt)}</td></tr>)}
        </Table>
      </Section>

      <Section title="Withdrawals">
        <Table head={['Amount', 'To', 'Status', 'Requested']} empty={p.withdrawals.length === 0}>
          {p.withdrawals.map((w) => <tr key={w.id}><td className={`${td} font-mono`}>{fmt(w.amount, w.decimals)} {w.displayCode}</td><td className={`${td} max-w-56 truncate font-mono text-xs`}>{w.toAddress}</td><td className={td}><Badge tone={WITHDRAWAL_TONE[w.status] ?? 'neutral'}>{w.status}</Badge></td><td className={td}>{when(w.createdAt)}</td></tr>)}
        </Table>
      </Section>

      <Section title="Deposits">
        <Table head={['Amount', 'Status', 'Confirmations', 'Seen']} empty={p.deposits.length === 0}>
          {p.deposits.map((d) => <tr key={d.id}><td className={`${td} font-mono`}>{fmt(d.amount, d.decimals)} {d.displayCode}</td><td className={td}>{d.status}</td><td className={td}>{d.confirmations}</td><td className={td}>{when(d.createdAt)}</td></tr>)}
        </Table>
      </Section>

      <Section title="Recent bets">
        <Table head={['Game', 'Stake', 'Payout', 'Status', 'When']} empty={p.rounds.length === 0}>
          {p.rounds.map((r) => <tr key={r.id}><td className={`${td} capitalize`}>{r.game}</td><td className={`${td} font-mono`}>{fmt(r.stake, r.decimals)} {r.displayCode}</td><td className={`${td} font-mono`}>{fmt(r.payout, r.decimals)}</td><td className={td}>{r.status}</td><td className={td}>{when(r.createdAt)}</td></tr>)}
        </Table>
      </Section>

      <Section title="Ledger entries">
        <Table head={['Kind', 'Account', 'Amount', 'Memo', 'When']} empty={p.transactions.length === 0}>
          {p.transactions.map((t, i) => <tr key={`${t.id}-${i}`}><td className={td}>{t.kind}</td><td className={`${td} text-ink-2`}>{t.account.replace('user_', '')} {t.displayCode}</td><td className={`${td} font-mono ${t.amount.startsWith('-') ? 'text-negative' : 'text-positive'}`}>{fmt(t.amount, t.decimals)}</td><td className={`${td} text-ink-2`}>{t.memo ?? ''}</td><td className={td}>{when(t.createdAt)}</td></tr>)}
        </Table>
      </Section>

      <div className="mt-7 grid gap-4 lg:grid-cols-2">
        <Section title="Bonuses">
          <Table head={['Code', 'Amount', 'Wagered', 'Status']} empty={p.bonuses.length === 0}>
            {p.bonuses.map((b) => <tr key={b.id}><td className={td}>{b.code}</td><td className={`${td} font-mono`}>{fmt(b.amount, b.decimals)} {b.displayCode}</td><td className={`${td} font-mono`}>{fmt(b.wagered, b.decimals)} / {fmt(b.wageringRequired, b.decimals)}</td><td className={td}>{b.status}</td></tr>)}
          </Table>
        </Section>
        <Section title="Responsible gambling">
          <Card className="p-4 text-sm">
            {p.limits.length === 0 && p.exclusions.length === 0 && <p className="text-ink-3">No limits or breaks set.</p>}
            {p.limits.map((l, i) => <div key={i}>{l.kind} limit, {l.period}{l.amount ? `: ${l.amount} ${l.currency ?? ''}` : ''}</div>)}
            {p.exclusions.map((x, i) => <div key={i}>{x.kind.replace('_', ' ')} from {when(x.startsAt)} {x.endsAt ? `to ${when(x.endsAt)}` : '(permanent)'}</div>)}
          </Card>
        </Section>
        <Section title="KYC history">
          <Table head={['Tier', 'Status', 'Provider', 'Note']} empty={p.kyc.length === 0}>
            {p.kyc.map((k) => <tr key={k.id}><td className={td}>{k.targetTier}</td><td className={td}>{k.status}</td><td className={td}>{k.provider}</td><td className={`${td} text-ink-2`}>{k.note ?? ''}</td></tr>)}
          </Table>
        </Section>
        <Section title="Devices and tickets">
          <Card className="divide-y divide-subtle p-0 text-sm">
            {p.devices.map((d) => <div key={d.id} className="px-4 py-2">{d.label ?? 'Unknown device'} <span className="text-ink-3">· last seen {when(d.lastSeenAt)}</span></div>)}
            {p.tickets.map((t) => <Link key={t.id} href={`/support/${t.id}`} className="flex items-center justify-between px-4 py-2 hover:bg-overlay/50">{t.subject}<Badge tone={TICKET_TONE[t.status] ?? 'neutral'}>{t.status}</Badge></Link>)}
            {p.devices.length + p.tickets.length === 0 && <p className="px-4 py-3 text-ink-3">None.</p>}
          </Card>
        </Section>
      </div>
    </>
  );
}
