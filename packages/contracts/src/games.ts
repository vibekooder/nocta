import { z } from 'zod';
import { amount, currency } from './wallet.js';

const stake = { currency, amount };

export const DiceBetSchema = z.object({
  ...stake,
  target: z.number().min(2, 'Target must be 2.00 to 98.00').max(98, 'Target must be 2.00 to 98.00')
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use at most 2 decimals'),
  direction: z.enum(['over', 'under']),
});
export const LimboBetSchema = z.object({ ...stake, target: z.number().min(1.01, 'Target must be at least 1.01').max(1_000_000, 'Target must be at most 1,000,000') });
export const CoinflipBetSchema = z.object({ ...stake, side: z.enum(['heads', 'tails']) });
export const PlinkoBetSchema = z.object({ ...stake, rows: z.number().int().min(8).max(16), risk: z.enum(['low', 'medium', 'high']) });
export const BaccaratBetSchema = z.object({ ...stake, side: z.enum(['player', 'banker', 'tie']) });

export const RouletteBetItem = z.object({
  type: z.enum(['straight', 'red', 'black', 'odd', 'even', 'low', 'high', 'dozen', 'column']),
  value: z.number().int().min(0).max(36).optional(),
  amount,
}).superRefine((b, ctx) => {
  if (b.type === 'straight' && b.value === undefined) ctx.addIssue({ code: 'custom', message: 'Pick a number', path: ['value'] });
  if ((b.type === 'dozen' || b.type === 'column') && !(b.value && b.value >= 1 && b.value <= 3)) ctx.addIssue({ code: 'custom', message: 'Pick 1, 2 or 3', path: ['value'] });
});
export const RouletteBetSchema = z.object({ currency, bets: z.array(RouletteBetItem).min(1, 'Place at least one chip').max(20, 'At most 20 bets per spin') });

export const MinesStartSchema = z.object({ ...stake, mines: z.number().int().min(1).max(24) });
export const MinesRevealSchema = z.object({ tile: z.number().int().min(0).max(24) });
export const BlackjackStartSchema = z.object(stake);
// `step` is the number of actions already taken, so a double click cannot act twice.
export const BlackjackActionSchema = z.object({ action: z.enum(['hit', 'stand', 'double', 'split', 'insure', 'decline']), step: z.number().int().min(0).max(60).optional() });
export const CrashBetSchema = z.object({ ...stake, autoCashout: z.number().min(1.01).max(1_000_000).optional() });

const buyable = z.object({ ...stake, buy: z.boolean().default(false) });
export const MarketBetSchema = buyable;
export const YarnBetSchema = buyable;
export const CatwalkBetSchema = z.object(stake);
export const KenoBetSchema = z.object({
  ...stake,
  picks: z.array(z.number().int().min(1).max(40)).min(1, 'Pick at least one number').max(10, 'Pick at most 10 numbers')
    .refine((p) => new Set(p).size === p.length, 'Pick different numbers'),
  risk: z.enum(['low', 'medium', 'high']),
});
export const WheelBetSchema = z.object({ ...stake, segments: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(50)]), risk: z.enum(['low', 'medium', 'high']) });

// Climb-and-cash-out games. `step` is the number of actions already taken, so a double click cannot act twice.
export const LadderGameSchema = z.enum(['hilo', 'towers', 'street', 'balloon', 'cups', 'rps', 'alley']);
export const LadderStartSchema = z.object({ ...stake, level: z.enum(['easy', 'medium', 'hard', 'expert']).default('medium') });
export const LadderStepSchema = z.object({ action: z.string().regex(/^(higher|lower|same|skip|go|rock|paper|scissors|[0-3])$/, 'Unknown move'), step: z.number().int().min(0).max(60) });

// One-tap games. `pick` is checked against the game's own options, and is empty where there is nothing to choose.
export const QuickGameSchema = z.enum(['race', 'crates', 'gems', 'scratch', 'versus', 'sicbo', 'bigsix']);
export const QuickBetSchema = z.object({ ...stake, pick: z.string().regex(/^[a-z0-9]{0,10}$/, 'Unknown option').default('') });
export const SlotGameSchema = z.enum(['triple', 'haul', 'ways', 'temple', 'storm', 'ember', 'abyss']);
export const SlotBetSchema = buyable;
export const PokerStartSchema = z.object(stake);
export const PokerDrawSchema = z.object({ hold: z.array(z.number().int().min(0).max(4)).max(5).refine((h) => new Set(h).size === h.length, 'Hold each card once') });

export const ClientSeedSchema = z.object({
  clientSeed: z.string().trim().min(1, 'Enter a client seed').max(64, 'At most 64 characters').regex(/^[\x20-\x7e]+$/, 'Use plain letters, digits and symbols'),
});

// ---------------- responsible gambling
export const RgLimitSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['deposit', 'loss', 'wager']), period: z.enum(['day', 'week', 'month']), currency, amount: amount.nullable() }),
  z.object({ kind: z.literal('session_minutes'), period: z.literal('session'), minutes: z.number().int().min(10).max(24 * 60).nullable() }),
]);
export type RgLimitInput = z.infer<typeof RgLimitSchema>;
export const RgBreakSchema = z.object({
  kind: z.enum(['cooling_off', 'self_exclusion']),
  duration: z.enum(['24h', '7d', '30d', '6m', '1y', '5y', 'permanent']),
  password: z.string().min(1, 'Enter your password to confirm').max(128),
}).superRefine((b, ctx) => {
  const ok = b.kind === 'cooling_off' ? ['24h', '7d', '30d'].includes(b.duration) : ['6m', '1y', '5y', 'permanent'].includes(b.duration);
  if (!ok) ctx.addIssue({ code: 'custom', message: 'Choose a duration for this kind of break', path: ['duration'] });
});
export const RealityCheckSchema = z.object({ minutes: z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(120)]).nullable() });

// ---------------- rewards, bonuses, affiliates
export const RewardClaimSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['rakeback', 'cashback']), currency }),
  z.object({ kind: z.literal('level_up'), level: z.number().int().min(1).max(20) }),
]);
export type RewardClaimInput = z.infer<typeof RewardClaimSchema>;
export const PromoCodeSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Enter a promotion code') });
export const AffiliateJoinSchema = z.object({
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9]{4,20}$/, '4 to 20 lowercase letters or digits').optional(),
});
export const AffiliateClaimSchema = z.object({ currency });
