'use client';

import { cn } from '@nocta/ui';
import { ChevronDown, CircleHelp, Clock3, Crown, Gift, Headset, Home, LayoutGrid, LifeBuoy, Radio, Share2, ShieldCheck, Sparkles, Star, Trophy, UserRound, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { ACCOUNT_NAV, SANDBOX_NAV } from '@/lib/nav';
import { SHELVES, shelf, shelfHref } from '@/lib/shelves';
import { Art, type ArtName } from './game-art';
import { useSession } from './session-provider';

interface Item { href: string; label: string; icon?: LucideIcon; art?: ArtName; count?: number }

const TOP: Item[] = [
  { href: '/', label: 'Home', icon: Home },
  { href: shelfHref('favourites'), label: 'Favourites', icon: Star },
  { href: shelfHref('recent'), label: 'Recently played', icon: Clock3 },
  { href: shelfHref('new'), label: 'New releases', icon: Sparkles },
];
const CASINO: Item[] = [
  { href: '/casino', label: 'All games', icon: LayoutGrid },
  ...SHELVES.filter((s) => s.id !== 'new').map((s) => ({ href: shelfHref(s.id), label: s.label, art: s.art, count: s.games.length })),
  { href: '/casino/crash', label: 'Crash live room', icon: Radio },
];
const REWARDS: Item[] = [
  { href: '/races', label: 'Races & raffle', icon: Trophy },
  { href: '/rewards', label: 'VIP club', icon: Crown },
  { href: '/promotions', label: 'Promotions', icon: Gift },
  { href: '/affiliate', label: 'Affiliate', icon: Share2 },
];
const ACCOUNT = ACCOUNT_NAV.filter((n) => !['/races', '/rewards', '/promotions', '/affiliate', '/support'].includes(n.href));
const HELP: Item[] = [
  { href: '/support', label: 'Support', icon: Headset },
  { href: '/help', label: 'Help centre', icon: CircleHelp },
  { href: '/fairness', label: 'Provably fair', icon: ShieldCheck },
  { href: '/responsible-gambling', label: 'Responsible gambling', icon: LifeBuoy },
];

/** The site menu: a rail on desktop (icons only when collapsed) and the body of the full-screen menu on phones. */
export function SideNav({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  const { me } = useSession();
  const pathname = usePathname();
  const view = useSearchParams().get('view');
  const active = (href: string) => {
    const [path, query] = href.split('?view=');
    if (query) return pathname === path && view === query;
    return path === '/' || path === '/casino' ? pathname === path && !view : pathname === path || pathname.startsWith(`${path}/`);
  };

  const links = (items: readonly Item[]) => items.map(({ href, label, icon: Icon, art, count }) => {
    const on = active(href);
    return (
      <Link key={href} href={href} title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined} aria-current={on ? 'page' : undefined}
        className={cn('relative flex h-11 shrink-0 items-center gap-3 rounded-[10px] px-3 text-sm font-semibold transition-colors md:h-10', collapsed && 'justify-center px-0',
          on ? 'bg-hover text-ink' : 'text-ink-2 hover:bg-overlay hover:text-ink')}>
        {on && <span className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-accent" aria-hidden />}
        {art ? <Art name={art} className="-mx-1 size-[26px]" /> : Icon && <Icon size={18} className={on ? 'text-accent' : 'text-ink-3'} />}
        {!collapsed && <><span className="truncate">{label}</span>{count !== undefined && <span className="ml-auto text-xs text-ink-3 tabular">{count}</span>}</>}
      </Link>
    );
  });
  const panel = 'flex shrink-0 flex-col gap-0.5 rounded-card bg-white/[0.035] p-1.5';
  const group = (label: string, icon: ReactNode, items: readonly Item[], open?: boolean) => {
    if (collapsed) return <div className={panel}>{links(items)}</div>;
    const here = items.some((i) => active(i.href));
    return (
      // The key reopens a group when the player moves to a page inside it.
      <details key={`${label}${here}`} open={open || here || undefined} className="group/menu shrink-0 rounded-card bg-white/[0.035] p-1.5">
        <summary className="flex h-11 cursor-pointer list-none items-center gap-3 rounded-[10px] px-3 text-sm font-bold text-ink hover:bg-overlay md:h-10 [&::-webkit-details-marker]:hidden">
          {icon}{label}
          <span className="ml-auto grid size-6 place-items-center rounded-md bg-white/8"><ChevronDown size={14} className="transition-transform group-open/menu:rotate-180" /></span>
        </summary>
        <div className="mt-0.5 flex flex-col gap-0.5">{links(items)}</div>
      </details>
    );
  };

  return (
    <nav className={cn('flex flex-col gap-2', className)} aria-label="Site menu">
      <div className={cn('grid shrink-0 gap-2', !collapsed && 'grid-cols-2')}>
        {([['slots', 'from-accent-strong to-ember'], ['originals', 'from-[#8b5cff] to-[#4a1fc4]']] as const).map(([id, tint]) => {
          const s = shelf(id); const on = view === id;
          return (
            <Link key={id} href={shelfHref(id)} title={collapsed ? s.label : undefined} aria-label={s.label} aria-current={on ? 'page' : undefined}
              className={cn('group relative overflow-hidden rounded-input bg-gradient-to-br text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]', tint, collapsed ? 'h-12' : 'h-[64px]', on && 'ring-2 ring-white/70')}>
              <Art name={s.art} eager className={cn('absolute max-w-none transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110', collapsed ? 'inset-0 size-full' : '-right-4 -top-1.5 size-[72px]')} />
              {!collapsed && <span className="absolute bottom-2 left-2.5 font-display text-[12px] font-extrabold tracking-tight [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">{s.label}</span>}
            </Link>
          );
        })}
      </div>
      <div className={panel}>{links(TOP)}</div>
      {group('Casino', <LayoutGrid size={18} className="text-accent" />, CASINO, true)}
      {group('Rewards', <Gift size={18} className="text-accent" />, REWARDS, true)}
      {me && group('Account', <UserRound size={18} className="text-accent" />, ACCOUNT)}
      <div className={panel}>{links(HELP.filter((i) => me || i.href !== '/support'))}</div>
      <div className={panel}>{links(SANDBOX_NAV)}</div>
    </nav>
  );
}
