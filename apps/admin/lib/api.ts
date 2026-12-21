import { fromMinor } from '@nocta/contracts';
import { useCallback, useEffect, useState } from 'react';

export interface FieldErrors { [field: string]: string }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly fields: FieldErrors = {}, readonly code?: string) {
    super(message);
  }
}

/** Calls the API through the same-origin /api proxy. Writes carry the CSRF header; the API also checks Origin. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; idempotencyKey?: string } = {}): Promise<T> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'x-nocta-csrf': '1' } : {}),
        ...(init.idempotencyKey ? { 'idempotency-key': init.idempotencyKey } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the Raika API.', 0);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const fields: FieldErrors = {};
    for (const i of (data?.issues ?? []) as { path: string; message: string }[]) fields[i.path] ??= i.message;
    if (data?.field) fields[data.field] = data.message;
    const message = typeof data?.message === 'string' ? data.message : res.status >= 500 ? 'Something went wrong. Try again.' : 'Request failed';
    if (res.status === 401 && !path.startsWith('/v1/admin/auth') && typeof window !== 'undefined') {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    }
    throw new ApiError(message, res.status, fields, typeof data?.code === 'string' ? data.code : undefined);
  }
  return data as T;
}

/** GET with loading, error and reload. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    if (!path) return;
    api<T>(path).then((d) => { setData(d); setError(null); }).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load'));
  }, [path]);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

/** Display amount from integer minor units, sign kept, at most 8 fraction digits. */
export function fmt(minor: string | bigint, decimals: number) {
  const v = BigInt(minor);
  const neg = v < 0n;
  const s = fromMinor(neg ? -v : v, decimals, Math.min(decimals, 8));
  const [w, f] = s.split('.');
  return `${neg ? '−' : ''}${BigInt(w!).toLocaleString('en-US')}${f ? `.${f}` : ''}`;
}

export function when(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

export function errorText(e: unknown, fallback = 'Request failed') {
  return e instanceof ApiError ? e.message : fallback;
}
