'use client';

import { RaikaLogo, cn } from '@nocta/ui';
import { ArrowLeftRight, BadgeCheck, CheckCheck, Coins, FileSpreadsheet, Flag, Globe, Scale, FileText, Gamepad2, Gift, Headset, LayoutDashboard, LogOut, MessageCircle, ScrollText, ShieldAlert, Trophy, Users, UserCog } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';

export interface Staff { id: string; email: string; roles: string[]; permissions: string[] }

const StaffContext = createContext<Staff | null>(null);
export const useStaff = () => useContext(StaffContext)!;
export const can = (s: Staff, p: string) => s.permissions.includes(p);

export const NAV = [
  { href: '/', label: 'Overview', icon: LayoutDashboard, perm: 'analytics.read' },
  { href: '/players', label: 'Players', icon: Users, perm: 'users.read' },
  { href: '/withdrawals', label: 'Withdrawals', icon: Coins, perm: 'finance.read' },
  { href: '/payments', label: 'Payments', icon: ArrowLeftRight, perm: 'finance.read' },
  { href: '/approvals', label: 'Adjustment approvals', icon: CheckCheck, perm: 'ledger.adjust' },
  { href: '/reconciliation', label: 'Reconciliation', icon: Scale, perm: 'finance.read' },
  { href: '/risk', label: 'Risk flags', icon: ShieldAlert, perm: 'risk.manage' },
  { href: '/promotions', label: 'Promotions', icon: Gift, perm: 'promotions.manage' },
  { href: '/competitions', label: 'Races & raffle', icon: Trophy, perm: 'promotions.manage' },
  { href: '/games', label: 'Games & limits', icon: Gamepad2, perm: 'games.configure' },
  { href: '/support', label: 'Support', icon: Headset, perm: 'support.manage' },
  { href: '/chat', label: 'Live chat', icon: MessageCircle, perm: 'support.manage' },
  { href: '/faq', label: 'Help articles', icon: FileText, perm: 'faq.manage' },
  { href: '/reports', label: 'Reports', icon: FileSpreadsheet, perm: 'analytics.read' },
  { href: '/jurisdictions', label: 'Jurisdictions', icon: Globe, perm: 'users.read' },
  { href: '/compliance', label: 'Go-live readiness', icon: Flag, perm: 'analytics.read' },
  { href: '/audit', label: 'Audit log', icon: ScrollText, perm: 'audit.read' },
  { href: '/staff', label: 'Staff & roles', icon: UserCog, perm: 'roles.manage' },
] as const;

function active(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [staff, setStaff] = useState<Staff | null>(null);
  const isLogin = pathname === '/login';

  useEffect(() => {
    if (isLogin) return;
    api<Staff>('/v1/admin/me').then(setStaff).catch(() => { /* api() redirects to /login on 401 */ });
  }, [isLogin]);

  if (isLogin) return <>{children}</>;
  if (!staff) return <div className="mx-auto mt-32 size-6 animate-spin rounded-full border-2 border-ink-3 border-r-transparent" aria-label="Loading" />;

  const nav = NAV.filter((n) => can(staff, n.perm));

  async function signOut() {
    await api('/v1/admin/auth/logout', { body: {} }).catch(() => undefined);
    router.replace('/login');
  }

  return (
    <StaffContext.Provider value={staff}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-white/5 bg-raised/60">
          <div className="flex items-center gap-2 px-5 py-5">
            <RaikaLogo size={26} />
            <span className="rounded-full border border-accent/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">Admin</span>
          </div>
          <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3" aria-label="Admin">
            {nav.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} aria-current={active(pathname, href) ? 'page' : undefined}
                className={cn('flex h-9 items-center gap-3 rounded-input px-3 text-sm',
                  active(pathname, href) ? 'bg-accent/10 font-medium text-accent' : 'text-ink-2 hover:bg-overlay hover:text-ink')}>
                <Icon size={16} />{label}
              </Link>
            ))}
          </nav>
          <div className="border-t border-subtle p-4 text-xs">
            <div className="truncate font-medium text-ink" title={staff.email}>{staff.email}</div>
            <div className="mt-0.5 flex flex-wrap gap-1 text-ink-3"><BadgeCheck size={12} className="text-positive" />{staff.roles.join(', ')}</div>
            <button onClick={signOut} className="mt-3 inline-flex items-center gap-1.5 text-ink-3 hover:text-ink"><LogOut size={13} /> Sign out</button>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-8 py-7">
          {nav.length === 0 ? <p className="text-sm text-ink-2">Your roles do not grant any admin pages.</p> : children}
        </main>
      </div>
    </StaffContext.Provider>
  );
}

export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-xl font-bold uppercase tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-2">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Notice({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <p role="status" className={cn('mb-4 rounded-input border px-3 py-2 text-sm', msg.ok ? 'border-positive/30 bg-positive/10 text-positive' : 'border-negative/30 bg-negative/10 text-negative')}>{msg.text}</p>;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-card border border-subtle bg-raised/60">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-subtle text-[11px] uppercase tracking-wider text-ink-3">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-subtle">{children}</tbody>
      </table>
      {empty && <p className="px-3 py-6 text-center text-sm text-ink-3">Nothing here.</p>}
    </div>
  );
}

export const td = 'px-3 py-2.5 align-top';
export const selectClass = 'h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink';
export const textareaClass = 'rounded-input border border-subtle bg-overlay px-3 py-2 text-sm text-ink outline-none focus:border-accent';

export function Loading({ error }: { error?: string | null }) {
  return error ? <p className="text-sm text-negative">{error}</p> : <div className="mx-auto mt-16 size-6 animate-spin rounded-full border-2 border-ink-3 border-r-transparent" aria-label="Loading" />;
}

export function Filter({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1 rounded-input border border-subtle bg-overlay p-1" role="tablist">
      {options.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={value === v} onClick={() => onChange(v)}
          className={cn('rounded-[6px] px-3 py-1 text-xs font-medium', value === v ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink')}>{label}</button>
      ))}
    </div>
  );
}
