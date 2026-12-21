'use client';

import { TicketReplySchema } from '@nocta/contracts';
import { Badge, Button, Card, cn } from '@nocta/ui';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { RequireAuth } from '@/components/require-auth';
import { api, ApiError } from '@/lib/api';
import { check, formatDate } from '@/lib/form';
import { CATEGORY_LABEL, STATUS_TONE, type Ticket } from '@/lib/support';

function Thread({ id }: { id: string }) {
  const [t, setT] = useState<Ticket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<Ticket>(`/v1/support/tickets/${id}`).then(setT).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the ticket'));
  }, [id]);
  useEffect(load, [load]);

  async function reply(e: React.FormEvent) {
    e.preventDefault(); setReplyError(null);
    const r = check(TicketReplySchema, { body });
    if (r.errors) return setReplyError(r.errors.body ?? 'Write a reply');
    setBusy(true);
    try { await api(`/v1/support/tickets/${id}/messages`, { body: { body: r.data.body } }); setBody(''); load(); }
    catch (err) { setReplyError(err instanceof ApiError ? err.message : 'Could not send'); }
    finally { setBusy(false); }
  }

  if (error) return <p className="text-sm text-negative">{error} <Link href="/support" className="text-accent hover:underline">Back to support</Link></p>;
  if (!t) return <div className="mx-auto mt-24 size-6 animate-spin rounded-full border-2 border-ink-3 border-r-transparent" aria-label="Loading" />;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/support" className="inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} /> All tickets</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">{t.subject}</h1>
          <p className="text-xs text-ink-3">{CATEGORY_LABEL[t.category]} · opened {formatDate(t.createdAt)}</p>
        </div>
        <Badge tone={STATUS_TONE[t.status]}>{t.status === 'answered' ? 'Replied' : t.status === 'open' ? 'Waiting for support' : 'Closed'}</Badge>
      </div>

      <div className="mt-5 flex flex-col gap-3">
        {t.messages.map((m) => (
          <div key={m.id} className={cn('max-w-[85%] rounded-card border px-4 py-3', m.fromStaff ? 'self-start border-accent/30 bg-accent/5' : 'self-end border-subtle bg-raised')}>
            <div className="mb-1 text-[11px] font-medium text-ink-3">{m.author} · {formatDate(m.createdAt)}</div>
            <div className="whitespace-pre-line text-sm leading-relaxed">{m.body}</div>
          </div>
        ))}
      </div>

      <Card className="mt-5 p-4">
        <form onSubmit={reply} noValidate className="flex flex-col gap-2">
          <label htmlFor="reply" className="text-xs font-medium text-ink-2">{t.status === 'closed' ? 'Reply to reopen this ticket' : 'Your reply'}</label>
          <textarea id="reply" rows={4} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={replyError ? true : undefined}
            className={`rounded-input border bg-overlay px-3 py-2 text-sm text-ink outline-none focus:border-accent ${replyError ? 'border-negative/60' : 'border-subtle'}`} />
          {replyError && <p className="text-xs text-negative" role="alert">{replyError}</p>}
          <div><Button type="submit" loading={busy}>Send reply</Button></div>
        </form>
      </Card>
    </div>
  );
}

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  return <RequireAuth>{() => <Thread id={id} />}</RequireAuth>;
}
