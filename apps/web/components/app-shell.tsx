'use client';

import { RaikaLogo, RaikaMark, buttonClasses, cn } from '@nocta/ui';
import { ChevronDown, Gift, LayoutDashboard, LogIn, MessageCircle, PanelLeftClose, PanelLeftOpen, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ACCOUNT_NAV, GAMES, NAV, SANDBOX_NAV } from '@/lib/nav';
import { ChatPanel } from './chat-panel';
import { sound } from '@/lib/sound';
import { SoundToggle } from './sound-toggle';
import { Art, GAME_THEME, GameThumb, type ArtName } from './game-art';
import { GameSearch } from './game-search';
import { useLive } from './live-provider';
import { useSession } from './session-provider';
import { UserMenu } from './user-menu';
import { RealityCheck } from './reality-check';
import { WalletBalance } from './wallet-balance';

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({ href, label, icon: Icon, collapsed, pathname }: { href: string; label: string; icon: typeof Wallet; collapsed: boolean; pathname: string }) {
  const active = isActive(pathname, href);
  return (
    <Link href={href} title={collapsed ? label : undefined} aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-10 shrink-0 items-center gap-3 rounded-input px-3 text-sm font-semibold transition-colors',
        collapsed && 'justify-center px-0',
        active ? 'bg-hover text-ink' : 'text-ink-2 hover:bg-overlay hover:text-ink',
      )}>
      <Icon size={18} className={active ? 'text-accent' : 'text-ink-3'} />
      {!collapsed && label}
    </Link>
  );
}

const GAME_GROUPS = ([
  { label: 'Slots', art: 'market', tags: ['Slot'] },
  { label: 'Originals', art: 'dice', tags: ['Original', 'Live room'] },
  { label: 'Table games', art: 'blackjack', tags: ['Table'] },
] as { label: string; art: ArtName; tags: string[] }[]).map((g) => ({ ...g, games: GAMES.filter((x) => g.tags.includes(GAME_THEME[x.slug]?.tag ?? '')) }));

/** Two slow lights behind the page. On a game page they take that game's colours. */
function Ambient({ pathname }: { pathname: string }) {
  const t = GAME_THEME[pathname.split('/')[2] ?? ''] ?? { from: '#d01f8f', to: '#5a22e8' };
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      {[['-right-[15%] -top-[25%]', t.to, '0s'], ['bottom-[-35%] left-[5%]', `color-mix(in oklab, ${t.from} 45%, #4a1fc4)`, '-9s']].map(([pos, color, delay]) => (
        <span key={pos} className={cn('absolute aspect-square w-[75vmax] animate-drift opacity-35', pos)} style={{ background: `radial-gradient(circle, ${color}, transparent 62%)`, animationDelay: delay }} />
      ))}
    </div>
  );
}

const CHAT_KEY = 'raika:chat';

/**
 * Chat visibility. null means the visitor has not chosen: docked open where there is room (2xl), closed
 * elsewhere. Only the docked choice is remembered, so the drawer never opens over a page by itself.
 */
