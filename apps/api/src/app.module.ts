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
import { DevController } from './dev/dev.controller.js';
import { FairController } from './fair/fair.controller.js';
import { HealthController } from './health/health.controller.js';
import { MeController } from './me/me.controller.js';
import { MeService } from './me/me.service.js';
import { RedisService } from './redis/redis.service.js';

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, CurrenciesController, FairController, AuthController, MeController, DevController],
      providers: [
        { provide: ENV, useValue: env },
        DbService,
        RedisService,
        MailerService,
        AuthService,
        MeService,
        SessionGuard,
        RateLimitGuard,
        CsrfGuard,
        { provide: APP_GUARD, useExisting: RateLimitGuard },
        { provide: APP_GUARD, useExisting: CsrfGuard },
      ],
    };
  }
}
