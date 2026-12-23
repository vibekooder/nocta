import type { Env } from './env.js';

export const REAL_MONEY_MODE = 'real';
export interface Blocker { code: string; message: string }

/**
 * What stands between this build and real money. The API prints this list and stops when it is
 * started in real-money mode, and the console shows it on the go-live page. The last entry is
 * always there: real money needs a reviewed release, and no setting or approval replaces that.
 */
export function realMoneyBlockers(env: Partial<Env>, gates?: { code: string; title: string; status: string }[]): Blocker[] {
  const list: Blocker[] = [];
  const need = (ok: unknown, code: string, message: string) => { if (!ok) list.push({ code, message }); };
  need(env.LICENCE_ISSUER && env.LICENCE_NUMBER, 'licence', 'The licence issuer and number are missing (LICENCE_ISSUER, LICENCE_NUMBER). The licence must cover this website.');
  need(env.PAYMENT_PROVIDER_CONTRACT, 'provider', 'There is no payment provider contract on record (PAYMENT_PROVIDER_CONTRACT).');
  need(env.LIVE_BOTS === false, 'bots', 'The demo bots are on. Real players must only see real bets (LIVE_BOTS=false).');
  need(env.GEO_COUNTRY_HEADER, 'location', 'Visitors are not checked by location, only by the country they typed in (GEO_COUNTRY_HEADER).');
  need(env.COOKIE_SECURE, 'cookies', 'Session cookies are allowed without HTTPS (COOKIE_SECURE=true).');
  for (const g of gates ?? []) need(g.status === 'met', `gate_${g.code}`, `Go-live gate not met: ${g.title}.`);
  list.push({ code: 'release', message: 'This build has no mainnet payments, no licence notice on the site and no real identity checks. They need a separate, reviewed release.' });
  return list;
}
