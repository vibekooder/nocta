'use client';

import type { CrashEvent, CrashRoomState } from '@nocta/contracts';
import { crashMultiplierAt } from '@nocta/fair';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CRASH_EVENT, useLive } from '@/components/live-provider';
import { api } from './api';
import type { Round } from './games';

export type CrashRoom = CrashRoomState & { myBet: Round | null };
/** Only while the live stream is down. */
const POLL_MS = 1500;

function merge(old: CrashRoom | null, e: CrashEvent): CrashRoom | null {
  if (!old) return old;
  const same = old.round?.id === e.round.id;
  const row = same && old.myBet ? e.bets.find((b) => b.id === old.myBet!.id) : undefined;
  const h = e.round;
  return {
    ...old, serverTime: e.serverTime, round: e.round, bets: e.bets,
    myBet: !same ? null : row && old.myBet ? { ...old.myBet, status: row.status, payout: row.payout, multiplier: row.cashedOutAt ?? (row.status === 'settled' ? 0 : null) } : old.myBet,
    history: h.status === 'crashed' && old.history[0]?.id !== h.id ? [{ id: h.id, index: h.index, crashPoint: h.crashPoint!, seed: h.seed! }, ...old.history].slice(0, 20) : old.history,
  };
}

/** The shared Crash room, kept up to date by the live stream. `now` is the server's clock. */
export function useCrashRoom(signedIn: boolean) {
  const { connected } = useLive();
  const [room, setRoom] = useState<CrashRoom | null>(null);
  const offset = useRef(0);

  const load = useCallback(() => api<CrashRoom>(signedIn ? '/v1/games/crash/me' : '/v1/games/crash/state')
    .then((s) => { offset.current = s.serverTime - Date.now(); setRoom(s); }).catch(() => undefined), [signedIn]);
  // Also loads again when the stream comes back, because changes in between were missed.
  useEffect(() => {
    void load();
    if (connected) return;
    const t = setInterval(() => { if (!document.hidden) void load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load, connected]);
  useEffect(() => {
    const on = (e: Event) => {
      const data = (e as CustomEvent<CrashEvent>).detail;
      offset.current = data.serverTime - Date.now();
      setRoom((old) => merge(old, data));
    };
    window.addEventListener(CRASH_EVENT, on);
    return () => window.removeEventListener(CRASH_EVENT, on);
  }, []);

  const now = useCallback(() => Date.now() + offset.current, []);
  const setMyBet = useCallback((myBet: Round) => setRoom((r) => r && { ...r, myBet }), []);
  return { room, now, setMyBet };
}

export function crashMultiplier(r: CrashRoom['round'] | undefined, now: number) {
  if (r?.status === 'running' && r.startedAt) return crashMultiplierAt(now - Date.parse(r.startedAt));
  return r?.status === 'crashed' ? r.crashPoint ?? 1 : 1;
}
