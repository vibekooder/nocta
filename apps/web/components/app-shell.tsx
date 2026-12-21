'use client';

import { RaikaLogo, RaikaMark, buttonClasses, cn } from '@nocta/ui';
import { Gift, LayoutDashboard, LogIn, PanelLeftClose, PanelLeftOpen, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ACCOUNT_NAV, GAMES, NAV, SANDBOX_NAV } from '@/lib/nav';
import { Art, GameThumb } from './game-art';
import { GameSearch } from './game-search';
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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { me } = useSession();
  const mobile = me
    ? [NAV[0], NAV[1], { href: '/wallet', label: 'Wallet', icon: Wallet }, { href: '/promotions', label: 'Promos', icon: Gift }, { href: '/dashboard', label: 'Account', icon: LayoutDashboard }]
    : [NAV[0], NAV[1], { href: '/promotions', label: 'Promos', icon: Gift }, { ...NAV[2], label: 'Fairness' }, { href: '/login', label: 'Sign in', icon: LogIn }];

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

          {!collapsed && <div className="mt-5 px-3 pb-1 text-xs font-semibold text-ink-3">Games</div>}
          {collapsed && <div className="mx-3 my-3 border-t border-subtle" />}
          {GAMES.map((g) => {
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
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 px-4 pb-24 pt-6 md:px-8 md:pb-12">{children}</main>
        <RealityCheck />
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-raised shadow-[0_-10px_30px_-10px_rgb(0_0_0/0.8)] md:hidden" aria-label="Main">
        {mobile.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isActive(pathname, href) ? 'page' : undefined}
            className={cn('relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold', isActive(pathname, href) ? 'text-ink before:absolute before:top-0 before:h-[3px] before:w-10 before:rounded-b-full before:bg-accent [&_svg]:text-accent' : 'text-ink-3')}>
            <Icon size={20} />
            <span className="max-w-full truncate px-1">{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
