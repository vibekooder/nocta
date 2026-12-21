import { Card } from '@nocta/ui';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Seeds } from './seeds';
import { Verifier } from './verifier';

export const metadata: Metadata = { title: 'Provably fair' };

const STEPS = [
  ['Commit', 'Before you play, we generate a secret 32-byte server seed and show you only its SHA-256 hash.'],
  ['Your seed', 'You choose a client seed. We cannot know it in advance, so we cannot pick outcomes against it.'],
  ['Each bet', 'The outcome is HMAC-SHA256(server seed, "client seed:nonce:round"), turned into numbers between 0 and 1. The nonce counts your bets.'],
  ['Reveal', 'When you rotate seeds, the old server seed is revealed. Hash it to confirm it matches the commitment, then recompute any bet below.'],
] as const;

export default function FairnessPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-3xl font-black tracking-[-0.04em]">Provably fair</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">
        Every Raika outcome is computed on our servers from inputs we commit to in advance. This verifier runs the same open-source code in your browser, so you never have to trust us.
      </p>
      <ol className="mt-8 grid gap-3 md:grid-cols-4">
        {STEPS.map(([title, body], i) => (
          <Card key={title} className="p-4">
            <div className="font-mono text-xs text-accent">0{i + 1}</div>
            <h2 className="mt-2 text-sm font-semibold">{title}</h2>
            <p className="mt-1 text-[13px] text-ink-2">{body}</p>
          </Card>
        ))}
      </ol>
      <div className="mt-8"><Seeds /></div>
      <h2 id="verify" className="mt-10 font-display text-xl font-semibold tracking-tight">Verify an outcome</h2>
      <div className="mt-4"><Suspense><Verifier /></Suspense></div>
    </div>
  );
}
