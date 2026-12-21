import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms' };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 text-sm leading-relaxed text-ink-2">
      <h1 className="font-display text-3xl font-black tracking-[-0.04em] text-ink">Terms and conditions</h1>
      <p className="text-ink-3">Version sandbox-2026-12. Draft for the sandbox build; final terms come from legal review before any launch.</p>
      <h2 className="pt-2 text-base font-medium text-ink">1. Sandbox service</h2>
      <p>Raika currently runs in sandbox mode. All balances are demo funds with no monetary value. Nothing can be deposited, won or withdrawn for real.</p>
      <h2 className="pt-2 text-base font-medium text-ink">2. Eligibility</h2>
      <p>You must be at least 18, or the higher legal gambling age where you live (for example 21 in Estonia), and live in a country where Raika is offered. One account per person.</p>
      <h2 className="pt-2 text-base font-medium text-ink">3. Fair play</h2>
      <p>Outcomes are generated on our servers using the provably fair method described on the Provably fair page. Abuse, automation and collusion are not allowed.</p>
      <h2 className="pt-2 text-base font-medium text-ink">4. Responsible gambling</h2>
      <p>You can set limits, take a break or exclude yourself at any time. Exclusions cannot be reversed early.</p>
    </article>
  );
}
