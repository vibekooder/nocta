import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { DbService } from '../db/db.service.js';
import { sha256 } from './crypto.js';
import { SESSION_COOKIE, SESSION_IDLE_DAYS, type AuthedRequest } from './request-context.js';

interface Row {
  session_id: string; user_id: string; email: string; username: string | null;
  status: string; kyc_tier: number; email_verified_at: Date | null;
}

/** Resolves the session cookie to a user. Rejects expired, idle, revoked or closed accounts. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly db: DbService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token.length < 20) throw new UnauthorizedException('Sign in to continue');
    const row = await this.db.one<Row>(
      `UPDATE session s SET last_used_at = now()
         FROM app_user u
        WHERE s.token_hash = $1 AND u.id = s.user_id
          AND s.revoked_at IS NULL AND s.expires_at > now()
          AND s.last_used_at > now() - make_interval(days => $2)
        RETURNING s.id AS session_id, u.id AS user_id, u.email, u.username, u.status, u.kyc_tier, u.email_verified_at`,
      [sha256(token), SESSION_IDLE_DAYS],
    );
    if (!row) throw new UnauthorizedException('Your session has ended. Sign in again.');
    if (row.status === 'closed' || row.status === 'suspended') throw new ForbiddenException('This account is not active');
    (req as AuthedRequest).user = {
      id: row.user_id, email: row.email, username: row.username, status: row.status,
      kycTier: row.kyc_tier, emailVerified: row.email_verified_at !== null, sessionId: row.session_id,
    };
    return true;
  }
}
