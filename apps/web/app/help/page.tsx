'use client';

import { Card, Input, buttonClasses } from '@nocta/ui';
import { ChevronDown, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/support';

interface Article { slug: string; category: string; title: string; body: string; updatedAt: string }

export default function HelpPage() {
  const [articles, setArticles] = useState<Article[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    api<Article[]>('/v1/help').then(setArticles).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load help articles'));
    if (window.location.hash) setOpen(window.location.hash.slice(1));
  }, []);

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (articles ?? []).filter((a) => !needle || `${a.title} ${a.body}`.toLowerCase().includes(needle));
    const map = new Map<string, Article[]>();
    for (const a of list) map.set(a.category, [...(map.get(a.category) ?? []), a]);
    return [...map.entries()];
  }, [articles, q]);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-2xl font-bold uppercase tracking-tight">Help centre</h1>
      <p className="mt-1 text-sm text-ink-2">Answers to common questions. If yours is not here, open a ticket and support will reply by email.</p>
      <div className="mt-5">
        <Input aria-label="Search help articles" placeholder="Search help" value={q} onChange={(e) => setQ(e.target.value)} trailing={<Search size={15} className="text-ink-3" />} />
      </div>

      {error && <p className="mt-6 text-sm text-negative">{error}</p>}
      {!articles && !error && <div className="mx-auto mt-12 size-6 animate-spin rounded-full border-2 border-ink-3 border-r-transparent" aria-label="Loading" />}
      {articles && groups.length === 0 && <p className="mt-6 text-sm text-ink-3">No articles match “{q}”.</p>}

      {groups.map(([cat, list]) => (
        <section key={cat} className="mt-6">
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">{CATEGORY_LABEL[cat] ?? cat}</h2>
          <Card className="divide-y divide-subtle p-0">
            {list.map((a) => {
              const isOpen = open === a.slug;
              return (
                <div key={a.slug} id={a.slug}>
                  <button className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-medium hover:bg-overlay/60"
                    aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : a.slug)}>
                    {a.title}
                    <ChevronDown size={16} className={`shrink-0 text-ink-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && <div className="whitespace-pre-line px-4 pb-4 text-sm leading-relaxed text-ink-2">{a.body}</div>}
                </div>
              );
            })}
          </Card>
        </section>
      ))}

      <Card className="mt-8 flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <div className="font-medium">Still need help?</div>
          <p className="text-sm text-ink-2">Open a ticket. Replies arrive in your inbox and on the ticket page.</p>
        </div>
        <Link href="/support" className={buttonClasses({})}>Contact support</Link>
      </Card>
    </div>
  );
}
