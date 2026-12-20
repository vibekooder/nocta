import { RealityCheckSchema, RgBreakSchema, RgLimitSchema, type RgLimitInput } from '@nocta/contracts';
import { Body, Controller, Get, HttpCode, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import type { AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { RgService } from './rg.service.js';

@ApiTags('responsible gambling')
@Controller('v1/rg')
@UseGuards(SessionGuard)
export class RgController {
  constructor(private readonly rg: RgService) {}

  @Get()
  @ApiOperation({ summary: 'Active and scheduled limits, rolling usage per currency, any active break, reality-check setting.' })
  status(@Req() req: AuthedRequest) {
    return this.rg.status(req.user.id, req.user.sessionId);
  }

  @Put('limits')
  @ApiOperation({ summary: 'Set, raise or remove a limit. Lower limits apply now; higher limits and removals apply after 24 hours.' })
  setLimit(@Req() req: AuthedRequest, @Body(new ZodPipe(RgLimitSchema)) body: RgLimitInput) {
    return this.rg.setLimit(req.user.id, body);
  }

  @Post('break')
  @HttpCode(201)
  @ApiOperation({ summary: 'Start a cooling-off period or self-exclusion. Requires the password; cannot be shortened.' })
  takeBreak(@Req() req: AuthedRequest, @Body(new ZodPipe(RgBreakSchema)) body: z.infer<typeof RgBreakSchema>) {
    return this.rg.takeBreak(req.user.id, req.user.email, body.kind, body.duration, body.password);
  }

  @Put('reality-check')
  @ApiOperation({ summary: 'Reality-check reminder interval in minutes (15, 30, 60, 120) or null to turn off.' })
  realityCheck(@Req() req: AuthedRequest, @Body(new ZodPipe(RealityCheckSchema)) body: { minutes: 15 | 30 | 60 | 120 | null }) {
    return this.rg.setRealityCheck(req.user.id, body.minutes);
  }

  @Get('session')
  @ApiOperation({ summary: 'Time since sign-in and per-currency wagered / net result in this session.' })
  session(@Req() req: AuthedRequest) {
    return this.rg.sessionSummary(req.user.id, req.user.sessionId);
  }
}
