/**
 * Grants an admin role to an existing account, for bootstrapping the first staff member.
 * Usage (from apps/api, with the .env loaded): node dist/cli/grant-role.js <email> <role>
 * The account still needs two-factor authentication on before it can sign in to the admin app.
 */
import pg from 'pg';
import { ADMIN_ROLES } from '@nocta/contracts';

const [email, role] = process.argv.slice(2);
if (!email || !role || !(ADMIN_ROLES as readonly string[]).includes(role)) {
  console.error(`Usage: node dist/cli/grant-role.js <email> <${ADMIN_ROLES.join('|')}>`);
  process.exit(2);
}
const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(2); }
const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  await db.query('BEGIN');
  const u = (await db.query<{ id: string; totp: boolean }>(
    `SELECT u.id, EXISTS (SELECT 1 FROM totp_secret t WHERE t.user_id = u.id AND t.confirmed_at IS NOT NULL) AS totp
       FROM app_user u WHERE u.email = $1`, [email])).rows[0];
  if (!u) throw new Error(`No account with email ${email}. Register it in the web app first.`);
  await db.query('INSERT INTO user_role (user_id, role_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u.id, role]);
  await db.query(`INSERT INTO audit_log (actor_user_id, action, target_type, target_id, details) VALUES (NULL, 'role.grant.cli', 'user', $1, $2)`,
    [u.id, { email, role }]);
  await db.query('COMMIT');
  console.log(`Granted ${role} to ${email}.${u.totp ? '' : ' They must turn on two-factor authentication before they can sign in to the admin app.'}`);
} catch (e) {
  await db.query('ROLLBACK');
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await db.end();
}
