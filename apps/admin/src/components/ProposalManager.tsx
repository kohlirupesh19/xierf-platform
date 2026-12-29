'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Send, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/components/AuthContext';
import { useJournal } from '@/components/JournalContext';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError, isAbortError } from '@/lib/api';

export interface ProposalConfig {
  endpoint: '/admin/special-issues' | '/admin/calls-for-papers';
  resourceType: 'SPECIAL_ISSUE' | 'CALL_FOR_PAPERS';
  /** Plural page title and singular noun used in buttons and messages. */
  title: string;
  noun: string;
  supervisoryTitle: string;
  supervisoryNote: string;
  /** Publisher-wide entries belong to no journal. */
  allowPublisherWide: boolean;
}

interface JournalOption {
  id: string;
  name: string;
  acronym: string;
}

interface ProposalItem {
  id: string;
  title: string;
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'ARCHIVED';
  journal: JournalOption | null;
  supervisoryReview: { id: string; status: string } | null;
}

const EMPTY_FORM = {
  journalId: '',
  title: '',
  slug: '',
  guestEditors: '',
  description: '',
  submissionDeadline: '',
  submissionUrl: '',
};

const FIELD_CLASS = 'rounded border border-slate-300 px-3 py-2 text-sm';

/** List, creation form, review submission and publishing for special issues and calls for papers. */
export function ProposalManager({ config }: { config: ProposalConfig }) {
  const { user } = useAuth();
  const isSuperOnly = Boolean(
    user?.roles.includes('SUPER_ADMIN') &&
      !user.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)),
  );
  const { journals, selectedJournalId } = useJournal();
  const [items, setItems] = useState<ProposalItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ProposalItem | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { endpoint, noun, allowPublisherWide } = config;
  const defaultJournalId = selectedJournalId ?? (allowPublisherWide ? '' : journals[0]?.id ?? '');
  const reviewBase = isSuperOnly ? '/platform-admin/reviews' : '/editorial/reviews';

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const qs = selectedJournalId ? `?journalId=${encodeURIComponent(selectedJournalId)}` : '';
      try {
        setItems((await apiRequest<{ data: ProposalItem[] }>(`${endpoint}${qs}`, { signal })).data);
      } catch (err) {
        if (isAbortError(err)) return;
        setError(err instanceof ApiError ? err.message : 'This list could not be loaded.');
      }
    },
    [endpoint, selectedJournalId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** Runs one change, reports its outcome and refreshes the list. */
  async function run(action: () => Promise<string>, failure: string) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      setNotice(await action());
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : failure);
    } finally {
      setBusy(false);
    }
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          journalId: form.journalId || null,
          guestEditors: form.guestEditors || null,
          description: form.description || null,
          submissionDeadline: form.submissionDeadline || null,
          submissionUrl: form.submissionUrl || null,
          status: 'DRAFT',
        }),
      });
      setCreating(false);
      return `The ${noun} was saved as a draft. Submit it for review, then publish it once it is approved.`;
    }, 'The draft could not be created.');
  }

  const submitForReview = (item: ProposalItem) =>
    run(async () => {
      const res = await apiRequest<{ reviewRequest?: { referenceCode: string } | null }>('/supervisory/submit', {
        method: 'POST',
        body: JSON.stringify({ resourceType: config.resourceType, resourceId: item.id, forceOpenReview: true }),
      });
      return res.reviewRequest
        ? `Submitted for publisher review (${res.reviewRequest.referenceCode}).`
        : 'The publisher has been notified.';
    }, 'It could not be submitted for review.');

  const changeStatus = (item: ProposalItem, status: 'PUBLISHED' | 'CLOSED') =>
    run(async () => {
      await apiRequest(`${endpoint}/${item.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      return status === 'PUBLISHED'
        ? `"${item.title}" is now live on the public website.`
        : `"${item.title}" is closed.`;
    }, 'The status could not be changed.');

  function confirmArchive() {
    const target = archiveTarget;
    setArchiveTarget(null);
    if (!target) return;
    void run(async () => {
      await apiRequest(`${endpoint}/${target.id}`, { method: 'DELETE' });
      return `"${target.title}" was archived.`;
    }, 'It could not be archived.');
  }

  return (
    <DashboardShell
      title={isSuperOnly ? config.supervisoryTitle : config.title}
      breadcrumb={isSuperOnly ? 'Journal Supervision' : 'Multi-Journal Portfolio'}
      actions={
        isSuperOnly ? (
          <Link href={`${reviewBase}?resourceType=${config.resourceType}`} className="rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
            Open Review Queue
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => {
              setForm({ ...EMPTY_FORM, journalId: defaultJournalId });
              setCreating((open) => !open);
            }}
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New {noun}
          </button>
        )
      }
    >
      {isSuperOnly && (
        <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">{config.supervisoryNote}</div>
      )}
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      {!isSuperOnly && creating && (
        <form onSubmit={handleCreate} className="mb-6 grid grid-cols-1 gap-3 rounded border border-border-hairline bg-white p-5 sm:grid-cols-2">
          <select aria-label="Journal" required={!allowPublisherWide} value={form.journalId} onChange={(e) => setForm({ ...form, journalId: e.target.value })} className={`sm:col-span-2 ${FIELD_CLASS}`}>
            {allowPublisherWide && <option value="">Publisher-Wide</option>}
            {journals.map((j) => <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>)}
          </select>
          <input required aria-label="Title" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={FIELD_CLASS} />
          <input required aria-label="URL slug" placeholder="url-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} className={`font-mono ${FIELD_CLASS}`} />
          <input aria-label="Guest editors" placeholder="Guest editors (optional)" value={form.guestEditors} onChange={(e) => setForm({ ...form, guestEditors: e.target.value })} className={FIELD_CLASS} />
          <input type="date" aria-label="Submission deadline" value={form.submissionDeadline} onChange={(e) => setForm({ ...form, submissionDeadline: e.target.value })} className={FIELD_CLASS} />
          <input type="url" aria-label="Submission URL" placeholder="Submission URL (optional)" value={form.submissionUrl} onChange={(e) => setForm({ ...form, submissionUrl: e.target.value })} className={`sm:col-span-2 ${FIELD_CLASS}`} />
          <textarea rows={2} aria-label="Description" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={`sm:col-span-2 ${FIELD_CLASS}`} />
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => setCreating(false)} className="rounded border border-slate-300 px-3 py-1.5 text-xs">Cancel</button>
            <button type="submit" disabled={busy} className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Save draft</button>
          </div>
        </form>
      )}

      <div className="divide-y divide-border-hairline rounded border border-border-hairline bg-white">
        {items.length === 0 && <p className="p-8 text-center text-sm text-ink-muted">Nothing here yet.</p>}
        {items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div>
              <p className="text-sm font-semibold text-navy-950">{item.title}</p>
              <p className="text-xs text-ink-muted">{item.journal ? `${item.journal.acronym} — ${item.journal.name}` : 'Publisher-Wide'}</p>
              <div className="mt-1 flex items-center gap-2">
                <StatusBadge status={item.status} />
                {item.supervisoryReview && (
                  <Link href={`${reviewBase}/${item.supervisoryReview.id}`} className="text-[10px] font-bold text-gold-700 hover:underline">
                    Review: {item.supervisoryReview.status.replace(/_/g, ' ')}
                  </Link>
                )}
              </div>
            </div>
            {isSuperOnly ? (
              !item.supervisoryReview && <span className="text-[11px] text-ink-muted">Not submitted</span>
            ) : (
              <div className="flex items-center gap-2">
                {item.status !== 'PUBLISHED' && item.journal && (
                  <button type="button" disabled={busy} onClick={() => void submitForReview(item)} className="inline-flex items-center gap-1 rounded border border-gold-400 bg-amber-50 px-2 py-1 text-xs font-semibold text-navy-900 disabled:opacity-60">
                    <Send className="h-3 w-3" aria-hidden="true" /> Submit for review
                  </button>
                )}
                {item.status !== 'PUBLISHED' && (
                  <button type="button" disabled={busy} onClick={() => void changeStatus(item, 'PUBLISHED')} className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
                    Publish
                  </button>
                )}
                {item.status === 'PUBLISHED' && (
                  <button type="button" disabled={busy} onClick={() => void changeStatus(item, 'CLOSED')} className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-60">
                    Close
                  </button>
                )}
                <button type="button" aria-label={`Archive ${item.title}`} disabled={busy} onClick={() => setArchiveTarget(item)} className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-60">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive this ${noun}?`}
        message={`"${archiveTarget?.title}" will be removed from the public website and from this list.`}
        confirmLabel="Archive"
        destructive
        onConfirm={confirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </DashboardShell>
  );
}
