'use client';

import { toMinor } from '@nocta/contracts';
import { LADDER_GAMES } from '@nocta/fair';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { WalletOverview } from './wallet';

export interface GameInfo { code: string; name: string; kind: string; houseEdge: number; enabled: boolean; maxPayoutFactor: number }
export interface BetLimit { currency: string; decimals: number; displayCode: string; minBet: string; maxBet: string; maxPayout: string }
export interface Catalogue { games: GameInfo[]; limits: BetLimit[] }

export interface Round {
  id: string; game: string; currency: string; stake: string; payout: string; multiplier: number | null; status: 'active' | 'settled';
  params: Record<string, unknown>; outcome: Record<string, unknown> | null; nonce: number | null;
  serverSeedHash?: string; clientSeed?: string; createdAt: string; balance?: string;
}
export interface HistoryRound extends Round { displayCode: string; decimals: number; serverSeed: string | null; actions?: string[] }

/** Tells the top-bar balance and wallet views to refresh. */
export function walletChanged() {
  window.dispatchEvent(new Event('nocta:wallet'));
}

let holds = 0;
/** While a round animates, the top-bar balance skips its regular refresh so it does not give the result away. Returns the release. */
export function holdBalance(): () => void {
  let on = true; holds++;
  return () => { if (on) { on = false; holds--; } };
}
export const balanceHeld = () => holds > 0;

export function useCatalogue() {
  const [cat, setCat] = useState<Catalogue | null>(null);
  useEffect(() => { api<Catalogue>('/v1/games').then(setCat).catch(() => undefined); }, []);
  return cat;
}

export function useWallet(enabled: boolean) {
  const [w, setW] = useState<WalletOverview | null>(null);
  const load = useCallback(() => api<WalletOverview>('/v1/wallet').then(setW).catch(() => undefined), []);
  useEffect(() => {
    if (!enabled) return;
    void load();
    window.addEventListener('nocta:wallet', load);
    return () => window.removeEventListener('nocta:wallet', load);
  }, [enabled, load]);
  return { wallet: w, reload: load };
}

/** Parses a display amount to minor units, or null if it is not a valid amount. */
export function parseAmount(value: string, decimals: number): bigint | null {
  if (!/^\d{1,20}(\.\d{1,18})?$/.test(value.trim())) return null;
  try { return toMinor(value.trim(), decimals); } catch { return null; }
}

export const SUIT = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' } as const;
export const RED_SUITS = new Set(['hearts', 'diamonds']);

/** Link to the public verifier, prefilled for a round whose server seed is revealed. */
export function verifyHref(r: { game: string; serverSeed: string | null; clientSeed?: string; nonce: number | null; params: Record<string, unknown>; actions?: string[] }) {
  if (!r.serverSeed || r.nonce === null) return null;
  const q = new URLSearchParams({ game: r.game, serverSeed: r.serverSeed, clientSeed: r.clientSeed ?? '', nonce: String(r.nonce) });
  if (r.game === 'mines') q.set('mines', String(r.params.mines));
  if (r.game === 'blackjack') { q.set('actions', (r.actions ?? []).join(',')); q.set('rules', String(r.params.rules ?? 1)); }
  if (r.game === 'poker') q.set('actions', (r.actions ?? []).join(','));
  if (r.params.pick) q.set('pick', String(r.params.pick));
  if ((LADDER_GAMES as readonly string[]).includes(r.game)) { q.set('actions', (r.actions ?? []).join(',')); q.set('level', String(r.params.level)); }
  if (r.game === 'wheel') { q.set('segments', String(r.params.segments)); q.set('risk', String(r.params.risk)); }
  if (r.params.buy) q.set('buy', '1');
  if (r.game === 'plinko') { q.set('rows', String(r.params.rows)); q.set('risk', String(r.params.risk)); }
  return `/fairness?${q.toString()}#verify`;
}
