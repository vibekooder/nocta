'use client';

import { Button, buttonClasses } from '@nocta/ui';
import { ChevronDown, LayoutDashboard, LogOut, Settings } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useSession } from './session-provider';

export function UserMenu() {
  const { me, loading, logout } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (loading) return <div className="h-11 w-28 animate-pulse rounded-input bg-overlay" />;
  if (!me) {
    return (
      <div className="flex items-center gap-2">
        <Link href="/login" className={buttonClasses({ variant: 'ghost', className: 'whitespace-nowrap max-sm:hidden' })}>Sign in</Link>
        <Link href="/register" className={buttonClasses({ className: 'px-4 sm:px-5' })}>Register</Link>
      </div>
    );
  }
  const name = me.username ?? me.email.split('@')[0]!;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        className="flex h-11 items-center gap-2 rounded-input bg-raised pl-1.5 pr-2.5 text-sm font-semibold hover:bg-overlay">
        <span className="grid size-8 place-items-center rounded-[9px] bg-brand font-display text-xs font-extrabold uppercase text-accent-ink">{name.slice(0, 1)}</span>
        <span className="hidden max-w-[140px] truncate lg:inline">{name}</span>
        <ChevronDown size={14} className="text-ink-3" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-13 z-40 w-52 rounded-card bg-overlay p-1.5 shadow-2xl shadow-black/40">
          <div className="truncate px-2.5 py-2 text-xs text-ink-3">{me.email}</div>
          <Link role="menuitem" href="/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-input px-2.5 py-2 text-sm hover:bg-hover"><LayoutDashboard size={15} />Dashboard</Link>
          <Link role="menuitem" href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-input px-2.5 py-2 text-sm hover:bg-hover"><Settings size={15} />Settings</Link>
          <button role="menuitem" onClick={async () => { setOpen(false); await logout(); router.push('/'); }}
            className="flex w-full items-center gap-2 rounded-input px-2.5 py-2 text-sm text-ink-2 hover:bg-hover hover:text-ink"><LogOut size={15} />Sign out</button>
        </div>
      )}
    </div>
  );
}
