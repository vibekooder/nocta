import { Button, Card, buttonClasses } from '@nocta/ui';
import { LifeBuoy, ShieldCheck, Wallet } from 'lucide-react';
import Link from 'next/link';
import { GameCard } from '@/components/game-card';
import { GAMES } from '@/lib/nav';

const PILLARS = [
  { icon: ShieldCheck, title: 'Provably fair', body: 'Every outcome comes from a committed server seed, your client seed and a nonce. Check any round yourself.' },
  { icon: Wallet, title: 'Ledger-backed balances', body: 'Balances come from a double-entry ledger that is never edited, only appended to. Every movement is traceable.' },
  { icon: LifeBuoy, title: 'Limits you control', body: 'Deposit, loss, wager and session limits, cooling-off and self-exclusion, enforced on the server.' },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl">
      <section className="relative overflow-hidden rounded-modal border border-subtle bg-raised px-6 py-14 md:px-12 md:py-20">
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-accent/[0.06] blur-3xl" aria-hidden />
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-accent">Play in the open</p>
        <h1 className="mt-4 max-w-2xl font-display text-4xl font-semibold leading-[1.1] tracking-[-0.03em] md:text-5xl">
          A quieter, fairer kind of crypto casino.
        </h1>
        <p className="mt-5 max-w-xl text-base text-ink-2">
          Nine original games, outcomes you can verify, and a wallet built on an auditable ledger. This build runs in sandbox mode with demo funds only.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/register" className={buttonClasses({ size: 'lg' })}>Create a sandbox account</Link>
          <Link href="/fairness" className={buttonClasses({ variant: 'secondary', size: 'lg' })}>Verify an outcome</Link>
        </div>
      </section>

      <section className="mt-10 grid gap-4 md:grid-cols-3">
        {PILLARS.map(({ icon: Icon, title, body }) => (
          <Card key={title} className="p-5">
            <Icon size={20} className="text-accent" />
            <h2 className="mt-4 font-display text-base font-semibold">{title}</h2>
            <p className="mt-1.5 text-sm text-ink-2">{body}</p>
          </Card>
        ))}
      </section>

      <section className="mt-12">
        <div className="mb-4 flex items-end justify-between">
          <h2 className="font-display text-xl font-semibold tracking-tight">Originals</h2>
          <Link href="/casino" className="text-sm text-ink-2 hover:text-ink">View all</Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GAMES.slice(0, 6).map((g) => <GameCard key={g.slug} slug={g.slug} name={g.name} blurb={g.blurb} />)}
        </div>
      </section>

      <p className="mt-12 border-t border-subtle pt-6 text-xs text-ink-3">
        18+ only. Gambling can be addictive; play responsibly. Nocta does not accept real money in this build. <Link href="/responsible-gambling" className="underline hover:text-ink-2">Responsible gambling</Link>
      </p>
    </div>
  );
}
