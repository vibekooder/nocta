'use client';

import { Button, Card } from '@nocta/ui';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/form';

interface Mail { id: string; to: string; template: string; subject: string; body: string; actionUrl: string | null; createdAt: string }

/** The API builds links from PUBLIC_WEB_URL; show them on whatever origin this page is served from. */
function localLink(url: string) {
  const u = new URL(url);
  return `${u.pathname}${u.search}`;
}

export default function MailboxPage() {
  const [mails, setMails] = useState<Mail[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Mail[]>('/v1/dev/mailbox').then((m) => { setMails(m); setError(null); })
      .catch((e) => setError(e instanceof ApiError && e.status === 401 ? 'Sign in to see the sandbox emails sent to you. On the public sandbox each player sees only their own mailbox.' : e instanceof ApiError ? e.message : 'Could not load the mailbox'));
  }, []);
  useEffect(load, [load]);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-black tracking-[-0.04em]">Sandbox mailbox</h1>
          <p className="mt-1 text-sm text-ink-2">Emails Raika would have sent. Nothing leaves this machine in sandbox mode.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={load}>Refresh</Button>
      </div>
      {error && <p className="mt-6 text-sm text-negative">{error}</p>}
      <div className="mt-6 flex flex-col gap-3">
        {mails?.length === 0 && <p className="text-sm text-ink-2">No emails yet. Create an account to see one arrive.</p>}
        {mails?.map((m) => (
          <Card key={m.id} className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-medium">{m.subject}</div>
              <div className="text-xs text-ink-3">{formatDate(m.createdAt)}</div>
            </div>
            <div className="mt-0.5 text-xs text-ink-3">To {m.to}</div>
            <p className="mt-3 text-sm text-ink-2">{m.body}</p>
            {m.actionUrl && <a href={localLink(m.actionUrl)} className="mt-3 inline-block text-sm text-accent hover:underline">Open link</a>}
          </Card>
        ))}
      </div>
    </div>
  );
}
