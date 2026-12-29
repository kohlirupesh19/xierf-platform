'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Archive, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/components/AuthContext';
import { useJournal } from '@/components/JournalContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { VolumeRefusal } from '@/components/VolumeRefusal';
import { apiRequest, ApiError, isAbortError } from '@/lib/api';
import { describeSubmission, type VolumeSubmission } from '@/lib/volume-bundle';

interface JournalOption {
  id: string;
  name: string;
  acronym: string;
  slug: string;
}

interface VolumeItem {
  id: string;
  journalId: string | null;
  journal?: JournalOption | null;
  volumeNumber: number;
  publicationYear: number;
  title: string | null;
  description: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  issueCount: number;
  articleCount: number;
  supervisoryReview?: { id: string; referenceCode: string; status: string } | null;
}

export default function VolumesPage() {
  const { user } = useAuth();
  const isSuperOnly = Boolean(
    user?.roles.includes('SUPER_ADMIN') &&
      !user.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)),
  );
  const { selectedJournalId } = useJournal();
  const reviewBase = isSuperOnly ? '/platform-admin/reviews' : '/editorial/reviews';
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [filterJournalId, setFilterJournalId] = useState('');
  const [volumes, setVolumes] = useState<VolumeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ReactNode>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VolumeItem | null>(null);
  const [journalId, setJournalId] = useState('');
  const [volumeNumber, setVolumeNumber] = useState('1');
  const [publicationYear, setPublicationYear] = useState(String(new Date().getFullYear()));
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'DRAFT' | 'ACTIVE' | 'ARCHIVED'>('DRAFT');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<VolumeItem | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const qs = filterJournalId ? `?journalId=${encodeURIComponent(filterJournalId)}` : '';
      const [volRes, jRes] = await Promise.all([
        apiRequest<{ data: VolumeItem[] }>(`/admin/volumes${qs}`, { signal }),
        apiRequest<{ data: JournalOption[] }>('/admin/journals', { signal }),
      ]);
      setVolumes(volRes.data);
      setJournals(jRes.data);
      setJournalId((current) => current || (jRes.data[0]?.id ?? ''));
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load volumes');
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

  function openCreate() {
    setEditing(null);
    setJournalId(filterJournalId || journals[0]?.id || '');
    const scoped = filterJournalId ? volumes : volumes.filter((v) => v.journalId === (journals[0]?.id || ''));
    const nextNum = scoped.length > 0 ? Math.max(...scoped.map((v) => v.volumeNumber)) + 1 : 1;
    setVolumeNumber(String(nextNum));
    setPublicationYear(String(new Date().getFullYear()));
    setTitle('');
    setDescription('');
    setStatus('DRAFT');
    setError(null);
    setFormOpen(true);
  }

  function openEdit(v: VolumeItem) {
    setEditing(v);
    setJournalId(v.journalId || journals[0]?.id || '');
    setVolumeNumber(String(v.volumeNumber));
    setPublicationYear(String(v.publicationYear));
    setTitle(v.title || '');
    setDescription(v.description || '');
    setStatus(v.status);
    setError(null);
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        journalId: journalId || null,
        volumeNumber: Number(volumeNumber),
        publicationYear: Number(publicationYear),
        title: title.trim() || null,
        description: description.trim() || null,
        status,
      };
      if (editing) {
        await apiRequest(`/admin/volumes/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccess(`Volume ${payload.volumeNumber} updated.`);
      } else {
        await apiRequest('/admin/volumes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccess(`Volume ${payload.volumeNumber} (${payload.publicationYear}) created.`);
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(v: VolumeItem) {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/volumes/${v.id}/archive`, { method: 'POST' });
      setSuccess(`Volume ${v.volumeNumber} archived.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Archive failed');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/volumes/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccess(`Volume ${deleteTarget.volumeNumber} deleted.`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
      setDeleteTarget(null);
    }
  }

  async function submitForReview(v: VolumeItem) {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<VolumeSubmission>('/supervisory/publications/submit-volume', {
        method: 'POST',
        body: JSON.stringify({ volumeId: v.id }),
      });
      setSuccess(describeSubmission(`Volume ${v.volumeNumber}`, res));
      await load();
    } catch (err) {
      setError(<VolumeRefusal error={err} fallback="Unable to submit volume for approval." />);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <DashboardShell
      title={isSuperOnly ? 'Volume Review & Supervision' : 'Volume Management'}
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
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-4 w-4" /> New Volume
          </button>
        )
      }
    >
      {isSuperOnly && (
        <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          Supervisory mode: Routine volume creation belongs to each journal&apos;s Chief Editor and Editors. Inspect volumes below or act on pending items in the <strong>Supervisory Review Center</strong>.
        </div>
      )}
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {formOpen && (
        <form onSubmit={handleSave} className="mb-6 rounded border border-border-hairline bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900">
            {editing ? `Edit Volume ${editing.volumeNumber}` : 'Create New Volume'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Assign to Journal *</label>
              <select required value={journalId} onChange={(e) => setJournalId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Select journal…</option>
                {journals.map((j) => (
                  <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Volume Number *</label>
              <input required type="number" min={1} value={volumeNumber} onChange={(e) => setVolumeNumber(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Publication Year *</label>
              <input required type="number" min={1900} max={2200} value={publicationYear} onChange={(e) => setPublicationYear(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Volume Title (optional)</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            {/* New volumes always start as drafts; the publisher approves them before they can go live. */}
            {editing && <div>
              <label className="block text-xs font-semibold">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as 'DRAFT' | 'ACTIVE' | 'ARCHIVED')} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>}
            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold">Description (optional)</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
              {saving ? 'Saving…' : 'Save Volume'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded border border-border-hairline bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border-hairline bg-surface text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-4 py-3">Journal</th>
              <th className="px-4 py-3">Volume</th>
              <th className="px-4 py-3">Year</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Issues / Articles</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-muted">Loading volumes…</td></tr>
            ) : volumes.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-muted">No volumes created yet. Click &ldquo;New Volume&rdquo; and assign it to a journal.</td></tr>
            ) : (
              volumes.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    {v.journal ? (
                      <span className="rounded border border-border-hairline bg-surface px-2 py-0.5 font-mono text-xs font-bold text-navy-900">
                        {v.journal.acronym}
                      </span>
                    ) : (
                      <span className="text-xs text-ink-muted">Unassigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold text-navy-950">
                    Volume {v.volumeNumber}
                    {v.title ? <div className="text-xs font-normal text-ink-muted">{v.title}</div> : null}
                  </td>
                  <td className="px-4 py-3">{v.publicationYear}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={v.status} />
                    {v.supervisoryReview && (
                      <Link href={`${reviewBase}/${v.supervisoryReview.id}`} className="mt-1 block text-[10px] font-bold text-gold-700 hover:underline">
                        Review: {v.supervisoryReview.status.replace(/_/g, ' ')}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{v.issueCount} iss &middot; {v.articleCount} art</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {isSuperOnly ? (
                        v.supervisoryReview ? (
                          <Link href={`${reviewBase}/${v.supervisoryReview.id}`} className="rounded bg-navy-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-navy-800">
                            Review
                          </Link>
                        ) : (
                          <span className="text-[11px] text-ink-muted">Not submitted</span>
                        )
                      ) : (
                        <>
                          <button type="button" onClick={() => void submitForReview(v)} className="inline-flex items-center gap-1 rounded border border-gold-400 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-navy-900 hover:bg-amber-100" title="Submit for Publisher Review">
                            <Send className="h-3 w-3" /> Submit
                          </button>
                          <button type="button" onClick={() => openEdit(v)} className="rounded border border-slate-300 p-1.5 text-navy-900 hover:bg-slate-50" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                          {v.status !== 'ARCHIVED' && (
                            <button type="button" onClick={() => void handleArchive(v)} className="rounded border border-slate-300 p-1.5 text-amber-700 hover:bg-amber-50" title="Archive"><Archive className="h-3.5 w-3.5" /></button>
                          )}
                          <button type="button" onClick={() => setDeleteTarget(v)} className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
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
        title={`Delete Volume ${deleteTarget?.volumeNumber}?`}
        message="Volumes containing published issues cannot be deleted. This action cannot be undone."
        confirmLabel="Delete Volume"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </DashboardShell>
  );
}
