import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { MailerService } from './auth/mailer.service.js';
import { SessionGuard } from './auth/session.guard.js';
import { CsrfGuard } from './common/csrf.guard.js';
import { RateLimitGuard } from './common/rate-limit.guard.js';
import { ENV, type Env } from './config/env.js';
import { CurrenciesController } from './currencies/currencies.controller.js';
import { DbService } from './db/db.service.js';
import { DevAccountController, DevController } from './dev/dev.controller.js';
import { FairController } from './fair/fair.controller.js';
import { HealthController } from './health/health.controller.js';
import { MeController } from './me/me.controller.js';
import { MeService } from './me/me.service.js';
import { RedisService } from './redis/redis.service.js';
import { IdempotencyService } from './common/idempotency.service.js';
import { LedgerService } from './ledger/ledger.service.js';
import { ChainSimulatorService } from './wallet/chain-simulator.service.js';
import { WalletController } from './wallet/wallet.controller.js';
import { WalletService } from './wallet/wallet.service.js';
import { RgController } from './rg/rg.controller.js';
import { RgService } from './rg/rg.service.js';
import { CrashService } from './games/crash.service.js';
import { GameEngine } from './games/engine.service.js';
import { GamesController, GamesPublicController } from './games/games.controller.js';
import { GamesService } from './games/games.service.js';
import { ChatService } from './live/chat.service.js';
import { FeedService } from './live/feed.service.js';
import { ChatAdminController, ChatController, LiveController } from './live/live.controller.js';
import { LiveBus } from './live/live-bus.service.js';
import { LiveService } from './live/live.service.js';
import { CompeteAdminController, CompeteController } from './compete/compete.controller.js';
import { CompeteService } from './compete/compete.service.js';
import { SeedsService } from './games/seeds.service.js';
import { AffiliateService } from './rewards/affiliate.service.js';
import { BonusService } from './rewards/bonus.service.js';
import { RewardsController, RewardsPublicController } from './rewards/rewards.controller.js';
import { RewardsService } from './rewards/rewards.service.js';
import { AdminAuthController, AdminController } from './admin/admin.controller.js';
import { AdminAuthService } from './admin/admin-auth.service.js';
import { AdminGuard } from './admin/admin.guard.js';
import { AdminService } from './admin/admin.service.js';
import { AuditService } from './admin/audit.service.js';
import { ReconciliationService } from './ops/reconciliation.service.js';
import { HelpController, SupportController } from './support/support.controller.js';
import { ComplianceController } from './compliance/compliance.controller.js';
import { ComplianceService } from './compliance/compliance.service.js';
import { SupportService } from './support/support.service.js';
import { EVM_RPC, HttpEvmRpc, type EvmRpc } from './chain/evm-rpc.js';
import { SepoliaWatcherService } from './chain/sepolia-watcher.service.js';
import { ChainAuditService } from './payments/chain-audit.service.js';
import { DepositService } from './payments/deposit.service.js';
import { PaymentControlService } from './payments/payment-control.service.js';
import { PaymentsAdminController } from './payments/payments.controller.js';
import { PayoutService } from './payments/payout.service.js';
import { SignerClient } from './payments/signer.client.js';

@Module({})
export class AppModule {
  static forRoot(env: Env, overrides: { evmRpc?: EvmRpc } = {}): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, CurrenciesController, FairController, AuthController, MeController, WalletController, RgController, GamesPublicController, GamesController, RewardsPublicController, RewardsController, env.SANDBOX_TOOLS === 'account' ? DevAccountController : DevController,
        AdminAuthController, AdminController, HelpController, SupportController, ComplianceController, LiveController, ChatController, ChatAdminController, CompeteController, CompeteAdminController, PaymentsAdminController],
      providers: [
        { provide: ENV, useValue: env },
        DbService,
        RedisService,
        MailerService,
        AuthService,
        MeService,
        LedgerService,
        IdempotencyService,
        WalletService,
        ChainSimulatorService,
        { provide: EVM_RPC, useValue: overrides.evmRpc ?? new HttpEvmRpc(env.EVM_SEPOLIA_RPC) },
        SepoliaWatcherService,
        DepositService,
        PaymentControlService,
        SignerClient,
        PayoutService,
        ChainAuditService,
        RgService,
        SeedsService,
        GameEngine,
        GamesService,
        CrashService,
        FeedService,
        ChatService,
        LiveBus,
        LiveService,
        RewardsService,
        BonusService,
        AffiliateService,
        CompeteService,
        AuditService,
        ReconciliationService,
        ComplianceService,
        AdminAuthService,
        AdminService,
        AdminGuard,
        SupportService,
        SessionGuard,
        RateLimitGuard,
        CsrfGuard,
        { provide: APP_GUARD, useExisting: RateLimitGuard },
        { provide: APP_GUARD, useExisting: CsrfGuard },
      ],
    };
  }
}
