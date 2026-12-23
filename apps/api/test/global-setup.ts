import { TEST_DATABASE_URL } from './db-url.js';
import { resetDatabase } from './reset-db.js';

/** Resets the API test database and applies every migration once per run. */
export default async function setup() {
  await resetDatabase(TEST_DATABASE_URL);
}
