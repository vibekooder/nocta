import { Badge, Card } from '@nocta/ui';
import Link from 'next/link';

export function GameCard({ slug, name, blurb, rtp }: { slug: string; name: string; blurb: string; rtp?: number }) {
  return (
    <Link href={`/casino/${slug}`} className="group block rounded-card focus-visible:outline-2">
      <Card className="relative h-full overflow-hidden p-5 transition-colors group-hover:border-accent/60">
        <div className="mb-10 flex items-start justify-between">
          <div className="grid size-10 place-items-center rounded-input border border-subtle bg-overlay font-mono text-sm text-accent">
            {name.slice(0, 2)}
          </div>
          {rtp !== undefined && <Badge tone="neutral">RTP {rtp.toFixed(2)}%</Badge>}
        </div>
        <h3 className="font-display text-base font-semibold tracking-tight">{name}</h3>
        <p className="mt-1 text-sm text-ink-2">{blurb}</p>
      </Card>
    </Link>
  );
}
