import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service.js';
import type { AuthedRequest } from '../auth/request-context.js';
import { ChangePasswordSchema, CodeSchema, DisableTotpSchema, KycSchema, ProfileSchema } from '@nocta/contracts';
import { SessionGuard } from '../auth/session.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MeService } from './me.service.js';

@ApiTags('account')
@Controller('v1/me')
@UseGuards(SessionGuard)
export class MeController {
  constructor(private readonly me: MeService, private readonly auth: AuthService) {}

  @Get()
  profile(@Req() req: AuthedRequest) {
    return this.me.profile(req.user.id);
  }

  @Patch()
  async update(@Req() req: AuthedRequest, @Body(new ZodPipe(ProfileSchema)) body: { username: string }) {
    await this.me.updateUsername(req.user.id, body.username);
    return this.me.profile(req.user.id);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Balances and recent activity, computed from the ledger.' })
  dashboard(@Req() req: AuthedRequest) {
    return this.me.dashboard(req.user.id);
  }

  @Post('verify-email/resend')
  @HttpCode(202)
  async resend(@Req() req: AuthedRequest) {
    await this.auth.resendVerification(req.user.id);
    return { ok: true };
  }

  @Post('password')
  @HttpCode(200)
  async changePassword(@Req() req: AuthedRequest, @Body(new ZodPipe(ChangePasswordSchema)) body: { currentPassword: string; newPassword: string }) {
    await this.auth.changePassword(req.user.id, req.user.sessionId, body.currentPassword, body.newPassword);
    return { ok: true };
  }

  @Post('2fa/setup')
  @HttpCode(200)
  setupTotp(@Req() req: AuthedRequest) {
    return this.auth.beginTotp(req.user.id, req.user.email);
  }

  @Post('2fa/enable')
  @HttpCode(200)
  enableTotp(@Req() req: AuthedRequest, @Body(new ZodPipe(CodeSchema)) body: { code: string }) {
    return this.auth.enableTotp(req.user.id, req.user.email, body.code);
  }

  @Post('2fa/disable')
  @HttpCode(200)
  async disableTotp(@Req() req: AuthedRequest, @Body(new ZodPipe(DisableTotpSchema)) body: { code: string; password: string }) {
    await this.auth.disableTotp(req.user.id, req.user.email, body.code, body.password);
    return { ok: true };
  }

  @Get('sessions')
  sessions(@Req() req: AuthedRequest) {
    return this.me.sessions(req.user.id, req.user.sessionId);
  }

  @Delete('sessions/:id')
  @HttpCode(200)
  async revoke(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.me.revokeSession(req.user.id, id);
    return { ok: true };
  }

  @Post('sessions/revoke-others')
  @HttpCode(200)
  async revokeOthers(@Req() req: AuthedRequest) {
    return { revoked: await this.me.revokeOthers(req.user.id, req.user.sessionId) };
  }

  @Get('devices')
  devices(@Req() req: AuthedRequest) {
    return this.me.devices(req.user.id);
  }

  @Get('security-events')
  events(@Req() req: AuthedRequest) {
    return this.me.securityEvents(req.user.id);
  }

  @Get('kyc')
  kyc(@Req() req: AuthedRequest) {
    return this.me.kycCases(req.user.id);
  }

  @Post('kyc')
  @HttpCode(201)
  @ApiOperation({ summary: 'Submit identity verification to the sandbox mock provider (approves level 1 at once).' })
  submitKyc(@Req() req: AuthedRequest, @Body(new ZodPipe(KycSchema)) body: { legalName: string; documentType: string; documentNumber: string }) {
    return this.me.submitKyc(req.user.id, req.user.email, body);
  }
}
