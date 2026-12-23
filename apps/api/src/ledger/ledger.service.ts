import { BadRequestException, Injectable } from '@nestjs/common';
import type { Queryable } from '../db/db.service.js';

export type UserAccountKind = 'user_available' | 'user_locked' | 'user_bonus';
export type HouseAccountKind = 'house_bankroll' | 'house_fees' | 'promotions_expense' | 'affiliate_payable' | 'sandbox_faucet' | 'chain_clearing' | 'network_costs';

export interface Leg { accountId: string; amount: bigint }
export interface Posting {
  kind: string;
  legs: Leg[];
  referenceType?: string;
  referenceId?: string;
  memo?: string;
  createdBy?: string;
  reversesId?: string;
}

export class InsufficientFunds extends BadRequestException {
  constructor() { super({ message: 'Insufficient balance', code: 'insufficient_funds' }); }
}

/**
 * The only code path that writes ledger entries. Callers pass an open transaction client,
 * so a posting commits or rolls back together with the business record it belongs to.
 * PostgreSQL enforces the rest: entries sum to zero, user balances stay >= 0, rows are immutable.
 */
@Injectable()
export class LedgerService {
  async userAccount(c: Queryable, userId: string, kind: UserAccountKind, currency: string): Promise<string> {
    await c.query(
      `INSERT INTO ledger_account (owner_user_id, kind, currency_code) VALUES ($1, $2, $3)
       ON CONFLICT (owner_user_id, kind, currency_code) WHERE owner_user_id IS NOT NULL DO NOTHING`,
      [userId, kind, currency],
    );
    const { rows } = await c.query<{ id: string }>(
      'SELECT id FROM ledger_account WHERE owner_user_id = $1 AND kind = $2 AND currency_code = $3', [userId, kind, currency],
    );
    return rows[0]!.id;
  }

  async houseAccount(c: Queryable, kind: HouseAccountKind, currency: string): Promise<string> {
    const { rows } = await c.query<{ id: string }>(
      'SELECT id FROM ledger_account WHERE owner_user_id IS NULL AND kind = $1 AND currency_code = $2', [kind, currency],
    );
    if (!rows[0]) throw new Error(`missing house account ${kind}/${currency}`);
    return rows[0].id;
  }

  async post(c: Queryable, p: Posting): Promise<string> {
    const legs = p.legs.filter((l) => l.amount !== 0n);
    if (legs.length < 2) throw new Error('a posting needs at least two non-zero legs');
    if (legs.reduce((s, l) => s + l.amount, 0n) !== 0n) throw new Error('posting legs must sum to zero');
    // Lock every touched balance row in a fixed order, so concurrent postings cannot deadlock or interleave.
    const ids = [...new Set(legs.map((l) => l.accountId))].sort();
    await c.query('SELECT 1 FROM account_balance WHERE account_id = ANY($1::uuid[]) ORDER BY account_id FOR UPDATE', [ids]);
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO ledger_transaction (kind, reference_type, reference_id, memo, created_by, reverses_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [p.kind, p.referenceType ?? null, p.referenceId ?? null, p.memo ?? null, p.createdBy ?? null, p.reversesId ?? null],
    );
    const txId = rows[0]!.id;
    try {
      for (const leg of legs) {
        await c.query(
          `INSERT INTO ledger_entry (transaction_id, account_id, currency_code, amount)
           SELECT $1, id, currency_code, $3 FROM ledger_account WHERE id = $2`,
          [txId, leg.accountId, leg.amount.toString()],
        );
      }
    } catch (err) {
      if ((err as { constraint?: string }).constraint === 'balance_not_negative') throw new InsufficientFunds();
      throw err;
    }
    return txId;
  }

  async balance(c: Queryable, accountId: string): Promise<bigint> {
    const { rows } = await c.query<{ b: string }>('SELECT balance::text AS b FROM account_balance WHERE account_id = $1', [accountId]);
    return BigInt(rows[0]?.b ?? '0');
  }
}
