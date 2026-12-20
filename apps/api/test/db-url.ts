/**
 * API tests use their own database (nocta_api_test on the same server as the dev database),
 * so they never touch dev data and can drive the Crash clock freely.
 */
export const BASE_DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://nocta:nocta@localhost:5432/nocta';
export const TEST_DATABASE_URL = process.env.API_TEST_DATABASE_URL ?? (() => {
  const u = new URL(BASE_DATABASE_URL);
  u.pathname = '/nocta_api_test';
  return u.toString();
})();
