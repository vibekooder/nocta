import { CircleHelp, Headset, Crown, Gift, History, Share2, Home, LayoutDashboard, Wallet, LayoutGrid, LifeBuoy, Mail, Palette, Settings, ShieldCheck, Trophy } from 'lucide-react';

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
  { href: '/races', label: 'Races & raffle', icon: Trophy },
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

export const SLOTS = ['storm', 'ember', 'abyss', 'market', 'yarn', 'catwalk', 'temple', 'haul', 'ways', 'triple'] as const;

export const GAMES = [
  { slug: 'storm', name: 'Stormclaw', blurb: 'A storm cat throws lightning that turns symbols into multiplier orbs.' },
  { slug: 'ember', name: 'Ember Wyrm', blurb: 'A dragon sets whole reels on fire across 4,096 ways.' },
  { slug: 'abyss', name: 'Abyss Eight', blurb: 'A kraken sweeps the board while glowing cells double up.' },
  { slug: 'market', name: 'Midnight Market', blurb: 'Tumbling slot with lanterns that multiply and nine free spins.' },
  { slug: 'yarn', name: 'Yarn Burst', blurb: 'Cluster slot where every burst raises the multiplier.' },
  { slug: 'catwalk', name: 'Cat Walk', blurb: 'Ten-line slot with a wild cat that walks across the reels.' },
  { slug: 'temple', name: 'Cat Temple', blurb: 'Golden idols open free spins with a symbol that grows.' },
  { slug: 'haul', name: 'Golden Haul', blurb: 'Coins stick and respin until the board is full.' },
  { slug: 'ways', name: 'Rooftop Ways', blurb: '1,024 ways to win, with moonlit free spins.' },
  { slug: 'triple', name: 'Triple Paw', blurb: 'Classic three-reel slot with boosted full boards.' },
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
  { slug: 'race', name: 'Cat Race', blurb: 'Back one of six cats and watch them run.' },
  { slug: 'crates', name: 'Crates', blurb: 'Open a mystery crate with prizes up to 1,000×.' },
  { slug: 'balloon', name: 'Balloon', blurb: 'Pump it up and collect before it bursts.' },
  { slug: 'alley', name: 'Snake Alley', blurb: 'Roll two dice and stay clear of the snakes.' },
  { slug: 'rps', name: 'Paw Paper Scissors', blurb: 'Every win doubles up, and draws are free.' },
  { slug: 'cups', name: 'Fish Cups', blurb: 'Find the fish under the cups, eight times over.' },
  { slug: 'gems', name: 'Gems', blurb: 'Five gems, and matching colours pay.' },
  { slug: 'scratch', name: 'Lucky Scratch', blurb: 'Scratch the card and match three symbols.' },
  { slug: 'bigsix', name: 'Big Six', blurb: 'Pick a symbol on the big money wheel.' },
  { slug: 'poker', name: 'Video Poker', blurb: 'Jacks or better with the full 9/6 pay table.' },
  { slug: 'sicbo', name: 'Sic Bo', blurb: 'Bet on how three dice will land.' },
  { slug: 'versus', name: 'Cat vs Dog', blurb: 'One card each. The higher card wins.' },
] as const;
