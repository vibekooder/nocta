import { z } from 'zod';

/** Races, challenges and the raffle, as the API returns them. Amounts are US dollar equivalents. */
export interface RaceLeader { place: number; player: string; wageredUsd: number; prizeUsd: number }
export interface RaceView { id: string; kind: 'daily' | 'weekly'; startsAt: string; endsAt: string; prizesUsd: number[]; leaders: RaceLeader[] }
export interface ChallengeView {
  id: string; game: string; gameName: string; minMultiplier: number; minStakeUsd: number; prizeUsd: number; endsAt: string;
  status: 'open' | 'won' | 'expired'; winner: string | null; wonAt: string | null; roundId: string | null; multiplier: number | null;
}
export interface RaffleView { id: string; endsAt: string; prizesUsd: number[]; ticketUsd: number; totalTickets: number; serverSeedHash: string }
export interface RaffleDraw {
  id: string; endsAt: string; totalTickets: number; serverSeedHash: string; serverSeed: string; prizeCount: number;
  winners: { place: number; ticket: number; player: string; prizeUsd: number }[];
}
export interface CompeteView { races: RaceView[]; lastRaces: RaceView[]; challenges: ChallengeView[]; raffle: RaffleView | null; lastRaffle: RaffleDraw | null }
export interface CompeteMe {
  onBreak: boolean;
  races: { id: string; kind: 'daily' | 'weekly'; place: number | null; wageredUsd: number; toNextUsd: number | null }[];
  raffle: { tickets: number; toNextTicketUsd: number } | null;
  prizes: { id: string; kind: 'race' | 'challenge' | 'raffle'; note: string; amount: string; decimals: number; displayCode: string; createdAt: string }[];
}

const usd = z.number().positive('More than 0').max(100_000).multipleOf(0.01);
export const CompetitionConfigSchema = z.object({
  enabled: z.boolean(),
  prizesUsd: z.array(usd).min(1, 'At least one prize').max(50, 'At most 50 prizes'),
  ticketUsd: usd.nullable(),
});
export const ChallengeTemplateSchema = z.object({
  gameCode: z.string().regex(/^[a-z0-9]{2,20}$/, 'Choose a game'),
  minMultiplier: z.number().min(20, 'At least 20×').max(100_000),
  minStakeUsd: usd,
  prizeUsd: usd,
});
export const ChallengeTemplateUpdateSchema = z.object({ active: z.boolean() });
