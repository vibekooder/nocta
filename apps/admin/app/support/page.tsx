'use client';

import { Badge } from '@nocta/ui';
import Link from 'next/link';
import { useState } from 'react';
import { Filter, Loading, PageHeader, Table, td } from '@/components/shell';
import { useApi, when } from '@/lib/api';
import { CATEGORY_LABEL, TICKET_TONE } from '@/lib/labels';

interface T { id: string; subject: string; category: string; status: string; email: string; createdAt: string; updatedAt: string; messages: number }

export default function Support() {
  const [status, setStatus] = useState('open');
  const { data, error } = useApi<T[]>(`/v1/admin/tickets?status=${status}`);
  return (
    <>
      <PageHeader title="Support" sub="Open tickets are waiting for staff. Replies are emailed to the player.">
        <Filter value={status} onChange={setStatus} options={[['open', 'Waiting for us'], ['answered', 'Answered'], ['closed', 'Closed'], ['', 'All']]} />
      </PageHeader>
      {!data ? <Loading error={error} /> : (
        <Table head={['Subject', 'Player', 'Topic', 'Messages', 'Status', 'Updated']} empty={data.length === 0}>
          {data.map((t) => (
            <tr key={t.id} className="hover:bg-overlay/50">
              <td className={td}><Link href={`/support/${t.id}`} className="font-medium hover:text-accent">{t.subject}</Link></td>
              <td className={`${td} text-ink-2`}>{t.email}</td>
              <td className={td}>{CATEGORY_LABEL[t.category] ?? t.category}</td>
              <td className={td}>{t.messages}</td>
              <td className={td}><Badge tone={TICKET_TONE[t.status] ?? 'neutral'}>{t.status}</Badge></td>
              <td className={`${td} text-ink-2`}>{when(t.updatedAt)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
