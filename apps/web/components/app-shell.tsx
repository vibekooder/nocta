'use client';

import { RaikaLogo, RaikaMark, buttonClasses, cn } from '@nocta/ui';
import { LayoutGrid, Menu, MessageCircle, PanelLeftClose, PanelLeftOpen, Search, Wallet, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { GAMES } from '@/lib/nav';
import { ChatPanel } from './chat-panel';
import { sound } from '@/lib/sound';
import { Preloader } from './loader';
import { PrizeNotice } from './compete/prize-notice';
import { SideNav } from './side-nav';
import { SoundToggle } from './sound-toggle';
import { Art, GAME_THEME } from './game-art';
import { GameSearch, openSearch } from './game-search';
import { useLive } from './live-provider';
import { useSession } from './session-provider';
import { UserMenu } from './user-menu';
import { RealityCheck } from './reality-check';
import { WalletBalance } from './wallet-balance';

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
  const [menu, setMenu] = useState(false);
  const { me } = useSession();
  const chat = useChatPanel();
  const router = useRouter();
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', esc);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', esc); };
  }, [menu]);
  const lucky = () => {
    const others = GAMES.filter((g) => pathname !== `/casino/${g.slug}`);
    sound.coin(4); navigator.vibrate?.(18); setMenu(false);
    router.push(`/casino/${others[Math.floor(Math.random() * others.length)]!.slug}`);
  };
  // On a game page the dock stays flat, so the coin does not cover the bet button.
  const inGame = pathname.startsWith('/casino/');
  const dock = 'flex h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold';

  return (
    <div className="flex min-h-dvh">
      <Preloader />
      {/* Desktop sidebar */}
      <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col bg-raised transition-[width] duration-200 md:flex', collapsed ? 'w-[76px]' : 'w-[252px]')}>
        <div className={cn('flex h-16 shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between px-5')}>
          <Link href="/" aria-label="Raika home">{collapsed ? <RaikaMark /> : <RaikaLogo />}</Link>
          {!collapsed && (
            <button onClick={() => setCollapsed(true)} className="rounded-input p-1.5 text-ink-3 hover:bg-overlay hover:text-ink" aria-label="Collapse sidebar">
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:none]"><Suspense><SideNav collapsed={collapsed} /></Suspense></div>
        {collapsed && (
          <button onClick={() => setCollapsed(false)} className="m-3 flex h-10 shrink-0 items-center justify-center rounded-input text-ink-3 hover:bg-overlay hover:text-ink" aria-label="Expand sidebar">
            <PanelLeftOpen size={16} />
          </button>
        )}
      </aside>

      <Ambient pathname={pathname} />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar: search, then the wallet in the middle, then the player */}
        <header className="sticky top-0 z-20 flex h-[calc(64px+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] items-center justify-between gap-2 bg-canvas/85 px-3 shadow-[0_1px_0_rgb(255_255_255/0.05)] backdrop-blur-xl md:grid md:grid-cols-[1fr_auto_1fr] md:gap-3 md:px-6">
          <Link href="/" className="md:hidden" aria-label="Raika home">
            <span className={cn(me && 'hidden min-[430px]:inline')}><RaikaLogo size={28} /></span>
            {me && <span className="min-[430px]:hidden"><RaikaMark size={32} /></span>}
          </Link>
          <GameSearch className="hidden w-full max-w-[260px] md:flex" />
          {me ? (
            <div className="flex items-center rounded-input bg-raised p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
              <WalletBalance className="border-0 bg-transparent" />
              <Link href="/wallet?tab=deposit" className={buttonClasses({ size: 'sm', className: 'px-3.5 sm:px-4' })} aria-label="Wallet: deposit test funds">
                <Wallet size={16} /><span className="hidden min-[400px]:inline">Wallet</span>
              </Link>
            </div>
          ) : <span className="max-md:hidden" />}
          <div className="flex items-center justify-end gap-2">
            <SoundToggle className="size-11 rounded-input bg-raised hover:bg-overlay max-md:hidden" />
            <button onClick={chat.toggle} aria-label={chat.unread ? 'Live chat, new messages' : 'Live chat'} aria-expanded={chat.open ?? undefined}
              className="relative grid size-11 shrink-0 place-items-center rounded-input bg-raised text-ink-2 hover:bg-overlay hover:text-ink max-md:hidden">
              <MessageCircle size={19} />
              {chat.unread && <span className="absolute right-2 top-2 size-2.5 rounded-full bg-accent ring-2 ring-raised" aria-hidden />}
            </button>
            <UserMenu />
          </div>
        </header>

        <main className={cn('flex-1 px-4 pb-32 md:px-8 md:pb-12 md:pt-6', inGame ? 'pt-2' : 'pt-4')}><div key={pathname} className="animate-page">{children}</div></main>
        <RealityCheck />
        <PrizeNotice />
      </div>

      {chat.open !== false && (
        <ChatPanel onClose={chat.close} className={cn(
          'fixed inset-y-0 right-0 z-40 w-full shadow-2xl shadow-black/60 sm:w-[380px] 2xl:sticky 2xl:top-0 2xl:z-10 2xl:h-dvh 2xl:w-[320px] 2xl:shrink-0 2xl:shadow-none',
          chat.open === null ? 'hidden 2xl:flex' : 'flex max-2xl:animate-sheet',
        )} />
      )}

      {/* Phone menu: covers the page, with the dock still in reach */}
      {menu && (
        <div id="phone-menu" className="fixed inset-0 z-[25] animate-sheet overflow-y-auto overscroll-contain bg-raised px-3 pb-28 pt-3 md:hidden" onClick={(e) => { if ((e.target as Element).closest('a')) setMenu(false); }}>
          <div className="mb-3 flex items-center justify-between pl-2">
            <RaikaLogo size={28} />
            <SoundToggle className="size-11 rounded-input bg-overlay" />
          </div>
          <Suspense><SideNav /></Suspense>
        </div>
      )}

      {/* Phone dock */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 rounded-t-[22px] bg-[#171a3d]/92 pb-[env(safe-area-inset-bottom)] shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_-14px_34px_-10px_rgb(0_0_0/0.8)] backdrop-blur-xl md:hidden" aria-label="Main">
        <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="phone-menu" className={cn(dock, menu ? 'text-ink [&_svg]:text-accent' : 'text-ink-2')}>{menu ? <X size={20} /> : <Menu size={20} />}Menu</button>
        <Link href="/casino" onClick={() => setMenu(false)} aria-current={pathname === '/casino' ? 'page' : undefined} className={cn(dock, !menu && pathname.startsWith('/casino') ? 'text-ink [&_svg]:text-accent' : 'text-ink-2')}><LayoutGrid size={20} />Casino</Link>
        <button type="button" onClick={lucky} aria-label="Open a random game" className="group relative flex h-[60px] flex-col items-center justify-end pb-[9px] text-[11px] font-extrabold text-[#ffd66e]">
          {!inGame && <span className="absolute -top-7 size-[70px] rounded-full bg-accent/50 blur-lg" aria-hidden />}
          <Art name="heads" eager className={cn('absolute', inGame ? 'top-px size-10' : '-top-8 size-[72px]', 'drop-shadow-[0_8px_10px_rgb(0_0_0/0.6)] transition-transform duration-150 group-active:scale-90')} />
          Lucky
        </button>
        <button type="button" onClick={() => { setMenu(false); chat.toggle(); }} aria-label={chat.unread ? 'Live chat, new messages' : 'Live chat'} className={cn(dock, 'relative text-ink-2')}>
          <MessageCircle size={20} />Chat
          {chat.unread && <span className="absolute left-[calc(50%+6px)] top-2.5 size-2.5 rounded-full bg-accent ring-2 ring-[#171a3d]" aria-hidden />}
        </button>
        <button type="button" onClick={() => { setMenu(false); openSearch(); }} aria-label="Search games and pages" className={cn(dock, 'text-ink-2')}><Search size={20} />Search</button>
      </nav>
    </div>
  );
}
