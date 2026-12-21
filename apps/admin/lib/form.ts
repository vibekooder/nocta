import type { ZodType } from 'zod';
import type { FieldErrors } from './api';

export function check<T>(schema: ZodType<T>, value: unknown): { data: T; errors: null } | { data: null; errors: FieldErrors } {
  const r = schema.safeParse(value);
  if (r.success) return { data: r.data, errors: null };
  const errors: FieldErrors = {};
  for (const i of r.error.issues) errors[i.path.join('.')] ??= i.message;
  return { data: null, errors };
}
