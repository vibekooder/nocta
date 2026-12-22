import { z } from 'zod';

export const CHAT_MAX_LENGTH = 200;

/** Raika's automated house cats. Players cannot take these names. */
export const HOUSE_CATS = ['Whiskers', 'Biscuit', 'Mittens', 'Pixel', 'Tofu', 'Noodle', 'Pepper', 'Ziggy', 'Miso', 'Pickle', 'Waffle', 'Socks'] as const;

/** Control, zero-width and text-direction characters, which can hide or reorder what a message says. */
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const LINK = /https?:|www\.|\bt\.me\b|\b[a-z0-9-]+\.(com|net|org|io|gg|me|ee|wtf|vip|xyz|app|bet|casino|link|site|online|ru|cc|co)\b/i;

export const ChatSendSchema = z.object({
  body: z.string()
    .transform((s) => s.replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1, 'Write a message').max(CHAT_MAX_LENGTH, `Use at most ${CHAT_MAX_LENGTH} characters`)
      .refine((s) => !LINK.test(s), 'Links are not allowed in chat')),
});

export const ChatMuteSchema = z.object({
  /** 0 lifts the mute. */
  minutes: z.number().int().min(0).max(60 * 24 * 365),
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500),
});

/** One row of the live bets feed. `bot` rows are automated demo rounds with no player, balance or ledger behind them; the UI must mark each one. */
export interface FeedRow {
  id: string; bot: boolean; game: string; gameName: string; player: string; currency: string; decimals: number;
  stake: string; payout: string; multiplier: number; settledAt: string;
}
export interface ChatMessage { id: number; kind: 'player' | 'bot'; name: string; staff: boolean; body: string; at: string }
/** Totals over every settled round on the site. Bot rounds are never stored, so they cannot be in here. */
export interface LiveTotals { rounds: number; wageredUsd: number; paidUsd: number; topMultiplier: number; crashRounds: number }
export interface LiveSnapshot { bets: FeedRow[]; chat: ChatMessage[]; totals: LiveTotals; online: number }
