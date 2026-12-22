import type { ChatMessage } from '@nocta/contracts';
import { ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../admin/audit.service.js';
import type { AuthUser } from '../auth/request-context.js';
import { DbService } from '../db/db.service.js';
import { RedisService } from '../redis/redis.service.js';
import { RgService } from '../rg/rg.service.js';

export const BOT_NAME = 'Raika Bot';
const HISTORY = 50;
const PER_MINUTE = 12;
const GAP_MS = 1500;
const KEEP_DAYS = 30;

interface Row { id: string; kind: 'player' | 'bot'; username: string | null; staff: boolean; body: string; created_at: Date }
const SELECT = `SELECT m.id::text, m.kind, u.username, m.body, m.created_at,
                       EXISTS (SELECT 1 FROM user_role r WHERE r.user_id = m.user_id) AS staff
                  FROM chat_message m LEFT JOIN app_user u ON u.id = m.user_id`;
const view = (r: Row): ChatMessage => ({
  id: Number(r.id), kind: r.kind, name: r.kind === 'bot' ? BOT_NAME : r.username ?? 'Hidden', staff: r.staff, body: r.body, at: r.created_at.toISOString(),
});

/** Storage and rules for the public chat. LiveService delivers what this returns. */
@Injectable()
export class ChatService {
  constructor(private readonly db: DbService, private readonly redis: RedisService, private readonly rg: RgService, private readonly audit: AuditService) {}

  async history(): Promise<ChatMessage[]> {
    const rows = await this.db.query<Row>(`${SELECT} WHERE m.deleted_at IS NULL ORDER BY m.id DESC LIMIT ${HISTORY}`);
    return rows.reverse().map(view);
  }

  async send(user: AuthUser, body: string): Promise<ChatMessage> {
    if (user.status !== 'active') throw new ForbiddenException('Chat is not available on this account.');
    if (!user.emailVerified) throw new ForbiddenException('Verify your email before chatting.');
    if (!user.username) throw new ForbiddenException({ message: 'Choose a username in settings before chatting.', code: 'username_required' });
    if (await this.rg.exclusion(user.id)) throw new ForbiddenException('Chat is paused while you are taking a break.');
    const mute = await this.db.one<{ until: Date }>('SELECT until FROM chat_mute WHERE user_id = $1 AND until > now()', [user.id]);
    if (mute) throw new ForbiddenException(`You are muted in chat until ${mute.until.toUTCString()}.`);
    await this.throttle(user.id, body);
    return this.insert(user.id, 'player', body);
  }

  say(body: string) { return this.insert(null, 'bot', body); }

  private async insert(userId: string | null, kind: 'player' | 'bot', body: string) {
    const { id } = (await this.db.one<{ id: string }>('INSERT INTO chat_message (user_id, kind, body) VALUES ($1, $2, $3) RETURNING id::text', [userId, kind, body]))!;
    return view((await this.db.one<Row>(`${SELECT} WHERE m.id = $1`, [id]))!);
  }

  private async throttle(userId: string, body: string) {
    const slow = (message: string) => new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
    const r = this.redis.client;
    if (!(await r.set(`chat:gap:${userId}`, '1', 'PX', GAP_MS, 'NX'))) throw slow('Slow down a little.');
    if ((await r.set(`chat:last:${userId}`, body.toLowerCase(), 'EX', 30, 'GET')) === body.toLowerCase()) throw slow('You just said that.');
    const key = `chat:min:${userId}:${Math.floor(Date.now() / 60_000)}`;
    const used = await r.multi().incr(key).expire(key, 61).exec();
    if (Number(used?.[0]?.[1] ?? 0) > PER_MINUTE) throw slow('Too many messages. Wait a minute.');
  }

  /** Old messages are removed for good, including ones staff hid. */
  async prune() { await this.db.query('DELETE FROM chat_message WHERE created_at < now() - make_interval(days => $1)', [KEEP_DAYS]); }

  // ------------------------------------------------------------------ staff side
  async moderationList() {
    return this.db.query(
      `SELECT m.id::int, m.kind, m.user_id AS "userId", u.username, m.body, m.created_at AS "createdAt", m.deleted_at AS "deletedAt",
              (SELECT until FROM chat_mute x WHERE x.user_id = m.user_id AND x.until > now()) AS "mutedUntil"
         FROM chat_message m LEFT JOIN app_user u ON u.id = m.user_id ORDER BY m.id DESC LIMIT 200`);
  }

  async remove(actor: { id: string; ip: string | null }, id: number) {
    await this.db.tx(async (c) => {
      const { rows } = await c.query<{ user_id: string | null; body: string }>(
        'UPDATE chat_message SET deleted_at = now(), deleted_by = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING user_id, body', [id, actor.id]);
      if (!rows[0]) throw new NotFoundException('Message not found');
      await this.audit.log({ actorId: actor.id, action: 'chat.delete', targetType: 'chat_message', targetId: String(id), ip: actor.ip, details: { userId: rows[0].user_id } }, c);
    });
  }

  async mute(actor: { id: string; ip: string | null }, userId: string, minutes: number, reason: string) {
    return this.db.tx(async (c) => {
      const user = await c.query('SELECT 1 FROM app_user WHERE id = $1', [userId]);
      if (!user.rowCount) throw new NotFoundException('Player not found');
      if (minutes === 0) await c.query('DELETE FROM chat_mute WHERE user_id = $1', [userId]);
      else {
        await c.query(
          `INSERT INTO chat_mute (user_id, until, reason, muted_by) VALUES ($1, now() + make_interval(mins => $2), $3, $4)
           ON CONFLICT (user_id) DO UPDATE SET until = EXCLUDED.until, reason = EXCLUDED.reason, muted_by = EXCLUDED.muted_by, created_at = now()`,
          [userId, minutes, reason, actor.id]);
      }
      await this.audit.log({ actorId: actor.id, action: minutes ? 'chat.mute' : 'chat.unmute', targetType: 'user', targetId: userId, ip: actor.ip, details: { minutes, reason } }, c);
      return { ok: true };
    });
  }
}
