'use client';

import { toMinor, WithdrawalSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input, buttonClasses, cn } from '@nocta/ui';
import { Check, Copy } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { FormError, FormNotice } from '@/components/auth-card';
import { RequireAuth } from '@/components/require-auth';
import { api, ApiError, type FieldErrors, type Me } from '@/lib/api';
import { check, formatDate } from '@/lib/form';
import { explorerTx, fmt, newIdempotencyKey, type CurrencyInfo, type NetworkInfo, type WalletOverview, KIND_LABEL } from '@/lib/wallet';

type Tab = 'deposit' | 'withdraw' | 'history';
const TABS: { id: Tab; label: string }[] = [{ id: 'deposit', label: 'Deposit' }, { id: 'withdraw', label: 'Withdraw' }, { id: 'history', label: 'History' }];
const notifyWallet = () => window.dispatchEvent(new Event('nocta:wallet'));

interface Deposit { id: string; network: string; displayCode: string; decimals: number; amount: string; confirmations: number; requiredConfirmations: number; status: string; txHash: string; detectedAt: string }
interface Withdrawal { id: string; network: string; displayCode: string; decimals: number; amount: string; fee: string; status: string; toAddress: string; txHash: string | null; confirmations: number; requiredConfirmations: number; riskFlags: string[]; createdAt: string }
interface LedgerTx { id: string; kind: string; memo: string | null; displayCode: string; decimals: number; availableChange: string | null; lockedChange: string | null; createdAt: string }

const STATUS_TONE: Record<string, 'neutral' | 'info' | 'positive' | 'negative' | 'accent'> = {
  detected: 'info', confirming: 'info', credited: 'positive', held: 'accent', below_minimum: 'negative', dropped: 'negative',
  pending: 'info', review: 'accent', approved: 'info', sending: 'info', broadcast: 'info', completed: 'positive', rejected: 'negative', failed: 'negative', cancelled: 'neutral',
};
const STATUS_LABEL: Record<string, string> = { credited: 'Credited', confirming: 'Confirming', detected: 'Detected', pending: 'Pending', approved: 'Approved', completed: 'Completed', rejected: 'Rejected', cancelled: 'Cancelled', failed: 'Failed, funds returned', held: 'Being checked', sending: 'Sending', below_minimum: 'Below minimum', dropped: 'Dropped (reorg)', review: 'In review', broadcast: 'Sent, confirming' };

function TxHash({ network, hash }: { network: string; hash: string }) {
  const url = explorerTx(network, hash);
  const cls = 'block truncate font-mono text-[11px] text-ink-3';
  return url ? <a href={url} target="_blank" rel="noopener noreferrer" className={cn(cls, 'hover:text-accent')}>{hash}</a> : <div className={cls}>{hash}</div>;
}

function useWallet() {
  const [w, setW] = useState<WalletOverview | null>(null);
  const load = useCallback(() => api<WalletOverview>('/v1/wallet').then(setW).catch(() => undefined), []);
  useEffect(() => {
    void load();
    window.addEventListener('nocta:wallet', load);
    return () => window.removeEventListener('nocta:wallet', load);
  }, [load]);
  return { w, reload: load };
}

