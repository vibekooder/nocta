import { Injectable } from '@nestjs/common';
import { DbService, type Queryable } from '../db/db.service.js';

export interface AuditEntry { actorId: string | null; action: string; targetType?: string; targetId?: string; ip?: string | null; details?: Record<string, unknown> }

/**
 * Writes to the hash-chained audit_log. The chain is computed by a database trigger under an
 * advisory lock, so callers only supply the facts. Pass the transaction client when the action
 * itself runs in a transaction, so the audit row commits or rolls back with it.
 */
@Injectable()
export class AuditService {
  constructor(private readonly db: DbService) {}

  async log(e: AuditEntry, c: Queryable = this.db.pool) {
    await this.db.query(
      'INSERT INTO audit_log (actor_user_id, action, target_type, target_id, ip, details) VALUES ($1, $2, $3, $4, $5, $6)',
      [e.actorId, e.action, e.targetType ?? null, e.targetId ?? null, e.ip ?? null, e.details ?? {}], c,
    );
  }

  async list(limit: number, before?: number, action?: string) {
    return this.db.query(
      `SELECT a.id::int, a.action, a.target_type AS "targetType", a.target_id AS "targetId", host(a.ip) AS ip, a.details,
              a.created_at AS "createdAt", u.email AS actor, encode(a.row_hash, 'hex') AS hash
         FROM audit_log a LEFT JOIN app_user u ON u.id = a.actor_user_id
        WHERE ($2::bigint IS NULL OR a.id < $2) AND ($3::text IS NULL OR a.action LIKE $3 || '%')
        ORDER BY a.id DESC LIMIT $1`, [limit, before ?? null, action ?? null],
    );
  }

  /** Recomputes every row hash from its contents and the previous row. Any edit or gap shows up. */
  async verify() {
    const rows = await this.db.query<{ id: string; ok: boolean; linked: boolean }>(
      `SELECT id::text,
              row_hash = digest(
                coalesce(encode(prev_hash, 'hex'), '') || '|' || coalesce(actor_user_id::text, '') || '|' || action || '|' ||
                coalesce(target_type, '') || '|' || coalesce(target_id, '') || '|' || details::text || '|' ||
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), 'sha256') AS ok,
              prev_hash IS NOT DISTINCT FROM lag(row_hash) OVER (ORDER BY id) AS linked
         FROM audit_log ORDER BY id`,
    );
    const bad = rows.find((r) => !r.ok || !r.linked);
    return { ok: !bad, checked: rows.length, firstBrokenId: bad ? Number(bad.id) : null };
  }
}
