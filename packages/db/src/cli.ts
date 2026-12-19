import { migrate } from './migrate.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set (copy .env.example to .env)');
  process.exit(1);
}
migrate(url).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
