import type { FeedRow } from '@nocta/contracts';
import { catwalk, coinflip, dice, generateClientSeed, generateServerSeed, keno, KENO_NUMBERS, limbo, market, plinko, wheel, yarn, type SeedInput } from '@nocta/fair';
import { randomInt, randomUUID } from 'node:crypto';

/**
 * Raika's demo bots. They keep the live feed moving when few people are playing. Each round uses the
 * same maths as a player's round, but nothing is stored: no account, stake, balance or ledger entry.
 * `bot: true` is what the web app labels, so a bot row must never leave here without it.
 */
const BOTS = ['Whiskers', 'Biscuit', 'Mittens', 'Pixel', 'Tofu', 'Noodle', 'Pepper', 'Ziggy'].map((n) => `${n} Bot`);
const EDGE = 0.01;
const STAKES = [1, 1, 2, 2, 5, 5, 10, 20, 25, 50];
const pick = <T,>(xs: readonly T[]): T => xs[randomInt(xs.length)]!;
const RISKS = ['low', 'medium', 'high'] as const;

/** Each game returns its multiplier in hundredths. */
const GAMES: { code: string; name: string; play: (s: SeedInput) => number }[] = [
  { code: 'dice', name: 'Dice', play: (s) => dice(s, { target: randomInt(10, 91), direction: pick(['over', 'under']) }, EDGE).multiplier * 100 },
  { code: 'limbo', name: 'Limbo', play: (s) => limbo(s, pick([1.5, 2, 3, 5, 10]), EDGE).multiplier * 100 },
  { code: 'coinflip', name: 'Coinflip', play: (s) => coinflip(s, pick(['heads', 'tails']), EDGE).multiplier * 100 },
  { code: 'plinko', name: 'Plinko', play: (s) => plinko(s, pick([8, 12, 16]), pick(RISKS), EDGE).multiplier * 100 },
  { code: 'wheel', name: 'Wheel', play: (s) => wheel(s, pick([10, 30, 50]), pick(RISKS), EDGE).multiplier * 100 },
  { code: 'keno', name: 'Keno', play: (s) => {
    const picks = new Set<number>();
    while (picks.size < 5) picks.add(randomInt(1, KENO_NUMBERS + 1));
    return keno(s, [...picks], pick(RISKS), EDGE).multiplier * 100;
  } },
  { code: 'market', name: 'Midnight Market', play: (s) => market(s).total },
  { code: 'yarn', name: 'Yarn Burst', play: (s) => yarn(s).total },
  { code: 'catwalk', name: 'Cat Walk', play: (s) => catwalk(s).total },
];

export function botRound(): FeedRow {
  const game = pick(GAMES);
  const hundredths = Math.round(game.play({ serverSeed: generateServerSeed(), clientSeed: generateClientSeed(), nonce: 0 }));
  const stake = BigInt(pick(STAKES)) * 1_000_000n;
  return {
    id: `bot-${randomUUID()}`, bot: true, game: game.code, gameName: game.name, player: pick(BOTS), currency: 'tUSDT', decimals: 6,
    stake: stake.toString(), payout: ((stake * BigInt(hundredths)) / 100n).toString(), multiplier: hundredths / 100, settledAt: new Date().toISOString(),
  };
}
