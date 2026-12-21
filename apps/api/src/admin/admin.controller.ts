import {
  AdjustmentSchema, AdminLoginSchema, BetLimitSchema, FaqSchema, FlagResolveSchema, GameUpdateSchema, KycDecisionSchema, PlayerNoteSchema,
  PlayerStatusSchema, PromotionCreateSchema, PromotionUpdateSchema, RoleChangeSchema, TicketReplySchema, TicketStatusSchema,
  WithdrawalDecisionSchema, WithdrawalRejectSchema,
} from '@nocta/contracts';
import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { clientIp } from '../auth/request-context.js';
import { IdempotencyService } from '../common/idempotency.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ENV, type Env } from '../config/env.js';
import { SupportService } from '../support/support.service.js';
import { AdminAuthService } from './admin-auth.service.js';
import { ReconciliationService } from '../ops/reconciliation.service.js';
import { ADMIN_COOKIE, AdminGuard, RequirePermission, type AdminRequest } from './admin.guard.js';
import { AdminService } from './admin.service.js';
import { AuditService } from './audit.service.js';

type In<S extends z.ZodType> = z.infer<S>;
const actor = (req: AdminRequest) => ({ id: req.admin.id, ip: clientIp(req) });

@ApiTags('admin')
@Controller('v1/admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService, @Inject(ENV) private readonly env: Env) {}

  @Post('login') @HttpCode(200)
  @ApiOperation({ summary: 'Staff sign-in: password and two-factor code. Needs an admin role and 2FA turned on.' })
  async login(@Body(new ZodPipe(AdminLoginSchema)) b: In<typeof AdminLoginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token, expiresAt } = await this.auth.login(b, clientIp(req), req.get('user-agent'));
    res.cookie(ADMIN_COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: this.env.COOKIE_SECURE, path: '/', expires: expiresAt });
    return { ok: true, expiresAt };
  }

  @Post('logout') @HttpCode(200) @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'End the admin session.' })
  async logout(@Req() req: AdminRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.admin.sessionId, req.admin.id, clientIp(req));
    res.clearCookie(ADMIN_COOKIE, { path: '/' });
    return { ok: true };
  }
}

