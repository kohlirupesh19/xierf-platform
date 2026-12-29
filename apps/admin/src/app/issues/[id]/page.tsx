'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Eye,
  FilePlus2,
  Globe,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { ARTICLE_TYPE_LABELS, PERMISSIONS, type ArticleType } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/AuthContext';
import { apiRequest, ApiError, isAbortError, uploadMediaFile, WEBSITE_URL } from '@/lib/api';

interface IssueArticleItem {
  id: string;
  title: string;
  slug: string;
  articleType: ArticleType;
  status: string;
  editorialStatus: string;
  pageRange: string | null;
  doi: string | null;
  displayOrder: number;
  authors: Array<{ fullName: string; isCorresponding: boolean }>;
  hasPdf: boolean;
  pdfUrl: string | null;
}

interface IssueDetail {
  id: string;
  journalId: string | null;
  volumeId: string;
  volumeNumber: number;
  issueNumber: number;
  slug: string;
  title: string;
  publicationYear: number;
  publicationDate: string | null;
  description: string | null;
  editorialNote: string | null;
  coverImageId: string | null;
  coverImageUrl: string | null;
  issueDoi: string | null;
  isSpecialIssue: boolean;
  status: string;
  articles: IssueArticleItem[];
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  articleChecks: Array<{
    articleId: string;
    title: string;
    passed: boolean;
    issues: string[];
  }>;
}

interface UnassignedArticle {
  id: string;
  title: string;
  status: string;
  authors: string[];
  hasPdf: boolean;
}

