'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, FolderKanban, Plus, Send, Trash2 } from 'lucide-react';
import { PERMISSIONS } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/AuthContext';
import { apiRequest, ApiError, isAbortError, formatDateOnly } from '@/lib/api';

interface JournalOption {
  id: string;
  name: string;
  acronym: string;
}

interface VolumeOption {
  id: string;
  journalId: string | null;
  volumeNumber: number;
  publicationYear: number;
}

interface SpecialIssueOption {
  id: string;
  journalId: string;
  title: string;
}

interface IssueItem {
  id: string;
  journalId: string | null;
  journal?: JournalOption | null;
  specialIssueId: string | null;
  specialIssue?: { id: string; title: string } | null;
  volumeId: string;
  volumeNumber: number;
  issueNumber: number;
  slug: string;
  title: string;
  publicationYear: number;
  publicationDate: string | null;
  isSpecialIssue: boolean;
  status: string;
  articleCount: number;
  supervisoryReview?: { id: string; referenceCode: string; status: string } | null;
}

/** Not everybody who manages issues may see special issues; for them the list is simply empty. */
async function fetchSpecialIssues(signal?: AbortSignal): Promise<{ data: SpecialIssueOption[] }> {
  try {
    return await apiRequest<{ data: SpecialIssueOption[] }>('/admin/special-issues', { signal });
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return { data: [] };
    throw err;
  }
}

