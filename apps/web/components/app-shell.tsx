'use client';

import { RaikaLogo, RaikaMark, buttonClasses, cn } from '@nocta/ui';
import { Gift, LayoutDashboard, LogIn, PanelLeftClose, PanelLeftOpen, Plus, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ACCOUNT_NAV, GAMES, NAV, SANDBOX_NAV } from '@/lib/nav';
import { GAME_THEME } from './game-art';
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
        'relative flex h-10 items-center gap-3 rounded-input px-3 text-sm font-medium transition-colors',
        collapsed && 'justify-center px-0',
        active ? 'bg-gradient-to-r from-accent/15 to-transparent text-ink' : 'text-ink-2 hover:bg-overlay hover:text-ink',
      )}>
      {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent" aria-hidden />}
      <Icon size={18} className={active ? 'text-accent' : undefined} />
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
    : [NAV[0], NAV[1], { href: '/promotions', label: 'Promos', icon: Gift }, NAV[2], { href: '/login', label: 'Sign in', icon: LogIn }];

  return (
    <div className="flex min-h-[calc(100dvh-29px)]">
      {/* Desktop sidebar */}
      <aside className={cn(
        'sticky top-0 hidden h-[calc(100dvh-29px)] shrink-0 flex-col border-r border-white/5 bg-raised/80 backdrop-blur-xl transition-[width] duration-200 md:flex',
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
          {!collapsed && (
            <Link href="/promotions" className="group relative mb-3 overflow-hidden rounded-card bg-brand p-3.5 text-white">
              <span className="pointer-events-none absolute -right-6 -top-6 size-20 rounded-full bg-white/20 blur-xl transition-transform duration-500 group-hover:scale-150" aria-hidden />
              <span className="flex items-center gap-2 font-display text-[13px] font-bold uppercase tracking-tight"><Gift size={15} /> Promotions</span>
              <span className="mt-1 block text-xs text-white/80">Sandbox bonuses and codes</span>
            </Link>
          )}
          {NAV.map((n) => <NavLink key={n.href} {...n} collapsed={collapsed} pathname={pathname} />)}

          {!collapsed && <div className="mt-5 px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Games</div>}
          {collapsed && <div className="mx-3 my-3 border-t border-subtle" />}
          {GAMES.map((g) => {
            const t = GAME_THEME[g.slug]!;
            const href = `/casino/${g.slug}`;
            const active = isActive(pathname, href);
            return (
              <Link key={g.slug} href={href} title={collapsed ? g.name : undefined} aria-current={active ? 'page' : undefined}
                className={cn('flex h-9 items-center gap-3 rounded-input px-3 text-sm transition-colors', collapsed && 'justify-center px-0',
                  active ? 'bg-overlay text-ink' : 'text-ink-2 hover:bg-overlay hover:text-ink')}>
                <span className="size-4 shrink-0 rounded-[5px]" style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }} aria-hidden />
                {!collapsed && g.name}
              </Link>
            );
          })}

          {me && (
            <>
              {!collapsed && <div className="mt-5 px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Account</div>}
              {collapsed && <div className="mx-3 my-3 border-t border-subtle" />}
              {ACCOUNT_NAV.map((n) => <NavLink key={n.href} {...n} collapsed={collapsed} pathname={pathname} />)}
            </>
          )}
          {!collapsed && <div className="mt-5 px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Sandbox</div>}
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
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-white/5 bg-canvas/70 px-4 backdrop-blur-xl md:px-8">
          <Link href="/" className="md:hidden" aria-label="Raika home"><RaikaLogo size={26} /></Link>
          <div className="hidden items-center gap-1 md:flex">
            {[{ href: '/casino', label: 'Casino' }, { href: '/promotions', label: 'Promotions' }, { href: '/rewards', label: 'VIP' }].map((l) => (
              <Link key={l.href} href={l.href}
                className={cn('rounded-input px-3 py-2 font-display text-[13px] font-semibold uppercase tracking-tight transition-colors',
                  isActive(pathname, l.href) ? 'text-accent' : 'text-ink-2 hover:text-ink')}>{l.label}</Link>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {me && (
              <div className="hidden items-center sm:flex">
                <WalletBalance className="rounded-r-none border-r-0" />
                <Link href="/wallet?tab=deposit" className={buttonClasses({ size: 'sm', className: 'h-9 rounded-l-none px-3' })} aria-label="Deposit test funds">
                  <Plus size={16} strokeWidth={3} /><span className="hidden lg:inline">Deposit</span>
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
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-white/5 bg-raised/90 backdrop-blur-xl md:hidden" aria-label="Main">
        {mobile.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isActive(pathname, href) ? 'page' : undefined}
            className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[10px] font-medium', isActive(pathname, href) ? 'text-accent' : 'text-ink-3')}>
            <Icon size={20} />
            <span className="max-w-full truncate px-1">{label.split(' ')[0]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
