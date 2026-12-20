import type { Request } from 'express';

export interface AuthUser {
  id: string;
  email: string;
  username: string | null;
  status: string;
  kycTier: number;
  emailVerified: boolean;
  sessionId: string;
}

export type AuthedRequest = Request & { user: AuthUser };

export const SESSION_COOKIE = 'nocta_session';
export const DEVICE_COOKIE = 'nocta_device';
export const SESSION_IDLE_DAYS = 7;
export const SESSION_MAX_DAYS = 30;

export function clientIp(req: Request): string | null {
  return req.ip ?? null;
}

/** Short human label from a user agent, e.g. "Chrome on macOS". */
export function deviceLabel(ua: string | undefined): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'unknown OS';
  return `${browser} on ${os}`;
}
