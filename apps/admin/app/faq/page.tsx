'use client';

import { FaqSchema, SUPPORT_CATEGORIES } from '@nocta/contracts';
import { Badge, Button, Card, Input, cn } from '@nocta/ui';
import { useState } from 'react';
import { Loading, Notice, PageHeader, Table, selectClass, td, textareaClass } from '@/components/shell';
import { api, ApiError, errorText, useApi, when, type FieldErrors } from '@/lib/api';
import { check } from '@/lib/form';
import { CATEGORY_LABEL } from '@/lib/labels';

interface Article { id: string; slug: string; category: string; title: string; body: string; published: boolean; sort: number; updatedAt: string; updatedBy: string | null }
const blank = { slug: '', category: 'account', title: '', body: '', published: true, sort: '100' };

function Editor({ a, done, cancel }: { a: Article | null; done: (text: string) => void; cancel: () => void }) {
  const [f, setF] = useState(a ? { ...a, sort: String(a.sort) } : blank);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setFormError(null);
    const r = check(FaqSchema, { slug: f.slug, category: f.category, title: f.title, body: f.body, published: f.published, sort: Number(f.sort) });
    if (r.errors) return setErrors(r.errors);
    setErrors({}); setBusy(true);
    try {
      await api(a ? `/v1/admin/faq/${a.id}` : '/v1/admin/faq', { method: a ? 'PUT' : 'POST', body: r.data });
      done(a ? 'Article saved.' : 'Article created.');
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields);
      setFormError(errorText(err)); setBusy(false);
    }
  }
  return (
    <Card className="mb-6 p-5">
      <h2 className="font-medium">{a ? `Edit “${a.title}”` : 'New article'}</h2>
      <form onSubmit={save} noValidate className="mt-4 grid gap-4 md:grid-cols-4">
        <Input className="md:col-span-2" label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} error={errors.title} />
        <Input label="Address (slug)" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} error={errors.slug} hint={`/help#${f.slug || '…'}`} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cat" className="text-xs font-medium text-ink-2">Topic</label>
          <select id="cat" className={selectClass} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5 md:col-span-4">
          <label htmlFor="body" className="text-xs font-medium text-ink-2">Answer</label>
          <textarea id="body" rows={7} className={textareaClass} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          {errors.body && <p className="text-xs text-negative">{errors.body}</p>}
        </div>
        <Input label="Sort order" inputMode="numeric" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })} error={errors.sort} hint="Lower shows first" />
        <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} className="size-4 accent-[#FF8A1F]" /> Published</label>
        {formError && <p className="text-sm text-negative md:col-span-4" role="alert">{formError}</p>}
        <div className="flex gap-2 md:col-span-4"><Button type="submit" loading={busy}>Save</Button><Button type="button" variant="ghost" onClick={cancel}>Cancel</Button></div>
      </form>
    </Card>
  );
}

export default function Faq() {
  const { data, error, reload } = useApi<Article[]>('/v1/admin/faq');
  const [editing, setEditing] = useState<Article | 'new' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <>
      <PageHeader title="Help articles" sub="Published articles show in the player help centre at /help.">
        {!editing && <Button onClick={() => { setMsg(null); setEditing('new'); }}>New article</Button>}
      </PageHeader>
      <Notice msg={msg} />
      {editing && <Editor key={editing === 'new' ? 'new' : editing.id} a={editing === 'new' ? null : editing} cancel={() => setEditing(null)} done={(text) => { setEditing(null); setMsg({ ok: true, text }); reload(); }} />}
      {!data ? <Loading error={error} /> : (
        <Table head={['Title', 'Topic', 'Status', 'Updated', '']} empty={data.length === 0}>
          {data.map((a) => (
            <tr key={a.id} className={cn(editing !== 'new' && editing?.id === a.id && 'bg-accent/5')}>
              <td className={td}><div className="font-medium">{a.title}</div><div className="font-mono text-xs text-ink-3">{a.slug} · sort {a.sort}</div></td>
              <td className={td}>{CATEGORY_LABEL[a.category] ?? a.category}</td>
              <td className={td}><Badge tone={a.published ? 'positive' : 'neutral'}>{a.published ? 'Published' : 'Draft'}</Badge></td>
              <td className={`${td} text-ink-2`}>{when(a.updatedAt)}{a.updatedBy && <div className="text-xs text-ink-3">{a.updatedBy}</div>}</td>
              <td className={`${td} text-right`}><Button size="sm" variant="secondary" onClick={() => { setMsg(null); setEditing(a); }}>Edit</Button></td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