function useChatPanel() {
  const { chat } = useLive();
  const [open, setOpen] = useState<boolean | null>(null);
  const [unread, setUnread] = useState(false);
  const last = chat?.at(-1)?.id;
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => { if (window.innerWidth >= 1536 && localStorage.getItem(CHAT_KEY) === 'closed') setOpen(false); }, []);
  const isOpen = useCallback(() => open ?? window.innerWidth >= 1536, [open]);
  useEffect(() => {
    if (last === undefined) return;
    if (seen.current !== undefined && last > seen.current && !isOpen()) setUnread(true);
    if (isOpen()) setUnread(false);
    seen.current = last;
  }, [last, isOpen]);
  const set = useCallback((next: boolean) => {
    setOpen(next);
    if (window.innerWidth >= 1536) localStorage.setItem(CHAT_KEY, next ? 'open' : 'closed');
  }, []);
  return { open, unread, toggle: () => set(!isOpen()), close: useCallback(() => set(false), [set]) };
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { me } = useSession();
  const chat = useChatPanel();
  const router = useRouter();
  // Two links each side of the lucky button.
  const mobile = [NAV[0], NAV[1], { href: '/promotions', label: 'Promos', icon: Gift }, me ? { href: '/dashboard', label: 'Account', icon: LayoutDashboard } : { href: '/login', label: 'Sign in', icon: LogIn }];
  const lucky = () => {
    const others = GAMES.filter((g) => pathname !== `/casino/${g.slug}`);
    sound.coin(4); navigator.vibrate?.(18);
    router.push(`/casino/${others[Math.floor(Math.random() * others.length)]!.slug}`);
  };

  return (
    <div className="flex min-h-[calc(100dvh-29px)]">
      {/* Desktop sidebar */}
      <aside className={cn(
        'sticky top-0 hidden h-[calc(100dvh-29px)] shrink-0 flex-col bg-raised transition-[width] duration-200 md:flex',
        collapsed ? 'w-[72px]' : 'w-[252px]',
      )}>
        <div className={cn('flex h-16 items-center', collapsed ? 'justify-center' : 'justify-between px-5')}>
          <Link href="/" aria-label="Raika home">{collapsed ? <RaikaMark /> : <RaikaLogo />}</Link>
          {!collapsed && (
            <button onClick={() => setCollapsed(true)} className="rounded-input p-1.5 text-ink-3 hover:bg-overlay hover:text-ink" aria-label="Collapse sidebar">
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-3" aria-label="Main">
          <div className={cn('mb-3 grid shrink-0 gap-2', !collapsed && 'grid-cols-2')}>
            {([['/promotions', 'Promos', 'gift', 'from-accent-strong to-ember'], ['/rewards', 'VIP', 'crown', 'from-[#8b5cff] to-[#4a1fc4]']] as const).map(([href, label, art, tint]) => (
              <Link key={href} href={href} title={collapsed ? label : undefined} aria-label={label}
                className={cn('group relative overflow-hidden rounded-input bg-gradient-to-br text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]', tint, collapsed ? 'h-12' : 'h-[76px]')}>
                <Art name={art} className={cn('absolute max-w-none transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110', collapsed ? 'inset-0 size-full' : '-right-5 -top-3.5 size-[76px]')} />
                {!collapsed && <span className="absolute bottom-2.5 left-3 font-display text-[13px] font-extrabold tracking-tight [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">{label}</span>}
              </Link>
            ))}
          </div>
          {NAV.map((n) => <NavLink key={n.href} {...n} collapsed={collapsed} pathname={pathname} />)}

          {collapsed && <div className="mx-3 my-3 border-t border-subtle" />}
          {!collapsed && <div className="mt-5 px-3 pb-1 text-xs font-semibold text-ink-3">Games</div>}
          {GAME_GROUPS.map((group) => {
            const links = group.games.map((g) => {
              const href = `/casino/${g.slug}`;
              const active = isActive(pathname, href);
              return (
                <Link key={g.slug} href={href} title={collapsed ? g.name : undefined} aria-current={active ? 'page' : undefined}
                  className={cn('flex h-10 shrink-0 items-center gap-3 rounded-input px-2 text-sm font-semibold transition-colors', collapsed && 'justify-center px-0',
                    active ? 'bg-hover text-ink' : 'text-ink-2 hover:bg-overlay hover:text-ink')}>
                  <GameThumb slug={g.slug} className="size-7" />
                  {!collapsed && g.name}
                </Link>
              );
            });
            if (collapsed) return links;
            const here = group.games.some((g) => isActive(pathname, `/casino/${g.slug}`));
            return (
              // The key reopens a group when the player moves to a game inside it.
              <details key={`${group.label}${here}`} open={here || undefined} className="group/menu shrink-0">
                <summary className="flex h-10 cursor-pointer list-none items-center gap-3 rounded-input px-2 text-sm font-semibold text-ink-2 hover:bg-overlay hover:text-ink [&::-webkit-details-marker]:hidden">
                  <Art name={group.art} className="size-7" />
                  {group.label}
                  <span className="ml-auto text-xs text-ink-3 tabular">{group.games.length}</span>
                  <ChevronDown size={15} className="text-ink-3 transition-transform group-open/menu:rotate-180" />
                </summary>
                <div className="ml-3 flex flex-col gap-1 border-l border-subtle pl-2 pt-1">{links}</div>
              </details>
            );
          })}

          {me && (
            <>
              {!collapsed && <div className="mt-5 px-3 pb-1 text-xs font-semibold text-ink-3">Account</div>}
              {collapsed && <div className="mx-3 my-3 border-t border-subtle" />}
              {ACCOUNT_NAV.map((n) => <NavLink key={n.href} {...n} collapsed={collapsed} pathname={pathname} />)}
            </>
          )}
          {!collapsed && <div className="mt-5 px-3 pb-1 text-xs font-semibold text-ink-3">Sandbox</div>}
          {collapsed && <div className="mx-3 my-3 border-t border-subtle" />}
          {SANDBOX_NAV.map((n) => <NavLink key={n.href} {...n} collapsed={collapsed} pathname={pathname} />)}
        </nav>
        {collapsed && (
          <button onClick={() => setCollapsed(false)} className="m-3 flex h-10 items-center justify-center rounded-input text-ink-3 hover:bg-overlay hover:text-ink" aria-label="Expand sidebar">
            <PanelLeftOpen size={16} />
          </button>
        )}
      </aside>

      <Ambient pathname={pathname} />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 bg-canvas/85 px-3 shadow-[0_1px_0_rgb(255_255_255/0.05)] backdrop-blur-xl sm:gap-3 md:px-6">
          <Link href="/" className="md:hidden" aria-label="Raika home">
            <span className={cn(me && 'hidden min-[420px]:inline')}><RaikaLogo size={28} /></span>
            {me && <span className="min-[420px]:hidden"><RaikaMark size={30} /></span>}
          </Link>
          <GameSearch className="hidden w-full max-w-[300px] md:flex" />
          <div className="flex flex-1 items-center justify-end gap-2 md:gap-3">
            {me && (
              <div className="flex items-center rounded-input bg-raised p-1">
                <WalletBalance className="border-0 bg-transparent" />
                <Link href="/wallet?tab=deposit" className={buttonClasses({ size: 'sm', className: 'px-3 sm:px-4' })} aria-label="Deposit test funds">
                  <Wallet size={16} /><span className="hidden lg:inline">Deposit</span>
                </Link>
              </div>
            )}
            <SoundToggle className={cn('size-11 rounded-input bg-raised hover:bg-overlay', me ? 'max-sm:hidden' : 'max-[359px]:hidden')} />
            <button onClick={chat.toggle} aria-label={chat.unread ? 'Live chat, new messages' : 'Live chat'} aria-expanded={chat.open ?? undefined}
              className="relative grid size-11 shrink-0 place-items-center rounded-input bg-raised text-ink-2 hover:bg-overlay hover:text-ink">
              <MessageCircle size={19} />
              {chat.unread && <span className="absolute right-2 top-2 size-2.5 rounded-full bg-accent ring-2 ring-raised" aria-hidden />}
            </button>
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 px-4 pb-32 pt-6 md:px-8 md:pb-12">{children}</main>
        <RealityCheck />
      </div>

      {chat.open !== false && (
        <ChatPanel onClose={chat.close} className={cn(
          'fixed inset-y-0 right-0 z-40 w-full shadow-2xl shadow-black/60 sm:w-[380px] 2xl:sticky 2xl:top-0 2xl:z-10 2xl:h-[calc(100dvh-29px)] 2xl:w-[320px] 2xl:shrink-0 2xl:shadow-none',
          chat.open === null ? 'hidden 2xl:flex' : 'flex',
        )} />
      )}

      {/* Mobile dock */}
      <nav className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 grid grid-cols-[1fr_1fr_76px_1fr_1fr] items-center rounded-[26px] bg-[#171a3d]/88 shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_18px_40px_-8px_rgb(0_0_0/0.85)] backdrop-blur-xl md:hidden" aria-label="Main">
        {mobile.map(({ href, label, icon: Icon }, i) => (
          <Link key={href} href={href} aria-current={isActive(pathname, href) ? 'page' : undefined} style={{ gridColumn: i < 2 ? i + 1 : i + 2 }}
            className={cn('row-start-1 flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold', isActive(pathname, href) ? 'text-ink [&_svg]:text-accent' : 'text-ink-2')}>
            <Icon size={20} />
            <span className="max-w-full truncate px-1">{label}</span>
          </Link>
        ))}
        <button type="button" onClick={lucky} aria-label="Open a random game" className="group relative col-start-3 row-start-1 flex h-16 flex-col items-center justify-end pb-2 text-[11px] font-extrabold text-[#ffd66e]">
          <span className="absolute -top-7 size-[70px] rounded-full bg-accent/50 blur-lg" aria-hidden />
          <Art name="heads" eager className="absolute -top-8 size-[76px] drop-shadow-[0_8px_10px_rgb(0_0_0/0.6)] transition-transform duration-150 group-active:scale-90" />
          Lucky
        </button>
      </nav>
    </div>
  );
}
