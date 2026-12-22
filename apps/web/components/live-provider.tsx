'use client';

import type { ChatMessage, FeedRow, LiveSnapshot, LiveTotals } from '@nocta/contracts';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** Kept separately for players and bots, so bot rows never push player bets out of the list. */
const KEEP_BETS = 30;
const KEEP_CHAT = 150;
/** Below this the online count is left out of the page rather than shown. */
export const SHOW_ONLINE_FROM = 5;

interface LiveState {
  /** Newest first. null until the first snapshot arrives. */
  bets: FeedRow[] | null;
  /** Oldest first. */
  chat: ChatMessage[] | null;
  totals: LiveTotals | null;
  online: number;
  connected: boolean;
  addMessage: (m: ChatMessage) => void;
}

const Ctx = createContext<LiveState | null>(null);

const addBet = (old: FeedRow[], row: FeedRow) => {
  const left = { bot: KEEP_BETS, player: KEEP_BETS };
  return [row, ...old].filter((r) => left[r.bot ? 'bot' : 'player']-- > 0);
};
const mergeChat = (old: ChatMessage[] | null, add: ChatMessage[]) => {
  const byId = new Map([...(old ?? []), ...add].map((m) => [m.id, m]));
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-KEEP_CHAT);
};

/** One event stream per tab for bets, chat and totals. It closes while the tab is hidden and catches up on return. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const [bets, setBets] = useState<FeedRow[] | null>(null);
  const [chat, setChat] = useState<ChatMessage[] | null>(null);
  const [pulse, setPulse] = useState<{ totals: LiveTotals; online: number } | null>(null);
  const [connected, setConnected] = useState(false);

  const addMessage = useCallback((m: ChatMessage) => setChat((c) => mergeChat(c, [m])), []);

  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const stop = () => { clearTimeout(retry); es?.close(); es = null; setConnected(false); };
    const start = () => {
      if (es || document.hidden) return;
      clearTimeout(retry);
      const source = new EventSource('/api/v1/live/stream');
      es = source;
      const on = <T,>(type: string, fn: (data: T) => void) => source.addEventListener(type, (e) => fn(JSON.parse((e as MessageEvent<string>).data) as T));
      on<LiveSnapshot>('hello', (s) => {
        failures = 0;
        setConnected(true);
        setBets(s.bets);
        setChat(s.chat); // replaces the list, so messages removed while away disappear
        setPulse({ totals: s.totals, online: s.online });
      });
      on<FeedRow>('bet', (row) => setBets((b) => (b?.some((x) => x.id === row.id) ? b : addBet(b ?? [], row))));
      on<ChatMessage>('chat', addMessage);
      on<{ id: number }>('chat-remove', ({ id }) => setChat((c) => c?.filter((m) => m.id !== id) ?? null));
      on<{ totals: LiveTotals; online: number }>('pulse', setPulse);
      source.onerror = () => {
        stop();
        failures += 1;
        retry = setTimeout(start, Math.min(30_000, 1000 * 2 ** failures) * (0.7 + Math.random() * 0.6));
      };
    };
    const onVisible = () => (document.hidden ? stop() : start());
    start();
    document.addEventListener('visibilitychange', onVisible);
    return () => { document.removeEventListener('visibilitychange', onVisible); stop(); };
  }, [addMessage]);

  const value = useMemo(() => ({ bets, chat, totals: pulse?.totals ?? null, online: pulse?.online ?? 0, connected, addMessage }), [bets, chat, pulse, connected, addMessage]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useLive outside LiveProvider');
  return ctx;
}

export function BotTag() {
  return <span className="rounded-[5px] bg-info/15 px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wide text-info" title="An automated Raika account, not a player">Bot</span>;
}
