'use client';

import { RegisterSchema } from '@nocta/contracts';
import { Button, Input, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthCard, FormError, FormNotice } from '@/components/auth-card';
import { api, ApiError, type FieldErrors } from '@/lib/api';
import { countryOptions } from '@/lib/countries';
import { check } from '@/lib/form';
import { clearReferral, storedReferral } from '@/lib/referral';

export default function RegisterPage() {
  // Built after mount: country names and "today" differ between the prerendered HTML and the browser.
  const [countries, setCountries] = useState<{ code: string; name: string }[]>([]);
  const [today, setToday] = useState<string>();
  const [referralCode, setReferralCode] = useState<string>();
  useEffect(() => { setCountries(countryOptions()); setToday(new Date().toISOString().slice(0, 10)); setReferralCode(storedReferral()); }, []);
  const [form, setForm] = useState({ email: '', password: '', dateOfBirth: '', countryCode: '', acceptTerms: false });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const r = check(RegisterSchema, referralCode ? { ...form, referralCode } : form);
    if (r.errors) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    try {
      const res = await api<{ message: string }>('/v1/auth/register', { body: r.data });
      clearReferral();
      setDone(res.message);
    } catch (err) {
      if (err instanceof ApiError) { setErrors(err.fields); if (!Object.keys(err.fields).length) setError(err.message); }
      else setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthCard title="Check your email" subtitle="We sent you a link to verify your address.">
        <div className="flex flex-col gap-4">
          <FormNotice>{done}</FormNotice>
          <p className="text-sm text-ink-2">In sandbox mode no real email is sent. Open the <Link className="text-accent hover:underline" href="/sandbox/mailbox">sandbox mailbox</Link> to find the link.</p>
          <Link href="/login" className={buttonClasses({ className: 'w-full' })}>Go to sign in</Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Sandbox build: demo funds only, no real money."
      footer={<>Already have an account? <Link href="/login" className="text-accent hover:underline">Sign in</Link></>}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />
        {referralCode && <p className="text-xs text-ink-3">Invited with code <span className="font-mono text-ink-2">{referralCode}</span>.</p>}
        <Input label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
        <Input label="Password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')}
          error={errors.password} hint="At least 10 characters. A short phrase works well." />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Date of birth" type="date" value={form.dateOfBirth} onChange={set('dateOfBirth')} error={errors.dateOfBirth} max={today} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="country" className="text-xs font-medium text-ink-2">Country of residence</label>
            <select id="country" value={form.countryCode} onChange={set('countryCode')} aria-invalid={errors.countryCode ? true : undefined}
              className={`h-10 rounded-input border bg-overlay px-3 text-sm text-ink ${errors.countryCode ? 'border-negative/60' : 'border-subtle'}`}>
              <option value="">Select</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
            {errors.countryCode && <p className="text-xs text-negative">{errors.countryCode}</p>}
          </div>
        </div>
        <label className="flex items-start gap-2.5 text-sm text-ink-2">
          <input type="checkbox" checked={form.acceptTerms} onChange={set('acceptTerms')} className="mt-0.5 size-4 accent-[var(--color-accent)]" />
          <span>I am of legal gambling age where I live and I accept the <Link href="/terms" className="text-accent hover:underline">terms</Link> and <Link href="/privacy" className="text-accent hover:underline">privacy policy</Link>.</span>
        </label>
        {errors.acceptTerms && <p className="-mt-2 text-xs text-negative">{errors.acceptTerms}</p>}
        <Button type="submit" size="lg" loading={busy}>Create account</Button>
      </form>
    </AuthCard>
  );
}
