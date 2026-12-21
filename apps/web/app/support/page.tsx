'use client';

import { SUPPORT_CATEGORIES, TicketCreateSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { RequireAuth } from '@/components/require-auth';
import { api, ApiError, type FieldErrors } from '@/lib/api';
import { check, formatDate } from '@/lib/form';
import { CATEGORY_LABEL, STATUS_TONE, type TicketSummary } from '@/lib/support';

function NewTicket({ onCancel }: { onCancel?: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ subject: '', category: 'account', body: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setFormError(null);
    const r = check(TicketCreateSchema, form);
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try {
      const t = await api<{ id: string }>('/v1/support/tickets', { body: r.data });
      router.push(`/support/${t.id}`);
    } catch (err) {
      if (err instanceof ApiError) { setErrors(err.fields); setFormError(err.message); } else setFormError('Could not open the ticket');
      setBusy(false);
    }
  }

  return (
    <Card className="mt-6 p-5">
      <h2 className="font-medium">New ticket</h2>
      <form onSubmit={submit} noValidate className="mt-4 grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <Input label="Subject" value={form.subject} maxLength={120} onChange={(e) => setForm({ ...form, subject: e.target.value })} error={errors.subject} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="category" className="text-xs font-medium text-ink-2">Topic</label>
            <select id="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink">
              {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="body" className="text-xs font-medium text-ink-2">What happened?</label>
          <textarea id="body" rows={6} maxLength={4000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })}
            aria-invalid={errors.body ? true : undefined}
            className={`rounded-input border bg-overlay px-3 py-2 text-sm text-ink outline-none focus:border-accent ${errors.body ? 'border-negative/60' : 'border-subtle'}`} />
          {errors.body ? <p className="text-xs text-negative">{errors.body}</p> : <p className="text-xs text-ink-3">Never share your password or 2FA codes. Staff will never ask for them.</p>}
        </div>
        {formError && <p className="text-sm text-negative" role="alert">{formError}</p>}
        <div className="flex gap-2">
          <Button type="submit" loading={busy}>Send to support</Button>
          {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
        </div>
      </form>
    </Card>
  );
}

function Tickets() {
  const [tickets, setTickets] = useState<TicketSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const load = useCallback(() => {
    api<TicketSummary[]>('/v1/support/tickets').then(setTickets).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load tickets'));
  }, []);
  useEffect(load, [load]);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-tight">Support</h1>
          <p className="mt-1 text-sm text-ink-2">Your conversations with Raika support. Check the <Link href="/help" className="text-accent hover:underline">help centre</Link> first for quick answers.</p>
        </div>
        {tickets && tickets.length > 0 && !composing && <Button onClick={() => setComposing(true)}>New ticket</Button>}
      </div>

      {error && <p className="mt-6 text-sm text-negative">{error}</p>}
      {(composing || (tickets && tickets.length === 0)) && <NewTicket onCancel={tickets?.length ? () => setComposing(false) : undefined} />}

      {tickets && tickets.length > 0 && (
        <Card className="mt-6 divide-y divide-subtle p-0">
          {tickets.map((t) => (
            <Link key={t.id} href={`/support/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-overlay/60">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{t.subject}</div>
                <div className="text-xs text-ink-3">{CATEGORY_LABEL[t.category]} · {t.messages} message{t.messages === 1 ? '' : 's'} · updated {formatDate(t.updatedAt)}</div>
              </div>
              <Badge tone={STATUS_TONE[t.status]}>{t.status === 'answered' ? 'Replied' : t.status === 'open' ? 'Waiting for support' : 'Closed'}</Badge>
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}

export default function SupportPage() {
  return <RequireAuth>{() => <Tickets />}</RequireAuth>;
}
