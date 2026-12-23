'use client';

import { ChallengeTemplateSchema, CompetitionConfigSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input, StatTile } from '@nocta/ui';
import Link from 'next/link';
import { useState } from 'react';
import { Loading, Notice, PageHeader, Table, selectClass, td } from '@/components/shell';
import { api, errorText, useApi, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';

interface Config { kind: 'daily' | 'weekly' | 'raffle'; enabled: boolean; prizesUsd: number[]; ticketUsd: number | null }
interface Template { id: number; gameCode: string; gameName: string; minMultiplier: number; minStakeUsd: number; prizeUsd: number; active: boolean; won: number }
interface Overview {
  config: Config[]; templates: Template[]; paidUsd30d: number;
  races: { id: string; kind: string; startsAt: string; endsAt: string; status: string; results: { place: number; userId: string; email: string; wageredUsd: number; prizeUsd: number }[] }[];
  raffles: { id: string; endsAt: string; status: string; totalTickets: number | null; serverSeedHash: string; winners: number }[];
}
type Msg = { ok: boolean; text: string } | null;
type Done = (m: Msg) => void;

const NAME = { daily: 'Daily race', weekly: 'Weekly race', raffle: 'Weekly raffle' } as const;
const usd = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const num = (v: string) => (v.trim() === '' ? NaN : Number(v));
const date = (s: string) => new Date(s).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' });

function ConfigCard({ c, done }: { c: Config; done: Done }) {
  const [prizes, setPrizes] = useState(c.prizesUsd.join(', '));
  const [ticket, setTicket] = useState(String(c.ticketUsd ?? ''));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const list = prizes.split(',').filter((p) => p.trim()).map(num);
  const total = list.reduce((s, p) => s + (p || 0), 0);
  async function save(enabled: boolean) {
    const r = check(CompetitionConfigSchema, { enabled, prizesUsd: list, ticketUsd: c.kind === 'raffle' ? num(ticket) : null });
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try { await api(`/v1/admin/competitions/${c.kind}`, { method: 'PATCH', body: r.data }); done({ ok: true, text: `${NAME[c.kind]} saved. It counts from the next one.` }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(false); }
  }
  const prizeError = Object.entries(errors).find(([k]) => k.startsWith('prizesUsd'))?.[1];
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between"><h2 className="font-medium">{NAME[c.kind]}</h2><Badge tone={c.enabled ? 'positive' : 'neutral'}>{c.enabled ? 'On' : 'Off'}</Badge></div>
      <Input label="Prizes in USD, best first" value={prizes} onChange={(e) => setPrizes(e.target.value)} error={prizeError} hint={`${list.length} prizes, ${usd(total)} in total`} />
      {c.kind === 'raffle' && <Input label="Wager for one ticket (USD)" inputMode="decimal" value={ticket} onChange={(e) => setTicket(e.target.value)} error={errors.ticketUsd} />}
      <div className="mt-auto flex gap-2">
        <Button size="sm" loading={busy} onClick={() => save(c.enabled)}>Save</Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => save(!c.enabled)}>{c.enabled ? 'Turn off' : 'Turn on'}</Button>
      </div>
    </Card>
  );
}

const empty = { gameCode: '', minMultiplier: '100', minStakeUsd: '0.5', prizeUsd: '50' };
function NewChallenge({ done }: { done: Done }) {
  const { data: games } = useApi<{ games?: { code: string; name: string }[] } | { code: string; name: string }[]>('/v1/games');
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const list = Array.isArray(games) ? games : games?.games ?? [];
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = check(ChallengeTemplateSchema, { gameCode: f.gameCode, minMultiplier: num(f.minMultiplier), minStakeUsd: num(f.minStakeUsd), prizeUsd: num(f.prizeUsd) });
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try { await api('/v1/admin/competitions/challenges', { body: r.data }); setF(empty); done({ ok: true, text: 'Challenge added. It opens within a minute.' }); }
    catch (e2) { done({ ok: false, text: errorText(e2) }); }
    finally { setBusy(false); }
  }
  return (
    <Card className="mt-4 p-5">
      <h3 className="font-medium">New challenge</h3>
      <form onSubmit={submit} noValidate className="mt-4 grid items-start gap-4 md:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="game" className="text-xs font-medium text-ink-2">Game</label>
          <select id="game" className={selectClass} value={f.gameCode} onChange={set('gameCode')}><option value="">Choose</option>{list.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}</select>
          {errors.gameCode && <p className="text-xs text-negative">{errors.gameCode}</p>}
        </div>
        <Input label="Multiplier to hit" inputMode="decimal" value={f.minMultiplier} onChange={set('minMultiplier')} error={errors.minMultiplier} />
        <Input label="Smallest bet (USD)" inputMode="decimal" value={f.minStakeUsd} onChange={set('minStakeUsd')} error={errors.minStakeUsd} />
        <Input label="Prize (USD)" inputMode="decimal" value={f.prizeUsd} onChange={set('prizeUsd')} error={errors.prizeUsd} />
        <div className="md:col-span-4"><Button type="submit" loading={busy}>Add challenge</Button></div>
      </form>
    </Card>
  );
}

