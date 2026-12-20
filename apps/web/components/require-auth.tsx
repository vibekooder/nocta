'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import type { Me } from '@/lib/api';
import { useSession } from './session-provider';

/** Client-side redirect for signed-out visitors. The API enforces access regardless. */
export function RequireAuth({ children }: { children: (me: Me) => ReactNode }) {
  const { me, loading } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!loading && !me) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, me, router, pathname]);
  if (!me) {
    return <div className="mx-auto mt-24 size-6 animate-spin rounded-full border-2 border-ink-3 border-r-transparent" aria-label="Loading" />;
  }
  return <>{children(me)}</>;
}
