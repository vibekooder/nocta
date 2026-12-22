import { z } from 'zod';
import { HOUSE_CATS } from './chat.js';

const COMMON = new Set(['password', 'password1', '123456789', '1234567890', 'qwertyuiop', 'iloveyou12', 'passw0rd123', 'letmein123', 'football12', 'nocta12345']);

export const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
export const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters')
  .refine((p) => !COMMON.has(p.toLowerCase()), 'This password is too common');

export const RegisterSchema = z
  .object({
    email,
    password,
    dateOfBirth: z.iso.date('Enter your date of birth'),
    countryCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Choose your country'),
    acceptTerms: z.literal(true, { error: 'You must accept the terms' }),
    referralCode: z.string().max(64).optional(),
  })
  .refine((v) => v.password.toLowerCase() !== v.email, { path: ['password'], message: 'Password must not be your email' });
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
  code: z.string().trim().max(32).optional(),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const TokenSchema = z.object({ token: z.string().min(20).max(100) });
export const ForgotSchema = z.object({ email });
export const ResetSchema = z.object({ token: z.string().min(20).max(100), password });
export const ChangePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const CodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });
export const DisableTotpSchema = z.object({ code: z.string().trim().min(6).max(32), password: z.string().min(1).max(128) });
export const ProfileSchema = z.object({
  username: z.string().trim().regex(/^[A-Za-z0-9_]{3,20}$/, '3 to 20 letters, digits or underscores')
    .refine((u) => !/raika|admin|moderator|support|staff/i.test(u) && !HOUSE_CATS.some((c) => c.toLowerCase() === u.toLowerCase()), 'This name is reserved for the Raika team'),
});
export const KycSchema = z.object({
  legalName: z.string().trim().min(3, 'Enter your full legal name').max(120),
  documentType: z.enum(['passport', 'id_card', 'driving_licence']),
  documentNumber: z.string().trim().regex(/^[A-Za-z0-9]{5,20}$/, '5 to 20 letters or digits'),
});
