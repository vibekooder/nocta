import { Badge, Card } from '@nocta/ui';

export function GameCard({ name, blurb }: { name: string; blurb: string }) {
  return (
    <Card className="group relative overflow-hidden p-5 transition-colors hover:border-strong">
      <div className="mb-10 flex items-start justify-between">
        <div className="grid size-10 place-items-center rounded-input border border-subtle bg-overlay font-mono text-sm text-accent">
          {name.slice(0, 2)}
        </div>
        <Badge tone="neutral">Phase 4</Badge>
      </div>
      <h3 className="font-display text-base font-semibold tracking-tight">{name}</h3>
      <p className="mt-1 text-sm text-ink-2">{blurb}</p>
    </Card>
  );
}
