import { migrate } from '@nocta/db';
import pg from 'pg';
import { BASE_DATABASE_URL } from './db-url.js';

/** Creates the database if needed, empties it, and applies every migration. */
export async function resetDatabase(url: string) {
  const name = new URL(url).pathname.slice(1);
  const admin = new pg.Client({ connectionString: BASE_DATABASE_URL });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!exists.rowCount) await admin.query(`CREATE DATABASE "${name.replace(/"/g, '')}"`);
  await admin.end();
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.end();
  await migrate(url, () => undefined);
}
