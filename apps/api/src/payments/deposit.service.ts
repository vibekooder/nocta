import { fromMinor } from '@nocta/contracts';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type pg from 'pg';
import { AuditService } from '../admin/audit.service.js';
import { MailerService } from '../auth/mailer.service.js';
import { DbService } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { RgService } from '../rg/rg.service.js';

interface Row {
  user_id: string; currency_code: string; network_code: string; amount: string; status: string; display_code: string; decimals: number; email: string; network_name: string;
}

/** Turns confirmed outside deposits into balance, or holds them for staff when the player may not deposit. */
@Injectable()
export class DepositService {
  constructor(
    private readonly db: DbService, private readonly ledger: LedgerService, private readonly mailer: MailerService,
    private readonly rg: RgService, private readonly audit: AuditService,
  ) {}

  private async lock(c: pg.PoolClient, id: string) {
    const { rows } = await c.query<Row>(
      `SELECT d.user_id, d.currency_code, d.network_code, d.amount::text, d.status, c.display_code, c.decimals, u.email, n.name AS network_name
         FROM chain_deposit d JOIN currency c ON c.code = d.currency_code JOIN network n ON n.code = d.network_code JOIN app_user u ON u.id = d.user_id
        WHERE d.id = $1 FOR UPDATE OF d`, [id]);
    return rows[0];
  }

  private async post(c: pg.PoolClient, id: string, d: Row) {
    const available = await this.ledger.userAccount(c, d.user_id, 'user_available', d.currency_code);
    const clearing = await this.ledger.houseAccount(c, 'chain_clearing', d.currency_code);
    const amount = BigInt(d.amount);
    const tx = await this.ledger.post(c, {
      kind: 'deposit', legs: [{ accountId: clearing, amount: -amount }, { accountId: available, amount }],
      referenceType: 'chain_deposit', referenceId: id, memo: `${d.network_name} deposit`,
    });
    await c.query(`UPDATE chain_deposit SET status = 'credited', ledger_transaction_id = $2, credited_at = now() WHERE id = $1`, [id, tx]);
  }

  private async tell(d: Row, held: boolean) {
    const text = `${fromMinor(d.amount, d.decimals)} ${d.display_code}`;
    await this.mailer.send({
      userId: d.user_id, to: d.email, template: held ? 'deposit_held' : 'deposit_credited',
      subject: held ? `Deposit of ${text} is on hold` : `Deposit of ${text} credited`,
      body: held
        ? `Your deposit of ${text} on ${d.network_name} arrived, but it can't be added to your balance yet. Our team will check it. You don't need to send it again. Testnet coins have no real value.`
        : `Your deposit of ${text} on ${d.network_name} is confirmed and available. Testnet coins have no real value.`,
      actionPath: '/wallet?tab=history',
    });
  }

  /** Called once the chain has confirmed the deposit. Safe to call again: only an open deposit changes. */
  async settle(id: string, confirmations: number): Promise<'credited' | 'held' | null> {
    const done = await this.db.tx(async (c) => {
      const d = await this.lock(c, id);
      if (!d || !['detected', 'confirming'].includes(d.status)) return null;
      // One at a time per player, so two deposits cannot both fit under the same limit.
      await c.query('SELECT 1 FROM app_user WHERE id = $1 FOR UPDATE', [d.user_id]);
      await c.query('UPDATE chain_deposit SET confirmations = $2 WHERE id = $1', [id, confirmations]);
      const reasons = await this.rg.depositHoldReasons(c, d.user_id, d.currency_code, d.network_code);
      if (reasons.length) await c.query(`UPDATE chain_deposit SET status = 'held', hold_reasons = $2 WHERE id = $1`, [id, reasons]);
      else await this.post(c, id, d);
      return { d, held: reasons.length > 0 };
    });
    if (!done) return null;
    await this.tell(done.d, done.held);
    return done.held ? 'held' : 'credited';
  }

  async held() {
    return this.db.query(
      `SELECT d.id, d.user_id AS "userId", u.email, u.country_code AS country, d.amount::text, c.decimals, c.display_code AS "displayCode",
              d.network_code AS network, d.tx_hash AS "txHash", d.hold_reasons AS "holdReasons", d.detected_at AS "detectedAt"
         FROM chain_deposit d JOIN app_user u ON u.id = d.user_id JOIN currency c ON c.code = d.currency_code
        WHERE d.status = 'held' ORDER BY d.detected_at LIMIT 100`);
  }

  /** Staff decision to add a held deposit to the player's balance. A player on a break still cannot bet it, only withdraw it. */
  async release(actor: { id: string; ip: string | null }, id: string, note: string) {
    const d = await this.db.tx(async (c) => {
      const row = await this.lock(c, id);
      if (!row) throw new NotFoundException('Deposit not found');
      if (row.user_id === actor.id) throw new ForbiddenException('Another staff member must decide on your own deposit');
      if (row.status !== 'held') throw new ConflictException(`A ${row.status} deposit cannot be released`);
      await this.post(c, id, row);
      await c.query('UPDATE chain_deposit SET released_by = $2, release_note = $3 WHERE id = $1', [id, actor.id, note]);
      await this.audit.log({ actorId: actor.id, action: 'deposit.release', targetType: 'chain_deposit', targetId: id, ip: actor.ip,
        details: { userId: row.user_id, amount: row.amount, currency: row.currency_code, note } }, c);
      return row;
    });
    await this.tell(d, false);
    return { id, status: 'credited' };
  }
}
