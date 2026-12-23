import { Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { DbService } from '../db/db.service.js';
import { ChainSimulatorService } from '../wallet/chain-simulator.service.js';
import { WalletService } from '../wallet/wallet.service.js';

function assertLocal(req: Request) {
  const ip = req.socket.remoteAddress ?? '';
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) throw new ForbiddenException('Sandbox tools are only available on this machine');
}

/** The approve shortcut is for the pretend chain. Withdrawals that really leave need a staff member. */
async function assertSimulated(db: DbService, id: string) {
  const w = await db.one<{ network_code: string }>('SELECT network_code FROM withdrawal_request WHERE id = $1', [id]);
  if (w && w.network_code !== 'simulated') throw new ForbiddenException('A staff member has to review this withdrawal');
}

const MAIL_SQL = `SELECT id, to_address AS "to", template, subject, body_text AS body, action_url AS "actionUrl", created_at AS "createdAt"
  FROM email_outbox WHERE ($1::text IS NULL OR to_address = $1) ORDER BY created_at DESC LIMIT 50`;

/** Sandbox helpers for local development (SANDBOX_TOOLS=machine). Only answers requests from this machine. */
@ApiTags('sandbox')
@Controller('v1/dev')
export class DevController {
  constructor(private readonly db: DbService, private readonly wallet: WalletService, private readonly chain: ChainSimulatorService) {}

  @Get('mailbox')
  @ApiOperation({ summary: 'Emails the sandbox would have sent (latest 50). Local requests only.' })
  async mailbox(@Req() req: Request, @Query('to') to?: string) {
    assertLocal(req);
    return this.db.query(MAIL_SQL, [to ?? null]);
  }

  @Post('withdrawals/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a withdrawal waiting for review (stand-in for the Phase 6 admin console). Local only.' })
  async approve(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) {
    assertLocal(req);
    await assertSimulated(this.db, id);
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

/**
 * Sandbox helpers for a public sandbox (SANDBOX_TOOLS=account). Every call needs a session and
 * only touches the caller's own emails and withdrawals, so one player can never read another's
 * verification or reset links.
 */
@ApiTags('sandbox')
@Controller('v1/dev')
@UseGuards(SessionGuard)
export class DevAccountController {
  constructor(private readonly db: DbService, private readonly wallet: WalletService, private readonly chain: ChainSimulatorService) {}

  @Get('mailbox')
  @ApiOperation({ summary: 'Emails the sandbox would have sent to you (latest 50).' })
  async mailbox(@Req() req: AuthedRequest) {
    const u = await this.db.one<{ email: string }>('SELECT email FROM app_user WHERE id = $1', [req.user.id]);
    return this.db.query(MAIL_SQL, [u!.email]);
  }

  @Post('withdrawals/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve your own withdrawal waiting for review (sandbox stand-in for the Phase 6 admin console).' })
  async approve(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    const own = await this.db.one('SELECT 1 FROM withdrawal_request WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    if (!own) throw new NotFoundException('Withdrawal not found');
    await assertSimulated(this.db, id);
    await this.wallet.approveWithdrawal(id);
    return { ok: true };
  }

  @Post('chain/mine')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mine one simulated block now.' })
  mine() {
    return this.chain.tick();
  }
}
