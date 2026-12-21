'use client';

import { BetLimitSchema } from '@nocta/contracts';
import { Badge, Button, Input } from '@nocta/ui';
import { useState } from 'react';
import { Loading, Notice, PageHeader, Table, td } from '@/components/shell';
import { api, ApiError, errorText, fmt, useApi, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';

interface Game { code: string; name: string; kind: string; houseEdge: number; enabled: boolean; rounds24h: number }
interface Limit { currency: string; displayCode: string; decimals: number; minBet: string; maxBet: string; maxPayout: string }
type Msg = { ok: boolean; text: string } | null;

function plain(minor: string, decimals: number) { return fmt(minor, decimals).replaceAll(',', ''); }

function LimitRow({ l, done }: { l: Limit; done: (m: Msg) => void }) {
  const [f, setF] = useState({ minBet: plain(l.minBet, l.decimals), maxBet: plain(l.maxBet, l.decimals), maxPayout: plain(l.maxPayout, l.decimals) });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  async function save() {
    const r = check(BetLimitSchema, f);
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try { await api(`/v1/admin/limits/${l.currency}`, { method: 'PUT', body: r.data }); done({ ok: true, text: `${l.displayCode} limits saved.` }); }
    catch (e) { if (e instanceof ApiError) setErrors(e.fields); done({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }
  return (
    <tr>
      <td className={`${td} font-medium`}>{l.displayCode}</td>
      {(['minBet', 'maxBet', 'maxPayout'] as const).map((k) => (
        <td key={k} className={td}><Input aria-label={`${l.displayCode} ${k}`} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} error={errors[k]} /></td>
      ))}
      <td className={`${td} text-right`}><Button size="sm" variant="secondary" className="mt-1" loading={busy} onClick={save}>Save</Button></td>
    </tr>
  );
}

export default function Games() {
  const { data, error, reload } = useApi<{ games: Game[]; limits: Limit[] }>('/v1/admin/games');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const done = (m: Msg) => { setMsg(m); reload(); };
  async function toggle(g: Game) {
    setBusy(g.code);
    try { await api(`/v1/admin/games/${g.code}`, { method: 'PATCH', body: { enabled: !g.enabled } }); done({ ok: true, text: `${g.name} ${g.enabled ? 'disabled' : 'enabled'}.` }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageHeader title="Games & limits" sub="Disabling a game stops new rounds at once. Rounds already in play can still finish." />
      <Notice msg={msg} />
      <Table head={['Game', 'Type', 'House edge', 'Rounds (24h)', 'Status', '']}>
        {data.games.map((g) => (
          <tr key={g.code}>
            <td className={`${td} font-medium`}>{g.name}</td>
            <td className={`${td} text-ink-2`}>{g.kind}</td>
            <td className={td}>{(g.houseEdge * 100).toFixed(2)}%</td>
            <td className={td}>{g.rounds24h.toLocaleString()}</td>
            <td className={td}><Badge tone={g.enabled ? 'positive' : 'neutral'}>{g.enabled ? 'Enabled' : 'Disabled'}</Badge></td>
            <td className={`${td} text-right`}><Button size="sm" variant={g.enabled ? 'danger' : 'secondary'} loading={busy === g.code} onClick={() => toggle(g)}>{g.enabled ? 'Disable' : 'Enable'}</Button></td>
          </tr>
        ))}
      </Table>
      <h2 className="mb-2 mt-8 font-medium">Bet limits per currency</h2>
      <Table head={['Currency', 'Min bet', 'Max bet', 'Max win per round', '']}>
        {data.limits.map((l) => <LimitRow key={`${l.currency}-${l.minBet}-${l.maxBet}-${l.maxPayout}`} l={l} done={done} />)}
      </Table>
    </>
  );
}