export default function Competitions() {
  const { data, error, reload } = useApi<Overview>('/v1/admin/competitions');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const done: Done = (m) => { setMsg(m); reload(); };
  async function toggle(t: Template) {
    setBusy(t.id);
    try { await api(`/v1/admin/competitions/challenges/${t.id}`, { method: 'PATCH', body: { active: !t.active } }); done({ ok: true, text: `${t.gameName} challenge ${t.active ? 'paused from next Monday' : 'active again'}.` }); }
    catch (e) { done({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  if (!data) return <><PageHeader title="Races & raffle" /><Loading error={error} /></>;
  const weekly = data.config.filter((c) => c.enabled).reduce((s, c) => s + c.prizesUsd.reduce((a, b) => a + b, 0) * (c.kind === 'daily' ? 7 : 1), 0)
    + data.templates.filter((t) => t.active).reduce((s, t) => s + t.prizeUsd, 0);
  return (
    <>
      <PageHeader title="Races & raffle" sub="Prizes are paid by the system from settled bets. A running race, raffle or week of challenges keeps the prizes it started with." />
      <Notice msg={msg} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <StatTile label="Paid in 30 days" value={usd(data.paidUsd30d)} hint="races, challenges and raffles" />
        <StatTile label="Most a full week can cost" value={usd(weekly)} hint="with the settings below" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">{data.config.map((c) => <ConfigCard key={`${c.kind}${c.enabled}`} c={c} done={done} />)}</div>

      <h2 className="mb-3 mt-8 font-medium">Challenges</h2>
      <Table head={['Game', 'Multiplier', 'Smallest bet', 'Prize', 'Won so far', 'Status', '']} empty={!data.templates.length}>
        {data.templates.map((t) => (
          <tr key={t.id}>
            <td className={`${td} font-medium`}>{t.gameName}</td><td className={td}>{t.minMultiplier}×</td><td className={td}>{usd(t.minStakeUsd)}</td><td className={td}>{usd(t.prizeUsd)}</td><td className={td}>{t.won}</td>
            <td className={td}><Badge tone={t.active ? 'positive' : 'neutral'}>{t.active ? 'Active' : 'Paused'}</Badge></td>
            <td className={`${td} text-right`}><Button size="sm" variant="secondary" loading={busy === t.id} onClick={() => toggle(t)}>{t.active ? 'Pause' : 'Activate'}</Button></td>
          </tr>
        ))}
      </Table>
      <NewChallenge done={done} />

      <h2 className="mb-3 mt-8 font-medium">Recent races</h2>
      <Table head={['Race', 'Ends (UTC)', 'Status', 'Winners']} empty={!data.races.length}>
        {data.races.map((r) => (
          <tr key={r.id}>
            <td className={`${td} font-medium`}>{r.kind === 'daily' ? 'Daily' : 'Weekly'}</td><td className={td}>{date(r.endsAt)}</td>
            <td className={td}><Badge tone={r.status === 'open' ? 'accent' : 'neutral'}>{r.status === 'open' ? 'Running' : 'Paid'}</Badge></td>
            <td className={td}>{r.results.length === 0 ? <span className="text-ink-3">{r.status === 'open' ? 'Not decided yet' : 'Nobody played'}</span> : (
              <details><summary className="cursor-pointer">{r.results.length} paid, {usd(r.results.reduce((s, x) => s + x.prizeUsd, 0))}</summary>
                <ol className="mt-2 flex flex-col gap-1 text-xs">{r.results.map((x) => <li key={x.place}>{x.place}. <Link className="underline" href={`/players/${x.userId}`}>{x.email}</Link>, wagered {usd(x.wageredUsd)}, won {usd(x.prizeUsd)}</li>)}</ol>
              </details>)}</td>
          </tr>
        ))}
      </Table>

      <h2 className="mb-3 mt-8 font-medium">Raffles</h2>
      <Table head={['Draw (UTC)', 'Status', 'Tickets', 'Winning tickets', 'Seed hash']} empty={!data.raffles.length}>
        {data.raffles.map((r) => (
          <tr key={r.id}><td className={td}>{date(r.endsAt)}</td><td className={td}><Badge tone={r.status === 'open' ? 'accent' : 'neutral'}>{r.status === 'open' ? 'Running' : 'Drawn'}</Badge></td>
            <td className={td}>{r.totalTickets ?? 'Open'}</td><td className={td}>{r.status === 'open' ? 'Not drawn yet' : r.winners}</td><td className={`${td} break-all font-mono text-xs text-ink-3`}>{r.serverSeedHash}</td></tr>
        ))}
      </Table>
    </>
  );
}
