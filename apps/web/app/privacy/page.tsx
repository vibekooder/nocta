import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy' };

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 text-sm leading-relaxed text-ink-2">
      <h1 className="font-display text-3xl font-black tracking-[-0.04em] text-ink">Privacy policy</h1>
      <p className="text-ink-3">Draft for the sandbox build.</p>
      <p>We store your email, date of birth, country, a hashed password (Argon2id), sign-in history (IP address and browser), and devices you sign in from. Two-factor secrets are encrypted at rest. Identity document numbers are not stored by the sandbox verification mock.</p>
      <p>Session cookies are first-party, httpOnly and used only to keep you signed in. We use no advertising trackers.</p>
      <p>Live chat is public: anyone can read your messages next to your username. Chat messages are deleted after 30 days. The live bets feed shows your bets with your name masked to its first two characters. To count visitors who are online we keep a hash of the IP address and browser for up to two minutes.</p>
      <p>In sandbox mode, emails are not sent; they are kept in a local mailbox on the machine running Raika.</p>
    </article>
  );
}
