import { DepositReleaseSchema, PaymentControlSchema } from '@nocta/contracts';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { AdminGuard, RequirePermission, type AdminRequest } from '../admin/admin.guard.js';
import { clientIp } from '../auth/request-context.js';
import { SepoliaWatcherService } from '../chain/sepolia-watcher.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DepositService } from './deposit.service.js';
import { PaymentControlService } from './payment-control.service.js';
import { PayoutService } from './payout.service.js';

const actor = (req: AdminRequest) => ({ id: req.admin.id, ip: clientIp(req) });

@ApiTags('admin')
@Controller('v1/admin/payments')
@UseGuards(AdminGuard)
export class PaymentsAdminController {
  constructor(private readonly deposits: DepositService, private readonly payouts: PayoutService, private readonly control: PaymentControlService, private readonly watcher: SepoliaWatcherService) {}

  @Get() @RequirePermission('finance.read')
  @ApiOperation({ summary: 'Payment operations: pause switches, held deposits, payouts under way, hot wallet balance and watcher status.' })
  async overview() {
    const [controls, held, payouts, watcher] = await Promise.all([this.control.list(), this.deposits.held(), this.payouts.status(), this.watcher.status()]);
    return { controls, held, payouts, watcher };
  }

  @Post('deposits/:id/release') @HttpCode(200) @RequirePermission('withdrawals.approve')
  @ApiOperation({ summary: "Add a held deposit to the player's balance. Not for your own deposit." })
  release(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(DepositReleaseSchema)) b: z.infer<typeof DepositReleaseSchema>) {
    return this.deposits.release(actor(req), id, b.note);
  }

  @Put('controls/:network') @RequirePermission('withdrawals.approve')
  @ApiOperation({ summary: 'Pause or resume deposits and withdrawals on a network. Payouts already under way are still followed.' })
  setControl(@Req() req: AdminRequest, @Param('network') network: string, @Body(new ZodPipe(PaymentControlSchema)) b: z.infer<typeof PaymentControlSchema>) {
    return this.control.set(actor(req), network, b);
  }
}
