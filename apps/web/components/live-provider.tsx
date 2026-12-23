'use client';

import type { ChatMessage, CrashEvent, FeedRow, LiveSnapshot, LiveTotals } from '@nocta/contracts';
import { RaikaMark, cn } from '@nocta/ui';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** Crash room changes go to the page as a window event, so only a page that shows the room renders again. */
export const CRASH_EVENT = 'raika:crash';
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
      on<CrashEvent>('crash', (e) => window.dispatchEvent(new CustomEvent(CRASH_EVENT, { detail: e })));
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

/** Marks everything automated. Rows and messages without it come from people. */
export function CatIcon({ className }: { className?: string }) {
  return (
    <span className={cn('inline-grid size-5 shrink-0 place-items-center rounded-full bg-info/25 ring-1 ring-info/60', className)} title="Automated Raika house cat, not a player">
      <RaikaMark size={14} /><span className="sr-only">Automated</span>
    </span>
  );
}

/** The standing explanation of the icon. It stays wherever automated rows can appear. */
export function CatNotice({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('flex items-center gap-2 text-xs leading-snug text-ink-2', className)}><CatIcon /><span>{children}</span></p>;
}
