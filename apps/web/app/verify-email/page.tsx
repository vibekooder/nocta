'use client';

import { Button, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { AuthCard, FormError, FormNotice } from '@/components/auth-card';
import { useSession } from '@/components/session-provider';
import { api, ApiError } from '@/lib/api';

function Verify() {
  const token = useSearchParams().get('token');
  const { refresh } = useSession();
  const [state, setState] = useState<'working' | 'ok' | 'error'>('working');
  const [message, setMessage] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) { setState('error'); setMessage('This link is missing its token.'); return; }
    api('/v1/auth/verify-email', { body: { token } })
      .then(() => { setState('ok'); void refresh(); })
      .catch((err) => { setState('error'); setMessage(err instanceof ApiError ? err.message : 'Verification failed.'); });
  }, [token, refresh]);

  return (
    <AuthCard title="Email verification">
      {state === 'working' && <p className="text-sm text-ink-2">Verifying…</p>}
      {state === 'ok' && (
        <div className="flex flex-col gap-4">
          <FormNotice>Your email is verified.</FormNotice>
          <Link href="/dashboard" className={buttonClasses({ className: 'w-full' })}>Go to dashboard</Link>
        </div>
      )}
      {state === 'error' && (
        <div className="flex flex-col gap-4">
          <FormError message={message} />
          <Link href="/dashboard" className={buttonClasses({ variant: 'secondary', className: 'w-full' })}>Go to dashboard to resend</Link>
        </div>
      )}
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return <Suspense><Verify /></Suspense>;
}
