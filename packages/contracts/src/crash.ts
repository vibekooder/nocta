/** The shared Crash room as everyone may see it. The crash point and seed are null until the round has crashed. */
export interface CrashRoundView {
  id: string; index: number; status: 'betting' | 'running' | 'crashed'; bettingEndsAt: string; startedAt: string | null; crashedAt: string | null;
  multiplier: number; crashPoint: number | null; seed: string | null;
}
/** `id` is the bet's round id, so a player's page can find its own row. Names are masked. */
export interface CrashBetView { id: string; player: string; displayCode: string; decimals: number; stake: string; payout: string; status: 'active' | 'settled'; cashedOutAt: number | null }
export interface CrashHistoryRow { id: string; index: number; crashPoint: number; seed: string }
/** Sent over the live stream whenever the room changes. */
export interface CrashEvent { serverTime: number; round: CrashRoundView; bets: CrashBetView[] }
export interface CrashRoomState { serverTime: number; round: CrashRoundView | null; bets: CrashBetView[]; history: CrashHistoryRow[]; chain: { commitment: string; salt: string } | null }
