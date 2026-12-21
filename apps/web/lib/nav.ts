import { CircleHelp, Headset, Crown, Gift, History, Share2, Home, LayoutDashboard, Wallet, LayoutGrid, LifeBuoy, Mail, Palette, Settings, ShieldCheck } from 'lucide-react';

export const NAV = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/casino', label: 'Casino', icon: LayoutGrid },
  { href: '/fairness', label: 'Provably fair', icon: ShieldCheck },
  { href: '/responsible-gambling', label: 'Responsible gambling', icon: LifeBuoy },
  { href: '/help', label: 'Help centre', icon: CircleHelp },
] as const;

export const ACCOUNT_NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
  { href: '/bets', label: 'Bets', icon: History },
  { href: '/rewards', label: 'VIP & rewards', icon: Crown },
  { href: '/promotions', label: 'Promotions', icon: Gift },
  { href: '/affiliate', label: 'Affiliate', icon: Share2 },
  { href: '/support', label: 'Support', icon: Headset },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

export const SANDBOX_NAV = [
  { href: '/sandbox/mailbox', label: 'Sandbox mailbox', icon: Mail },
  { href: '/design', label: 'Design system', icon: Palette },
] as const;

export const SLOTS = ['market', 'yarn', 'catwalk'] as const;

export const GAMES = [
  { slug: 'market', name: 'Midnight Market', blurb: 'Tumbling slot with lanterns that multiply and nine free spins.' },
  { slug: 'yarn', name: 'Yarn Burst', blurb: 'Cluster slot where every burst raises the multiplier.' },
  { slug: 'catwalk', name: 'Cat Walk', blurb: 'Ten-line slot with a wild cat that walks across the reels.' },
  { slug: 'dice', name: 'Dice', blurb: 'Roll over or under a target you choose.' },
  { slug: 'crash', name: 'Crash', blurb: 'Cash out before the multiplier stops.' },
  { slug: 'mines', name: 'Mines', blurb: 'Reveal gems on a 5×5 grid, avoid the mines.' },
  { slug: 'plinko', name: 'Plinko', blurb: 'Drop a ball through 8 to 16 rows of pins.' },
  { slug: 'limbo', name: 'Limbo', blurb: 'Pick a target multiplier and see if it lands.' },
  { slug: 'blackjack', name: 'Blackjack', blurb: 'Classic 21 against the dealer.' },
  { slug: 'roulette', name: 'Roulette', blurb: 'Single-zero European wheel.' },
  { slug: 'coinflip', name: 'Coinflip', blurb: 'Heads or tails at 1.98×.' },
  { slug: 'baccarat', name: 'Baccarat', blurb: 'Player, banker or tie.' },
  { slug: 'keno', name: 'Keno', blurb: 'Pick up to ten numbers and match the draw.' },
  { slug: 'wheel', name: 'Wheel', blurb: 'Choose the risk and spin.' },
  { slug: 'hilo', name: 'Hilo', blurb: 'Will the next card be higher or lower?' },
  { slug: 'towers', name: 'Towers', blurb: 'Climb eight rows and dodge the bombs.' },
  { slug: 'street', name: 'Street Cat', blurb: 'Cross lane by lane before a car comes.' },
] as const;
