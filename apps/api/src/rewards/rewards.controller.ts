import { AffiliateClaimSchema, AffiliateJoinSchema, PromoCodeSchema, RewardClaimSchema, type RewardClaimInput } from '@nocta/contracts';
import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { clientIp, type AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { IdempotencyService } from '../common/idempotency.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AffiliateService } from './affiliate.service.js';
import { BonusService } from './bonus.service.js';
import { RewardsService } from './rewards.service.js';

@ApiTags('rewards')
@Controller('v1')
export class RewardsPublicController {
  constructor(private readonly rewards: RewardsService, private readonly bonus: BonusService, private readonly affiliates: AffiliateService) {}

  @Get('vip/tiers')
  @ApiOperation({ summary: 'VIP tiers: wagered volume needed (USD equivalent), rakeback, cashback and level-up rewards.' })
  tiers() { return this.rewards.tiers(); }

  @Get('promotions')
  @ApiOperation({ summary: 'Active promotions with their full terms.' })
  promotions() { return this.bonus.promotions(); }

  @Post('ref/:code/click')
  @HttpCode(200)
  @ApiOperation({ summary: 'Records a visit to a referral link (the IP is stored only as a hash).' })
  click(@Param('code') code: string, @Req() req: Request) {
    if (!/^[a-z0-9]{4,20}$/i.test(code)) return { ok: false };
    return this.affiliates.click(code, clientIp(req));
  }
}

@ApiTags('rewards')
@Controller('v1')
@UseGuards(SessionGuard)
export class RewardsController {
  constructor(
    private readonly rewards: RewardsService,
    private readonly bonus: BonusService,
    private readonly affiliates: AffiliateService,
    private readonly idem: IdempotencyService,
  ) {}

  @Get('rewards')
  @ApiOperation({ summary: 'Your VIP tier and progress, what rakeback, cashback and level-up rewards would pay now, and past claims.' })
  async overview(@Req() req: AuthedRequest) {
    const [vip, claimable, history] = await Promise.all([this.rewards.vip(req.user.id), this.rewards.claimable(req.user.id), this.rewards.history(req.user.id)]);
    return { vip, claimable: { currencies: claimable.currencies, levelUps: claimable.levelUps }, history };
  }

  @Post('rewards/claim') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Claim rakeback or cashback in one currency, or a level-up reward. Paid to the available balance.' })
  claim(@Req() req: AuthedRequest, @Headers('idempotency-key') key: string | undefined, @Body(new ZodPipe(RewardClaimSchema)) b: RewardClaimInput) {
    return this.idem.run(req.user.id, key, { scope: 'reward', b }, () =>
      this.rewards.claim(req.user.id, b.kind, b.kind === 'level_up' ? undefined : b.currency, b.kind === 'level_up' ? b.level : undefined));
  }

  @Get('bonuses')
  @ApiOperation({ summary: 'Your bonuses with wagering progress and the terms you accepted.' })
  bonuses(@Req() req: AuthedRequest) { return this.bonus.grants(req.user.id); }

  @Post('bonuses/activate') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Activate a promotion code. Deposit matches use your latest deposit from the last 24 hours.' })
  activate(@Req() req: AuthedRequest, @Headers('idempotency-key') key: string | undefined, @Body(new ZodPipe(PromoCodeSchema)) b: { code: string }) {
    return this.idem.run(req.user.id, key, { scope: 'bonus', b }, () => this.bonus.activate(req.user.id, b.code));
  }

  @Post('bonuses/:id/forfeit') @HttpCode(200)
  @ApiOperation({ summary: 'Give up an active bonus. The bonus balance is removed; your own funds are not touched.' })
  forfeit(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string) { return this.bonus.forfeit(req.user.id, id); }

  @Get('affiliate')
  @ApiOperation({ summary: 'Your affiliate code, clicks, referrals, and commission per currency.' })
  affiliate(@Req() req: AuthedRequest) { return this.affiliates.stats(req.user.id); }

  @Post('affiliate') @HttpCode(201)
  @ApiOperation({ summary: 'Join the affiliate programme, optionally choosing your code.' })
  join(@Req() req: AuthedRequest, @Body(new ZodPipe(AffiliateJoinSchema)) b: { code?: string }) { return this.affiliates.become(req.user.id, b.code); }

  @Post('affiliate/claim') @HttpCode(201) @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Pay out the commission due in one currency to your available balance.' })
  affClaim(@Req() req: AuthedRequest, @Headers('idempotency-key') key: string | undefined, @Body(new ZodPipe(AffiliateClaimSchema)) b: { currency: string }) {
    return this.idem.run(req.user.id, key, { scope: 'aff', b }, () => this.affiliates.claim(req.user.id, b.currency));
  }
}
