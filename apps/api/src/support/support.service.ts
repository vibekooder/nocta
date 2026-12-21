import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../admin/audit.service.js';
import { MailerService } from '../auth/mailer.service.js';
import { DbService } from '../db/db.service.js';

const OPEN_PER_PLAYER = 5;

/** Support tickets between players and staff, plus the help-centre articles. */
@Injectable()
export class SupportService {
  constructor(private readonly db: DbService, private readonly audit: AuditService, private readonly mailer: MailerService) {}

  // ------------------------------------------------------------------ player side
  async myTickets(userId: string) {
    return this.db.query(
      `SELECT t.id, t.subject, t.category, t.status, t.created_at AS "createdAt", t.updated_at AS "updatedAt",
              (SELECT count(*)::int FROM ticket_message m WHERE m.ticket_id = t.id) AS messages
         FROM support_ticket t WHERE t.user_id = $1 ORDER BY t.updated_at DESC LIMIT 50`, [userId]);
  }

  async create(userId: string, input: { subject: string; category: string; body: string }) {
    return this.db.tx(async (c) => {
      await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [userId]);
      const open = await c.query("SELECT 1 FROM support_ticket WHERE user_id = $1 AND status <> 'closed'", [userId]);
      if ((open.rowCount ?? 0) >= OPEN_PER_PLAYER) throw new ConflictException(`You can have up to ${OPEN_PER_PLAYER} open tickets. Reply to an existing one instead.`);
      const t = (await c.query<{ id: string }>('INSERT INTO support_ticket (user_id, subject, category) VALUES ($1, $2, $3) RETURNING id', [userId, input.subject, input.category])).rows[0]!;
      await c.query('INSERT INTO ticket_message (ticket_id, author_id, from_staff, body) VALUES ($1, $2, false, $3)', [t.id, userId, input.body]);
      return { id: t.id };
    });
  }

  async ticket(id: string, userId?: string) {
    const t = await this.db.one(
      `SELECT t.id, t.user_id AS "userId", u.email, t.subject, t.category, t.status, t.created_at AS "createdAt", t.updated_at AS "updatedAt"
         FROM support_ticket t JOIN app_user u ON u.id = t.user_id WHERE t.id = $1 AND ($2::uuid IS NULL OR t.user_id = $2)`, [id, userId ?? null]);
    if (!t) throw new NotFoundException('Ticket not found');
    const messages = await this.db.query(
      `SELECT m.id::int, m.from_staff AS "fromStaff", m.body, m.created_at AS "createdAt",
              CASE WHEN m.from_staff THEN 'Raika support' ELSE 'You' END AS author
         FROM ticket_message m WHERE m.ticket_id = $1 ORDER BY m.id`, [id]);
    if (userId) delete (t as Record<string, unknown>).email;
    return { ...t, messages };
  }

  async playerReply(userId: string, id: string, body: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ status: string }>('SELECT status FROM support_ticket WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, userId]);
      if (!rows[0]) throw new NotFoundException('Ticket not found');
      await c.query('INSERT INTO ticket_message (ticket_id, author_id, from_staff, body) VALUES ($1, $2, false, $3)', [id, userId, body]);
      await c.query("UPDATE support_ticket SET status = 'open', updated_at = now() WHERE id = $1", [id]);
      return { ok: true };
    });
  }

  // ------------------------------------------------------------------ staff side
  async queue(status?: string) {
    return this.db.query(
      `SELECT t.id, t.subject, t.category, t.status, u.email, t.created_at AS "createdAt", t.updated_at AS "updatedAt",
              (SELECT count(*)::int FROM ticket_message m WHERE m.ticket_id = t.id) AS messages
         FROM support_ticket t JOIN app_user u ON u.id = t.user_id
        WHERE ($1::text IS NULL OR t.status = $1) ORDER BY t.updated_at DESC LIMIT 100`, [status || null]);
  }

  async staffReply(actor: { id: string; ip: string | null }, id: string, body: string, close = false) {
    const t = await this.db.tx(async (c) => {
      const { rows } = await c.query<{ user_id: string; subject: string; email: string }>(
        'SELECT t.user_id, t.subject, u.email FROM support_ticket t JOIN app_user u ON u.id = t.user_id WHERE t.id = $1 FOR UPDATE OF t', [id]);
      if (!rows[0]) throw new NotFoundException('Ticket not found');
      await c.query('INSERT INTO ticket_message (ticket_id, author_id, from_staff, body) VALUES ($1, $2, true, $3)', [id, actor.id, body]);
      await c.query('UPDATE support_ticket SET status = $2, assigned_to = coalesce(assigned_to, $3), updated_at = now() WHERE id = $1', [id, close ? 'closed' : 'answered', actor.id]);
      await this.audit.log({ actorId: actor.id, action: 'support.reply', targetType: 'ticket', targetId: id, ip: actor.ip, details: { close } }, c);
      return rows[0];
    });
    await this.mailer.send({
      userId: t.user_id, to: t.email, template: 'support_reply', subject: `Re: ${t.subject}`,
      body: 'Raika support replied to your ticket. Open it to read the answer.', actionPath: `/support/${id}`,
    });
    return { ok: true };
  }

  async setStatus(actor: { id: string; ip: string | null }, id: string, status: string) {
    return this.db.tx(async (c) => {
      const { rows } = await c.query('UPDATE support_ticket SET status = $2, updated_at = now() WHERE id = $1 RETURNING id', [id, status]);
      if (!rows[0]) throw new NotFoundException('Ticket not found');
      await this.audit.log({ actorId: actor.id, action: 'support.status', targetType: 'ticket', targetId: id, ip: actor.ip, details: { status } }, c);
      return { id, status };
    });
  }

  // ------------------------------------------------------------------ help centre
  async help() {
    return this.db.query(
      'SELECT slug, category, title, body, updated_at AS "updatedAt" FROM faq_article WHERE published ORDER BY sort, title');
  }

  async faq() {
    return this.db.query(
      `SELECT f.id, f.slug, f.category, f.title, f.body, f.published, f.sort, f.updated_at AS "updatedAt", u.email AS "updatedBy"
         FROM faq_article f LEFT JOIN app_user u ON u.id = f.updated_by ORDER BY f.sort, f.title`);
  }

  async saveFaq(actor: { id: string; ip: string | null }, a: { slug: string; category: string; title: string; body: string; published: boolean; sort: number }, id?: string) {
    return this.db.tx(async (c) => {
      let row;
      try {
        row = id
          ? (await c.query<{ id: string }>(
            `UPDATE faq_article SET slug = $2, category = $3, title = $4, body = $5, published = $6, sort = $7, updated_by = $8, updated_at = now()
              WHERE id = $1 RETURNING id`, [id, a.slug, a.category, a.title, a.body, a.published, a.sort, actor.id])).rows[0]
          : (await c.query<{ id: string }>(
            `INSERT INTO faq_article (slug, category, title, body, published, sort, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [a.slug, a.category, a.title, a.body, a.published, a.sort, actor.id])).rows[0];
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ConflictException({ message: 'Another article uses that address', field: 'slug' });
        throw e;
      }
      if (!row) throw new NotFoundException('Article not found');
      await this.audit.log({ actorId: actor.id, action: id ? 'faq.update' : 'faq.create', targetType: 'faq', targetId: row.id, ip: actor.ip, details: { slug: a.slug, published: a.published } }, c);
      return { id: row.id };
    });
  }
}
