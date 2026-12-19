import { Badge, Button, Card, Input, NoctaLogo, NoctaMark, StatTile } from '@nocta/ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Design system' };

const COLORS = [
  ['canvas', '#0B0D10'], ['raised', '#12151A'], ['overlay', '#1A1E25'], ['subtle', '#242932'],
  ['ink', '#F2F4F7'], ['ink-2', '#9AA3AF'], ['accent', '#C8A76A'], ['positive', '#3CCB8F'],
  ['negative', '#F0616D'], ['info', '#6FA8FF'], ['sandbox', '#E5B84B'],
] as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xs font-medium uppercase tracking-wide text-ink-3">{title}</h2>
      {children}
    </section>
  );
}

export default function DesignPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Design system</h1>
      <p className="mt-2 text-sm text-ink-2">Tokens and components from <code className="font-mono text-ink">@nocta/ui</code>.</p>

      <Section title="Brand">
        <Card className="flex flex-wrap items-center gap-10 p-8">
          <NoctaLogo className="scale-150" />
          <NoctaMark size={48} />
          <NoctaMark size={16} />
        </Card>
      </Section>

      <Section title="Colour">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {COLORS.map(([name, hex]) => (
            <div key={name}>
              <div className="h-14 rounded-card border border-subtle" style={{ background: hex }} />
              <div className="mt-1.5 text-xs">{name}</div>
              <div className="font-mono text-[11px] text-ink-3">{hex}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type">
        <Card className="space-y-3 p-6">
          <div className="font-display text-5xl font-semibold tracking-[-0.03em]">Display 48</div>
          <div className="font-display text-[32px] font-semibold tracking-tight">Heading 32</div>
          <div className="text-xl font-semibold">Heading 20</div>
          <div className="text-base">Body 16. Quiet, legible, generous spacing.</div>
          <div className="text-sm text-ink-2">Body 14, secondary.</div>
          <div className="font-mono text-base tabular">0.04815162 tETH · 1,024.00 tUSDT</div>
        </Card>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      <Section title="Badges">
        <div className="flex flex-wrap gap-2">
          <Badge>Neutral</Badge><Badge tone="accent">VIP Gold</Badge><Badge tone="positive">Credited</Badge>
          <Badge tone="info">Confirming 4/12</Badge><Badge tone="negative">Rejected</Badge><Badge tone="sandbox">Demo funds</Badge>
        </div>
      </Section>

      <Section title="Inputs and stats">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <Input label="Email" placeholder="you@example.com" />
            <Input label="Bet amount" defaultValue="0.0100" hint="Min 0.0001 tETH" />
            <Input label="Withdrawal address" defaultValue="0xabc" error="Not a valid Sepolia address." />
          </div>
          <div className="grid grid-cols-2 gap-3 self-start">
            <StatTile label="Example stat" value="1,284" hint="Sample value for the component" />
            <StatTile label="Example amount" value="0.4210" hint="tETH, sample" />
          </div>
        </div>
      </Section>
    </div>
  );
}
