import { ComplianceGateSchema, JurisdictionSchema, REPORT_KINDS } from '@nocta/contracts';
import { Body, Controller, Get, Param, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { z } from 'zod';
import { AdminGuard, RequirePermission, type AdminRequest } from '../admin/admin.guard.js';
import { clientIp } from '../auth/request-context.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ComplianceService } from './compliance.service.js';

const actor = (req: AdminRequest) => ({ id: req.admin.id, ip: clientIp(req) });

@ApiTags('admin')
@Controller('v1/admin')
@UseGuards(AdminGuard)
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService) {}

  @Get('compliance') @RequirePermission('analytics.read')
  @ApiOperation({ summary: 'Go-live readiness: the outside approvals a real-money launch would need. This build stays sandbox-only regardless.' })
  readiness() { return this.compliance.readiness(); }

  @Put('compliance/gates/:code') @RequirePermission('compliance.manage')
  gate(@Req() req: AdminRequest, @Param('code') code: string, @Body(new ZodPipe(ComplianceGateSchema)) b: z.infer<typeof ComplianceGateSchema>) {
    return this.compliance.setGate(actor(req), code, b.status, b.evidence);
  }

  @Get('jurisdictions') @RequirePermission('users.read')
  jurisdictions() { return this.compliance.jurisdictions(); }

  @Put('jurisdictions/:country') @RequirePermission('compliance.manage')
  @ApiOperation({ summary: 'Create or change a country rule. Blocking a country stops sign-ups, deposits and play there; withdrawals stay open.' })
  setJurisdiction(@Req() req: AdminRequest, @Param('country') country: string, @Body(new ZodPipe(JurisdictionSchema)) b: z.infer<typeof JurisdictionSchema>) {
    return this.compliance.setJurisdiction(actor(req), country.toUpperCase(), b);
  }

  @Get('reports/:kind') @RequirePermission('analytics.read')
  @ApiOperation({ summary: `CSV reports: ${REPORT_KINDS.join(', ')}. Query: from, to (YYYY-MM-DD, UTC), threshold (USD, large-transactions only).` })
  async report(@Req() req: AdminRequest, @Res() res: Response, @Param('kind') kind: string,
    @Query('from') from?: string, @Query('to') to?: string, @Query('threshold') threshold?: string) {
    const t = threshold === undefined ? 1000 : Number(threshold);
    const r = await this.compliance.report(kind, from, to, Number.isFinite(t) && t >= 0 ? t : 1000);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${r.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(r.csv);
  }
}
