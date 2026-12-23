'use client';

import {
  abyss, ember, storm, catwalk, kenoDraw, ladder, LADDER_LEVELS, LADDER_GAMES, ladderReveal, haul, poker, POKER_HANDS, quick, QUICK_GAMES, quickOptions, temple, triple, ways, type QuickGame, market, wheel, WHEEL_SEGMENTS, yarn, type LadderLevel,
  baccarat, blackjack, BLACKJACK_ACTIONS, coinflip, crashPoint, diceRoll, floats, hashServerSeed, limboResult, minesLayout, plinko, pocketColor, roulettePocket,
  verifyChainLink, type BlackjackAction, type PlinkoRisk, type SeedInput,
} from '@nocta/fair';
import { Badge, Button, Card, Input, cn } from '@nocta/ui';
import { GAMES as NAMES } from '@/lib/nav';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

const GAMES = ['dice', 'limbo', 'coinflip', 'roulette', 'mines', 'plinko', 'blackjack', 'baccarat', 'crash', 'market', 'yarn', 'catwalk', 'keno', 'wheel', ...LADDER_GAMES, 'temple', 'haul', 'ways', 'triple', 'storm', 'ember', 'abyss', 'poker', ...QUICK_GAMES] as const;
type Game = (typeof GAMES)[number];
const LADDERS: readonly Game[] = LADDER_GAMES;
const isQuick = (g: Game): g is QuickGame => (QUICK_GAMES as readonly string[]).includes(g);
const BUYABLE: readonly Game[] = ['market', 'yarn', 'haul', 'ways', 'temple', 'storm', 'ember', 'abyss'];
const MOVES: Partial<Record<Game, string>> = {
  hilo: 'Your moves in order (e.g. higher,skip,lower)', towers: 'Your tiles from the bottom, counted from 0 (e.g. 0,2,1)', cups: 'Your cups in order, counted from 0 (e.g. 0,2,1)',
  rps: 'Your throws in order (e.g. rock,paper)', street: 'Your moves (one go per lane, e.g. go,go,go)', balloon: 'Your pumps (e.g. go,go,go)', alley: 'Your rolls (e.g. go,go,go)',
  poker: 'Cards you held, counted from 0 (e.g. 0,3)',
};
const EDGE = 0.01;
const SELECT = 'h-10 rounded-input border border-subtle bg-overlay px-3 text-sm capitalize text-ink';
const SUIT_SYMBOL = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' } as const;