function CurrencyPicker({ w, value, onChange }: { w: WalletOverview; value: string; onChange: (c: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Currency">
      {w.currencies.map((c) => (
        <button key={c.code} role="radio" aria-checked={value === c.code} onClick={() => onChange(c.code)}
          className={cn('rounded-card border px-3 py-2.5 text-left transition-colors',
            value === c.code ? 'border-accent bg-accent/5' : 'border-subtle bg-raised hover:border-strong')}>
          <div className="text-xs text-ink-2">{c.displayCode}</div>
          <div className="mt-0.5 truncate text-sm font-semibold tabular">{fmt(c.available, c.decimals)}</div>
          {BigInt(c.locked) > 0n && <div className="truncate text-[11px] text-ink-3 tabular">{fmt(c.locked, c.decimals)} locked</div>}
          {BigInt(c.bonus) > 0n && <div className="truncate text-[11px] text-accent tabular">{fmt(c.bonus, c.decimals)} bonus</div>}
        </button>
      ))}
    </div>
  );
}

function NetworkPicker({ networks, value, onChange, className }: { networks: NetworkInfo[]; value: string; onChange: (code: string) => void; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-2', className)} role="radiogroup" aria-label="Network">
      {networks.map((x) => (
        <button key={x.code} type="button" role="radio" aria-checked={x.code === value} onClick={() => onChange(x.code)}
          className={cn('rounded-full border px-3 py-1 text-xs transition-colors',
            x.code === value ? 'border-accent bg-accent/10 text-ink' : 'border-subtle text-ink-2 hover:border-strong')}>
          {x.name}
        </button>
      ))}
    </div>
  );
}

function DepositTab({ cur, me }: { cur: CurrencyInfo; me: Me }) {
  const [netCode, setNetCode] = useState(cur.networks[0]!.code);
  const net = cur.networks.find((x) => x.code === netCode) ?? cur.networks[0]!;
  const [address, setAddress] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [needsKyc, setNeedsKyc] = useState(false);
  const [copied, setCopied] = useState(false);
  const [amount, setAmount] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deposits, setDeposits] = useState<Deposit[]>([]);

  const loadDeposits = useCallback(() => api<Deposit[]>('/v1/wallet/deposits').then(setDeposits).catch(() => undefined), []);
  useEffect(() => {
    setAddress(null); setAddressError(null); setNeedsKyc(false);
    api<{ address: string }>('/v1/wallet/deposit-address', { body: { currency: cur.code, network: net.code } })
      .then((r) => setAddress(r.address)).catch((e) => { setAddressError(e instanceof ApiError ? e.message : 'Could not load the address'); setNeedsKyc(e instanceof ApiError && e.code === 'kyc_required'); });
  }, [cur.code, net.code]);
  useEffect(() => {
    void loadDeposits();
    const t = setInterval(() => { void loadDeposits(); }, 2000);
    return () => clearInterval(t);
  }, [loadDeposits]);
  const pendingCount = deposits.filter((d) => d.status === 'detected' || d.status === 'confirming').length;
  useEffect(() => { if (pendingCount === 0) notifyWallet(); }, [pendingCount]);

  async function faucet(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const m = toMinor(amount.trim(), cur.decimals);
      if (m <= 0n) throw new RangeError('Enter an amount above zero');
      if (m > BigInt(net.maxSandboxDeposit)) throw new RangeError(`The faucet sends at most ${fmt(net.maxSandboxDeposit, cur.decimals)} ${cur.displayCode}`);
    } catch (err) { return setFieldError(err instanceof RangeError ? err.message : 'Enter an amount like 0.5'); }
    setFieldError(undefined); setBusy(true);
    try {
      await api('/v1/wallet/sandbox-deposit', { body: { currency: cur.code, network: net.code, amount: amount.trim() }, idempotencyKey: newIdempotencyKey() });
      setAmount('');
      await loadDeposits();
    } catch (err) {
      if (err instanceof ApiError && err.fields.amount) setFieldError(err.fields.amount); else setError(err instanceof ApiError ? err.message : 'Deposit failed');
    } finally { setBusy(false); }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="card-title">Your {cur.displayCode} deposit address</h2>
        {cur.networks.length > 1 && <NetworkPicker className="mt-3" networks={cur.networks} value={net.code} onChange={setNetCode} />}
        <p className="mt-2 text-xs text-ink-2">Network: {net.name}. Credited after {net.confirmations} confirmations. Minimum {fmt(net.minDeposit, cur.decimals)} {cur.displayCode}; smaller deposits are not credited.</p>
        <div className="mt-4 flex items-center gap-2 rounded-input border border-subtle bg-overlay p-2 pl-3">
          <code className="min-w-0 flex-1 break-all font-mono text-sm">{address ?? (addressError ? '—' : '…')}</code>
          <button type="button" disabled={!address} aria-label="Copy address"
            onClick={async () => { if (address) { await navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 1500); } }}
            className="grid size-8 shrink-0 place-items-center rounded-input text-ink-2 hover:bg-hover hover:text-ink">
            {copied ? <Check size={15} className="text-positive" /> : <Copy size={15} />}
          </button>
        </div>
        <FormError message={addressError} />
        {needsKyc && <Link href="/settings/verification" className={buttonClasses({ size: 'sm', className: 'mt-3' })}>Verify identity</Link>}
        {net.testnet && (
          <p className="mt-3 rounded-input border border-accent/40 bg-accent/5 p-3 text-xs text-ink-2">
            Send only <strong className="text-ink">{net.name} test {cur.code}</strong>, from a testnet faucet. Mainnet coins sent here are lost.
            Testnet coins have no value.{!net.withdrawals && ' Withdrawals on this network are switched off right now.'}
          </p>
        )}
      </Card>

      {net.testnet ? (
        <Card className="p-5">
          <div className="flex items-center justify-between"><h2 className="card-title">How testnet deposits work</h2><Badge tone="sandbox">Testnet</Badge></div>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-2">
            <li>Get free {net.name} {cur.code} from a public faucet.</li>
            <li>Send it to your deposit address from your own wallet. Transfers made by a smart contract are not picked up automatically.</li>
            <li>It shows below within a minute and is credited after {net.confirmations} confirmations (about {Math.ceil(net.confirmations * 12 / 60)} minutes).</li>
          </ol>
        </Card>
      ) : (
      <Card className="p-5">
        <div className="flex items-center justify-between"><h2 className="card-title">Sandbox faucet</h2><Badge tone="sandbox">Test funds</Badge></div>
        <p className="mt-1 text-xs text-ink-2">Simulates someone sending {cur.displayCode} to your address. Up to {fmt(net.maxSandboxDeposit, cur.decimals)} at a time, 10 per hour.</p>
        {!me.emailVerified ? (
          <p className="mt-4 text-sm">Verify your email first. <Link href="/dashboard" className="text-accent hover:underline">Resend the link</Link></p>
        ) : (
          <form onSubmit={faucet} className="mt-4 flex flex-col gap-3" noValidate>
            <FormError message={error} />
            <Input label={`Amount (${cur.displayCode})`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} error={fieldError} mono />
            <Button type="submit" loading={busy} className="self-start">Send test deposit</Button>
          </form>
        )}
      </Card>
      )}

      <Card className="p-5 lg:col-span-2">
        <h2 className="card-title">Recent deposits</h2>
        {deposits.length === 0 ? <p className="mt-3 text-sm text-ink-2">No deposits yet.</p> : (
          <ul className="mt-2 divide-y divide-subtle">
            {deposits.slice(0, 8).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="font-semibold tabular">+{fmt(d.amount, d.decimals)} {d.displayCode}</div>
                  <TxHash network={d.network} hash={d.txHash} />
                  {d.status === 'held' && <p className="mt-0.5 text-xs text-ink-2">Your deposit arrived. Our team checks it before it joins your balance.</p>}
                </div>
                <div className="flex items-center gap-3">
                  {(d.status === 'detected' || d.status === 'confirming') && (
                    <div className="flex items-center gap-2 text-xs text-ink-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-overlay">
                        <div className="h-full rounded-full bg-info transition-[width] duration-500" style={{ width: `${(100 * d.confirmations) / d.requiredConfirmations}%` }} />
                      </div>
                      {d.confirmations}/{d.requiredConfirmations}
                    </div>
                  )}
                  <Badge tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status] ?? d.status}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function WithdrawTab({ cur, me }: { cur: CurrencyInfo; me: Me }) {
  const routes = cur.networks.filter((x) => x.withdrawals);
  const [netCode, setNetCode] = useState(routes[0]?.code ?? '');
  const net = routes.find((x) => x.code === netCode) ?? routes[0] ?? cur.networks[0]!;
  const [form, setForm] = useState({ address: '', amount: '', code: '' });
  const [idemKey, setIdemKey] = useState(newIdempotencyKey);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fee = BigInt(net.withdrawalFee);
  const available = BigInt(cur.available);
  // Faucet funds only exist here, so only coins that came from outside can go back out.
  const outside = BigInt(cur.outside);
  const spendable = net.testnet && outside < available ? outside : available;
  const max = spendable > fee ? (spendable - fee < BigInt(net.maxWithdrawal) ? spendable - fee : BigInt(net.maxWithdrawal)) : 0n;
  const amountMinor = useMemo(() => { try { return toMinor(form.amount.trim() || '0', cur.decimals); } catch { return null; } }, [form.amount, cur.decimals]);
  const edit = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [k]: e.target.value }); if (k !== 'code') setIdemKey(newIdempotencyKey()); };

  if (me.kycTier < 1) {
    return (
      <Card className="p-6">
        <h2 className="card-title">Verify your identity to withdraw</h2>
        <p className="mt-1 text-sm text-ink-2">Withdrawals need identity verification level 1. In the sandbox it takes a few seconds.</p>
        <Link href="/settings/verification" className={buttonClasses({ className: 'mt-4' })}>Verify identity</Link>
      </Card>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setDone(null);
    const r = check(WithdrawalSchema, { currency: cur.code, network: net.code, amount: form.amount, address: form.address, code: form.code || undefined });
    const errs: FieldErrors = r.errors ?? {};
    if (!errs.amount && amountMinor !== null) {
      if (amountMinor < BigInt(net.minWithdrawal)) errs.amount = `Minimum is ${fmt(net.minWithdrawal, cur.decimals)} ${cur.displayCode}`;
      else if (net.testnet && amountMinor + fee > outside) errs.amount = `With the fee, you can send up to ${fmt(outside, cur.decimals)} ${cur.displayCode} to this network`;
      else if (amountMinor + fee > available) errs.amount = 'Amount plus fee is more than your available balance';
    }
    if (me.twoFactorEnabled && !form.code.trim()) errs.code = 'Enter your two-factor code';
    setErrors(errs);
    if (Object.keys(errs).length || !r.data) return;
    setBusy(true);
    try {
      const res = await api<{ status: string }>('/v1/wallet/withdrawals', { body: r.data, idempotencyKey: idemKey });
      setDone(res.status === 'review'
        ? 'Withdrawal requested. It is waiting for a review before it is sent; your funds are locked until then.'
        : net.testnet ? 'Withdrawal approved. It goes out within a minute and is final after a few minutes of confirmations.'
          : 'Withdrawal approved. It will be sent and confirmed in a few seconds.');
      setForm({ address: '', amount: '', code: '' }); setIdemKey(newIdempotencyKey()); notifyWallet();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setError(err instanceof ApiError ? err.message : 'Withdrawal failed');
    } finally { setBusy(false); }
  }

  return (
    <Card className="p-5 md:p-6">
      <form onSubmit={submit} className="flex max-w-xl flex-col gap-4" noValidate>
        <FormError message={error} />
        {done && <FormNotice>{done}</FormNotice>}
        {routes.length > 1 && (
          <NetworkPicker networks={routes} value={net.code} onChange={(code) => { setNetCode(code); setForm({ ...form, address: '' }); setErrors({}); setError(null); setIdemKey(newIdempotencyKey()); }} />
        )}
        {net.testnet && !me.twoFactorEnabled && (
          <p className="rounded-input border border-accent/40 bg-accent/5 p-3 text-sm text-ink-2">
            Withdrawals to an outside wallet need two-factor authentication. <Link href="/settings/security" className="text-accent hover:underline">Turn it on</Link>
          </p>
        )}
        <div>
          <Input label={`Destination address (${net.name})`} value={form.address} onChange={edit('address')} error={errors.address} spellCheck={false} placeholder={net.testnet ? '0x…' : 'sim1…'} />
          {!net.testnet && <button type="button" className="mt-1.5 text-xs text-ink-2 hover:text-ink"
            onClick={() => { const a = new Uint8Array(19); crypto.getRandomValues(a); setForm({ ...form, address: 'sim1' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('') }); }}>
            Use a random test address
          </button>}
          {net.testnet && <p className="mt-1.5 text-xs text-ink-3">Check it twice. A sent withdrawal can&apos;t be called back. The first one to a new address is reviewed by our team.</p>}
        </div>
        <Input label={`Amount (${cur.displayCode})`} inputMode="decimal" value={form.amount} onChange={edit('amount')} error={errors.amount} mono
          trailing={<button type="button" onClick={() => setForm({ ...form, amount: fmt(max, cur.decimals).replace(/,/g, '') })} className="ml-2 text-xs font-medium text-accent hover:text-accent-strong">Max</button>} />
        <dl className="grid grid-cols-3 gap-3 rounded-input border border-subtle bg-overlay/50 p-3 text-xs">
          <div><dt className="text-ink-3">{net.testnet ? 'Can be sent' : 'Available'}</dt><dd className="mt-0.5 text-sm font-semibold tabular">{fmt(spendable, cur.decimals)}</dd></div>
          <div><dt className="text-ink-3">Network fee</dt><dd className="mt-0.5 text-sm font-semibold tabular">{fmt(net.withdrawalFee, cur.decimals)}</dd></div>
          <div><dt className="text-ink-3">Total deducted</dt><dd className="mt-0.5 text-sm font-semibold tabular">{amountMinor !== null && amountMinor > 0n ? fmt(amountMinor + fee, cur.decimals) : '–'}</dd></div>
        </dl>
        <p className="-mt-2 text-xs text-ink-3">Min {fmt(net.minWithdrawal, cur.decimals)}, max {fmt(net.maxWithdrawal, cur.decimals)} {cur.displayCode} per withdrawal.</p>
        {me.twoFactorEnabled && <Input label="Two-factor code" inputMode="numeric" autoComplete="one-time-code" value={form.code} onChange={edit('code')} error={errors.code} mono />}
        <Button type="submit" size="lg" loading={busy} disabled={net.testnet && !me.twoFactorEnabled} className="self-start">Withdraw {cur.displayCode}</Button>
      </form>
    </Card>
  );
}

