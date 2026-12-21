import { verify } from '@node-rs/argon2';
import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { randomToken, sha256 } from '../auth/crypto.js';
import { DbService } from '../db/db.service.js';
import { ADMIN_MAX_HOURS } from './admin.guard.js';
import { AuditService } from './audit.service.js';

const DUMMY = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$0mH4bH0p4e3q6m3Q2l2Zb0v1m8f2i7X1Yk3Zg4d5e6Q';

/**
 * Staff sign-in. Separate from the player session: its own cookie, a 30-minute idle limit,
 * a 12-hour cap, and two-factor authentication is always required.
 */
@Injectable()
export class AdminAuthService {
  constructor(private readonly db: DbService, private readonly auth: AuthService, private readonly audit: AuditService) {}

  async login(input: { email: string; password: string; code: string }, ip: string | null, userAgent: string | undefined) {
    const u = await this.db.one<{ id: string; status: string; password_hash: string; totp: Buffer | null; roles: number }>(
      `SELECT u.id, u.status, c.password_hash, t.secret_ciphertext AS totp,
              (SELECT count(*)::int FROM user_role r WHERE r.user_id = u.id) AS roles
         FROM app_user u JOIN credential c ON c.user_id = u.id
         LEFT JOIN totp_secret t ON t.user_id = u.id AND t.confirmed_at IS NOT NULL
        WHERE u.email = $1`, [input.email],
    );
    const passwordOk = await verify(u?.password_hash ?? DUMMY, input.password).catch(() => false);
    const fail = async (reason: string, message = 'Email, password or code is incorrect') => {
      await this.audit.log({ actorId: u?.id ?? null, action: 'admin.login_failed', ip, details: { email: input.email, reason } });
      throw new UnauthorizedException(message);
    };
    if (!u || !passwordOk) return fail('credentials');
    if (u.roles === 0) return fail('no_role');
    if (u.status !== 'active') return fail('inactive');
    if (!u.totp) {
      await this.audit.log({ actorId: u.id, action: 'admin.login_failed', ip, details: { email: input.email, reason: 'no_2fa' } });
      throw new ForbiddenException({ message: 'Turn on two-factor authentication in your account security settings before using the admin console.', code: 'admin_2fa_required' });
    }
    if (!(await this.auth.checkSecondFactor(u.id, u.totp, input.code))) return fail('code');

    const token = randomToken();
    const expiresAt = new Date(Date.now() + ADMIN_MAX_HOURS * 3600_000);
    await this.db.query(
      'INSERT INTO admin_session (user_id, token_hash, ip, user_agent, expires_at) VALUES ($1, $2, $3, $4, $5)',
      [u.id, sha256(token), ip, userAgent?.slice(0, 300) ?? null, expiresAt]);
    await this.audit.log({ actorId: u.id, action: 'admin.login', ip });
    return { token, expiresAt };
  }

  async logout(sessionId: string, actorId: string, ip: string | null) {
    await this.db.query('UPDATE admin_session SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [sessionId]);
    await this.audit.log({ actorId, action: 'admin.logout', ip });
  }
}
