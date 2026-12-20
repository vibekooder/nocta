export interface FieldErrors { [field: string]: string }

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: FieldErrors = {},
    readonly requires2fa = false,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Calls the API through the same-origin /api proxy, with the CSRF header on every write. */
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
    throw new ApiError('Cannot reach the Nocta API. Is it running on port 4000?', 0);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const fields: FieldErrors = {};
    for (const i of (data?.issues ?? []) as { path: string; message: string }[]) fields[i.path] ??= i.message;
    if (data?.field) fields[data.field] = data.message;
    const message = typeof data?.message === 'string' ? data.message : res.status >= 500 ? 'Something went wrong. Try again.' : 'Request failed';
    throw new ApiError(message, res.status, fields, Boolean(data?.requires2fa), typeof data?.code === 'string' ? data.code : undefined);
  }
  return data as T;
}

export interface Me {
  id: string; email: string; username: string | null; emailVerified: boolean; countryCode: string;
  dateOfBirth: string; status: string; kycTier: number; createdAt: string; twoFactorEnabled: boolean; recoveryCodesLeft: number;
}
