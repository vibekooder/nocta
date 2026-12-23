import { ChallengeTemplateSchema, ChallengeTemplateUpdateSchema, CompetitionConfigSchema } from '@nocta/contracts';
import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { AdminGuard, RequirePermission, type AdminRequest } from '../admin/admin.guard.js';
import { clientIp, type AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CompeteService } from './compete.service.js';

@ApiTags('races, challenges and raffle')
@Controller('v1/compete')
export class CompeteController {
  constructor(private readonly compete: CompeteService) {}

  @Get()
  @ApiOperation({ summary: 'Running races with their leaderboards, the challenges of the week, the raffle, and the latest results. Names are masked.' })
  view() { return this.compete.view(); }

  @Get('me') @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Your place in the running races, your raffle tickets and the prizes you have won.' })
  me(@Req() req: AuthedRequest) { return this.compete.me(req.user.id); }
}

const actor = (req: AdminRequest) => ({ id: req.admin.id, ip: clientIp(req) });

@ApiTags('admin')
@Controller('v1/admin/competitions')
@UseGuards(AdminGuard)
export class CompeteAdminController {
  constructor(private readonly compete: CompeteService) {}

  @Get() @RequirePermission('promotions.manage')
  @ApiOperation({ summary: 'Prizes of the races and the raffle, challenge templates, recent results and what was paid in 30 days.' })
  overview() { return this.compete.adminOverview(); }

  @Post('challenges') @RequirePermission('promotions.manage')
  createChallenge(@Req() req: AdminRequest, @Body(new ZodPipe(ChallengeTemplateSchema)) b: z.infer<typeof ChallengeTemplateSchema>) {
    return this.compete.createTemplate(actor(req), b);
  }

  @Patch('challenges/:id') @RequirePermission('promotions.manage')
  @ApiOperation({ summary: 'Pause or resume a challenge. This week keeps running; the change counts from next Monday.' })
  updateChallenge(@Req() req: AdminRequest, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(ChallengeTemplateUpdateSchema)) b: z.infer<typeof ChallengeTemplateUpdateSchema>) {
    return this.compete.setTemplateActive(actor(req), id, b.active);
  }

  @Patch(':kind') @RequirePermission('promotions.manage')
  @ApiOperation({ summary: 'Set the prizes of the next daily race, weekly race or raffle, or turn it off.' })
  configure(@Req() req: AdminRequest, @Param('kind') kind: string, @Body(new ZodPipe(CompetitionConfigSchema)) b: z.infer<typeof CompetitionConfigSchema>) {
    return this.compete.updateConfig(actor(req), kind, b);
  }
}
