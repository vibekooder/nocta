'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/settings', label: 'Profile' },
  { href: '/settings/security', label: 'Security' },
  { href: '/settings/verification', label: 'Verification' },
  { href: '/settings/limits', label: 'Limits' },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav className="mb-6 flex gap-1 border-b border-subtle" aria-label="Settings">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={pathname === t.href ? 'page' : undefined}
          className={cn('-mb-px border-b-2 px-3 pb-2.5 text-sm transition-colors',
            pathname === t.href ? 'border-accent text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