/** The back office. Each route names the permission it needs; every change is audited. */
@ApiTags('admin')
@Controller('v1/admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly support: SupportService,
    private readonly audit: AuditService,
    private readonly idem: IdempotencyService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'The signed-in staff member, their roles and permissions.' })
  me(@Req() req: AdminRequest) { return { id: req.admin.id, email: req.admin.email, roles: req.admin.roles, permissions: req.admin.permissions }; }

  @Get('dashboard') @RequirePermission('analytics.read')
  @ApiOperation({ summary: 'Headline numbers: players, open queues, and per-currency deposits, withdrawals, stakes and GGR over 24 hours and 7 days.' })
  dashboard() { return this.admin.dashboard(); }

  // players
  @Get('players') @RequirePermission('users.read')
  players(@Query('q') q?: string, @Query('status') status?: string) { return this.admin.players(q, status); }

  @Get('players/:id') @RequirePermission('users.read')
  player(@Param('id', new ParseUUIDPipe()) id: string) { return this.admin.player(id); }

  @Post('players/:id/status') @HttpCode(200) @RequirePermission('users.restrict')
  @ApiOperation({ summary: 'Suspend or reinstate a player. Suspending signs them out everywhere.' })
  status(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(PlayerStatusSchema)) b: In<typeof PlayerStatusSchema>) {
    return this.admin.setStatus(actor(req), id, b.status, b.reason);
  }

  @Post('players/:id/notes') @RequirePermission('users.read')
  note(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(PlayerNoteSchema)) b: In<typeof PlayerNoteSchema>) {
    return this.admin.addNote(actor(req), id, b.body);
  }

  @Post('players/:id/kyc') @HttpCode(200) @RequirePermission('kyc.review')
  kyc(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(KycDecisionSchema)) b: In<typeof KycDecisionSchema>) {
    return this.admin.setKycTier(actor(req), id, b.tier, b.reason);
  }

  @Post('players/:id/adjust') @RequirePermission('ledger.adjust') @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Manual balance credit or debit against the house bankroll, with a reason.' })
  adjust(@Req() req: AdminRequest, @Headers('idempotency-key') key: string | undefined, @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(AdjustmentSchema)) b: In<typeof AdjustmentSchema>) {
    return this.idem.run(req.admin.id, key, { scope: 'admin-adjust', id, b }, () => this.admin.adjust(actor(req), id, b.currency, b.direction, b.amount, b.reason));
  }

  @Get('adjustments') @RequirePermission('ledger.adjust')
  @ApiOperation({ summary: 'Manual adjustments that need (or had) a second approval.' })
  adjustments(@Query('status') status?: string) { return this.admin.adjustmentRequests(status); }

  @Post('adjustments/:id/approve') @HttpCode(200) @RequirePermission('ledger.adjust')
  @ApiOperation({ summary: 'Approve and post a pending adjustment. The requester cannot approve it.' })
  approveAdjustment(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(WithdrawalDecisionSchema)) b: In<typeof WithdrawalDecisionSchema>) {
    return this.admin.decideAdjustment(actor(req), id, true, b.note);
  }

  @Post('adjustments/:id/reject') @HttpCode(200) @RequirePermission('ledger.adjust')
  rejectAdjustment(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(WithdrawalRejectSchema)) b: In<typeof WithdrawalRejectSchema>) {
    return this.admin.decideAdjustment(actor(req), id, false, b.note);
  }

  // reconciliation
  @Get('reconciliation') @RequirePermission('finance.read')
  @ApiOperation({ summary: 'Recent ledger reconciliation runs, newest first.' })
  reconciliationRuns() { return this.reconciliation.list(); }

  @Post('reconciliation/run') @HttpCode(200) @RequirePermission('finance.read')
  @ApiOperation({ summary: 'Recompute every balance from the ledger now and check the invariants.' })
  async runReconciliation(@Req() req: AdminRequest) {
    const r = await this.reconciliation.run(req.admin.id);
    await this.audit.log({ actorId: req.admin.id, action: 'reconciliation.run', targetType: 'reconciliation_run', targetId: String(r.id), ip: clientIp(req), details: { ok: r.ok, issues: r.issues.length } });
    return r;
  }

  // withdrawals
  @Get('withdrawals') @RequirePermission('finance.read')
  withdrawals(@Query('status') status?: string) { return this.admin.withdrawals(status); }

  @Post('withdrawals/:id/approve') @HttpCode(200) @RequirePermission('withdrawals.approve')
  approve(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(WithdrawalDecisionSchema)) b: In<typeof WithdrawalDecisionSchema>) {
    return this.admin.approveWithdrawal(actor(req), id, b.note);
  }

  @Post('withdrawals/:id/reject') @HttpCode(200) @RequirePermission('withdrawals.approve')
  @ApiOperation({ summary: 'Reject a withdrawal. The locked funds go back to the player\'s available balance.' })
  reject(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(WithdrawalRejectSchema)) b: In<typeof WithdrawalRejectSchema>) {
    return this.admin.rejectWithdrawal(actor(req), id, b.note);
  }

  // risk
  @Get('flags') @RequirePermission('risk.manage')
  flags(@Query('status') status?: string) { return this.admin.flags(status); }

  @Post('flags/:id/resolve') @HttpCode(200) @RequirePermission('risk.manage')
  resolve(@Req() req: AdminRequest, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(FlagResolveSchema)) b: In<typeof FlagResolveSchema>) {
    return this.admin.resolveFlag(actor(req), id, b.status, b.note);
  }

  // promotions
  @Get('promotions') @RequirePermission('promotions.manage')
  promotions() { return this.admin.promotions(); }

  @Post('promotions') @RequirePermission('promotions.manage')
  createPromotion(@Req() req: AdminRequest, @Body(new ZodPipe(PromotionCreateSchema)) b: In<typeof PromotionCreateSchema>) {
    return this.admin.createPromotion(actor(req), b);
  }

  @Patch('promotions/:code') @RequirePermission('promotions.manage')
  updatePromotion(@Req() req: AdminRequest, @Param('code') code: string, @Body(new ZodPipe(PromotionUpdateSchema)) b: In<typeof PromotionUpdateSchema>) {
    return this.admin.setPromotionActive(actor(req), code.toUpperCase(), b.active);
  }

  // games
  @Get('games') @RequirePermission('games.configure')
  games() { return this.admin.games(); }

  @Patch('games/:code') @RequirePermission('games.configure')
  updateGame(@Req() req: AdminRequest, @Param('code') code: string, @Body(new ZodPipe(GameUpdateSchema)) b: In<typeof GameUpdateSchema>) {
    return this.admin.setGameEnabled(actor(req), code, b.enabled);
  }

  @Put('limits/:currency') @RequirePermission('games.configure')
  @ApiOperation({ summary: 'Set min bet, max bet and max win for a currency (display units).' })
  limits(@Req() req: AdminRequest, @Param('currency') currency: string, @Body(new ZodPipe(BetLimitSchema)) b: In<typeof BetLimitSchema>) {
    return this.admin.setLimits(actor(req), currency.toUpperCase(), b);
  }

  // support
  @Get('tickets') @RequirePermission('support.manage')
  tickets(@Query('status') status?: string) { return this.support.queue(status); }

  @Get('tickets/:id') @RequirePermission('support.manage')
  ticket(@Param('id', new ParseUUIDPipe()) id: string) { return this.support.ticket(id); }

  @Post('tickets/:id/reply') @RequirePermission('support.manage')
  reply(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(TicketReplySchema)) b: In<typeof TicketReplySchema>) {
    return this.support.staffReply(actor(req), id, b.body, b.close);
  }

  @Post('tickets/:id/status') @HttpCode(200) @RequirePermission('support.manage')
  ticketStatus(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(TicketStatusSchema)) b: In<typeof TicketStatusSchema>) {
    return this.support.setStatus(actor(req), id, b.status);
  }

  @Get('faq') @RequirePermission('faq.manage')
  faq() { return this.support.faq(); }

  @Post('faq') @RequirePermission('faq.manage')
  createFaq(@Req() req: AdminRequest, @Body(new ZodPipe(FaqSchema)) b: In<typeof FaqSchema>) { return this.support.saveFaq(actor(req), b); }

  @Put('faq/:id') @RequirePermission('faq.manage')
  updateFaq(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(FaqSchema)) b: In<typeof FaqSchema>) {
    return this.support.saveFaq(actor(req), b, id);
  }

  // audit and staff
  @Get('audit') @RequirePermission('audit.read')
  @ApiOperation({ summary: 'Audit log, newest first. Page with ?before=<id>.' })
  auditLog(@Query('before') before?: string, @Query('action') action?: string) {
    return this.audit.list(100, before ? Number(before) : undefined, action || undefined);
  }

  @Get('audit/verify') @RequirePermission('audit.read')
  @ApiOperation({ summary: 'Recomputes the whole hash chain and reports the first broken row, if any.' })
  verify() { return this.audit.verify(); }

  @Get('staff') @RequirePermission('roles.manage')
  staff() { return this.admin.staff(); }

  @Post('staff/roles') @HttpCode(200) @RequirePermission('roles.manage')
  role(@Req() req: AdminRequest, @Body(new ZodPipe(RoleChangeSchema)) b: In<typeof RoleChangeSchema>) {
    return this.admin.changeRole(actor(req), b.email, b.role, b.grant);
  }
}
