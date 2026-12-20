import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { MailerService } from '../auth/mailer.service.js';
import { ENV, type Env } from '../config/env.js';
import { DbService } from '../db/db.service.js';
import { LedgerService } from '../ledger/ledger.service.js';

/**
 * A pretend blockchain for the sandbox. Each "block" adds one confirmation to every open
 * deposit and broadcast withdrawal. Deposits are credited once they reach their network's
 * confirmation threshold; withdrawals settle once their broadcast transaction confirms.
 * Real testnet watchers implement the same two steps against an RPC node.
 */
@Injectable()
export class ChainSimulatorService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ChainSimulator');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly mailer: MailerService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    if (this.env.SIM_BLOCK_MS > 0) {
      this.timer = setInterval(() => void this.tick().catch((e) => this.log.error(e)), this.env.SIM_BLOCK_MS);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Mines one simulated block. Returns what changed (used by tests). */
  async tick() {
    if (this.running) return { credited: 0, completed: 0 };
    this.running = true;
    try {
      const credited = await this.advanceDeposits();
      const completed = await this.advanceWithdrawals();
      return { credited, completed };
    } finally {
      this.running = false;
    }
  }

  private async advanceDeposits() {
    const ready = await this.db.query<{ id: string }>(
      `UPDATE chain_deposit SET confirmations = confirmations + 1,
              status = CASE WHEN status = 'detected' THEN 'confirming' ELSE status END
        WHERE status IN ('detected', 'confirming') AND network_code = 'simulated'
        RETURNING id, confirmations >= required_confirmations AS ready`,
    ).then((rows) => (rows as unknown as { id: string; ready: boolean }[]).filter((r) => r.ready));
    let credited = 0;
    for (const { id } of ready) if (await this.credit(id)) credited++;
    return credited;
  }

  private async credit(depositId: string): Promise<boolean> {
    const done = await this.db.tx(async (c) => {
      const { rows } = await c.query<{ user_id: string; currency_code: string; amount: string; status: string; display_code: string; decimals: number; email: string }>(
        `SELECT d.user_id, d.currency_code, d.amount::text, d.status, c.display_code, c.decimals, u.email
           FROM chain_deposit d JOIN currency c ON c.code = d.currency_code JOIN app_user u ON u.id = d.user_id
          WHERE d.id = $1 FOR UPDATE OF d`, [depositId],
      );
      const d = rows[0];
      if (!d || d.status === 'credited') return null;
      const available = await this.ledger.userAccount(c, d.user_id, 'user_available', d.currency_code);
      const faucet = await this.ledger.houseAccount(c, 'sandbox_faucet', d.currency_code);
      const amount = BigInt(d.amount);
      const tx = await this.ledger.post(c, {
        kind: 'deposit', legs: [{ accountId: faucet, amount: -amount }, { accountId: available, amount }],
        referenceType: 'chain_deposit', referenceId: depositId, memo: 'Sandbox faucet deposit (simulated chain)',
      });
      await c.query(`UPDATE chain_deposit SET status = 'credited', ledger_transaction_id = $2, credited_at = now() WHERE id = $1`, [depositId, tx]);
      return d;
    });
    if (done) {
      const { fromMinor } = await import('@nocta/contracts');
      await this.mailer.send({
        userId: done.user_id, to: done.email, template: 'deposit_credited',
        subject: `Deposit of ${fromMinor(done.amount, done.decimals)} ${done.display_code} credited`,
        body: `Your deposit of ${fromMinor(done.amount, done.decimals)} ${done.display_code} is confirmed and available. These are sandbox test funds with no real value.`,
        actionPath: '/wallet',
      });
    }
    return Boolean(done);
  }

  private async advanceWithdrawals() {
    // Approved withdrawals get "broadcast" with a simulated transaction hash.
    await this.db.query(
      `UPDATE withdrawal_request SET status = 'broadcast', tx_hash = 'simtx_' || encode(gen_random_bytes(16), 'hex'), updated_at = now()
        WHERE status = 'approved' AND network_code = 'simulated'`,
    );
    const ready = (await this.db.query<{ id: string; ready: boolean }>(
      `UPDATE withdrawal_request SET confirmations = confirmations + 1, updated_at = now()
        WHERE status = 'broadcast' AND network_code = 'simulated'
        RETURNING id, confirmations >= required_confirmations AS ready`,
    )).filter((r) => r.ready);
    let completed = 0;
    for (const { id } of ready) {
      const ok = await this.db.tx(async (c) => {
        const { rows } = await c.query<{ user_id: string; currency_code: string; amount: string; fee: string; status: string }>(
          'SELECT user_id, currency_code, amount::text, fee::text, status FROM withdrawal_request WHERE id = $1 FOR UPDATE', [id],
        );
        const w = rows[0];
        if (!w || w.status !== 'broadcast') return false;
        const locked = await this.ledger.userAccount(c, w.user_id, 'user_locked', w.currency_code);
        const clearing = await this.ledger.houseAccount(c, 'chain_clearing', w.currency_code);
        const fees = await this.ledger.houseAccount(c, 'house_fees', w.currency_code);
        const amount = BigInt(w.amount), fee = BigInt(w.fee);
        const tx = await this.ledger.post(c, {
          kind: 'withdrawal_complete',
          legs: [{ accountId: locked, amount: -(amount + fee) }, { accountId: clearing, amount }, { accountId: fees, amount: fee }],
          referenceType: 'withdrawal', referenceId: id, memo: 'Withdrawal sent (simulated chain)',
        });
        await c.query(`UPDATE withdrawal_request SET status = 'completed', settle_transaction_id = $2, updated_at = now() WHERE id = $1`, [id, tx]);
        return true;
      });
      if (ok) completed++;
    }
    return completed;
  }

  /** Throwaway sim address, handy for trying withdrawals. */
  static randomAddress() {
    return `sim1${randomBytes(19).toString('hex')}`;
  }
}
