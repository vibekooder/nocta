'use client';

import { Badge, Input } from '@nocta/ui';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Filter, Loading, PageHeader, Table, td } from '@/components/shell';
import { useApi, when } from '@/lib/api';
import { PLAYER_TONE } from '@/lib/labels';

interface Row { id: string; email: string; username: string | null; status: string; kycTier: number; country: string; createdAt: string; emailVerified: boolean; openFlags: number; roles: string[] | null }

export default function Players() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, error } = useApi<Row[]>(`/v1/admin/players?${new URLSearchParams({ q: debounced, status })}`);

  return (
    <>
      <PageHeader title="Players" sub="Search by email, username or player id. Shows the newest 100 matches." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input className="w-80" aria-label="Search players" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} trailing={<Search size={15} className="text-ink-3" />} />
        <Filter value={status} onChange={setStatus} options={[['', 'All'], ['active', 'Active'], ['suspended', 'Suspended'], ['self_excluded', 'Self-excluded'], ['closed', 'Closed']]} />
      </div>
      {!data ? <Loading error={error} /> : (
        <Table head={['Player', 'Status', 'KYC', 'Country', 'Flags', 'Joined']} empty={data.length === 0}>
          {data.map((p) => (
            <tr key={p.id} className="hover:bg-overlay/50">
              <td className={td}>
                <Link href={`/players/${p.id}`} className="font-medium hover:text-accent">{p.email}</Link>
                <div className="text-xs text-ink-3">{p.username ?? 'no username'}{p.emailVerified ? '' : ' · email not verified'}{p.roles?.length ? ` · staff: ${p.roles.join(', ')}` : ''}</div>
              </td>
              <td className={td}><Badge tone={PLAYER_TONE[p.status] ?? 'neutral'}>{p.status.replace('_', ' ')}</Badge></td>
              <td className={td}>Tier {p.kycTier}</td>
              <td className={td}>{p.country}</td>
              <td className={td}>{p.openFlags ? <Badge tone="negative">{p.openFlags} open</Badge> : <span className="text-ink-3">—</span>}</td>
              <td className={`${td} text-ink-2`}>{when(p.createdAt)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
