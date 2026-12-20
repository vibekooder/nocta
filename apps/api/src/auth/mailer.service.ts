import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { DbService, type Queryable } from '../db/db.service.js';

export interface Mail {
  userId?: string;
  to: string;
  template: string;
  subject: string;
  body: string;
  actionPath?: string;
}

/**
 * Sandbox mailer: writes to email_outbox and the log. Nothing leaves the machine.
 * A real provider (Postmark, SES) replaces `deliver` later without touching callers.
 */
@Injectable()
export class MailerService {
  private readonly log = new Logger('Mailer');
  constructor(private readonly db: DbService, @Inject(ENV) private readonly env: Env) {}

  async send(mail: Mail, client?: Queryable) {
    const actionUrl = mail.actionPath ? new URL(mail.actionPath, this.env.PUBLIC_WEB_URL).toString() : null;
    await this.db.query(
      `INSERT INTO email_outbox (user_id, to_address, template, subject, body_text, action_url, sent_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())`,
      [mail.userId ?? null, mail.to, mail.template, mail.subject, mail.body, actionUrl],
      client,
    );
    this.log.log(`[sandbox mail] to=${mail.to} template=${mail.template}`);
  }
}
