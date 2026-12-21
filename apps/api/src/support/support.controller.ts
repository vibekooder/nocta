import { TicketCreateSchema, TicketReplySchema } from '@nocta/contracts';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import type { AuthedRequest } from '../auth/request-context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SupportService } from './support.service.js';

@ApiTags('support')
@Controller('v1/help')
export class HelpController {
  constructor(private readonly support: SupportService) {}

  @Get()
  @ApiOperation({ summary: 'Published help-centre articles.' })
  help() { return this.support.help(); }
}

@ApiTags('support')
@Controller('v1/support/tickets')
@UseGuards(SessionGuard)
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  @ApiOperation({ summary: 'Your support tickets.' })
  list(@Req() req: AuthedRequest) { return this.support.myTickets(req.user.id); }

  @Post()
  @ApiOperation({ summary: 'Open a support ticket (up to 5 open at a time).' })
  create(@Req() req: AuthedRequest, @Body(new ZodPipe(TicketCreateSchema)) b: z.infer<typeof TicketCreateSchema>) { return this.support.create(req.user.id, b); }

  @Get(':id')
  get(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string) { return this.support.ticket(id, req.user.id); }

  @Post(':id/messages')
  reply(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(TicketReplySchema)) b: { body: string }) {
    return this.support.playerReply(req.user.id, id, b.body);
  }
}
