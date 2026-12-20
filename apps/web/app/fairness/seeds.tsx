'use client';

import { ClientSeedSchema } from '@nocta/contracts';
import { Button, Card, Input } from '@nocta/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { FormError, FormNotice } from '@/components/auth-card';
import { useSession } from '@/components/session-provider';
import { api, ApiError } from '@/lib/api';
import { check, formatDate } from '@/lib/form';

interface Active { serverSeedHash: string; clientSeed: string; nonce: number; createdAt: string }
interface Revealed { id: string; serverSeedHash: string; serverSeed: string; clientSeed: string; bets: number; revealedAt: string }

function randomSeed() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The player's seed pair: see the commitment, set a client seed, rotate to reveal the old server seed. */
export function Seeds() {
  const { me, loading } = useSession();
  const [data, setData] = useState<{ active: Active; revealed: Revealed[] } | null>(null);
  const [clientSeed, setClientSeed] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<{ active: Active; revealed: Revealed[] }>('/v1/games/seeds').then(setData).catch(() => undefined), []);
  useEffect(() => { if (me) void load(); }, [me, load]);
  useEffect(() => { setClientSeed(randomSeed()); }, []);

  if (loading) return null;
  if (!me) {
    return (
      <Card id="seeds" className="p-5 text-sm text-ink-2">
        <Link href="/login?next=/fairness" className="text-accent hover:underline">Sign in</Link> to see your own seed pair and verify your bets.
      </Card>
    );
  }

  async function rotate(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setNotice(null);
    const r = check(ClientSeedSchema, { clientSeed });
    if (r.errors) return setFieldError(r.errors.clientSeed);
    setFieldError(undefined); setBusy(true);
    try {
      const res = await api<{ revealed: { nonce: number } }>('/v1/games/seeds/rotate', { body: r.data });
      setNotice(`Seeds changed. The previous server seed is revealed below; it was used for ${res.revealed.nonce} bets.`);
      setClientSeed(randomSeed());
      await load();
    } catch (e2) {
      setError(e2 instanceof ApiError ? e2.message : 'Could not change seeds');
    } finally { setBusy(false); }
  }

  const verify = (s: Revealed) => `/fairness?serverSeed=${s.serverSeed}&clientSeed=${encodeURIComponent(s.clientSeed)}&nonce=0&hash=${s.serverSeedHash}#verify`;

  return (
    <Card id="seeds" className="p-5">
      <h2 className="font-medium">Your seeds</h2>
      {!data ? <div className="mt-4 h-16 animate-pulse rounded-input bg-overlay" /> : (
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3 text-sm">
            <div><div className="text-xs text-ink-3">Active server seed (SHA-256 hash)</div><div className="mt-0.5 break-all font-mono text-xs">{data.active.serverSeedHash}</div></div>
            <div className="grid grid-cols-2 gap-3">
              <div><div className="text-xs text-ink-3">Client seed</div><div className="mt-0.5 break-all font-mono text-xs">{data.active.clientSeed}</div></div>
              <div><div className="text-xs text-ink-3">Bets on this pair</div><div className="mt-0.5 font-mono text-xs">{data.active.nonce}</div></div>
            </div>
            <form onSubmit={rotate} className="mt-2 flex flex-col gap-3" noValidate>
              <FormError message={error} />
              {notice && <FormNotice>{notice}</FormNotice>}
              <Input label="New client seed" value={clientSeed} onChange={(e) => setClientSeed(e.target.value)} error={fieldError} className="font-mono" />
              <Button type="submit" variant="secondary" loading={busy} className="self-start">Change seeds and reveal</Button>
            </form>
          </div>
          <div>
            <div className="text-xs text-ink-3">Revealed seed pairs</div>
            {data.revealed.length === 0 ? <p className="mt-2 text-sm text-ink-2">None yet. Changing seeds reveals the current server seed.</p> : (
              <ul className="mt-2 flex flex-col divide-y divide-subtle text-xs">
                {data.revealed.map((s) => (
                  <li key={s.id} className="py-2">
                    <div className="break-all font-mono">{s.serverSeed}</div>
                    <div className="mt-1 flex justify-between text-ink-3">
                      <span>{s.bets} bets · revealed {formatDate(s.revealedAt)}</span>
                      <Link href={verify(s)} className="text-accent hover:underline">Verify</Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
