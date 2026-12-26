'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Send, Trash2 } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/components/AuthContext';
import { useJournal } from '@/components/JournalContext';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError } from '@/lib/api';

export default function CallsForPapersAdminPage() {
  const { user } = useAuth();
  const isSuperOnly = Boolean(
    user?.roles.includes('SUPER_ADMIN') &&
      !user.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)),
  );
  const { selectedJournalId } = useJournal();
  const [items, setItems] = useState<any[]>([]);
  const [journals, setJournals] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ journalId: '', title: '', slug: '', guestEditors: '', description: '', submissionDeadline: '', submissionUrl: '', status: 'DRAFT' });

  async function load() {
    const qs = selectedJournalId ? `?journalId=${encodeURIComponent(selectedJournalId)}` : '';
    const [cfp, js] = await Promise.all([
      apiRequest<{ data: any[] }>(`/admin/calls-for-papers${qs}`),
      apiRequest<{ data: any[] }>('/admin/journals'),
    ]);
    setItems(cfp.data);
    setJournals(js.data);
    if (selectedJournalId) setForm((p) => ({ ...p, journalId: selectedJournalId }));
  }

  useEffect(() => {
    void load().catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load'));
  }, [selectedJournalId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/admin/calls-for-papers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          journalId: form.journalId || null,
          guestEditors: form.guestEditors || null,
          description: form.description || null,
          submissionDeadline: form.submissionDeadline || null,
          submissionUrl: form.submissionUrl || null,
        }),
      });
      setCreating(false);
      setForm({ journalId: '', title: '', slug: '', guestEditors: '', description: '', submissionDeadline: '', submissionUrl: '', status: 'DRAFT' });
      setNotice('Call for papers created.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Create failed');
    }
  }

  async function handleSubmitForReview(id: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ reviewRequest?: { referenceCode: string } | null }>('/supervisory/submit', {
        method: 'POST',
        body: JSON.stringify({ resourceType: 'CALL_FOR_PAPERS', resourceId: id, forceOpenReview: true }),
      });
      setNotice(
        res.reviewRequest
          ? `Submitted for Publisher Review (${res.reviewRequest.referenceCode}).`
          : 'Logged for publisher notification.',
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Submit failed');
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Archive this call for papers?')) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/admin/calls-for-papers/${id}`, { method: 'DELETE' });
      setNotice('Call for papers archived.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
    }
  }

  return (
    <DashboardShell
      title={isSuperOnly ? 'Calls for Papers Review & Supervision' : 'Calls for Papers'}
      breadcrumb={isSuperOnly ? 'Journal Supervision' : 'Multi-Journal Portfolio'}
      actions={
        isSuperOnly ? (
          <Link href="/platform-admin/reviews?resourceType=CALL_FOR_PAPERS" className="rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
            Open Review Queue
          </Link>
        ) : (
          <button type="button" onClick={() => setCreating((v) => !v)} className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" /> New Call for Papers
          </button>
        )
      }
    >
      {isSuperOnly && (
        <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          Supervisory mode: Routine Calls for Papers belong to each journal&apos;s Chief Editor. Monitor active calls or review submissions in the <strong>Supervisory Review Center</strong>.
        </div>
      )}
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}
      {!isSuperOnly && creating && (
        <form onSubmit={handleCreate} className="mb-6 grid grid-cols-1 gap-3 rounded border border-border-hairline bg-white p-5 sm:grid-cols-2">
          <select value={form.journalId} onChange={(e) => setForm({ ...form, journalId: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-sm">
            <option value="">Publisher-Wide</option>
            {journals.map((j) => <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>)}
          </select>
          <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-sm">
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="CLOSED">Closed</option>
          </select>
          <input required placeholder="Call title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="url-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} className="rounded border border-slate-300 px-3 py-2 text-sm font-mono" />
          <input placeholder="Guest editors (optional)" value={form.guestEditors} onChange={(e) => setForm({ ...form, guestEditors: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-sm" />
          <input type="date" value={form.submissionDeadline} onChange={(e) => setForm({ ...form, submissionDeadline: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-sm" />
          <input type="url" placeholder="Submission URL (optional)" value={form.submissionUrl} onChange={(e) => setForm({ ...form, submissionUrl: e.target.value })} className="sm:col-span-2 rounded border border-slate-300 px-3 py-2 text-sm" />
          <textarea rows={2} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="sm:col-span-2 rounded border border-slate-300 px-3 py-2 text-sm" />
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="rounded border border-slate-300 px-3 py-1.5 text-xs">Cancel</button>
            <button type="submit" className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white">Save</button>
          </div>
        </form>
      )}
      <div className="divide-y divide-border-hairline rounded border border-border-hairline bg-white">
        {items.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-muted">No calls for papers created yet.</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div>
                <p className="text-sm font-semibold text-navy-950">{item.title}</p>
                <p className="text-xs text-ink-muted">{item.journal ? `${item.journal.acronym} — ${item.journal.name}` : 'Publisher-Wide'}</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={item.status} />
                  {item.supervisoryReview && (
                    <Link href={isSuperOnly ? `/platform-admin/reviews/${item.supervisoryReview.id}` : `/editorial/reviews/${item.supervisoryReview.id}`} className="text-[10px] font-bold text-gold-700 hover:underline">
                      Review: {item.supervisoryReview.status.replace(/_/g, ' ')}
                    </Link>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isSuperOnly ? (
                  item.supervisoryReview ? (
                    <Link href={`/platform-admin/reviews/${item.supervisoryReview.id}`} className="rounded bg-navy-900 px-2.5 py-1 text-xs font-semibold text-white">
                      Review
                    </Link>
                  ) : (
                    <span className="text-[11px] text-ink-muted">Not submitted</span>
                  )
                ) : (
                  <>
                    <button type="button" onClick={() => void handleSubmitForReview(item.id)} className="inline-flex items-center gap-1 rounded border border-gold-400 bg-amber-50 px-2 py-1 text-xs font-semibold text-navy-900">
                      <Send className="h-3 w-3" /> Submit
                    </button>
                    <button type="button" onClick={() => void handleDelete(item.id)} className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </DashboardShell>
  );
}
