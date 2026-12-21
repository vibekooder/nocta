import { buttonClasses, Card } from '@nocta/ui';
import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Responsible gambling' };

const TOOLS = [
  ['Deposit limits', 'Daily, weekly or monthly caps per currency. Lowering takes effect at once; raising waits 24 hours.'],
  ['Loss and wager limits', 'Stop play automatically once net losses or total wagers reach your limit for the period.'],
  ['Session limits and reality checks', 'A reminder of time played and net result at an interval you choose, and a hard stop at your session limit.'],
  ['Cooling-off', 'Pause play and deposits for 24 hours, 7 days or 30 days. It cannot be lifted early.'],
  ['Self-exclusion', 'Close play and deposits for 6 months, 1 year, 5 years or permanently. Enforced by the server and cannot be reversed from your account. You can still withdraw.'],
  ['Activity history', 'Every deposit, withdrawal and bet you have made, with totals by period.'],
] as const;

export default function ResponsibleGamblingPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-black tracking-[-0.04em]">Responsible gambling</h1>
      <p className="mt-3 text-ink-2">
        Gambling should be entertainment, never a way to make money or escape problems. Raika is for adults 18 and over, or the legal age where you live if higher.
        These controls are enforced on our servers, so they cannot be bypassed from the browser.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/settings/limits" className={buttonClasses({})}>Set your limits</Link>
        <Link href="/bets" className={buttonClasses({ variant: 'secondary' })}>Your bet history</Link>
      </div>
      <div className="mt-8 grid gap-3">
        {TOOLS.map(([title, body]) => (
          <Card key={title} className="p-5">
            <h2 className="font-medium">{title}</h2>
            <p className="mt-1 text-sm text-ink-2">{body}</p>
          </Card>
        ))}
      </div>
      <Card className="mt-8 p-5">
        <h2 className="font-medium">Need to talk to someone?</h2>
        <p className="mt-1 text-sm text-ink-2">
          Free, confidential support is available from organisations such as GamCare (UK), the National Council on Problem Gambling (US) and Gambling Therapy (international, online).
        </p>
      </Card>
    </div>
  );
}