function HistoryTab() {
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [txs, setTxs] = useState<LedgerTx[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<Withdrawal[]>('/v1/wallet/withdrawals').then(setWithdrawals).catch(() => undefined);
    api<Deposit[]>('/v1/wallet/deposits').then(setDeposits).catch(() => undefined);
    api<LedgerTx[]>('/v1/wallet/transactions').then(setTxs).catch(() => undefined);
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);

  async function cancel(id: string) {
    setError(null);
    try { await api(`/v1/wallet/withdrawals/${id}/cancel`, { method: 'POST' }); load(); notifyWallet(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Could not cancel'); }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-5">
        <h2 className="card-title">Withdrawals</h2>
        <FormError message={error} />
        {withdrawals.length === 0 ? <p className="mt-3 text-sm text-ink-2">No withdrawals yet.</p> : (
          <ul className="mt-2 divide-y divide-subtle">
            {withdrawals.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="font-semibold tabular">−{fmt(w.amount, w.decimals)} {w.displayCode} <span className="text-xs text-ink-3">+ {fmt(w.fee, w.decimals)} fee</span></div>
                  <div className="truncate font-mono text-[11px] text-ink-3">to {w.toAddress} · {formatDate(w.createdAt)}</div>
                  {w.txHash && explorerTx(w.network, w.txHash) && <TxHash network={w.network} hash={w.txHash} />}
                </div>
                <div className="flex items-center gap-2">
                  {w.status === 'broadcast' && <span className="text-xs text-ink-2">{w.confirmations}/{w.requiredConfirmations}</span>}
                  <Badge tone={STATUS_TONE[w.status]}>{STATUS_LABEL[w.status] ?? w.status}</Badge>
                  {['pending', 'review', 'approved'].includes(w.status) && <Button size="sm" variant="ghost" onClick={() => cancel(w.id)}>Cancel</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="p-5">
        <h2 className="card-title">Deposits</h2>
        {deposits.length === 0 ? <p className="mt-3 text-sm text-ink-2">No deposits yet.</p> : (
          <ul className="mt-2 divide-y divide-subtle">
            {deposits.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="font-semibold tabular">+{fmt(d.amount, d.decimals)} {d.displayCode}</span>
                <span className="flex items-center gap-2 text-xs text-ink-3">{formatDate(d.detectedAt)}<Badge tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status] ?? d.status}</Badge></span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="p-5">
        <h2 className="card-title">Ledger</h2>
        <p className="mt-1 text-xs text-ink-3">Every movement of your balance, straight from the append-only ledger.</p>
        {txs.length === 0 ? <p className="mt-3 text-sm text-ink-2">No entries yet.</p> : (
          <ul className="mt-2 divide-y divide-subtle text-sm">
            {txs.map((t) => (
              <li key={`${t.id}-${t.displayCode}`} className="flex items-center justify-between gap-4 py-2.5">
                <span>{KIND_LABEL[t.kind] ?? t.kind}<span className="block text-xs text-ink-3">{formatDate(t.createdAt)}</span></span>
                <span className="text-right">
                  <Change v={t.availableChange} d={t.decimals} c={t.displayCode} />
                  <Change v={t.lockedChange} d={t.decimals} c={t.displayCode} locked />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Change({ v, d, c, locked }: { v: string | null; d: number; c: string; locked?: boolean }) {
  if (!v || v === '0') return null;
  const neg = v.startsWith('-');
  return <span className={cn('block tabular', locked ? 'text-xs text-ink-3' : 'font-semibold', !locked && !neg && 'text-positive')}>{neg ? '−' : '+'}{fmt(neg ? v.slice(1) : v, d)} {c}{locked && ' locked'}</span>;
}

function WalletView({ me }: { me: Me }) {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'deposit') as Tab;
  const [currency, setCurrency] = useState('USDT');
  const { w } = useWallet();
  const cur = w?.currencies.find((c) => c.code === currency) ?? w?.currencies[0];

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Wallet</h1>
          <p className="mt-1 text-sm text-ink-2">Test currencies only, on a simulated chain and public test networks. Balances come from the ledger.</p>
        </div>
        <Badge tone="sandbox">No real value</Badge>
      </div>
      {!w || !cur ? <div className="mt-6 h-20 animate-pulse rounded-card bg-raised" /> : (
        <>
          <div className="mt-6"><CurrencyPicker w={w} value={cur.code} onChange={setCurrency} /></div>
          <nav className="mb-5 mt-6 flex gap-1 border-b border-subtle" aria-label="Wallet">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => router.replace(`/wallet?tab=${t.id}`)} aria-current={tab === t.id ? 'page' : undefined}
                className={cn('-mb-px border-b-2 px-3 pb-2.5 text-sm transition-colors', tab === t.id ? 'border-accent text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
                {t.label}
              </button>
            ))}
          </nav>
          {tab === 'deposit' && <DepositTab key={cur.code} cur={cur} me={me} />}
          {tab === 'withdraw' && <WithdrawTab key={cur.code} cur={cur} me={me} />}
          {tab === 'history' && <HistoryTab />}
        </>
      )}
    </div>
  );
}

export default function WalletPage() {
  return <RequireAuth>{(me) => <Suspense><WalletView me={me} /></Suspense>}</RequireAuth>;
}
