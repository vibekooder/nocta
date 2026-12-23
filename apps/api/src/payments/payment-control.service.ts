import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../admin/audit.service.js';
import { DbService, type Queryable } from '../db/db.service.js';

export interface Control { deposits_paused: boolean; withdrawals_paused: boolean; reason: string | null }

/** Per-network switches. A safety check can pause; only staff can resume. */
@Injectable()
export class PaymentControlService {
  constructor(private readonly db: DbService, private readonly audit: AuditService) {}

  async get(network: string, c: Queryable = this.db.pool): Promise<Control> {
    const r = await this.db.one<Control>('SELECT deposits_paused, withdrawals_paused, reason FROM payment_control WHERE network_code = $1', [network], c);
    // A network without a row was never set up for payments.
    return r ?? { deposits_paused: true, withdrawals_paused: true, reason: 'Not set up' };
  }

  async assertOpen(network: string, what: 'deposits' | 'withdrawals') {
    if ((await this.get(network))[`${what}_paused`]) {
      throw new ForbiddenException({ message: `${what === 'deposits' ? 'Deposits' : 'Withdrawals'} on this network are paused right now. Your balance is safe; try again later.`, code: 'payments_paused' });
    }
  }

  /** Stops new sends after something that should never happen. Keeps the first reason. */
  async trip(network: string, reason: string) {
    const rows = await this.db.query(
      `UPDATE payment_control SET withdrawals_paused = true, reason = $2, updated_by = NULL, updated_at = now()
        WHERE network_code = $1 AND NOT withdrawals_paused RETURNING network_code`, [network, reason.slice(0, 500)]);
    if (rows.length) await this.audit.log({ actorId: null, action: 'payments.auto_pause', targetType: 'network', targetId: network, details: { reason } });
  }

  async list() {
    return this.db.query(
      `SELECT p.network_code AS network, n.name, p.deposits_paused AS "depositsPaused", p.withdrawals_paused AS "withdrawalsPaused", p.reason,
              u.email AS "updatedBy", p.updated_at AS "updatedAt"
         FROM payment_control p JOIN network n ON n.code = p.network_code LEFT JOIN app_user u ON u.id = p.updated_by
        WHERE EXISTS (SELECT 1 FROM currency_network cn WHERE cn.network_code = p.network_code AND cn.enabled) ORDER BY n.name`);
  }

  async set(actor: { id: string; ip: string | null }, network: string, b: { depositsPaused: boolean; withdrawalsPaused: boolean; reason: string }) {
    return this.db.tx(async (c) => {
      const before = (await c.query('SELECT deposits_paused, withdrawals_paused, reason FROM payment_control WHERE network_code = $1 FOR UPDATE', [network])).rows[0];
      if (!before) throw new NotFoundException('Network not found');
      await c.query('UPDATE payment_control SET deposits_paused = $2, withdrawals_paused = $3, reason = $4, updated_by = $5, updated_at = now() WHERE network_code = $1',
        [network, b.depositsPaused, b.withdrawalsPaused, b.reason, actor.id]);
      await this.audit.log({ actorId: actor.id, action: 'payments.control', targetType: 'network', targetId: network, ip: actor.ip, details: { before, after: b } }, c);
      return { network, ...b };
    });
  }
}
