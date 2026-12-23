import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MailerService } from '../auth/mailer.service.js';
import { deviceLabel } from '../auth/request-context.js';
import { DbService } from '../db/db.service.js';

@Injectable()
export class MeService {
  constructor(private readonly db: DbService, private readonly mailer: MailerService) {}

  async profile(userId: string) {
    const u = await this.db.one<{
      id: string; email: string; username: string | null; email_verified_at: Date | null; country_code: string;
      date_of_birth: string; status: string; kyc_tier: number; created_at: Date; totp: boolean; recovery_left: string;
    }>(
      `SELECT u.id, u.email, u.username, u.email_verified_at, u.country_code, to_char(u.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              u.status, u.kyc_tier, u.created_at,
              EXISTS (SELECT 1 FROM totp_secret t WHERE t.user_id = u.id AND t.confirmed_at IS NOT NULL) AS totp,
              (SELECT count(*) FROM recovery_code r WHERE r.user_id = u.id AND r.used_at IS NULL) AS recovery_left
         FROM app_user u WHERE u.id = $1`, [userId],
    );
    if (!u) throw new NotFoundException();
    return {
      id: u.id, email: u.email, username: u.username, emailVerified: u.email_verified_at !== null,
      countryCode: u.country_code, dateOfBirth: u.date_of_birth, status: u.status, kycTier: u.kyc_tier,
      createdAt: u.created_at, twoFactorEnabled: u.totp, recoveryCodesLeft: Number(u.recovery_left),
    };
  }

  async updateUsername(userId: string, username: string) {
    try {
      await this.db.query('UPDATE app_user SET username = $2, updated_at = now() WHERE id = $1', [userId, username]);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new ConflictException({ message: 'That username is taken.', field: 'username' });
      throw err;
    }
  }

  async sessions(userId: string, currentSessionId: string) {
    const rows = await this.db.query<{ id: string; ip: string | null; user_agent: string | null; created_at: Date; last_used_at: Date }>(
      `SELECT id, host(ip) AS ip, user_agent, created_at, last_used_at FROM session
        WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC`, [userId],
    );
    return rows.map((r) => ({
      id: r.id, device: deviceLabel(r.user_agent ?? undefined), ip: r.ip, createdAt: r.created_at, lastUsedAt: r.last_used_at,
      current: r.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string) {
    const rows = await this.db.query('UPDATE session SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id', [sessionId, userId]);
    if (rows.length === 0) throw new NotFoundException('Session not found');
    await this.db.query(`INSERT INTO security_event (user_id, kind, metadata) VALUES ($1, 'session_revoked', $2)`, [userId, { sessionId }]);
  }

  async revokeOthers(userId: string, currentSessionId: string) {
    const rows = await this.db.query('UPDATE session SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL RETURNING id', [userId, currentSessionId]);
    await this.db.query(`INSERT INTO security_event (user_id, kind, metadata) VALUES ($1, 'sessions_revoked', $2)`, [userId, { count: rows.length }]);
    return rows.length;
  }

  async devices(userId: string) {
    return this.db.query<{ id: string; label: string; firstSeenAt: Date; lastSeenAt: Date; lastIp: string | null }>(
      `SELECT id, label, first_seen_at AS "firstSeenAt", last_seen_at AS "lastSeenAt", host(last_ip) AS "lastIp"
         FROM device WHERE user_id = $1 ORDER BY last_seen_at DESC`, [userId],
    );
  }

  async securityEvents(userId: string) {
    return this.db.query<{ id: string; kind: string; ip: string | null; createdAt: Date; metadata: unknown }>(
      `SELECT id::text, kind, host(ip) AS ip, created_at AS "createdAt", metadata
         FROM security_event WHERE user_id = $1 ORDER BY id DESC LIMIT 50`, [userId],
    );
  }

  /** Mock KYC provider: approves tier 1 immediately. Only a reference is stored, never the document number. */
  async submitKyc(userId: string, email: string, input: { legalName: string; documentType: string; documentNumber: string }) {
    const user = await this.db.one<{ kyc_tier: number; email_verified_at: Date | null }>('SELECT kyc_tier, email_verified_at FROM app_user WHERE id = $1', [userId]);
    if (!user?.email_verified_at) throw new BadRequestException('Verify your email before starting identity verification.');
    if (user.kyc_tier >= 1) throw new ConflictException('Your identity is already verified.');
    const result = await this.db.tx(async (c) => {
      const kyc = (await c.query<{ id: string; status: string; created_at: Date }>(
        `INSERT INTO kyc_case (user_id, target_tier, status, provider, provider_ref, decision_note, decided_at)
         VALUES ($1, 1, 'approved', 'mock', 'mock-' || gen_random_uuid(), $2, now()) RETURNING id, status, created_at`,
        [userId, `Mock provider approved ${input.documentType} for "${input.legalName}" (sandbox, no real check)`],
      )).rows[0]!;
      await c.query('UPDATE app_user SET kyc_tier = 1, updated_at = now() WHERE id = $1', [userId]);
      await c.query(`INSERT INTO security_event (user_id, kind) VALUES ($1, 'kyc_approved')`, [userId]);
      return kyc;
    });
    await this.mailer.send({ userId, to: email, template: 'kyc_approved', subject: 'Identity verified', body: 'Your identity was verified (sandbox mock provider). You are now at verification level 1.' });
    return result;
  }

  async kycCases(userId: string) {
    return this.db.query(
      `SELECT id, target_tier AS "targetTier", status, provider, created_at AS "createdAt", decided_at AS "decidedAt"
         FROM kyc_case WHERE user_id = $1 ORDER BY created_at DESC`, [userId],
    );
  }

  /** Dashboard figures, all from the ledger.  */
  async dashboard(userId: string) {
    const balances = await this.db.query<{ currency: string; display_code: string; decimals: number; available: string; locked: string; bonus: string }>(
      `SELECT c.code AS currency, c.display_code, c.decimals,
              COALESCE(SUM(b.balance) FILTER (WHERE a.kind = 'user_available'), 0)::text AS available,
              COALESCE(SUM(b.balance) FILTER (WHERE a.kind = 'user_locked'), 0)::text AS locked,
              COALESCE(SUM(b.balance) FILTER (WHERE a.kind = 'user_bonus'), 0)::text AS bonus
         FROM ledger_account a
         JOIN account_balance b ON b.account_id = a.id
         JOIN currency c ON c.code = a.currency_code
        WHERE a.owner_user_id = $1
        GROUP BY c.code, c.display_code, c.decimals ORDER BY c.code`, [userId],
    );
    const transactions = await this.db.query(
      `SELECT t.id, t.kind, c.display_code AS "displayCode", c.decimals, SUM(e.amount)::text AS amount, t.created_at AS "createdAt"
         FROM ledger_entry e
         JOIN ledger_account a ON a.id = e.account_id AND a.owner_user_id = $1 AND a.kind = 'user_available'
         JOIN ledger_transaction t ON t.id = e.transaction_id
         JOIN currency c ON c.code = e.currency_code
        GROUP BY t.id, t.kind, c.display_code, c.decimals, t.created_at
        ORDER BY t.created_at DESC LIMIT 8`, [userId],
    );
    return {
      balances: balances.map((b) => ({ currency: b.currency, displayCode: b.display_code, decimals: b.decimals, available: b.available, locked: b.locked, bonus: b.bonus })),
      recentTransactions: transactions,
      vip: null,
      walletAvailableFrom: 'Phase 3',
    };
  }
}
