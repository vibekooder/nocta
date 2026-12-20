import { Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { DbService } from '../db/db.service.js';
import { ChainSimulatorService } from '../wallet/chain-simulator.service.js';
import { WalletService } from '../wallet/wallet.service.js';

function assertLocal(req: Request) {
  const ip = req.socket.remoteAddress ?? '';
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) throw new ForbiddenException('Sandbox tools are only available on this machine');
}

/** Sandbox-only helpers. Only answers requests from this machine. */
@ApiTags('sandbox')
@Controller('v1/dev')
export class DevController {
  constructor(private readonly db: DbService, private readonly wallet: WalletService, private readonly chain: ChainSimulatorService) {}

  @Get('mailbox')
  @ApiOperation({ summary: 'Emails the sandbox would have sent (latest 50). Local requests only.' })
  async mailbox(@Req() req: Request, @Query('to') to?: string) {
    assertLocal(req);
    return this.db.query(
      `SELECT id, to_address AS "to", template, subject, body_text AS body, action_url AS "actionUrl", created_at AS "createdAt"
         FROM email_outbox WHERE ($1::text IS NULL OR to_address = $1) ORDER BY created_at DESC LIMIT 50`,
      [to ?? null],
    );
  }

  @Post('withdrawals/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a withdrawal waiting for review (stand-in for the Phase 6 admin console). Local only.' })
  async approve(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) {
    assertLocal(req);
    await this.wallet.approveWithdrawal(id);
    return { ok: true };
  }

  @Post('chain/mine')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mine one simulated block now. Local only.' })
  mine(@Req() req: Request) {
    assertLocal(req);
    return this.chain.tick();
  }
}
