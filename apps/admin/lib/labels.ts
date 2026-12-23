export const PLAYER_TONE: Record<string, 'positive' | 'negative' | 'neutral' | 'sandbox'> = { active: 'positive', suspended: 'negative', self_excluded: 'sandbox', closed: 'neutral' };
export const WITHDRAWAL_TONE: Record<string, 'accent' | 'positive' | 'negative' | 'neutral' | 'info'> = {
  review: 'accent', pending: 'info', approved: 'info', sending: 'info', broadcast: 'info', completed: 'positive', rejected: 'negative', cancelled: 'neutral', failed: 'negative',
};
export const TICKET_TONE: Record<string, 'accent' | 'positive' | 'neutral'> = { open: 'accent', answered: 'positive', closed: 'neutral' };
export const CATEGORY_LABEL: Record<string, string> = {
  account: 'Account', wallet: 'Wallet', games: 'Games', bonuses: 'Bonuses', responsible_gambling: 'Responsible gambling', other: 'Other',
};
/** Why a withdrawal needs a review, and why a deposit is held. */
export const FLAG_LABEL: Record<string, string> = {
  large_amount: 'Large amount', new_account: 'New account', recent_security_change: 'Recent password or 2FA change', new_address: 'First time to this address',
  daily_total: 'Many in 24 hours', other_country: 'Asked from another country', signer_refused: 'Signer refused', destination_rejects: 'Address rejects it',
  destination_costly: 'Address needs a lot of gas', account_not_active: 'Account not active', country_not_allowed: 'Country not allowed', identity_not_verified: 'Identity not verified',
  on_a_break: 'On a break', over_deposit_limit: 'Over the deposit limit', deposits_paused: 'Deposits paused',
};
