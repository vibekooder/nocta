import { ChatMuteSchema, ChatSendSchema } from '@nocta/contracts';
import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { AdminGuard, RequirePermission, type AdminRequest } from '../admin/admin.guard.js';
import { clientIp, type AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ChatService } from './chat.service.js';
import { LiveService } from './live.service.js';

const actor = (req: AdminRequest) => ({ id: req.admin.id, ip: clientIp(req) });

@ApiTags('live')
@Controller('v1/live')
export class LiveController {
  constructor(private readonly live: LiveService) {}

  @Get()
  @ApiOperation({ summary: 'Latest bets and chat messages, all-time totals and people online. Rows with bot: true are labelled demo rounds and are not in the totals.' })
  snapshot() { return this.live.snapshot(); }

  @Get('stream')
  @ApiOperation({ summary: 'Server-sent events: hello (the snapshot), then bet, chat, chat-remove and pulse.' })
  stream(@Req() req: Request, @Res() res: Response) { return this.live.open(res, clientIp(req) ?? 'unknown', req.get('user-agent') ?? ''); }
}

@ApiTags('live')
@Controller('v1/chat')
@UseGuards(SessionGuard)
export class ChatController {
  constructor(private readonly live: LiveService) {}

  @Post('messages')
  @ApiOperation({ summary: 'Say something in the public chat. Needs a verified email and a username; links are refused.' })
  send(@Req() req: AuthedRequest, @Body(new ZodPipe(ChatSendSchema)) b: z.infer<typeof ChatSendSchema>) { return this.live.send(req.user, b.body); }
}

@ApiTags('admin')
@Controller('v1/admin/chat')
@UseGuards(AdminGuard)
export class ChatAdminController {
  constructor(private readonly live: LiveService, private readonly chat: ChatService) {}

  @Get() @RequirePermission('support.manage')
  @ApiOperation({ summary: 'The last 200 chat messages, including removed ones.' })
  list() { return this.chat.moderationList(); }

  @Post('messages/:id/remove') @HttpCode(200) @RequirePermission('support.manage')
  remove(@Req() req: AdminRequest, @Param('id', ParseIntPipe) id: number) { return this.live.removeMessage(actor(req), id); }

  @Post('players/:id/mute') @HttpCode(200) @RequirePermission('support.manage')
  @ApiOperation({ summary: 'Mute a player in chat for a number of minutes. 0 lifts the mute.' })
  mute(@Req() req: AdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(ChatMuteSchema)) b: z.infer<typeof ChatMuteSchema>) {
    return this.chat.mute(actor(req), id, b.minutes, b.reason);
  }
}
