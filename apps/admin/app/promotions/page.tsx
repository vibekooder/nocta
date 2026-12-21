'use client';

import { PromotionCreateSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import { useState } from 'react';
import { Loading, Notice, PageHeader, Table, selectClass, td, textareaClass } from '@/components/shell';
import { api, errorText, useApi, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';

interface Promo {
  code: string; name: string; kind: string; matchPct: number | null; amountUsd: number; minDepositUsd: number; wageringMultiple: number;
  validDays: number; termsVersion: string; terms: string; active: boolean; family: string; grants: number; completed: number;
}
type Msg = { ok: boolean; text: string } | null;

const empty = { code: '', name: '', kind: 'no_deposit', matchPct: '', amountUsd: '', minDepositUsd: '0', wageringMultiple: '30', validDays: '14', terms: '' };

function Create({ done }: { done: (m: Msg) => void }) {
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const num = (v: string) => (v.trim() === '' ? NaN : Number(v));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = check(PromotionCreateSchema, {
      code: f.code, name: f.name, kind: f.kind, matchPct: f.kind === 'deposit_match' ? num(f.matchPct) : null,
      amountUsd: num(f.amountUsd), minDepositUsd: num(f.minDepositUsd), wageringMultiple: num(f.wageringMultiple), validDays: num(f.validDays), terms: f.terms,
    });
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try { await api('/v1/admin/promotions', { body: r.data }); setF(empty); done({ ok: true, text: `Promotion ${r.data.code} created and live.` }); }
    catch (e2) { done({ ok: false, text: errorText(e2) }); }
    finally { setBusy(false); }
  }
  return (
    <Card className="mt-8 p-5">
      <h2 className="font-medium">New promotion</h2>
      <form onSubmit={submit} noValidate className="mt-4 grid gap-4 md:grid-cols-4">
        <Input label="Code" value={f.code} onChange={set('code')} error={errors.code} hint="Players type this" />
        <Input label="Name" value={f.name} onChange={set('name')} error={errors.name} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="kind" className="text-xs font-medium text-ink-2">Kind</label>
          <select id="kind" className={selectClass} value={f.kind} onChange={set('kind')}>
            <option value="no_deposit">No-deposit bonus</option><option value="deposit_match">Deposit match</option>
          </select>
        </div>
        {f.kind === 'deposit_match'
          ? <Input label="Match %" inputMode="decimal" value={f.matchPct} onChange={set('matchPct')} error={errors.matchPct} />
          : <div />}
        <Input label={f.kind === 'deposit_match' ? 'Max bonus (USD)' : 'Bonus (USD)'} inputMode="decimal" value={f.amountUsd} onChange={set('amountUsd')} error={errors.amountUsd} />
        <Input label="Min deposit (USD)" inputMode="decimal" value={f.minDepositUsd} onChange={set('minDepositUsd')} error={errors.minDepositUsd} />
        <Input label="Wagering (× bonus)" inputMode="decimal" value={f.wageringMultiple} onChange={set('wageringMultiple')} error={errors.wageringMultiple} />
        <Input label="Valid days" inputMode="numeric" value={f.validDays} onChange={set('validDays')} error={errors.validDays} />
        <div className="flex flex-col gap-1.5 md:col-span-4">
          <label htmlFor="terms" className="text-xs font-medium text-ink-2">Terms shown to players</label>
          <textarea id="terms" rows={4} className={textareaClass} value={f.terms} onChange={set('terms')} />
          {errors.terms && <p className="text-xs text-negative">{errors.terms}</p>}
        </div>
        <div className="md:col-span-4"><Button type="submit" loading={busy}>Create promotion</Button></div>
      </form>
    </Card>
  );
}

export default function Promotions() {
  const { data, error, reload } = useApi<Promo[]>('/v1/admin/promotions');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const done = (m: Msg) => { setMsg(m); reload(); };
  async function toggle(p: Promo) {
    setBusy(p.code);
    try { await api(`/v1/admin/promotions/${p.code}`, { method: 'PATCH', body: { active: !p.active } }); done({ ok: true, text: `${p.code} ${p.active ? 'paused' : 'activated'}.` }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  return (
    <>
      <PageHeader title="Promotions" sub="Bonus codes players can redeem. Pausing a code stops new claims; bonuses already granted keep running." />
      <Notice msg={msg} />
      {!data ? <Loading error={error} /> : (
        <Table head={['Code', 'Offer', 'Wagering', 'Claims', 'Status', '']}>
          {data.map((p) => (
            <tr key={p.code}>
              <td className={td}><div className="font-mono font-medium">{p.code}</div><div className="text-xs text-ink-3">{p.name}</div></td>
              <td className={td}>{p.kind === 'deposit_match' ? `${p.matchPct}% match up to $${p.amountUsd}, min deposit $${p.minDepositUsd}` : `$${p.amountUsd} free`}<div className="text-xs text-ink-3">valid {p.validDays} days · terms {p.termsVersion}</div></td>
              <td className={td}>{p.wageringMultiple}×</td>
              <td className={td}>{p.grants} <span className="text-ink-3">({p.completed} completed)</span></td>
              <td className={td}><Badge tone={p.active ? 'positive' : 'neutral'}>{p.active ? 'Live' : 'Paused'}</Badge></td>
              <td className={`${td} text-right`}><Button size="sm" variant="secondary" loading={busy === p.code} onClick={() => toggle(p)}>{p.active ? 'Pause' : 'Activate'}</Button></td>
            </tr>
          ))}
        </Table>
      )}
      <Create done={done} />
    </>
  );
}
