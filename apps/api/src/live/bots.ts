import { HOUSE_CATS, type FeedRow } from '@nocta/contracts';
import { baccarat, catwalk, coinflip, dice, generateClientSeed, generateServerSeed, keno, KENO_NUMBERS, limbo, market, minesLayout, minesMultiplier, plinko, roulette, wheel, yarn, type SeedInput } from '@nocta/fair';
import { randomInt, randomUUID } from 'node:crypto';

/**
 * Raika's demo bots, shown as house cats. They keep the live feed moving when few people are playing. Each round uses the
 * same maths as a player's round, but nothing is stored: no account, stake, balance or ledger entry.
 * `bot: true` is what the web app marks, so a bot row must never leave here without it.
 */
const EDGE = 0.01;
/** Demo currencies with stakes in minor units. USDT is listed twice because most play uses it. */
const USDT = { code: 'tUSDT', decimals: 6, unit: 1_000_000n, stakes: [1, 2, 2, 5, 5, 10, 20, 25, 50, 100] };
const CURRENCIES = [
  USDT, USDT,
  { code: 'tUSDC', decimals: 6, unit: 1_000_000n, stakes: [1, 2, 5, 10, 20, 50] },
  { code: 'tBTC', decimals: 8, unit: 1000n, stakes: [2, 5, 10, 25, 50, 100] },
  { code: 'tETH', decimals: 18, unit: 10n ** 14n, stakes: [5, 10, 20, 50, 100] },
  { code: 'tSOL', decimals: 9, unit: 10n ** 7n, stakes: [2, 5, 10, 25, 50] },
];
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
  { code: 'roulette', name: 'Roulette', play: (s) => roulette(s, [pick([{ type: 'red' }, { type: 'black' }, { type: 'dozen', value: 2 }, { type: 'straight', value: 17 }] as const)]).payouts[0]! * 100 },
  { code: 'baccarat', name: 'Baccarat', play: (s) => baccarat(s, pick(['player', 'banker'])).payoutFactor * 100 },
  { code: 'mines', name: 'Mines', play: (s) => {
    const mines = pick([1, 3, 5]);
    const layout = minesLayout(s, mines);
    const opened = randomInt(2, 8); // tiles 0 to opened - 1
    return layout.some((t) => t < opened) ? 0 : minesMultiplier(mines, opened, EDGE) * 100;
  } },
  { code: 'market', name: 'Midnight Market', play: (s) => market(s).total },
  { code: 'yarn', name: 'Yarn Burst', play: (s) => yarn(s).total },
  { code: 'catwalk', name: 'Cat Walk', play: (s) => catwalk(s).total },
];

export function botRound(): FeedRow {
  const game = pick(GAMES);
  const hundredths = Math.round(game.play({ serverSeed: generateServerSeed(), clientSeed: generateClientSeed(), nonce: 0 }));
  const currency = pick(CURRENCIES);
  const stake = BigInt(pick(currency.stakes)) * currency.unit;
  return {
    id: `bot-${randomUUID()}`, bot: true, game: game.code, gameName: game.name, player: pick(HOUSE_CATS), currency: currency.code, decimals: currency.decimals,
    stake: stake.toString(), payout: ((stake * BigInt(hundredths)) / 100n).toString(), multiplier: hundredths / 100, settledAt: new Date().toISOString(),
  };
}
