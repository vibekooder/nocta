'use client';

import { crashMultiplierAt, crashTimeFor } from '@nocta/fair';
import { Button, Card, Input, cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { walletChanged, type Round } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, StakeInputs, useBet } from './kit';
import { celebrateWin } from '../win-burst';

interface CrashState {
  serverTime: number;
  round: { id: string; index: number; status: 'betting' | 'running' | 'crashed'; bettingEndsAt: string; startedAt: string | null; multiplier: number; crashPoint: number | null; seed: string | null } | null;
  bets: { player: string; displayCode: string; decimals: number; stake: string; status: string; cashedOutAt: number | null; mine: boolean }[];
  myBet: Round | null;
  history: { id: string; index: number; crashPoint: number; seed: string }[];
  chain: { commitment: string; salt: string } | null;
}

/** The climbing curve, drawn from the same growth function the server uses, with the rocket at its tip. */
function CrashCurve({ multiplier, status }: { multiplier: number; status?: 'betting' | 'running' | 'crashed' }) {
  const t = crashTimeFor(multiplier);
  const spanT = Math.max(8000, t * 1.18);
  const spanM = Math.max(1, (multiplier - 1) * 1.45);
  const x = (ms: number) => (ms / spanT) * 100;
  const y = (m: number) => 100 - ((m - 1) / spanM) * 100;
  const pts = Array.from({ length: 49 }, (_, i) => { const ms = (t * i) / 48; return `${x(ms).toFixed(2)} ${y(i === 48 ? multiplier : Math.max(1, multiplier ** (i / 48))).toFixed(2)}`; });
  const color = status === 'crashed' ? 'var(--color-negative)' : 'var(--color-accent)';
  const flying = status === 'running' || status === 'crashed';
  return (
    <div className="absolute inset-x-0 bottom-0 top-14 -z-10" aria-hidden>
      <div className="absolute inset-0 bg-[linear-gradient(rgb(255_255_255/0.05)_1px,transparent_1px)] bg-[length:100%_25%]" />
      {flying && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <defs><linearGradient id="crash-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.55" /><stop offset="1" stopColor={color} stopOpacity="0.04" /></linearGradient></defs>
          <path d={`M${pts.join(' L')} L${x(t).toFixed(2)} 100 L0 100Z`} fill="url(#crash-fill)" />
          <path d={`M${pts.join(' L')}`} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <div className="absolute size-28 md:size-36" style={{ left: `${flying ? x(t) : 2}%`, top: `${flying ? y(multiplier) : 100}%`, transform: 'translate(-24%, -78%)' }}>
        <Art name={status === 'crashed' ? 'bomb' : 'rocket'} eager className={cn('size-full', status === 'crashed' && 'animate-win')} />
      </div>
    </div>
  );
}

export function CrashGame() {
  const bet = useBet('crash');
  const [st, setSt] = useState<CrashState | null>(null);
  const [auto, setAuto] = useState('');
  const [now, setNow] = useState(0);
  const offset = useRef(0);
  const [acting, setActing] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api<CrashState>(bet.me ? '/v1/games/crash/me' : '/v1/games/crash/state').then((s) => {
      if (!alive) return;
      offset.current = s.serverTime - Date.now();
      setSt((prev) => {
        if (prev?.round?.status !== 'crashed' && s.round?.status === 'crashed') { walletChanged(); bet.refreshHistory(); }
        return s;
      });
    }).catch(() => undefined);
    void load();
    const t = setInterval(load, 500);
    let raf = 0;
    const frame = () => { setNow(Date.now() + offset.current); raf = requestAnimationFrame(frame); };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; clearInterval(t); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bet.me]);

  const r = st?.round;
  const live = r?.status === 'running' && r.startedAt ? crashMultiplierAt(now - Date.parse(r.startedAt)) : r?.status === 'crashed' ? r.crashPoint! : 1;
  const countdown = r?.status === 'betting' ? Math.max(0, (Date.parse(r.bettingEndsAt) - now) / 1000) : 0;
  const mine = st?.myBet;
  // Covers a tap on Cash out and the automatic one; a round that was already settled on arrival stays quiet.
  const riding = useRef<string | null>(null);
  useEffect(() => {
    if (!mine) return;
    if (mine.status === 'active') riding.current = mine.id;
    else if (riding.current === mine.id) { riding.current = null; if (BigInt(mine.payout) > BigInt(mine.stake)) celebrateWin(mine.id); }
  }, [mine]);
  const autoNum = Number(auto);
  const autoValid = auto === '' || (/^\d+(\.\d{1,2})?$/.test(auto) && autoNum >= 1.01);

  const place = () => bet.run((key) => api<Round>('/v1/games/crash/bet', { body: { currency: bet.currency, amount: bet.amount, ...(auto ? { autoCashout: autoNum } : {}) }, idempotencyKey: key }));
  const cashout = async () => {
    setActing(true);
    bet.setError(null);
    try { await api('/v1/games/crash/cashout', { method: 'POST' }); walletChanged(); bet.refreshHistory(); } catch (e) { bet.setError(e instanceof ApiError ? e : null); } finally { setActing(false); }
  };

  const decimals = bet.limit?.decimals ?? 6;
  const myStake = mine ? BigInt(mine.stake) : 0n;
  let action;
  if (!bet.me) action = null;
  else if (r?.status === 'running' && mine?.status === 'active') {
    action = <Button size="lg" className="h-14 w-full text-base" loading={acting} onClick={cashout}>Cash out {fmt((myStake * BigInt(Math.round(live * 100))) / 100n, decimals)}</Button>;
  } else if (r?.status === 'betting' && !mine) {
    action = <Button size="lg" className="h-14 w-full text-base" loading={bet.busy} disabled={!!bet.stakeError || !autoValid} onClick={place}>Bet · {countdown.toFixed(1)}s left</Button>;
  } else {
    action = <Button size="lg" className="h-14 w-full text-base" disabled>{mine && r?.status === 'betting' ? 'Bet placed' : mine?.status === 'settled' && BigInt(mine.payout) > 0n ? `Cashed out at ${mine.multiplier?.toFixed(2)}×` : 'Wait for the next round'}</Button>;
  }

  return (
    <GamePage bet={bet} title="Crash" blurb="One shared round for everyone. The multiplier climbs until it crashes; cash out before it does. Crash points come from a hash chain committed before the first round."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy || !!mine && r?.status !== 'crashed'} />
          <Input label="Auto cash-out (optional)" inputMode="decimal" placeholder="e.g. 2.00" value={auto} onChange={(e) => setAuto(e.target.value.trim())}
            error={autoValid ? undefined : 'At least 1.01, up to 2 decimals'} className="font-mono" />
          <BetError error={bet.error} />
          <div className="max-lg:order-first">{action}</div>
        </div>
      }
      note={
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-sm font-medium">This round</h2>
            {!st?.bets.length ? <p className="mt-3 text-sm text-ink-2">No bets yet.</p> : (
              <ul className="mt-3 flex flex-col gap-1.5 text-sm">
                {st.bets.map((b, i) => (
                  <li key={i} className={cn('flex justify-between', b.mine && 'text-accent')}>
                    <span>{b.player}</span>
                    <span className="font-mono">{fmt(b.stake, b.decimals)} {b.displayCode} · {b.cashedOutAt ? <span className="text-positive">{b.cashedOutAt.toFixed(2)}×</span> : b.status === 'settled' ? <span className="text-negative">lost</span> : '…'}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="p-5">
            <h2 className="text-sm font-medium">Fairness</h2>
            {st?.chain && (
              <dl className="mt-3 flex flex-col gap-2 text-xs">
                <div><dt className="text-ink-3">Chain commitment (published before round 0)</dt><dd className="break-all font-mono">{st.chain.commitment}</dd></div>
                <div><dt className="text-ink-3">Salt</dt><dd className="break-all font-mono">{st.chain.salt}</dd></div>
              </dl>
            )}
            <p className="mt-3 text-xs text-ink-2">Each crashed round reveals its seed. Hashing it forward reaches the commitment, and HMAC-SHA256(seed, salt) gives the crash point. Click a past round to verify it.</p>
          </Card>
        </div>
      }>
      <div className="absolute inset-x-0 top-0 z-10 flex gap-1.5 overflow-x-auto p-4 [scrollbar-width:none]" aria-label="Past rounds">
        {st?.history.map((h) => (
          <Link key={h.id} href={`/fairness?game=crash&roundSeed=${h.seed}&salt=${st.chain?.salt ?? ''}&commitment=${st.chain?.commitment ?? ''}#verify`}
            className={cn('shrink-0 rounded-[9px] px-2.5 py-1.5 text-xs font-bold tabular', h.crashPoint >= 2 ? 'bg-positive text-[#00281a]' : 'bg-black/40 text-ink-2')}
            title={`Round ${h.index}: verify`}>
            {h.crashPoint.toFixed(2)}×
          </Link>
        ))}
      </div>
      <CrashCurve multiplier={live} status={r?.status} />
      <div className="pointer-events-none relative text-center" aria-live={r?.status === 'running' ? 'off' : 'polite'}>
        <div className={cn('font-display text-[clamp(52px,9vw,120px)] font-black leading-none tracking-[-0.06em] tabular [text-shadow:0_4px_30px_rgb(9_11_32/0.8)]', r?.status === 'crashed' ? 'text-negative' : 'text-ink')}>
          {r?.status === 'betting' ? `${countdown.toFixed(1)}s` : `${live.toFixed(2)}×`}
        </div>
        <div className="mt-5">
          <Outcome tone={r?.status === 'crashed' ? 'lose' : 'idle'}>
            {!r ? 'Waiting for the room to open' : r.status === 'betting' ? 'Place your bets' : r.status === 'running' ? `Round ${r.index}` : `Crashed at ${r.crashPoint!.toFixed(2)}×`}
          </Outcome>
        </div>
      </div>
    </GamePage>
  );
}
