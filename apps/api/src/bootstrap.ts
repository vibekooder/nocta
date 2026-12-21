import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';
import type { EvmRpc } from './chain/sepolia-watcher.service.js';

/** `overrides.evmRpc` lets tests run the Sepolia watcher against a fake chain. */
export async function createApp(env: Env, overrides: { evmRpc?: EvmRpc } = {}) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env, overrides), { logger: ['error', 'warn', 'log'] });
  // The web app proxies /api to this server, so trust X-Forwarded-For from loopback only.
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();

  const doc = new DocumentBuilder()
    .setTitle('Raika API')
    .setDescription('Sandbox API. Demo funds only; real-money operations do not exist in this build.')
    .setVersion('0.1.0')
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, doc));
  return app;
}
