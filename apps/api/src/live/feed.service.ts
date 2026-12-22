import type { FeedRow, LiveTotals } from '@nocta/contracts';
import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service.js';

/** Slots (the games with a raised win ceiling) animate for a while. Their rounds reach the feed late, so a spin that is still animating is not spoiled by its own row. */
const SLOT_DELAY_SECONDS = 6;
/** The totals read the whole game_round table, so they are shared for this long. */
const TOTALS_TTL_MS = 15_000;

export const maskName = (username: string | null) => (username ? `${username.slice(0, 2)}•••` : 'Hidden');

/** Public reads over real, settled rounds. Everything here comes from game_round. */
@Injectable()
export class FeedService {
  private cached?: { at: number; value: Promise<LiveTotals> };

  constructor(private readonly db: DbService) {}

  async latest({ big = false, sinceSeconds, limit = 20 }: { big?: boolean; sinceSeconds?: number; limit?: number } = {}): Promise<FeedRow[]> {
    const rows = await this.db.query<{ id: string; game: string; name: string; username: string | null; currency: string; decimals: number; stake: string; payout: string; settled_at: Date }>(
      `SELECT r.id, r.game_code AS game, g.name, u.username, c.display_code AS currency, c.decimals, r.stake::text, r.payout::text, r.settled_at
         FROM game_round r JOIN game g ON g.code = r.game_code JOIN currency c ON c.code = r.currency_code JOIN app_user u ON u.id = r.user_id
        WHERE r.status = 'settled' AND ($1::boolean IS FALSE OR (r.payout > 0 AND r.payout >= r.stake * 2))
          AND ($2::int IS NULL OR r.settled_at > now() - make_interval(secs => $2))
          AND (g.max_payout_factor = 1 OR r.settled_at < now() - make_interval(secs => $3))
        ORDER BY r.settled_at DESC LIMIT $4`, [big, sinceSeconds ?? null, SLOT_DELAY_SECONDS, limit],
    );
    return rows.map((r) => ({
      id: r.id, bot: false, game: r.game, gameName: r.name, player: maskName(r.username),
      currency: r.currency, decimals: r.decimals, stake: r.stake, payout: r.payout,
      multiplier: Number((BigInt(r.payout) * 10000n) / BigInt(r.stake)) / 10000, settledAt: r.settled_at.toISOString(),
    }));
  }

  totals(): Promise<LiveTotals> {
    if (this.cached && Date.now() - this.cached.at < TOTALS_TTL_MS) return this.cached.value;
    const value = this.readTotals();
    this.cached = { at: Date.now(), value };
    value.catch(() => { this.cached = undefined; });
    return value;
  }

  private async readTotals(): Promise<LiveTotals> {
    const r = (await this.db.one<{ rounds: string; wagered: string; paid: string; top: string; crash: string }>(
      `SELECT count(*)::text AS rounds,
              coalesce(sum(r.stake / power(10::numeric, c.decimals) * c.usd_rate), 0)::text AS wagered,
              coalesce(sum(r.payout / power(10::numeric, c.decimals) * c.usd_rate), 0)::text AS paid,
              coalesce(max(r.multiplier), 0)::text AS top,
              (SELECT count(*) FROM crash_round WHERE status = 'crashed')::text AS crash
         FROM game_round r JOIN currency c ON c.code = r.currency_code WHERE r.status = 'settled'`))!;
    return { rounds: Number(r.rounds), wageredUsd: Number(r.wagered), paidUsd: Number(r.paid), topMultiplier: Number(r.top), crashRounds: Number(r.crash) };
  }
}
