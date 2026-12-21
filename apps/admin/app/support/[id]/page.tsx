'use client';

import { TicketReplySchema } from '@nocta/contracts';
import { Badge, Button, Card, cn } from '@nocta/ui';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Loading, Notice, textareaClass } from '@/components/shell';
import { api, errorText, useApi, when } from '@/lib/api';
import { check } from '@/lib/form';
import { CATEGORY_LABEL, TICKET_TONE } from '@/lib/labels';

interface Ticket {
  id: string; userId: string; email: string; subject: string; category: string; status: string; createdAt: string;
  messages: { id: number; fromStaff: boolean; body: string; createdAt: string }[];
}

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const { data: t, error, reload } = useApi<Ticket>(`/v1/admin/tickets/${id}`);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function reply(close: boolean) {
    const r = check(TicketReplySchema, { body, close });
    if (r.errors) return setErr(r.errors.body);
    setErr(undefined); setBusy(close ? 'close' : 'send');
    try { await api(`/v1/admin/tickets/${id}/reply`, { body: r.data }); setBody(''); setMsg({ ok: true, text: close ? 'Reply sent and ticket closed.' : 'Reply sent. The player was emailed.' }); reload(); }
    catch (e) { setMsg({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }
  async function setStatus(status: string) {
    setBusy(status);
    try { await api(`/v1/admin/tickets/${id}/status`, { body: { status } }); setMsg({ ok: true, text: `Ticket marked ${status}.` }); reload(); }
    catch (e) { setMsg({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }

  if (!t) return <Loading error={error} />;
  return (
    <div className="max-w-3xl">
      <Link href="/support" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} /> Support</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">{t.subject}</h1>
          <p className="text-xs text-ink-3"><Link href={`/players/${t.userId}`} className="hover:text-accent">{t.email}</Link> · {CATEGORY_LABEL[t.category] ?? t.category} · opened {when(t.createdAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={TICKET_TONE[t.status] ?? 'neutral'}>{t.status}</Badge>
          {t.status === 'closed'
            ? <Button size="sm" variant="secondary" loading={busy === 'open'} onClick={() => setStatus('open')}>Reopen</Button>
            : <Button size="sm" variant="ghost" loading={busy === 'closed'} onClick={() => setStatus('closed')}>Close</Button>}
        </div>
      </div>
      <div className="mt-4"><Notice msg={msg} /></div>
      <div className="flex flex-col gap-3">
        {t.messages.map((m) => (
          <div key={m.id} className={cn('max-w-[85%] rounded-card border px-4 py-3', m.fromStaff ? 'self-end border-accent/30 bg-accent/5' : 'self-start border-subtle bg-raised')}>
            <div className="mb-1 text-[11px] font-medium text-ink-3">{m.fromStaff ? 'Staff' : 'Player'} · {when(m.createdAt)}</div>
            <div className="whitespace-pre-line text-sm leading-relaxed">{m.body}</div>
          </div>
        ))}
      </div>
      <Card className="mt-5 p-4">
        <label htmlFor="reply" className="text-xs font-medium text-ink-2">Reply to the player</label>
        <textarea id="reply" rows={5} className={cn(textareaClass, 'mt-1.5 w-full')} value={body} onChange={(e) => setBody(e.target.value)} />
        {err && <p className="mt-1 text-xs text-negative">{err}</p>}
        <div className="mt-2 flex gap-2">
          <Button loading={busy === 'send'} onClick={() => reply(false)}>Send reply</Button>
          <Button variant="secondary" loading={busy === 'close'} onClick={() => reply(true)}>Send and close</Button>
        </div>
      </Card>
    </div>
  );
}
