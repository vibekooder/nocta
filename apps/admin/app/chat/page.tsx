'use client';

import { ChatMuteSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input, cn } from '@nocta/ui';
import { useState } from 'react';
import { Loading, Notice, PageHeader, Table, selectClass, td } from '@/components/shell';
import { api, errorText, useApi, when } from '@/lib/api';
import { check } from '@/lib/form';

interface Message { id: number; kind: 'player' | 'bot'; userId: string | null; username: string | null; body: string; createdAt: string; deletedAt: string | null; mutedUntil: string | null }
type Msg = { ok: boolean; text: string } | null;

function MuteForm({ m, done, cancel }: { m: Message; done: (text: string) => void; cancel: () => void }) {
  const [minutes, setMinutes] = useState('60');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = check(ChatMuteSchema, { minutes: Number(minutes), reason });
    if (r.errors) return setError(r.errors.reason ?? r.errors.minutes ?? 'Check the form');
    setBusy(true);
    try { await api(`/v1/admin/chat/players/${m.userId}/mute`, { body: r.data }); done(minutes === '0' ? 'Mute lifted.' : `${m.username ?? 'Player'} is muted.`); } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <Card className="mb-6 p-5">
      <h2 className="font-medium">Mute {m.username ?? 'player'}</h2>
      <form onSubmit={save} noValidate className="mt-4 grid items-start gap-4 md:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="minutes" className="text-xs font-medium text-ink-2">For how long</label>
          <select id="minutes" className={selectClass} value={minutes} onChange={(e) => setMinutes(e.target.value)}>
            <option value="60">1 hour</option><option value="1440">1 day</option><option value="10080">7 days</option><option value="43200">30 days</option>
            {m.mutedUntil && <option value="0">Lift the mute</option>}
          </select>
        </div>
        <Input className="md:col-span-2" label="Reason, for the audit log" value={reason} onChange={(e) => setReason(e.target.value)} error={error ?? undefined} />
        <div className="flex gap-2 md:col-span-3"><Button type="submit" loading={busy}>Save</Button><Button type="button" variant="ghost" onClick={cancel}>Cancel</Button></div>
      </form>
    </Card>
  );
}

export default function Chat() {
  const { data, error, reload } = useApi<Message[]>('/v1/admin/chat');
  const [muting, setMuting] = useState<Message | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  async function remove(m: Message) {
    try { await api(`/v1/admin/chat/messages/${m.id}/remove`, { body: {} }); setMsg({ ok: true, text: 'Message removed for everyone.' }); } catch (err) { setMsg({ ok: false, text: errorText(err) }); }
    reload();
  }
  return (
    <>
      <PageHeader title="Live chat" sub="The last 200 messages. Removing one takes it off every open page at once. Messages are deleted for good after 30 days.">
        <Button variant="secondary" onClick={reload}>Refresh</Button>
      </PageHeader>
      <Notice msg={msg} />
      {muting && <MuteForm key={muting.id} m={muting} cancel={() => setMuting(null)} done={(text) => { setMuting(null); setMsg({ ok: true, text }); reload(); }} />}
      {!data ? <Loading error={error} /> : (
        <Table head={['From', 'Message', 'Sent', '']} empty={data.length === 0}>
          {data.map((m) => (
            <tr key={m.id}>
              <td className={td}>
                <span className="font-medium">{m.username ?? (m.kind === 'bot' ? 'Raika' : 'Hidden')}{m.kind === 'bot' && ' (automated)'}</span>
                {m.mutedUntil && <div className="mt-1"><Badge tone="negative">Muted until {when(m.mutedUntil)}</Badge></div>}
              </td>
              <td className={cn(td, 'max-w-xl [overflow-wrap:anywhere]', m.deletedAt && 'text-ink-3 line-through')}>{m.body}</td>
              <td className={`${td} whitespace-nowrap text-ink-2`}>{when(m.createdAt)}</td>
              <td className={`${td} whitespace-nowrap text-right`}>
                {m.userId && <Button size="sm" variant="ghost" onClick={() => { setMsg(null); setMuting(m); }}>{m.mutedUntil ? 'Change mute' : 'Mute'}</Button>}
                {!m.deletedAt && <Button size="sm" variant="secondary" onClick={() => remove(m)}>Remove</Button>}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