function randomHex(bytes: number) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function Verifier() {
  const [serverSeed, setServerSeed] = useState('');
  const [clientSeed, setClientSeed] = useState('');
  const [nonce, setNonce] = useState('0');
  const [game, setGame] = useState<Game>('dice');
  const [mines, setMines] = useState('3');
  const [rows, setRows] = useState('12');
  const [risk, setRisk] = useState<PlinkoRisk>('medium');
  const [expectedHash, setExpectedHash] = useState('');
  const [actions, setActions] = useState('');
  const [level, setLevel] = useState<LadderLevel>('medium');
  const [segments, setSegments] = useState('20');
  const [buy, setBuy] = useState(false);
  const [pick, setPick] = useState('');
  const [salt, setSalt] = useState('');
  const [commitment, setCommitment] = useState('');
  const params = useSearchParams();

  // Prefill from links in bet history, the seeds panel and the crash room.
  useEffect(() => {
    const g = params.get('game');
    if (g && (GAMES as readonly string[]).includes(g)) setGame(g as Game);
    setServerSeed(params.get('serverSeed') ?? params.get('roundSeed') ?? '');
    setClientSeed(params.get('clientSeed') ?? '');
    setNonce(params.get('nonce') ?? '0');
    setExpectedHash(params.get('hash') ?? '');
    if (params.get('mines')) setMines(params.get('mines')!);
    if (params.get('rows')) setRows(params.get('rows')!);
    if (params.get('risk')) setRisk(params.get('risk') as PlinkoRisk);
    if ((LADDER_LEVELS as readonly string[]).includes(params.get('level') ?? '')) setLevel(params.get('level') as LadderLevel);
    if (params.get('segments')) setSegments(params.get('segments')!);
    setBuy(params.get('buy') === '1');
    setActions(params.get('actions') ?? '');
    setPick(params.get('pick') ?? '');
    setSalt(params.get('salt') ?? '');
    setCommitment(params.get('commitment') ?? '');
  }, [params]);

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (serverSeed && !/^[0-9a-f]{64}$/i.test(serverSeed)) e.serverSeed = 'Must be 64 hexadecimal characters.';
    if (clientSeed.length > 64) e.clientSeed = 'At most 64 characters.';
    if (!/^\d+$/.test(nonce) || !Number.isSafeInteger(Number(nonce))) e.nonce = 'Whole number, 0 or more.';
    if (game === 'mines' && !(/^\d+$/.test(mines) && +mines >= 1 && +mines <= 24)) e.mines = '1 to 24.';
    if (expectedHash && !/^[0-9a-f]{64}$/i.test(expectedHash)) e.expectedHash = 'Must be 64 hexadecimal characters.';
    if (game === 'blackjack' && actions && !actions.split(',').every((a) => (BLACKJACK_ACTIONS as readonly string[]).includes(a))) e.actions = `Comma-separated ${BLACKJACK_ACTIONS.join(', ')}.`;
    if (game === 'crash' && commitment && !/^[0-9a-f]{64}$/i.test(commitment)) e.commitment = 'Must be 64 hexadecimal characters.';
    return e;
  }, [serverSeed, clientSeed, nonce, game, mines, expectedHash, actions, commitment]);

  const ready = serverSeed && (game === 'crash' ? salt : clientSeed) && Object.keys(errors).length === 0;

  const result = useMemo(() => {
    if (!ready) return null;
    if (game === 'crash') {
      const seed = serverSeed.toLowerCase();
      const steps = commitment ? verifyChainLink(seed, commitment.toLowerCase(), 25_000) : null;
      return { hash: null, floats: [], label: 'Crash point', value: `${crashPoint(seed, salt, EDGE).toFixed(2)}×`,
        extra: commitment ? (steps === null ? 'Does not hash forward to the commitment' : `Hashes forward to the commitment in ${steps} steps`) : undefined, chainOk: commitment ? steps !== null : null };
    }
    const input: SeedInput = { serverSeed: serverSeed.toLowerCase(), clientSeed, nonce: Number(nonce) };
    const hash = hashServerSeed(input.serverSeed);
    const base = { hash, floats: floats(input, 4) };
    switch (game) {
      case 'dice': return { ...base, label: 'Roll', value: diceRoll(input).toFixed(2) };
      case 'limbo': return { ...base, label: 'Result', value: `${limboResult(input, EDGE).toFixed(2)}×` };
      case 'coinflip': return { ...base, label: 'Side', value: coinflip(input, 'heads', EDGE).side };
      case 'roulette': { const p = roulettePocket(input); return { ...base, label: 'Pocket', value: `${p} ${pocketColor(p)}` }; }
      case 'mines': return { ...base, label: 'Mine tiles (0 to 24)', value: minesLayout(input, Number(mines)).join(', ') };
      case 'plinko': {
        const r = plinko(input, Number(rows), risk, EDGE);
        return { ...base, label: 'Bucket and payout', value: `Bucket ${r.bucket} · ${r.multiplier}×`, extra: r.path.join(' ') };
      }
      case 'market': case 'yarn': case 'catwalk': case 'haul': case 'ways': case 'temple': case 'triple': case 'storm': case 'ember': case 'abyss': {
        const r: { total: number; spins: { total: number }[] } = { market, yarn, catwalk, haul, ways, temple, triple, storm, ember, abyss }[game](input, buy);
        return { ...base, label: 'Win, as a multiple of the bet', value: `${(r.total / 100).toFixed(2)}×`, extra: `${r.spins.length} ${r.spins.length === 1 ? 'spin' : 'spins'}: ${r.spins.map((s) => `${s.total / 100}×`).join(' + ')}` };
      }
      case 'keno': return { ...base, label: 'Numbers drawn', value: kenoDraw(input).join(', ') };
      case 'wheel': {
        if (!(WHEEL_SEGMENTS as readonly number[]).includes(Number(segments))) return null;
        const r = wheel(input, Number(segments), risk, EDGE);
        return { ...base, label: 'Segment and payout', value: `Segment ${r.segment + 1} · ${r.multiplier}×` };
      }
      case 'race': case 'crates': case 'gems': case 'scratch': case 'versus': case 'sicbo': case 'bigsix': {
        const options = quickOptions(game);
        const chosen = options.includes(pick) ? pick : options[0]!;
        const r = quick(input, game, chosen, EDGE);
        return { ...base, label: chosen ? `Payout for ${chosen}` : 'Payout', value: `${r.multiplier}×`, extra: JSON.stringify(r.outcome) };
      }
      case 'poker': {
        const hold = actions ? actions.split(',').map(Number) : [];
        const r = poker(input, hold);
        const show = (cs: { rank: string; suit: keyof typeof SUIT_SYMBOL }[]) => cs.map((c) => `${c.rank}${SUIT_SYMBOL[c.suit]}`).join(' ');
        return { ...base, label: 'Final hand', value: r.hand === null ? 'No pay' : POKER_HANDS[r.hand]!.name, extra: `Dealt ${show(poker(input).cards)} · Final ${show(r.cards)}` };
      }
      case 'hilo': case 'towers': case 'street': case 'balloon': case 'cups': case 'rps': case 'alley': {
        try {
          const r = ladder(input, game, level, actions ? actions.split(',') : [], EDGE);
          const hidden = ladderReveal(input, game, level);
          const cards = r.view.cards as { rank: string; suit: keyof typeof SUIT_SYMBOL }[] | undefined;
          return { ...base, label: r.status === 'lost' ? 'Lost after' : 'Correct steps', value: r.status === 'lost' ? `${r.steps} steps` : `${r.steps} · ${r.multiplier}×`,
            extra: cards ? `Cards ${cards.map((c) => `${c.rank}${SUIT_SYMBOL[c.suit]}`).join(' ')}`
              : game === 'cups' ? `Fish under cups: ${(hidden.layout as number[][]).map((row) => row.map((t) => t + 1).join('+')).join(', ')}`
              : game === 'balloon' ? `Bursts on pump ${hidden.burst}`
              : game === 'rps' ? `Raika threw ${(r.view.throws as string[]).join(', ') || 'nothing yet'}`
              : game === 'alley' ? `Dice ${(r.view.rolls as number[][]).map((d) => d.join('+')).join(', ') || 'not rolled yet'}`
              : game === 'towers' ? `Bomb tiles, bottom row first: ${(hidden.layout as number[][]).map((row) => row.map((t) => t + 1).join('+')).join(', ')}` : hidden.car ? `The car comes in lane ${hidden.car}` : 'Every lane is clear' };
        } catch (err) {
          return { ...base, label: 'Moves', value: 'invalid', extra: (err as Error).message };
        }
      }
      case 'baccarat': {
        const r = baccarat(input, 'player');
        const show = (cs: { rank: string; suit: keyof typeof SUIT_SYMBOL }[]) => cs.map((c) => `${c.rank}${SUIT_SYMBOL[c.suit]}`).join(' ');
        return { ...base, label: 'Winner', value: r.winner, extra: `Player ${show(r.player)} (${r.playerTotal}) · Banker ${show(r.banker)} (${r.bankerTotal})` };
      }
      case 'blackjack': {
        try {
          const r = blackjack(input, (actions ? actions.split(',') : []) as BlackjackAction[], params.get('rules') === '1' ? 1 : 2);
          const show = (cs: { rank: string; suit: keyof typeof SUIT_SYMBOL }[]) => cs.map((c) => `${c.rank}${SUIT_SYMBOL[c.suit]}`).join(' ');
          return { ...base, label: r.status === 'active' ? 'Hand still open' : 'Result', value: r.result ?? 'in play', extra: `You ${r.hands.map((h) => `${show(h.cards)} (${h.total})`).join(' and ')} · Dealer ${show(r.dealer)} (${r.dealerTotal})` };
        } catch (err) {
          return { ...base, label: 'Actions', value: 'invalid', extra: (err as Error).message };
        }
      }
    }
  }, [ready, serverSeed, clientSeed, nonce, game, mines, rows, risk, actions, salt, commitment, level, segments, buy, pick]);

  const hashMatches = result?.hash && expectedHash ? result.hash === expectedHash.toLowerCase() : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Game">
          {GAMES.map((g) => (
            <button
              key={g}
              role="tab"
              aria-selected={game === g}
              onClick={() => setGame(g)}
              className={cn('h-8 rounded-input px-3 text-[13px] capitalize transition-colors', game === g ? 'bg-accent text-accent-ink' : 'bg-overlay text-ink-2 hover:text-ink')}
            >
              {NAMES.find((x) => x.slug === g)?.name ?? g}
            </button>
          ))}
        </div>
        <form className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
          <Input label={game === 'crash' ? 'Round seed (revealed after the crash)' : 'Server seed (revealed)'} value={serverSeed} onChange={(e) => setServerSeed(e.target.value.trim())}
            placeholder="64 hex characters" spellCheck={false} error={errors.serverSeed} />
          {game === 'crash' ? (
            <>
              <Input label="Salt" value={salt} onChange={(e) => setSalt(e.target.value.trim())} spellCheck={false} />
              <Input label="Chain commitment (optional)" value={commitment} onChange={(e) => setCommitment(e.target.value.trim())} spellCheck={false} error={errors.commitment} />
            </>
          ) : (
            <>
              <Input label="Server seed hash shown before play (optional)" value={expectedHash} onChange={(e) => setExpectedHash(e.target.value.trim())}
                placeholder="Paste the commitment to check it" spellCheck={false} error={errors.expectedHash} />
              <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
                <Input label="Client seed" value={clientSeed} onChange={(e) => setClientSeed(e.target.value)} error={errors.clientSeed} />
                <Input label="Nonce" inputMode="numeric" value={nonce} onChange={(e) => setNonce(e.target.value.trim())} error={errors.nonce} />
              </div>
            </>
          )}
          {game === 'blackjack' && <Input label="Your actions in order (e.g. hit,stand)" value={actions} onChange={(e) => setActions(e.target.value.replace(/\s/g, ''))} error={errors.actions} />}
          {MOVES[game] && <Input label={MOVES[game]} value={actions} onChange={(e) => setActions(e.target.value.replace(/\s/g, ''))} />}
          {LADDERS.includes(game) && game !== 'hilo' && game !== 'rps' && (
            <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Difficulty
              <select value={level} onChange={(e) => setLevel(e.target.value as LadderLevel)} className={SELECT}>{LADDER_LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
            </label>
          )}
          {isQuick(game) && quickOptions(game).length > 1 && (
            <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Your pick
              <select value={quickOptions(game).includes(pick) ? pick : quickOptions(game)[0]} onChange={(e) => setPick(e.target.value)} className={SELECT}>{quickOptions(game).map((o) => <option key={o} value={o}>{/^\d$/.test(o) ? `Option ${Number(o) + 1}` : o}</option>)}</select>
            </label>
          )}
          {BUYABLE.includes(game) && <label className="flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" checked={buy} onChange={(e) => setBuy(e.target.checked)} className="size-5 accent-accent" />Free spins were bought</label>}
          {game === 'wheel' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Segments
                <select value={segments} onChange={(e) => setSegments(e.target.value)} className={SELECT}>{WHEEL_SEGMENTS.map((r) => <option key={r}>{r}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Risk
                <select value={risk} onChange={(e) => setRisk(e.target.value as PlinkoRisk)} className={SELECT}>{['low', 'medium', 'high'].map((r) => <option key={r}>{r}</option>)}</select>
              </label>
            </div>
          )}
          {game === 'mines' && <Input label="Mines on board" inputMode="numeric" value={mines} onChange={(e) => setMines(e.target.value.trim())} error={errors.mines} />}
          {game === 'plinko' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Rows
                <select value={rows} onChange={(e) => setRows(e.target.value)} className="h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink">
                  {[8, 9, 10, 11, 12, 13, 14, 15, 16].map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Risk
                <select value={risk} onChange={(e) => setRisk(e.target.value as PlinkoRisk)} className="h-10 rounded-input border border-subtle bg-overlay px-3 text-sm capitalize text-ink">
                  {['low', 'medium', 'high'].map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
            </div>
          )}
          <Button type="button" variant="secondary" onClick={() => { setServerSeed(randomHex(32)); setClientSeed(randomHex(8)); setNonce('0'); setExpectedHash(''); }}>
            Fill with a random example
          </Button>
        </form>
      </Card>

      <Card className="p-5" aria-live="polite">
        <h2 className="text-xs font-medium uppercase tracking-wide text-ink-3">Outcome</h2>
        {!result ? (
          <p className="mt-6 text-sm text-ink-2">Enter a revealed server seed, your client seed and the nonce to recompute the outcome.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-5">
            <div>
              <div className="text-xs text-ink-2">{result.label}</div>
              <div className="mt-1 font-mono text-3xl tabular capitalize">{result.value}</div>
              {'extra' in result && result.extra && <div className="mt-1 font-mono text-xs text-ink-3">{result.extra}</div>}
            </div>
            {result.hash && <div>
              <div className="flex items-center gap-2 text-xs text-ink-2">
                SHA-256 of server seed
                {hashMatches === true && <Badge tone="positive">Matches commitment</Badge>}
                {hashMatches === false && <Badge tone="negative">Does not match</Badge>}
              </div>
              <div className="mt-1 break-all font-mono text-xs text-ink">{result.hash}</div>
            </div>}
            {'chainOk' in result && result.chainOk !== null && (
              <Badge tone={result.chainOk ? 'positive' : 'negative'}>{result.chainOk ? 'Seed is in the committed chain' : 'Seed is not in the committed chain'}</Badge>
            )}
            {result.floats.length > 0 && <div>
              <div className="text-xs text-ink-2">First floats from HMAC-SHA256(serverSeed, clientSeed:nonce:0)</div>
              <div className="mt-1 grid grid-cols-2 gap-1 font-mono text-xs text-ink">
                {result.floats.map((f, i) => <span key={i}>{f.toFixed(10)}</span>)}
              </div>
            </div>}
          </div>
        )}
      </Card>
    </div>
  );
}
