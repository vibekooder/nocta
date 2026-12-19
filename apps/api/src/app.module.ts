import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { RateLimitGuard } from './common/rate-limit.guard.js';
import { ENV, type Env } from './config/env.js';
import { CurrenciesController } from './currencies/currencies.controller.js';
import { DbService } from './db/db.service.js';
import { FairController } from './fair/fair.controller.js';
import { HealthController } from './health/health.controller.js';
import { RedisService } from './redis/redis.service.js';

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, CurrenciesController, FairController],
      providers: [
        { provide: ENV, useValue: env },
        DbService,
        RedisService,
        RateLimitGuard,
        { provide: APP_GUARD, useExisting: RateLimitGuard },
      ],
    };
  }
}
