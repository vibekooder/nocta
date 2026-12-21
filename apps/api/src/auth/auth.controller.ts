import { Body, Controller, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ZodPipe } from '../common/zod.pipe.js';
import { ENV, type Env } from '../config/env.js';
import { AffiliateService } from '../rewards/affiliate.service.js';
import { AuthService } from './auth.service.js';
import { randomToken } from './crypto.js';
import { clientIp, DEVICE_COOKIE, SESSION_COOKIE, type AuthedRequest } from './request-context.js';
import {
  ForgotSchema, LoginSchema, RegisterSchema, ResetSchema, TokenSchema,
  type LoginInput, type RegisterInput,
} from '@nocta/contracts';
import { SessionGuard } from './session.guard.js';

@ApiTags('auth')
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly affiliates: AffiliateService, @Inject(ENV) private readonly env: Env) {}

  private cookieBase() {
    return { httpOnly: true, sameSite: 'lax' as const, secure: this.env.COOKIE_SECURE, path: '/' };
  }

  @Post('register')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create an account. Checks age and jurisdiction, sends a verification email.' })
  async register(@Body(new ZodPipe(RegisterSchema)) body: RegisterInput, @Req() req: Request) {
    const { userId } = await this.auth.register(body);
    if (body.referralCode && /^[a-z0-9]{4,20}$/i.test(body.referralCode)) {
      const device: unknown = req.cookies?.[DEVICE_COOKIE];
      await this.affiliates.attribute(userId, body.referralCode, clientIp(req), typeof device === 'string' ? device : undefined);
    }
    return { ok: true, message: 'Account created. Check your email to verify your address, then sign in.' };
  }

  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body(new ZodPipe(TokenSchema)) body: { token: string }) {
    await this.auth.verifyEmail(body.token);
    return { ok: true };
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in. Returns 401 with requires2fa=true when a 2FA code is needed. Sets an httpOnly session cookie.' })
  async login(@Body(new ZodPipe(LoginSchema)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    let deviceId: unknown = req.cookies?.[DEVICE_COOKIE];
    if (typeof deviceId !== 'string' || deviceId.length < 20) {
      deviceId = randomToken(18);
      res.cookie(DEVICE_COOKIE, deviceId, { ...this.cookieBase(), maxAge: 400 * 864e5 });
    }
    const { token, expiresAt } = await this.auth.login(body, { ip: clientIp(req), userAgent: req.get('user-agent'), deviceId: deviceId as string });
    res.cookie(SESSION_COOKIE, token, { ...this.cookieBase(), expires: expiresAt });
    return { ok: true };
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.user.sessionId);
    res.clearCookie(SESSION_COOKIE, this.cookieBase());
    return { ok: true };
  }

  @Post('password/forgot')
  @HttpCode(202)
  @ApiOperation({ summary: 'Always returns 202, whether or not the email exists.' })
  async forgot(@Body(new ZodPipe(ForgotSchema)) body: { email: string }) {
    await this.auth.forgotPassword(body.email);
    return { ok: true, message: 'If an account exists for this email, a reset link is on its way.' };
  }

  @Post('password/reset')
  @HttpCode(200)
  async reset(@Body(new ZodPipe(ResetSchema)) body: { token: string; password: string }) {
    await this.auth.resetPassword(body.token, body.password);
    return { ok: true };
  }
}
