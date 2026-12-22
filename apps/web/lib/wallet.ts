import { fromMinor } from '@nocta/contracts';

export interface NetworkInfo {
  code: string; name: string; confirmations: number; minDeposit: string; maxSandboxDeposit: string;
  minWithdrawal: string; maxWithdrawal: string; withdrawalFee: string;
  family: string; testnet: boolean; withdrawals: boolean;
}
export interface CurrencyInfo { code: string; displayCode: string; decimals: number; available: string; locked: string; bonus: string; networks: NetworkInfo[] }
export interface WalletOverview { mode: string; currencies: CurrencyInfo[] }

/** Display amount, trimmed to at most 8 fraction digits. */
export function fmt(minor: string | bigint, decimals: number) {
  const s = fromMinor(minor, decimals, Math.min(decimals, 8));
  const [w, f] = s.split('.');
  // The sign is kept by hand: BigInt('-0') is 0, which would show -0.05 as 0.05.
  return `${s.startsWith('-') ? '-' : ''}${BigInt(w!.replace('-', '')).toLocaleString('en-US')}${f ? `.${f}` : ''}`;
}

export function newIdempotencyKey() {
  return crypto.randomUUID();
}