export default function IssuesPage() {
  const { user, hasPermission } = useAuth();
  const isSuperOnly = Boolean(
    user?.roles.includes('SUPER_ADMIN') &&
      !user.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)),
  );
  const { selectedJournalId } = useJournal();
  const reviewBase = isSuperOnly ? '/platform-admin/reviews' : '/editorial/reviews';
  const canDelete = hasPermission(PERMISSIONS.ISSUES_PUBLISH);
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [filterJournalId, setFilterJournalId] = useState('');
  const [volumes, setVolumes] = useState<VolumeOption[]>([]);
  const [specialIssues, setSpecialIssues] = useState<SpecialIssueOption[]>([]);
  const [issues, setIssues] = useState<IssueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IssueItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [journalId, setJournalId] = useState('');
  const [volumeId, setVolumeId] = useState('');
  const [specialIssueId, setSpecialIssueId] = useState('');
  const [issueNumber, setIssueNumber] = useState('1');
  const [title, setTitle] = useState('');
  const [publicationYear, setPublicationYear] = useState(String(new Date().getFullYear()));
  const [publicationDate, setPublicationDate] = useState('');
  const [description, setDescription] = useState('');
  const [isSpecialIssue, setIsSpecialIssue] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const qs = filterJournalId ? `?journalId=${encodeURIComponent(filterJournalId)}` : '';
      const [jRes, volRes, siRes, issRes] = await Promise.all([
        apiRequest<{ data: JournalOption[] }>('/admin/journals', { signal }),
        apiRequest<{ data: VolumeOption[] }>('/admin/volumes', { signal }),
        fetchSpecialIssues(signal),
        apiRequest<{ data: IssueItem[] }>(`/admin/issues${qs}`, { signal }),
      ]);
      setJournals(jRes.data);
      setVolumes(volRes.data);
      setSpecialIssues(siRes.data);
      setIssues(issRes.data);
      setJournalId((current) => current || (jRes.data[0]?.id ?? ''));
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load issues');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [filterJournalId]);

  useEffect(() => {
    setFilterJournalId(selectedJournalId || '');
    if (selectedJournalId) setJournalId(selectedJournalId);
  }, [selectedJournalId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const scopedVolumes = journalId ? volumes.filter((v) => v.journalId === journalId) : volumes;
  const scopedSpecialIssues = journalId ? specialIssues.filter((s) => s.journalId === journalId) : specialIssues;

  useEffect(() => {
    if (scopedVolumes.length > 0 && !scopedVolumes.some((v) => v.id === volumeId)) {
      setVolumeId(scopedVolumes[0].id);
      setPublicationYear(String(scopedVolumes[0].publicationYear));
    }
  }, [journalId, scopedVolumes, volumeId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/admin/issues', {
        method: 'POST',
        body: JSON.stringify({
          journalId: journalId || null,
          volumeId,
          specialIssueId: specialIssueId || null,
          issueNumber: Number(issueNumber),
          title,
          publicationYear: Number(publicationYear),
          publicationDate: publicationDate || null,
          description: description || null,
          isSpecialIssue: isSpecialIssue || Boolean(specialIssueId),
          status: 'DRAFT',
        }),
      });
      setSuccess('Issue created as Draft. Open the Issue Workbench to add articles and publish.');
      setFormOpen(false);
      setTitle('');
      setDescription('');
      setSpecialIssueId('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create issue');
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicate(id: string) {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/issues/${id}/duplicate`, { method: 'POST' });
      setSuccess('Issue configuration duplicated as a new draft.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Duplicate failed');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ deleted: boolean; detachedArticles: number }>(
        `/admin/issues/${deleteTarget.id}`,
        { method: 'DELETE' },
      );
      setSuccess(
        `Deleted Vol. ${deleteTarget.volumeNumber}, Issue ${deleteTarget.issueNumber} ("${deleteTarget.title}").${
          res.detachedArticles > 0
            ? ` ${res.detachedArticles} article(s) were preserved as unassigned.`
            : ''
        }`,
      );
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function submitForReview(item: IssueItem) {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ reviewRequest?: { referenceCode: string } | null }>('/supervisory/submit', {
        method: 'POST',
        body: JSON.stringify({ resourceType: 'ISSUE', resourceId: item.id, forceOpenReview: true }),
      });
      setSuccess(
        res.reviewRequest
          ? `Issue "${item.title}" submitted for Publisher Review (${res.reviewRequest.referenceCode}).`
          : `Issue "${item.title}" logged for publisher notification.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit issue for review.');
    }
  }

  return (
    <DashboardShell
      title={isSuperOnly ? 'Issue Review & Supervision' : 'Issue Management'}
      breadcrumb={isSuperOnly ? 'Journal Supervision' : 'Multi-Journal Publishing'}
      actions={
        isSuperOnly ? (
          <Link
            href="/platform-admin/publications"
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            Open Volumes &amp; Articles
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-4 w-4" /> New Issue
          </button>
        )
      }
    >
      {isSuperOnly && (
        <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          Supervisory mode: Routine issue creation belongs to Chief Editors and authorized Editors. Inspect issues below or review pending submissions in the <strong>Supervisory Review Center</strong>.
        </div>
      )}
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {formOpen && (
        <form onSubmit={handleCreate} className="mb-6 rounded border border-border-hairline bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900">Create New Issue</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold">Assign to Journal *</label>
              <select required value={journalId} onChange={(e) => setJournalId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Select journal…</option>
                {journals.map((j) => (
                  <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Volume *</label>
              <select required value={volumeId} onChange={(e) => setVolumeId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                {scopedVolumes.length === 0 ? (
                  <option value="">No volumes for this journal — create one first</option>
                ) : (
                  scopedVolumes.map((v) => (
                    <option key={v.id} value={v.id}>Volume {v.volumeNumber} ({v.publicationYear})</option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Special Issue (optional)</label>
              <select value={specialIssueId} onChange={(e) => setSpecialIssueId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Regular Issue</option>
                {scopedSpecialIssues.map((s) => (
                  <option key={s.id} value={s.id}>{s.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Issue Number *</label>
              <input required type="number" min={1} value={issueNumber} onChange={(e) => setIssueNumber(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Issue Title / Theme *</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Publication Year *</label>
              <input required type="number" min={1900} max={2200} value={publicationYear} onChange={(e) => setPublicationYear(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Publication Date (optional)</label>
              <input type="date" value={publicationDate} onChange={(e) => setPublicationDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-xs font-medium text-navy-900">
                <input type="checkbox" checked={isSpecialIssue || Boolean(specialIssueId)} onChange={(e) => setIsSpecialIssue(e.target.checked)} />
                Mark as Special Issue
              </label>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold">Description (optional)</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" disabled={saving || scopedVolumes.length === 0} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
              {saving ? 'Creating…' : 'Create Issue Draft'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded border border-border-hairline bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border-hairline bg-surface text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-4 py-3">Journal</th>
              <th className="px-4 py-3">Volume / Issue</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Articles</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-muted">Loading issues…</td></tr>
            ) : issues.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-muted">No issues created yet.</td></tr>
            ) : (
              issues.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    {item.journal ? (
                      <span className="rounded border border-border-hairline bg-surface px-2 py-0.5 font-mono text-xs font-bold text-navy-900">
                        {item.journal.acronym}
                      </span>
                    ) : (
                      <span className="text-xs text-ink-muted">Unassigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium">Vol. {item.volumeNumber}, Issue {item.issueNumber}</td>
                  <td className="px-4 py-3">
                    <Link href={`/issues/${item.id}`} className="font-semibold text-navy-950 hover:text-accent-blue">{item.title}</Link>
                    {(item.isSpecialIssue || item.specialIssue) && (
                      <span className="ml-2 rounded bg-gold-100 px-1.5 py-0.5 text-[10px] font-semibold text-navy-900">
                        {item.specialIssue ? `Special: ${item.specialIssue.title}` : 'Special Issue'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">
                    {item.publicationDate ? formatDateOnly(item.publicationDate) : item.publicationYear}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.status} />
                    {item.supervisoryReview && (
                      <Link href={`${reviewBase}/${item.supervisoryReview.id}`} className="mt-1 block text-[10px] font-bold text-gold-700 hover:underline">
                        Review: {item.supervisoryReview.status.replace(/_/g, ' ')}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">{item.articleCount}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {isSuperOnly ? (
                        item.supervisoryReview ? (
                          <Link href={`${reviewBase}/${item.supervisoryReview.id}`} className="rounded bg-navy-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-navy-800">
                            Review
                          </Link>
                        ) : (
                          <Link href={`/issues/${item.id}`} className="rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-50">
                            Inspect
                          </Link>
                        )
                      ) : (
                        <>
                          <button type="button" onClick={() => void submitForReview(item)} className="inline-flex items-center gap-1 rounded border border-gold-400 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-navy-900 hover:bg-amber-100" title="Submit for Publisher Review">
                            <Send className="h-3 w-3" /> Submit
                          </button>
                          <Link href={`/issues/${item.id}`} className="inline-flex items-center gap-1 rounded bg-navy-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-navy-800">
                            <FolderKanban className="h-3 w-3" /> Workbench
                          </Link>
                          <button type="button" onClick={() => void handleDuplicate(item.id)} className="rounded border border-slate-300 p-1.5 text-navy-900 hover:bg-slate-50" title="Duplicate"><Copy className="h-3.5 w-3.5" /></button>
                          {canDelete && (
                            <button type="button" onClick={() => setDeleteTarget(item)} className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Vol. ${deleteTarget?.volumeNumber}, Issue ${deleteTarget?.issueNumber}?`}
        message="Articles inside this issue will be safely preserved as unassigned."
        confirmLabel={deleting ? 'Deleting…' : 'Delete Issue'}
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </DashboardShell>
  );
}
