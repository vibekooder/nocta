import { ForbiddenException, Injectable, SetMetadata, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { sha256 } from '../auth/crypto.js';
import { DbService } from '../db/db.service.js';

export const ADMIN_COOKIE = 'raika_admin';
/** Admin sessions end after 30 idle minutes and at most 12 hours after sign-in. */
export const ADMIN_IDLE_MINUTES = 30;
export const ADMIN_MAX_HOURS = 12;

export interface AdminUser { id: string; email: string; sessionId: string; roles: string[]; permissions: string[] }
export type AdminRequest = Request & { admin: AdminUser };

const PERMS = 'admin_permissions';
/** Every listed permission is required. */
export const RequirePermission = (...perms: string[]) => SetMetadata(PERMS, perms);

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly db: DbService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const token: unknown = req.cookies?.[ADMIN_COOKIE];
    if (typeof token !== 'string' || token.length < 20) throw new UnauthorizedException('Sign in to the admin console');
    const row = await this.db.one<{ session_id: string; user_id: string; email: string; status: string }>(
      `UPDATE admin_session s SET last_used_at = now()
         FROM app_user u
        WHERE s.token_hash = $1 AND u.id = s.user_id AND s.revoked_at IS NULL AND s.expires_at > now()
          AND s.last_used_at > now() - make_interval(mins => $2)
        RETURNING s.id AS session_id, u.id AS user_id, u.email, u.status`,
      [sha256(token), ADMIN_IDLE_MINUTES],
    );
    if (!row) throw new UnauthorizedException('Your admin session has ended. Sign in again.');
    if (row.status !== 'active') throw new ForbiddenException('This account is not active');
    const perms = await this.db.query<{ role_code: string; permission_code: string | null }>(
      `SELECT ur.role_code, rp.permission_code FROM user_role ur
         LEFT JOIN role_permission rp ON rp.role_code = ur.role_code WHERE ur.user_id = $1`, [row.user_id],
    );
    const roles = [...new Set(perms.map((p) => p.role_code))];
    if (roles.length === 0) throw new ForbiddenException('You no longer have an admin role');
    const permissions = [...new Set(perms.map((p) => p.permission_code).filter((p): p is string => !!p))];
    (req as AdminRequest).admin = { id: row.user_id, email: row.email, sessionId: row.session_id, roles, permissions };

    const needed = this.reflector.getAllAndOverride<string[] | undefined>(PERMS, [context.getHandler(), context.getClass()]) ?? [];
    const missing = needed.filter((p) => !permissions.includes(p));
    if (missing.length) throw new ForbiddenException({ message: `You need the ${missing.join(', ')} permission for this`, code: 'missing_permission' });
    return true;
  }
}
