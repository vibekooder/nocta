import { z } from 'zod';

export const CURRENCIES = ['BTC', 'ETH', 'USDT', 'USDC', 'SOL'] as const;
export const currency = z.enum(CURRENCIES, { error: 'Choose a currency' });
export const network = z.string().regex(/^[a-z0-9-]{3,32}$/, 'Choose a network');
/** Decimal string in display units, e.g. "0.05". Converted to integer minor units on the server. */
export const amount = z.string().trim().regex(/^\d{1,20}(\.\d{1,18})?$/, 'Enter an amount like 0.05');

export const DepositAddressSchema = z.object({ currency, network });
export const SandboxDepositSchema = z.object({ currency, network, amount });
export const WithdrawalSchema = z.object({
  currency,
  network,
  amount,
  address: z.string().trim().min(10, 'Enter a destination address').max(128),
  code: z.string().trim().max(32).optional(),
});
export type WithdrawalInput = z.infer<typeof WithdrawalSchema>;

/** "1.5" with 8 decimals -> 150000000n. Throws on too many decimals. */
export function toMinor(value: string, decimals: number): bigint {
  const [whole, frac = ''] = value.split('.');
  if (frac.length > decimals) throw new RangeError(`At most ${decimals} decimal places`);
  return BigInt(whole!) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0');
}

/** 150000000n with 8 decimals -> "1.5". */
export function fromMinor(value: bigint | string, decimals: number, maxFraction = decimals): string {
  const v = BigInt(value);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const frac = (abs % base).toString().padStart(decimals, '0').slice(0, maxFraction).replace(/0+$/, '');
  return `${neg ? '-' : ''}${abs / base}${frac ? `.${frac}` : ''}`;
}
