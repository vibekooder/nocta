import { HOUSE_CATS, type FeedRow } from '@nocta/contracts';
import {
  abyss, baccarat, blackjack, catwalk, coinflip, dice, ember, generateClientSeed, generateServerSeed, haul, keno, KENO_NUMBERS, ladder, LADDER_LEVELS, limbo, market, minesLayout, minesMultiplier, plinko,
  poker, quick, quickOptions, roulette, storm, temple, triple, ways, wheel, yarn, type BlackjackAction, type LadderGame, type QuickGame, type SeedInput,
} from '@nocta/fair';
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

/** Takes up to three steps of a climbing game, then cashes out. */
const climb = (game: LadderGame) => (s: SeedInput) => {
  const level = pick(LADDER_LEVELS.slice(0, 3));
  const actions: string[] = [];
  let st = ladder(s, game, level, actions, EDGE);
  for (let left = randomInt(1, 4); left > 0 && st.status === 'active'; left--) {
    actions.push(pick(Object.keys(st.next)));
    st = ladder(s, game, level, actions, EDGE);
  }
  return st.multiplier * 100;
};
const oneTap = (game: QuickGame) => (s: SeedInput) => quick(s, game, pick(quickOptions(game)), EDGE).multiplier * 100;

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
  { code: 'storm', name: 'Stormclaw', play: (s) => storm(s).total },
  { code: 'ember', name: 'Ember Wyrm', play: (s) => ember(s).total },
  { code: 'abyss', name: 'Abyss Eight', play: (s) => abyss(s).total },
  { code: 'temple', name: 'Cat Temple', play: (s) => temple(s).total },
  { code: 'haul', name: 'Golden Haul', play: (s) => haul(s).total },
  { code: 'ways', name: 'Rooftop Ways', play: (s) => ways(s).total },
  { code: 'triple', name: 'Triple Paw', play: (s) => triple(s).total },
  { code: 'hilo', name: 'Hilo', play: climb('hilo') },
  { code: 'towers', name: 'Towers', play: climb('towers') },
  { code: 'street', name: 'Street Cat', play: climb('street') },
  { code: 'balloon', name: 'Balloon', play: climb('balloon') },
  { code: 'alley', name: 'Snake Alley', play: climb('alley') },
  { code: 'rps', name: 'Paw Paper Scissors', play: climb('rps') },
  { code: 'cups', name: 'Fish Cups', play: climb('cups') },
  { code: 'race', name: 'Cat Race', play: oneTap('race') },
  { code: 'crates', name: 'Crates', play: oneTap('crates') },
  { code: 'gems', name: 'Gems', play: oneTap('gems') },
  { code: 'scratch', name: 'Lucky Scratch', play: oneTap('scratch') },
  { code: 'versus', name: 'Cat vs Dog', play: oneTap('versus') },
  { code: 'sicbo', name: 'Sic Bo', play: oneTap('sicbo') },
  { code: 'bigsix', name: 'Big Six', play: oneTap('bigsix') },
  { code: 'poker', name: 'Video Poker', play: (s) => {
    const ranks = poker(s).cards.map((c) => c.index % 13);
    return poker(s, ranks.flatMap((r, i) => (ranks.filter((x) => x === r).length > 1 || r === 0 || r > 9 ? [i] : []))).multiplier * 100;
  } },
  { code: 'blackjack', name: 'Blackjack', play: (s) => {
    const actions: BlackjackAction[] = [];
    let st = blackjack(s, actions);
    while (st.status === 'active') {
      actions.push(st.allowed.includes('decline') ? 'decline' : st.hands[st.turn]!.total < 17 ? 'hit' : 'stand');
      st = blackjack(s, actions);
    }
    return (st.returned / st.staked) * 100;
  } },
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
