import { z } from 'zod';
import { email } from './auth.js';
import { amount, currency } from './wallet.js';

const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500);
const note = z.string().trim().max(500).optional();

export const ADMIN_ROLES = ['super_admin', 'finance', 'risk', 'support', 'marketing', 'analyst'] as const;
export const SUPPORT_CATEGORIES = ['account', 'wallet', 'games', 'bonuses', 'responsible_gambling', 'other'] as const;

export const AdminLoginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
  code: z.string().trim().min(6, 'Enter your 6-digit code').max(32),
});

export const PlayerStatusSchema = z.object({ status: z.enum(['active', 'suspended']), reason });
export const PlayerNoteSchema = z.object({ body: z.string().trim().min(1, 'Write a note').max(2000) });
export const KycDecisionSchema = z.object({ tier: z.number().int().min(0).max(2), reason });
/** Signed decimal amount: credit with "10", debit with "-10". */
export const AdjustmentSchema = z.object({
  currency,
  direction: z.enum(['credit', 'debit']),
  amount,
  reason,
});
export const WithdrawalDecisionSchema = z.object({ note });
export const WithdrawalRejectSchema = z.object({ note: reason });
export const FlagResolveSchema = z.object({ status: z.enum(['resolved', 'dismissed']), note: reason });

export const PromotionCreateSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, '3 to 20 capital letters or digits'),
  name: z.string().trim().min(3).max(60),
  kind: z.enum(['no_deposit', 'deposit_match']),
  matchPct: z.number().positive().max(200).nullable(),
  amountUsd: z.number().positive().max(10000),
  minDepositUsd: z.number().min(0).max(10000),
  wageringMultiple: z.number().min(0).max(100),
  validDays: z.number().int().min(1).max(90),
  terms: z.string().trim().min(20, 'Write the full terms').max(4000),
}).refine((p) => (p.kind === 'deposit_match') === (p.matchPct !== null), { message: 'A match percentage is needed for deposit matches only', path: ['matchPct'] });
export const PromotionUpdateSchema = z.object({ active: z.boolean() });

export const GameUpdateSchema = z.object({ enabled: z.boolean() });
export const BetLimitSchema = z.object({ minBet: amount, maxBet: amount, maxPayout: amount });

export const TicketCreateSchema = z.object({
  subject: z.string().trim().min(3, 'Write a short subject').max(120),
  category: z.enum(SUPPORT_CATEGORIES),
  body: z.string().trim().min(10, 'Describe the problem in a sentence or two').max(4000),
});
export const TicketReplySchema = z.object({ body: z.string().trim().min(1, 'Write a reply').max(4000), close: z.boolean().optional() });
export const TicketStatusSchema = z.object({ status: z.enum(['open', 'answered', 'closed']) });

export const FaqSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{3,60}$/, 'Lowercase letters, digits and dashes'),
  category: z.enum(SUPPORT_CATEGORIES),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(1).max(8000),
  published: z.boolean(),
  sort: z.number().int().min(0).max(10000),
});

export const RoleChangeSchema = z.object({ email, role: z.enum(ADMIN_ROLES), grant: z.boolean() });

export const GATE_STATUSES = ['not_started', 'in_progress', 'met'] as const;
export const ComplianceGateSchema = z.object({
  status: z.enum(GATE_STATUSES),
  evidence: z.string().trim().max(1000).optional(),
}).refine((g) => g.status !== 'met' || (g.evidence ?? '').length >= 5, { message: 'Add the document, certificate or report that shows this is met', path: ['evidence'] });

export const JurisdictionSchema = z.object({
  allowed: z.boolean(),
  minAge: z.number().int().min(18, 'At least 18').max(25),
  kycTierToDeposit: z.number().int().min(0).max(2),
  kycTierToWithdraw: z.number().int().min(0).max(2),
  note: z.string().trim().max(300).optional(),
});

export const REPORT_KINDS = ['daily-ggr', 'large-transactions', 'self-exclusions', 'rg-limits'] as const;

export const DepositReleaseSchema = z.object({ note: reason });
export const PaymentControlSchema = z.object({ depositsPaused: z.boolean(), withdrawalsPaused: z.boolean(), reason });
