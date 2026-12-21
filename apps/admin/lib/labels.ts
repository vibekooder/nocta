export const PLAYER_TONE: Record<string, 'positive' | 'negative' | 'neutral' | 'sandbox'> = { active: 'positive', suspended: 'negative', self_excluded: 'sandbox', closed: 'neutral' };
export const WITHDRAWAL_TONE: Record<string, 'accent' | 'positive' | 'negative' | 'neutral' | 'info'> = {
  review: 'accent', pending: 'info', approved: 'info', broadcast: 'info', completed: 'positive', rejected: 'negative', cancelled: 'neutral', failed: 'negative',
};
export const TICKET_TONE: Record<string, 'accent' | 'positive' | 'neutral'> = { open: 'accent', answered: 'positive', closed: 'neutral' };
export const CATEGORY_LABEL: Record<string, string> = {
  account: 'Account', wallet: 'Wallet', games: 'Games', bonuses: 'Bonuses', responsible_gambling: 'Responsible gambling', other: 'Other',
};
