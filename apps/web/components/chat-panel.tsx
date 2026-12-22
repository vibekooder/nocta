'use client';

import { CHAT_MAX_LENGTH, ChatSendSchema, ProfileSchema, type ChatMessage } from '@nocta/contracts';
import { Button, buttonClasses, cn } from '@nocta/ui';
import { ArrowDown, SendHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { CatIcon, CatNotice, SHOW_ONLINE_FROM, useLive } from './live-provider';
import { useSession } from './session-provider';

const NAME_COLOURS = ['text-[#ffb066]', 'text-[#7fd4ff]', 'text-[#c3a6ff]', 'text-[#7ff0c4]', 'text-[#ff9db0]', 'text-[#ffe07a]'];
const colourOf = (name: string) => NAME_COLOURS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % NAME_COLOURS.length]!;
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const messageOf = (e: unknown) => (e instanceof ApiError ? e.fields.body ?? e.fields.username ?? e.message : 'Something went wrong. Try again.');

function Message({ m, mine }: { m: ChatMessage; mine: boolean }) {
  const bot = m.kind === 'bot';
  return (
    <li className={cn('animate-pop rounded-input px-3 py-2', bot ? 'bg-info/8' : mine ? 'bg-accent/12' : 'bg-overlay/60')}>
      <div className="flex items-center gap-1.5 text-xs">
        {bot && <CatIcon />}
        <span className={cn('truncate font-bold', bot ? 'text-ink' : colourOf(m.name))}>{m.name}</span>
        {m.staff && <span className="rounded-[5px] bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wide text-accent-ink">Staff</span>}
        <time dateTime={m.at} className="ml-auto shrink-0 text-ink-3 tabular">{clock(m.at)}</time>
      </div>
      <p className="mt-1 text-sm leading-snug text-ink [overflow-wrap:anywhere]">{m.body}</p>
    </li>
  );
}

function PickName() {
  const { refresh } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = ProfileSchema.safeParse({ username: name });
    if (!r.success) return setError(r.error.issues[0]!.message);
    setBusy(true);
    try { await api('/v1/me', { method: 'PATCH', body: r.data }); await refresh(); } catch (err) { setError(messageOf(err)); setBusy(false); }
  }
  return (
    <form onSubmit={save} noValidate>
      <label htmlFor="chat-name" className="text-sm font-semibold">Pick a name to chat</label>
      <p className="mt-0.5 text-xs text-ink-3">Everyone in chat sees it.</p>
      <div className="mt-2 flex gap-2">
        <input id="chat-name" value={name} onChange={(e) => { setName(e.target.value); setError(null); }} maxLength={20} autoComplete="off" placeholder="Username"
          className="h-11 min-w-0 flex-1 rounded-input bg-canvas px-3 text-base outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-accent sm:text-sm" />
        <Button type="submit" loading={busy}>Save</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-negative">{error}</p>}
    </form>
  );
}

function Composer() {
  const { me, loading } = useSession();
  const { addMessage } = useLive();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  if (loading) return <div className="h-11 animate-pulse rounded-input bg-overlay" />;
  if (!me) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-2">Sign in to join the chat.</p>
        <Link href="/login" className={buttonClasses({ size: 'sm' })}>Sign in</Link>
      </div>
    );
  }
  if (!me.emailVerified) return <p className="text-sm text-ink-2">Verify your email to join the chat.</p>;
  if (!me.username) return <PickName />;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !text.trim()) return;
    const r = ChatSendSchema.safeParse({ body: text });
    if (!r.success) return setError(r.error.issues[0]!.message);
    setBusy(true); setError(null);
    try { addMessage(await api<ChatMessage>('/v1/chat/messages', { body: r.data })); setText(''); } catch (err) { setError(messageOf(err)); }
    setBusy(false);
    input.current?.focus();
  }
  return (
    <form onSubmit={send} noValidate>
      <div className="flex gap-2">
        <input ref={input} value={text} onChange={(e) => { setText(e.target.value); setError(null); }} maxLength={CHAT_MAX_LENGTH} autoComplete="off" aria-label="Message" placeholder="Say something"
          className="h-11 min-w-0 flex-1 rounded-input bg-canvas px-3 text-base outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-accent sm:text-sm" />
        <Button type="submit" className="w-11 shrink-0 px-0!" disabled={busy || !text.trim()} aria-label="Send"><SendHorizontal size={18} /></Button>
      </div>
      {error
        ? <p role="alert" className="mt-2 text-xs text-negative">{error}</p>
        : <p className="mt-2 text-xs text-ink-3">Be kind, no links. Raika never asks for your password.</p>}
    </form>
  );
}

export function ChatPanel({ onClose, className }: { onClose: () => void; className?: string }) {
  const { chat, online, connected } = useLive();
  const { me } = useSession();
  const list = useRef<HTMLUListElement>(null);
  const stick = useRef(true);
  const [behind, setBehind] = useState(false);
  const last = chat?.at(-1)?.id;

  const toEnd = () => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; };
  useLayoutEffect(() => { if (stick.current) toEnd(); else setBehind(true); }, [last]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && window.innerWidth < 1536) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <aside aria-label="Live chat" className={cn('flex-col bg-raised', className)}>
      <header className="flex h-16 shrink-0 items-center gap-2.5 px-4">
        <h2 className="font-display text-base font-extrabold tracking-[-0.03em]">Live chat</h2>
        {online >= SHOW_ONLINE_FROM && <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-2"><span className="size-2 rounded-full bg-positive" aria-hidden />{online} online</span>}
        <button onClick={onClose} className="ml-auto grid size-10 place-items-center rounded-input text-ink-3 hover:bg-overlay hover:text-ink" aria-label="Close chat"><X size={18} /></button>
      </header>
      <CatNotice className="shrink-0 px-4 pb-3">Raika&rsquo;s house cats are automated. Everyone without this icon is a person.</CatNotice>
      <div className="relative min-h-0 flex-1">
        <ul ref={list} role="log" aria-label="Messages"
          onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; if (stick.current) setBehind(false); }}
          className="flex h-full flex-col gap-1.5 overflow-y-auto overscroll-contain px-3 pb-3">
          {chat === null
            ? <li className="m-auto text-sm text-ink-3">{connected ? 'Loading' : 'Connecting'}</li>
            : chat.length === 0
              ? <li className="m-auto max-w-[220px] text-center text-sm text-ink-2">Nobody has said anything yet. Go first.</li>
              : chat.map((m) => <Message key={m.id} m={m} mine={m.kind === 'player' && m.name === me?.username} />)}
        </ul>
        {behind && (
          <button onClick={() => { stick.current = true; setBehind(false); toEnd(); }} className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'absolute bottom-3 left-1/2 -translate-x-1/2 shadow-lift' })}>
            New messages <ArrowDown size={14} />
          </button>
        )}
      </div>
      <div className="shrink-0 bg-overlay/50 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {chat !== null && !connected && <p role="status" className="mb-2 text-xs text-ink-3">Reconnecting…</p>}
        <Composer />
      </div>
    </aside>
  );
}
