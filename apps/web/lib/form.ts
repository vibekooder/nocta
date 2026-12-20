import type { ZodType } from 'zod';
import type { FieldErrors } from './api';

/** Client-side check with the same schema the API enforces. Returns field errors or null. */
export function check<T>(schema: ZodType<T>, value: unknown): { data: T; errors: null } | { data: null; errors: FieldErrors } {
  const r = schema.safeParse(value);
  if (r.success) return { data: r.data, errors: null };
  const errors: FieldErrors = {};
  for (const i of r.error.issues) errors[i.path.join('.')] ??= i.message;
  return { data: null, errors };
}

export function formatDate(iso: string | Date) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
