'use client';

import { buttonClasses } from '@nocta/ui';
import { ArrowRight, Gift } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from './session-provider';

export function HeroActions() {
  const { me } = useSession();
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      {me ? (
        <>
          <Link href="/casino" className={buttonClasses({ size: 'lg' })}>Play now <ArrowRight size={18} /></Link>
          <Link href="/wallet?tab=deposit" className={buttonClasses({ variant: 'secondary', size: 'lg' })}>Get test funds</Link>
        </>
      ) : (
        <>
          <Link href="/register" className={buttonClasses({ size: 'lg' })}>Join Raika <ArrowRight size={18} /></Link>
          <Link href="/fairness" className={buttonClasses({ variant: 'secondary', size: 'lg' })}>Verify an outcome</Link>
        </>
      )}
    </div>
  );
}

interface Promotion { code: string; name: string; kind: 'no_deposit' | 'deposit_match'; matchPct: number | null; amountUsd: number; wageringMultiple: number }

/** Banners for the promotions that are running now, straight from the API. */
export function PromoStrip() {
  const [promos, setPromos] = useState<Promotion[]>([]);
  useEffect(() => { api<Promotion[]>('/v1/promotions').then(setPromos).catch(() => undefined); }, []);
  if (promos.length === 0) return null;
  return (
    <section className="grid gap-4 md:grid-cols-2">
      {promos.slice(0, 2).map((p, i) => (
        <Link key={p.code} href="/promotions"
          className={`group relative isolate overflow-hidden rounded-card border border-white/10 p-6 shadow-lift transition-transform hover:-translate-y-1 ${i === 0 ? 'bg-gradient-to-br from-accent to-ember text-accent-ink' : 'bg-gradient-to-br from-[#2b2266] to-[#121033] text-ink'}`}>
          <Gift size={120} strokeWidth={1.2} className="absolute -bottom-6 -right-4 -z-10 opacity-20 transition-transform duration-500 group-hover:rotate-12" aria-hidden />
          <div className="text-xs font-bold uppercase tracking-[0.16em] opacity-80">{p.name}</div>
          <div className="mt-2 font-display text-3xl font-black uppercase leading-none tracking-tight">
            {p.kind === 'deposit_match' ? `${p.matchPct}% up to $${p.amountUsd}` : `$${p.amountUsd} free`}
          </div>
          <div className="mt-3 flex items-center gap-3 text-sm">
            <span className="rounded-full bg-black/20 px-2.5 py-1 font-mono text-xs font-semibold">{p.code}</span>
            <span className="opacity-80">{p.wageringMultiple}× wagering · sandbox only</span>
          </div>
        </Link>
      ))}
    </section>
  );
}
