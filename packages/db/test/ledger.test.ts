import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/migrate.js';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://nocta:nocta@localhost:5432/nocta_test';
const pool = new pg.Pool({ connectionString: url, max: 20 });

async function q<T extends pg.QueryResultRow = any>(sql: string, params: unknown[] = []) {
  return (await pool.query<T>(sql, params)).rows;
}

async function account(userId: string, kind: string, currency = 'ETH'): Promise<string> {
  const [row] = await q('INSERT INTO ledger_account (owner_user_id, kind, currency_code) VALUES ($1,$2,$3) RETURNING id', [userId, kind, currency]);
  return row.id;
}
async function house(kind: string, currency = 'ETH'): Promise<string> {
  const [row] = await q('SELECT id FROM ledger_account WHERE kind = $1 AND currency_code = $2 AND owner_user_id IS NULL', [kind, currency]);
  return row.id;
}
async function balance(accountId: string): Promise<bigint> {
  const [row] = await q('SELECT balance::text AS b FROM account_balance WHERE account_id = $1', [accountId]);
  return BigInt(row.b);
}

/** Posts a transaction the way the API will: one DB transaction, balance rows locked first. */
async function post(kind: string, legs: [string, bigint][], idempotencyKey?: string) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const ids = [...new Set(legs.map(([a]) => a))].sort();
    await c.query('SELECT 1 FROM account_balance WHERE account_id = ANY($1) ORDER BY account_id FOR UPDATE', [ids]);
    const [tx] = (await c.query('INSERT INTO ledger_transaction (kind, idempotency_key) VALUES ($1,$2) RETURNING id', [kind, idempotencyKey ?? null])).rows;
    for (const [acc, amount] of legs) {
      await c.query(
        'INSERT INTO ledger_entry (transaction_id, account_id, currency_code, amount) SELECT $1, $2, currency_code, $3 FROM ledger_account WHERE id = $2',
        [tx.id, acc, amount.toString()],
      );
    }
    await c.query('COMMIT');
    return tx.id as string;
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}

let userId: string;
let available: string;
let faucet: string;
let bankroll: string;

beforeAll(async () => {
  await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(url, () => undefined);
  userId = (await q("INSERT INTO app_user (email) VALUES ('player@example.test') RETURNING id"))[0].id;
  available = await account(userId, 'user_available');
  faucet = await house('sandbox_faucet');
  bankroll = await house('house_bankroll');
});
afterAll(() => pool.end());

describe('ledger invariants', () => {
  it('posts a balanced transaction and updates the cached balance', async () => {
    await post('faucet', [[faucet, -1000n], [available, 1000n]]);
    expect(await balance(available)).toBe(1000n);
    expect(await balance(faucet)).toBe(-1000n);
  });

  it('rejects an unbalanced transaction at commit', async () => {
    await expect(post('adjustment', [[faucet, -5n], [available, 6n]])).rejects.toThrow(/unbalanced/);
    expect(await balance(available)).toBe(1000n);
  });

  it('rejects overdrawing a user account', async () => {
    await expect(post('bet', [[available, -1001n], [bankroll, 1001n]])).rejects.toThrow(/balance_not_negative/);
    expect(await balance(available)).toBe(1000n);
  });

  it('rejects entries in the wrong currency', async () => {
    const btc = await house('sandbox_faucet', 'BTC');
    await expect(post('faucet', [[btc, -1n], [available, 1n]])).rejects.toThrow();
  });

  it('never allows updating or deleting ledger rows', async () => {
    await expect(q('UPDATE ledger_entry SET amount = 1')).rejects.toThrow(/append-only/);
    await expect(q('DELETE FROM ledger_entry')).rejects.toThrow(/append-only/);
    await expect(q('DELETE FROM ledger_transaction')).rejects.toThrow(/append-only/);
    await expect(q('TRUNCATE ledger_entry CASCADE')).rejects.toThrow(/append-only/);
  });

  it('enforces idempotency keys', async () => {
    await post('faucet', [[faucet, -10n], [available, 10n]], 'req-1');
    await expect(post('faucet', [[faucet, -10n], [available, 10n]], 'req-1')).rejects.toThrow(/duplicate key/);
    expect(await balance(available)).toBe(1010n);
  });

  it('prevents double spending under 50 concurrent bets', async () => {
    // balance 1010, each bet 100: exactly 10 may succeed
    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () => post('bet', [[available, -100n], [bankroll, 100n]])),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
    expect(await balance(available)).toBe(10n);
  });

  it('cached balances always equal the sum of entries', async () => {
    const rows = await q(`SELECT b.account_id FROM account_balance b
      LEFT JOIN (SELECT account_id, SUM(amount) s FROM ledger_entry GROUP BY account_id) e USING (account_id)
      WHERE b.balance <> COALESCE(e.s, 0)`);
    expect(rows).toHaveLength(0);
    const [{ total }] = await q('SELECT COALESCE(SUM(amount),0)::text AS total FROM ledger_entry');
    expect(total).toBe('0');
  });
});

describe('schema guards', () => {
  it('rejects mainnet networks and plaintext passwords', async () => {
    await expect(q("INSERT INTO network (code, name, family, is_testnet, confirmations) VALUES ('ethereum','Ethereum','evm',false,12)")).rejects.toThrow();
    await expect(q("INSERT INTO credential (user_id, password_hash) VALUES ($1, 'hunter2')", [userId])).rejects.toThrow();
  });

  it('keeps self-exclusions irreversible', async () => {
    await q("INSERT INTO rg_exclusion (user_id, kind) VALUES ($1, 'self_exclusion')", [userId]);
    await expect(q('DELETE FROM rg_exclusion')).rejects.toThrow(/append-only/);
  });

  it('hash-chains the audit log', async () => {
    await q("INSERT INTO audit_log (action, target_type, target_id) VALUES ('user.suspend', 'user', $1)", [userId]);
    await q("INSERT INTO audit_log (action) VALUES ('role.grant')");
    const rows = await q('SELECT prev_hash, row_hash FROM audit_log ORDER BY id');
    expect(rows[0].prev_hash).toBeNull();
    expect(Buffer.compare(rows[1].prev_hash, rows[0].row_hash)).toBe(0);
    await expect(q("UPDATE audit_log SET action = 'x'")).rejects.toThrow(/append-only/);
  });
});
