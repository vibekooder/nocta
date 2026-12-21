'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api } from '@/lib/api';
import { REF_CODE, rememberReferral } from '@/lib/referral';

/** Referral landing: records the visit, remembers the code, and sends the visitor to sign-up. */
export default function ReferralLanding() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  useEffect(() => {
    const c = decodeURIComponent(code ?? '').toLowerCase();
    if (!REF_CODE.test(c)) { router.replace('/'); return; }
    rememberReferral(c);
    api(`/v1/ref/${c}/click`, { method: 'POST' }).catch(() => undefined).finally(() => router.replace('/register'));
  }, [code, router]);
  return <div className="mx-auto mt-24 size-6 animate-spin rounded-full border-2 border-ink-3 border-r-transparent" aria-label="Loading" />;
}
