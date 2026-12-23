'use client';

import { JurisdictionSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import { useState } from 'react';
import { Loading, Notice, PageHeader, Table, can, selectClass, td, useStaff } from '@/components/shell';
import { api, errorText, useApi, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';

interface J { country: string; allowed: boolean; minAge: number; kycTierToDeposit: number; kycTierToWithdraw: number; note: string | null; players: number }
const blank = { country: '', allowed: 'false', minAge: '18', kycTierToDeposit: '1', kycTierToWithdraw: '1', note: '' };

export default function Jurisdictions() {
  const staff = useStaff();
  const editable = can(staff, 'compliance.manage');
  const { data, error, reload } = useApi<J[]>('/v1/admin/jurisdictions');
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const country = f.country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) return setErrors({ country: 'Two-letter country code, e.g. EE' });
    const r = check(JurisdictionSchema, { allowed: f.allowed === 'true', minAge: Number(f.minAge), kycTierToDeposit: Number(f.kycTierToDeposit), kycTierToWithdraw: Number(f.kycTierToWithdraw), note: f.note || undefined });
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try {
      const res = await api<J>(`/v1/admin/jurisdictions/${country}`, { method: 'PUT', body: r.data });
      setMsg({ ok: true, text: `${country} saved: ${res.allowed ? 'allowed' : 'blocked'}. ${res.players} existing player${res.players === 1 ? '' : 's'} affected.` });
      setF(blank); reload();
    } catch (err) { setMsg({ ok: false, text: errorText(err) }); }
    finally { setBusy(false); }
  }
  const edit = (j: J) => setF({ country: j.country, allowed: String(j.allowed), minAge: String(j.minAge), kycTierToDeposit: String(j.kycTierToDeposit), kycTierToWithdraw: String(j.kycTierToWithdraw), note: j.note ?? '' });

  return (
    <>
      <PageHeader title="Jurisdictions" sub="Country rules. A blocked country cannot sign up; existing players there can no longer deposit or play, but can still withdraw. Countries not listed can sign up and play with sandbox funds (18+, KYC tier 1 to withdraw), but cannot deposit from outside. A deposit that arrives anyway is held for staff." />
      <Notice msg={msg} />
      {editable && (
        <Card className="mb-6 p-5">
          <h2 className="font-medium">Add or change a country</h2>
          <form onSubmit={save} noValidate className="mt-4 grid items-start gap-3 md:grid-cols-7">
            <Input label="Country" value={f.country} maxLength={2} onChange={(e) => setF({ ...f, country: e.target.value })} error={errors.country} />
            <div className="flex flex-col gap-1.5"><label htmlFor="allowed" className="text-xs font-medium text-ink-2">Status</label>
              <select id="allowed" className={selectClass} value={f.allowed} onChange={(e) => setF({ ...f, allowed: e.target.value })}><option value="true">Allowed</option><option value="false">Blocked</option></select></div>
            <Input label="Minimum age" inputMode="numeric" value={f.minAge} onChange={(e) => setF({ ...f, minAge: e.target.value })} error={errors.minAge} />
            <Input label="KYC to deposit" inputMode="numeric" value={f.kycTierToDeposit} onChange={(e) => setF({ ...f, kycTierToDeposit: e.target.value })} error={errors.kycTierToDeposit} />
            <Input label="KYC to withdraw" inputMode="numeric" value={f.kycTierToWithdraw} onChange={(e) => setF({ ...f, kycTierToWithdraw: e.target.value })} error={errors.kycTierToWithdraw} />
            <Input className="md:col-span-2" label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} error={errors.note} />
            <div className="md:col-span-7"><Button type="submit" loading={busy}>Save country</Button></div>
          </form>
        </Card>
      )}
      {!data ? <Loading error={error} /> : (
        <Table head={['Country', 'Status', 'Min age', 'KYC deposit / withdraw', 'Players', 'Note', '']} empty={data.length === 0}>
          {data.map((j) => (
            <tr key={j.country}>
              <td className={`${td} font-mono font-medium`}>{j.country}</td>
              <td className={td}><Badge tone={j.allowed ? 'positive' : 'negative'}>{j.allowed ? 'Allowed' : 'Blocked'}</Badge></td>
              <td className={td}>{j.minAge}+</td>
              <td className={td}>Tier {j.kycTierToDeposit} / Tier {j.kycTierToWithdraw}</td>
              <td className={td}>{j.players}</td>
              <td className={`${td} text-ink-2`}>{j.note ?? ''}</td>
              <td className={`${td} text-right`}>{editable && <Button size="sm" variant="secondary" onClick={() => edit(j)}>Edit</Button>}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
