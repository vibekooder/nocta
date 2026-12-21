export const CATEGORY_LABEL: Record<string, string> = {
  account: 'Account',
  wallet: 'Wallet',
  games: 'Games',
  bonuses: 'Bonuses',
  responsible_gambling: 'Responsible gambling',
  other: 'Other',
};

export const STATUS_TONE: Record<string, 'accent' | 'positive' | 'neutral'> = {
  open: 'accent',
  answered: 'positive',
  closed: 'neutral',
};

export interface TicketSummary { id: string; subject: string; category: string; status: string; createdAt: string; updatedAt: string; messages: number }
export interface TicketMessage { id: number; fromStaff: boolean; body: string; createdAt: string; author: string }
export interface Ticket { id: string; subject: string; category: string; status: string; createdAt: string; updatedAt: string; messages: TicketMessage[] }
