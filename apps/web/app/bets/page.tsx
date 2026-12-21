'use client';

import { RecentBets } from '@/components/games/kit';
import { RequireAuth } from '@/components/require-auth';

export default function BetsPage() {
  return (
    <RequireAuth>
      {() => (
        <div className="mx-auto max-w-5xl">
          <h1 className="font-display text-3xl font-black tracking-[-0.04em]">Bets</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-2">
            Your last 50 rounds across every game. A round can be verified once its server seed is revealed, which happens when you change seeds on the Provably fair page.
          </p>
          <RecentBets />
        </div>
      )}
    </RequireAuth>
  );
}
