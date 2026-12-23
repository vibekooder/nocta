import { fromMinor } from '@nocta/contracts';

export interface NetworkInfo {
  code: string; name: string; confirmations: number; minDeposit: string; maxSandboxDeposit: string;
  minWithdrawal: string; maxWithdrawal: string; withdrawalFee: string;
  family: string; testnet: boolean; withdrawals: boolean;
}
export interface CurrencyInfo { code: string; displayCode: string; decimals: number; available: string; locked: string; bonus: string; outside: string; networks: NetworkInfo[] }
export interface WalletOverview { mode: string; currencies: CurrencyInfo[] }

/** Display amount, trimmed to at most 8 fraction digits. */
export function fmt(minor: string | bigint, decimals: number) {
  const s = fromMinor(minor, decimals, Math.min(decimals, 8));
  const [w, f] = s.split('.');
  // The sign is kept by hand: BigInt('-0') is 0, which would show -0.05 as 0.05.
  return `${s.startsWith('-') ? '-' : ''}${BigInt(w!.replace('-', '')).toLocaleString('en-US')}${f ? `.${f}` : ''}`;
}

/** Block explorer page of a transaction, for networks that have one. */
export const explorerTx = (network: string, hash: string) => (network === 'ethereum-sepolia' ? `https://eth-sepolia.blockscout.com/tx/${hash}` : null);

export function newIdempotencyKey() {
  return crypto.randomUUID();
}

/** Ledger entry kinds in words. */
export const KIND_LABEL: Record<string, string> = {
  faucet: 'Test funds', deposit: 'Deposit', withdrawal_lock: 'Withdrawal requested', withdrawal_release: 'Withdrawal cancelled', withdrawal_complete: 'Withdrawal sent',
  bet: 'Bet', payout: 'Payout', bonus: 'Bonus added', bonus_conversion: 'Bonus released', bonus_forfeit: 'Bonus removed', cashback: 'Cashback', rakeback: 'Rakeback',
  level_up: 'Level-up reward', affiliate_accrual: 'Affiliate commission', affiliate_commission: 'Affiliate commission', adjustment: 'Adjustment by support', reversal: 'Reversal', network_cost: 'Network cost',
  race: 'Race prize', challenge: 'Challenge prize', raffle: 'Raffle prize',
};