export default function IssueWorkbenchPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canPublish = hasPermission(PERMISSIONS.ISSUES_PUBLISH);

  const [issue, setIssue] = useState<IssueDetail | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [availableArticles, setAvailableArticles] = useState<UnassignedArticle[]>([]);
  const [selectedArticleId, setSelectedArticleId] = useState('');

  const [title, setTitle] = useState('');
  const [publicationDate, setPublicationDate] = useState('');
  const [description, setDescription] = useState('');
  const [editorialNote, setEditorialNote] = useState('');
  const [issueDoi, setIssueDoi] = useState('');
  const [coverImageId, setCoverImageId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [unpublishConfirm, setUnpublishConfirm] = useState(false);
  const [publishConfirm, setPublishConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [detail, val] = await Promise.all([
        apiRequest<IssueDetail>(`/admin/issues/${id}`, { signal }),
        apiRequest<ValidationResult>(`/admin/issues/${id}/validate`, { signal }),
      ]);
      // Only articles of the same journal can join an issue.
      const articleQuery = new URLSearchParams({ unassigned: 'true', limit: '100', journalId: detail.journalId ?? '' });
      const unassigned = detail.journalId
        ? await apiRequest<{ data: UnassignedArticle[] }>(`/admin/articles?${articleQuery}`, { signal })
        : { data: [] };
      setIssue(detail);
      setValidation(val);
      setAvailableArticles(unassigned.data);
      setTitle(detail.title);
      setPublicationDate(detail.publicationDate ? detail.publicationDate.slice(0, 10) : '');
      setDescription(detail.description || '');
      setEditorialNote(detail.editorialNote || '');
      setIssueDoi(detail.issueDoi || '');
      setCoverImageId(detail.coverImageId);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load issue');
    }
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function saveMetadata(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/issues/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          publicationDate: publicationDate || null,
          description: description || null,
          editorialNote: editorialNote || null,
          issueDoi: issueDoi || null,
          coverImageId,
        }),
      });
      setSuccess('Issue metadata saved.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save metadata');
    } finally {
      setBusy(false);
    }
  }

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await uploadMediaFile(file, { visibility: 'PUBLIC', expectedKind: 'image', journalId: issue?.journalId });
      setCoverImageId(uploaded.id);
      await apiRequest(`/admin/issues/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ coverImageId: uploaded.id }),
      });
      setSuccess('Cover image uploaded and linked.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cover upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddArticle() {
    if (!selectedArticleId) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/issues/${id}/articles`, {
        method: 'POST',
        body: JSON.stringify({ articleId: selectedArticleId }),
      });
      setSelectedArticleId('');
      setSuccess('Article added to this issue.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add article');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveArticle(articleId: string) {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/admin/issues/${id}/articles/${articleId}`, { method: 'DELETE' });
      setSuccess('Article removed from issue.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove article');
    } finally {
      setBusy(false);
    }
  }

  async function moveArticle(index: number, delta: -1 | 1) {
    if (!issue) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= issue.articles.length) return;
    const ordered = [...issue.articles];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(nextIdx, 0, moved);
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/admin/issues/${id}/articles/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ articleIds: ordered.map((a) => a.id) }),
      });
      setSuccess('Article ordering updated.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reorder failed');
    } finally {
      setBusy(false);
    }
  }

  async function openWebsitePreview() {
    try {
      const res = await apiRequest<{ token: string }>('/admin/preview-token', {
        method: 'POST',
        body: JSON.stringify({ kind: 'issue', id }),
      });
      window.open(
        `${WEBSITE_URL}/preview/issue?token=${encodeURIComponent(res.token)}`,
        '_blank',
        'noopener,noreferrer',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate website preview');
    }
  }

  async function handlePublish() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    setPublishConfirm(false);
    try {
      await apiRequest(`/admin/issues/${id}/publish`, { method: 'POST' });
      setSuccess('Issue published! Public website pages and cache have been updated.');
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.message}${err.errors ? ' ' + err.errors.join(' | ') : ''}`
          : 'Publish failed',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleUnpublish() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    setUnpublishConfirm(false);
    try {
      await apiRequest(`/admin/issues/${id}/unpublish`, {
        method: 'POST',
        body: JSON.stringify({ confirmed: true }),
      });
      setSuccess('Issue unpublished. It is now hidden from the public website while all records remain intact.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unpublish failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteIssue() {
    setBusy(true);
    setError(null);
    setDeleteConfirm(false);
    try {
      await apiRequest(`/admin/issues/${id}`, { method: 'DELETE' });
      router.replace('/issues');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
      setBusy(false);
    }
  }

  if (!issue) {
    return (
      <DashboardShell title="Issue Workbench" breadcrumb="Issues">
        <p className="text-sm text-ink-muted">{error || 'Loading issue workbench…'}</p>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title={`Vol. ${issue.volumeNumber}, Issue ${issue.issueNumber}: ${issue.title}`}
      breadcrumb="Issue Publishing Workbench"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={issue.status} />
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded border border-border-hairline bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" /> {showPreview ? 'Hide Preview' : 'Preview Issue'}
          </button>
          <button
            type="button"
            onClick={() => void openWebsitePreview()}
            className="inline-flex items-center gap-1.5 rounded border border-navy-900 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Website Preview
          </button>
          {issue.status === 'PUBLISHED' && (
            <a
              href={`${WEBSITE_URL}/issue/${issue.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-navy-900 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900"
            >
              View Live <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {canPublish && issue.status !== 'PUBLISHED' && (
            <button
              type="button"
              disabled={!validation?.valid || busy}
              onClick={() => setPublishConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Globe className="h-3.5 w-3.5" /> Publish Issue
            </button>
          )}
          {canPublish && issue.status === 'PUBLISHED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setUnpublishConfirm(true)}
              className="rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              Unpublish
            </button>
          )}
          {canPublish && issue.status !== 'PUBLISHED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteConfirm(true)}
              className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Issue
            </button>
          )}
        </div>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {/* Pre-Publication Validation Panel */}
      {validation && (
        <section
          className={`mb-6 rounded border p-4 ${
            validation.valid
              ? 'border-emerald-200 bg-emerald-50'
              : 'border-amber-300 bg-amber-50'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-bold">
            {validation.valid ? (
              <>
                <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                <span className="text-emerald-900">Ready to Publish — All Required Checks Passed</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-5 w-5 text-amber-700" />
                <span className="text-amber-900">Pre-Publication Validation Incomplete ({validation.errors.length} blocking issue{validation.errors.length === 1 ? '' : 's'})</span>
              </>
            )}
          </div>
          {validation.errors.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-6 text-xs text-red-900">
              {validation.errors.map((err, i) => <li key={i}>{err}</li>)}
            </ul>
          )}
          {validation.warnings.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-6 text-xs text-amber-900">
              {validation.warnings.map((w, i) => <li key={i}>Warning: {w}</li>)}
            </ul>
          )}
        </section>
      )}

      {/* Optional Issue Preview */}
      {showPreview && (
        <section className="mb-6 rounded border-2 border-navy-900 bg-white p-6">
          <p className="text-xs font-bold uppercase tracking-widest text-gold-600">
            Preview — Volume {issue.volumeNumber}, Issue {issue.issueNumber} ({issue.publicationYear})
          </p>
          <h2 className="mt-1 font-serif text-2xl font-bold text-navy-900">{issue.title}</h2>
          {issue.description && <p className="mt-2 text-sm text-slate-700">{issue.description}</p>}
          <h3 className="mt-5 border-b border-border-hairline pb-1 text-sm font-bold text-navy-900">
            Table of Contents ({issue.articles.length})
          </h3>
          <ol className="mt-3 divide-y divide-border-hairline text-sm">
            {issue.articles.map((a, idx) => (
              <li key={a.id} className="py-2.5">
                <p className="font-semibold text-navy-900">
                  {idx + 1}. {a.title}
                </p>
                <p className="text-xs text-ink-muted">
                  {a.authors.map((au) => au.fullName).join(', ') || 'No authors'} &middot;{' '}
                  {ARTICLE_TYPE_LABELS[a.articleType]} {a.pageRange ? `· pp. ${a.pageRange}` : ''}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Issue Articles & Ordering */}
        <section className="space-y-5 lg:col-span-7">
          <div className="rounded border border-border-hairline bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
              <h2 className="text-sm font-bold text-navy-900">
                Papers in This Issue ({issue.articles.length})
              </h2>
              <Link
                href={`/articles/new?issueId=${issue.id}`}
                className="inline-flex items-center gap-1 rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <FilePlus2 className="h-3.5 w-3.5" /> Create New Paper
              </Link>
            </div>

            {/* Method B: Add existing paper */}
            <div className="mt-4 flex flex-wrap gap-2 rounded border border-border-hairline bg-surface p-3">
              <label htmlFor="assign-article" className="sr-only">Select existing paper</label>
              <select
                id="assign-article"
                value={selectedArticleId}
                onChange={(e) => setSelectedArticleId(e.target.value)}
                className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">Select an existing unassigned article…</option>
                {availableArticles.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({a.hasPdf ? 'PDF ready' : 'No PDF'})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedArticleId || busy}
                onClick={() => void handleAddArticle()}
                className="inline-flex items-center gap-1 rounded bg-navy-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add to Issue
              </button>
            </div>

            {issue.articles.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-muted">
                No papers assigned yet. Create a new paper or add an existing draft above.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-border-hairline">
                {issue.articles.map((a, idx) => (
                  <li key={a.id} className="flex items-start justify-between gap-3 py-3.5">
                    <div className="min-w-0">
                      <Link href={`/articles/${a.id}`} className="text-sm font-semibold text-navy-900 hover:underline">
                        {idx + 1}. {a.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {a.authors.map((au) => au.fullName).join(', ') || 'No authors yet'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <StatusBadge status={a.status} />
                        <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${a.hasPdf ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>
                          {a.hasPdf ? 'PDF Attached' : 'PDF Missing'}
                        </span>
                        {a.doi && <span className="text-[11px] text-ink-muted">DOI: {a.doi}</span>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || busy}
                        onClick={() => void moveArticle(idx, -1)}
                        className="rounded border border-border-hairline p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        title="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === issue.articles.length - 1 || busy}
                        onClick={() => void moveArticle(idx, 1)}
                        className="rounded border border-border-hairline p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        title="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRemoveArticle(a.id)}
                        className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                        title="Remove from issue"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Right: Issue Metadata & Cover */}
        <section className="space-y-5 lg:col-span-5">
          <form onSubmit={saveMetadata} className="space-y-4 rounded border border-border-hairline bg-white p-5">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
              Issue Details
            </h2>
            <div>
              <label htmlFor="wb-title" className="block text-xs font-semibold text-navy-900">Title *</label>
              <input id="wb-title" type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="wb-date" className="block text-xs font-semibold text-navy-900">Publication Date *</label>
              <input id="wb-date" type="date" value={publicationDate} onChange={(e) => setPublicationDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="wb-doi" className="block text-xs font-semibold text-navy-900">Issue DOI (only if registered)</label>
              <input id="wb-doi" type="text" value={issueDoi} onChange={(e) => setIssueDoi(e.target.value)} placeholder="10.xxxxx/ijfma..." className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="wb-desc" className="block text-xs font-semibold text-navy-900">Description</label>
              <textarea id="wb-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="wb-note" className="block text-xs font-semibold text-navy-900">Editorial / Introductory Note</label>
              <textarea id="wb-note" rows={4} value={editorialNote} onChange={(e) => setEditorialNote(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <button type="submit" disabled={busy} className="w-full rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
              {busy ? 'Saving…' : 'Save Issue Details'}
            </button>
          </form>

          <div className="rounded border border-border-hairline bg-white p-5">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
              Cover Image
            </h2>
            {issue.coverImageUrl && (
              <img src={issue.coverImageUrl} alt="Issue cover" className="mt-3 h-44 w-32 rounded border border-border-hairline object-cover" />
            )}
            <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded border border-border-hairline bg-surface px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-100">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Cover (PNG/JPEG/WebP)</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void handleCoverUpload(e)} />
            </label>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={publishConfirm}
        title="Publish This Issue?"
        message={`Publishing "${issue.title}" will transactionally mark this issue and all ${issue.articles.length} attached article(s) as Published, update the Current Issue and Archives on the public website, and record the event in the Audit Log.`}
        confirmLabel="Publish Now"
        busy={busy}
        onConfirm={() => void handlePublish()}
        onCancel={() => setPublishConfirm(false)}
      />

      <ConfirmDialog
        open={unpublishConfirm}
        title="Unpublish This Issue?"
        message={`Unpublishing "${issue.title}" will immediately remove it and its articles from public website listings. All database records and audit history will be preserved.`}
        confirmLabel="Unpublish Issue"
        destructive
        busy={busy}
        onConfirm={() => void handleUnpublish()}
        onCancel={() => setUnpublishConfirm(false)}
      />

      <ConfirmDialog
        open={deleteConfirm}
        title="Delete This Issue?"
        message={`Deleting "${issue.title}" removes this issue permanently. All ${issue.articles.length} attached article(s) will be preserved as unassigned records, and the deletion will be logged in the Audit Log.`}
        confirmLabel="Delete Issue"
        destructive
        busy={busy}
        onConfirm={() => void handleDeleteIssue()}
        onCancel={() => setDeleteConfirm(false)}
      />
    </DashboardShell>
  );
}
