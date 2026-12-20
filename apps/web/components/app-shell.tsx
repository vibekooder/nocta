'use client';

import { NoctaLogo, NoctaMark, cn } from '@nocta/ui';
import { LayoutDashboard, LogIn, PanelLeftClose, PanelLeftOpen, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ACCOUNT_NAV, NAV, SANDBOX_NAV } from '@/lib/nav';
import { useSession } from './session-provider';
import { UserMenu } from './user-menu';
import { RealityCheck } from './reality-check';
import { WalletBalance } from './wallet-balance';

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { me } = useSession();
  const groups = [
    { title: null, items: NAV },
    ...(me ? [{ title: 'Account', items: ACCOUNT_NAV }] : []),
    { title: 'Sandbox', items: SANDBOX_NAV },
  ];
  const mobile = me
    ? [NAV[0], NAV[1], { href: '/wallet', label: 'Wallet', icon: Wallet }, { href: '/dashboard', label: 'Account', icon: LayoutDashboard }, { ...NAV[2], label: 'Fair' }]
    : [NAV[0], NAV[1], NAV[2], { href: '/login', label: 'Sign in', icon: LogIn }, NAV[3]];

  return (
    <div className="flex min-h-[calc(100dvh-29px)]">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-[calc(100dvh-29px)] shrink-0 flex-col border-r border-subtle bg-raised transition-[width] duration-200 md:flex',
          collapsed ? 'w-[68px]' : 'w-[248px]',
        )}
      >
        <div className={cn('flex h-16 items-center border-b border-subtle', collapsed ? 'justify-center' : 'justify-between px-5')}>
          <Link href="/" aria-label="Nocta home">{collapsed ? <NoctaMark /> : <NoctaLogo />}</Link>
          {!collapsed && (
            <button onClick={() => setCollapsed(true)} className="rounded-input p-1.5 text-ink-3 hover:bg-overlay hover:text-ink" aria-label="Collapse sidebar">
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3" aria-label="Main">
          {groups.map((g) => (
            <div key={g.title ?? 'main'} className="flex flex-col gap-1">
              {g.title && !collapsed && <div className="mt-4 px-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-ink-3">{g.title}</div>}
              {g.title && collapsed && <div className="mx-3 my-3 border-t border-subtle" />}
              {g.items.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  title={collapsed ? label : undefined}
                  aria-current={isActive(pathname, href) ? 'page' : undefined}
                  className={cn(
                    'flex h-10 items-center gap-3 rounded-input px-3 text-sm transition-colors',
                    collapsed && 'justify-center px-0',
                    isActive(pathname, href) ? 'bg-overlay text-ink' : 'text-ink-2 hover:bg-overlay/60 hover:text-ink',
                  )}
                >
                  <Icon size={18} className={isActive(pathname, href) ? 'text-accent' : undefined} />
                  {!collapsed && label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        {collapsed && (
          <button onClick={() => setCollapsed(false)} className="m-3 flex h-10 items-center justify-center rounded-input text-ink-3 hover:bg-overlay hover:text-ink" aria-label="Expand sidebar">
            <PanelLeftOpen size={16} />
          </button>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-subtle bg-canvas/85 px-4 backdrop-blur md:px-8">
          <Link href="/" className="md:hidden" aria-label="Nocta home"><NoctaLogo /></Link>
          <div className="hidden text-sm text-ink-3 md:block">Premium, provably fair, sandbox build</div>
          <div className="flex items-center gap-2">
            <WalletBalance className="hidden sm:flex" />
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 px-4 pb-24 pt-6 md:px-8 md:pb-12">{children}</main>
        <RealityCheck />
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-subtle bg-raised/95 backdrop-blur md:hidden" aria-label="Main">
        {mobile.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? 'page' : undefined}
            className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[10px]', isActive(pathname, href) ? 'text-accent' : 'text-ink-3')}
          >
            <Icon size={20} />
            <span className="max-w-full truncate px-1">{label.split(' ')[0]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
