import { DepositAddressSchema, SandboxDepositSchema, WithdrawalSchema, type WithdrawalInput } from '@nocta/contracts';
import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { IdempotencyService } from '../common/idempotency.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { WalletService } from './wallet.service.js';

@ApiTags('wallet')
@Controller('v1/wallet')
@UseGuards(SessionGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService, private readonly idem: IdempotencyService) {}

  @Get()
  @ApiOperation({ summary: 'Balances (from the ledger, in minor units) and enabled currencies, networks and limits.' })
  overview(@Req() req: AuthedRequest) {
    return this.wallet.overview(req.user.id);
  }

  @Post('deposit-address')
  @HttpCode(200)
  address(@Req() req: AuthedRequest, @Body(new ZodPipe(DepositAddressSchema)) b: { currency: string; network: string }) {
    return this.wallet.depositAddress(req.user.id, b.currency, b.network);
  }

  @Post('sandbox-deposit')
  @HttpCode(201)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Sandbox faucet: simulates an incoming chain deposit. Credited after the network confirmations.' })
  deposit(@Req() req: AuthedRequest, @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodPipe(SandboxDepositSchema)) b: { currency: string; network: string; amount: string }) {
    return this.idem.run(req.user.id, key, b, () => this.wallet.sandboxDeposit(req.user.id, b.currency, b.network, b.amount));
  }

  @Get('deposits')
  deposits(@Req() req: AuthedRequest) {
    return this.wallet.deposits(req.user.id);
  }

  @Post('withdrawals')
  @HttpCode(201)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Request a withdrawal. Locks amount + fee; large or risky requests go to review.' })
  withdraw(@Req() req: AuthedRequest, @Headers('idempotency-key') key: string | undefined, @Body(new ZodPipe(WithdrawalSchema)) b: WithdrawalInput) {
    const { code: _code, ...fingerprint } = b; // the 2FA code changes on retry; it is not part of the request identity
    return this.idem.run(req.user.id, key, fingerprint, () => this.wallet.requestWithdrawal(req.user.id, b));
  }

  @Get('withdrawals')
  withdrawals(@Req() req: AuthedRequest) {
    return this.wallet.withdrawals(req.user.id);
  }

  @Post('withdrawals/:id/cancel')
  @HttpCode(200)
  async cancel(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.wallet.cancelWithdrawal(req.user.id, id);
    return { ok: true };
  }

  @Get('transactions')
  transactions(@Req() req: AuthedRequest, @Query('before') before?: string) {
    return this.wallet.transactions(req.user.id, before && !Number.isNaN(Date.parse(before)) ? before : undefined);
  }
}
