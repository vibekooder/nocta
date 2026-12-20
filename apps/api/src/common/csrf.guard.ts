import { ForbiddenException, Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ENV, type Env } from '../config/env.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence on top of SameSite=Lax cookies: every state-changing request must carry
 * the custom header X-Nocta-CSRF (which a cross-site form cannot set without a CORS
 * preflight we reject), and any Origin header must be the web app's origin.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE.has(req.method)) return true;
    if (req.get('x-nocta-csrf') !== '1') throw new ForbiddenException('Missing CSRF header');
    const origin = req.get('origin');
    if (origin && origin !== new URL(this.env.WEB_ORIGIN).origin) throw new ForbiddenException('Cross-origin request refused');
    return true;
  }
}
