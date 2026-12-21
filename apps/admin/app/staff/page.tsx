'use client';

import { ADMIN_ROLES, RoleChangeSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input } from '@nocta/ui';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Loading, Notice, PageHeader, Table, selectClass, td, useStaff } from '@/components/shell';
import { api, errorText, useApi, when, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';

interface S { id: string; email: string; roles: string[]; twoFactor: boolean; lastSeenAt: string | null }
const ROLE_HELP: Record<string, string> = {
  super_admin: 'Everything, including roles',
  finance: 'Withdrawals, balance adjustments, overview',
  risk: 'Risk flags, suspensions, KYC, audit log',
  support: 'Tickets, help articles, player lookup',
  marketing: 'Promotions and overview',
  analyst: 'Overview only',
};

export default function Staff() {
  const me = useStaff();
  const { data, error, reload } = useApi<S[]>('/v1/admin/staff');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState({ email: '', role: 'support' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function change(email: string, role: string, grant: boolean) {
    const r = check(RoleChangeSchema, { email, role, grant });
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(`${email}:${role}`);
    try {
      await api('/v1/admin/staff/roles', { body: r.data });
      setMsg({ ok: true, text: grant ? `${email} now has ${role}.` : `${role} removed from ${email}.` });
      if (grant) setForm({ ...form, email: '' });
      reload();
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); }
    finally { setBusy(null); }
  }

  return (
    <>
      <PageHeader title="Staff & roles" sub="Staff sign in with their normal Raika account plus 2FA. Removing someone's last role ends their admin sessions." />
      <Notice msg={msg} />
      {!data ? <Loading error={error} /> : (
        <Table head={['Staff member', 'Roles', '2FA', 'Last admin activity']}>
          {data.map((s) => (
            <tr key={s.id}>
              <td className={td}>{s.email}{s.id === me.id && <span className="ml-1 text-xs text-ink-3">(you)</span>}</td>
              <td className={td}>
                <div className="flex flex-wrap gap-1.5">
                  {s.roles.map((r) => (
                    <Badge key={r} tone="accent">
                      {r}
                      <button aria-label={`Remove ${r} from ${s.email}`} disabled={busy !== null} onClick={() => change(s.email, r, false)} className="-mr-0.5 rounded-full hover:text-ink"><X size={11} /></button>
                    </Badge>
                  ))}
                </div>
              </td>
              <td className={td}>{s.twoFactor ? <Badge tone="positive">On</Badge> : <Badge tone="negative">Off: cannot sign in</Badge>}</td>
              <td className={`${td} text-ink-2`}>{when(s.lastSeenAt)}</td>
            </tr>
          ))}
        </Table>
      )}
      <Card className="mt-6 p-5">
        <h2 className="font-medium">Grant a role</h2>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void change(form.email.trim(), form.role, true); }} className="mt-4 flex flex-wrap items-start gap-3">
          <Input className="w-80" label="Player account email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="role" className="text-xs font-medium text-ink-2">Role</label>
            <select id="role" className={selectClass} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {ADMIN_ROLES.map((r) => <option key={r} value={r}>{r}: {ROLE_HELP[r]}</option>)}
            </select>
          </div>
          <Button type="submit" className="mt-6" loading={busy === `${form.email.trim()}:${form.role}`}>Grant</Button>
        </form>
        <p className="mt-3 text-xs text-ink-3">The person needs a Raika player account first, and 2FA turned on before they can sign in here.</p>
      </Card>
    </>
  );
}
