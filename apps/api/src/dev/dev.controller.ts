import { Controller, ForbiddenException, Get, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { DbService } from '../db/db.service.js';

/** Sandbox-only helpers. Only answers requests from this machine. */
@ApiTags('sandbox')
@Controller('v1/dev')
export class DevController {
  constructor(private readonly db: DbService) {}

  @Get('mailbox')
  @ApiOperation({ summary: 'Emails the sandbox would have sent (latest 50). Local requests only.' })
  async mailbox(@Req() req: Request, @Query('to') to?: string) {
    const ip = req.socket.remoteAddress ?? '';
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) throw new ForbiddenException('The sandbox mailbox is only available on this machine');
    return this.db.query(
      `SELECT id, to_address AS "to", template, subject, body_text AS body, action_url AS "actionUrl", created_at AS "createdAt"
         FROM email_outbox WHERE ($1::text IS NULL OR to_address = $1) ORDER BY created_at DESC LIMIT 50`,
      [to ?? null],
    );
  }
}
