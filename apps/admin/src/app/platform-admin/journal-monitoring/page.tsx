'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  Layers,
  MessageSquarePlus,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError, formatDateOnly, WEBSITE_URL } from '@/lib/api';

interface JournalOpt {
  id: string;
  acronym: string;
  name: string;
  slug: string;
  status: string;
}

interface PreviewPage {
  id: string;
  baseSlug: string;
  title: string;
  slug: string;
  category: string;
  summary: string | null;
  contentHtml: string;
  seoTitle: string | null;
  seoDescription: string | null;
  isPublished: boolean;
  isCustom: boolean;
  isOverride: boolean;
  sourceType: 'template' | 'override' | 'custom';
  headingId: string | null;
  updatedAt: string;
  supervisoryReview: { id: string; referenceCode: string; status: string } | null;
}

interface NavItemPreview {
  id: string;
  label: string;
  itemType: string;
  parentId: string | null;
  pageSlug: string | null;
  url: string | null;
  isVisible: boolean;
  displayOrder: number;
}

interface MonitoringData {
  journal: {
    id: string;
    name: string;
    acronym: string;
    slug: string;
    status: string;
    isPublic: boolean;
    editorialEmail: string | null;
    shortDescription: string | null;
    fullDescription: string | null;
    aims: string | null;
    scope: string | null;
    submissionInstructions: string | null;
    issnPrint: string | null;
    issnOnline: string | null;
    updatedAt: string;
  };
  pages: PreviewPage[];
  navItems: NavItemPreview[];
  navItemCount: number;
  announcementCount: number;
  chiefEditors?: Array<{ id: string; fullName: string; email: string }>;
  reviews: Array<{
    id: string;
    referenceCode: string;
    resourceType?: string;
    resourceTitle: string;
    status: string;
    priority?: string;
    decisionReason?: string | null;
    submittedAt: string;
    latestSubmission?: {
      versionNumber: number;
      changeSummary: string | null;
      submittedByName: string | null;
      createdAt: string;
    } | null;
  }>;
}

export default function JournalWebsiteMonitoringPage() {
  const [journals, setJournals] = useState<JournalOpt[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [data, setData] = useState<MonitoringData | null>(null);
  const [tab, setTab] = useState<'pages' | 'navigation' | 'profile' | 'reviews'>('pages');
  const [previewPage, setPreviewPage] = useState<PreviewPage | null>(null);

  // Request Changes modal
  const [changeTarget, setChangeTarget] = useState<{
    resourceType: 'JOURNAL_PAGE' | 'JOURNAL_POLICY' | 'JOURNAL_PROFILE' | 'JOURNAL_NAVIGATION';
    resourceId: string;
    title: string;
  } | null>(null);
  const [changeTitle, setChangeTitle] = useState('');
  const [changeSummary, setChangeSummary] = useState('');
  const [changePriority, setChangePriority] = useState<'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL'>('NORMAL');
  const [changeDeadline, setChangeDeadline] = useState('');
  const [changeField, setChangeField] = useState('');
  const [submittingChange, setSubmittingChange] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void apiRequest<{ data: JournalOpt[] }>('/admin/journals')
      .then((res) => {
        setJournals(res.data);
        if (res.data[0]) setSelectedId(res.data[0].id);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load journals.'));
  }, []);

  const load = useCallback(async (jId: string) => {
    if (!jId) return;
    try {
      const res = await apiRequest<MonitoringData>(`/supervisory/journals/${jId}/monitoring`);
      setData(res);
      setPreviewPage((prev) =>
        prev ? res.pages.find((p) => p.baseSlug === prev.baseSlug) ?? res.pages[0] ?? null : res.pages[0] ?? null,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load journal preview.');
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      setPreviewPage(null);
      void load(selectedId);
    }
  }, [selectedId, load]);

  const sanitizedPreviewHtml = useMemo(() => {
    if (!previewPage?.contentHtml) return '';
    if (typeof window === 'undefined') return '';
    return DOMPurify.sanitize(previewPage.contentHtml);
  }, [previewPage]);

  async function submitChangeRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!changeTarget || !data) return;
    setSubmittingChange(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ reviewRequest: { id: string; referenceCode: string } }>(
        '/supervisory/request-page-change',
        {
          method: 'POST',
          body: JSON.stringify({
            journalId: data.journal.id,
            resourceType: changeTarget.resourceType,
            resourceId: changeTarget.resourceId,
            title: changeTitle.trim() || null,
            summary: changeSummary.trim(),
            fieldPath: changeField.trim() || null,
            priority: changePriority,
            deadline: changeDeadline || null,
          }),
        },
      );
      setNotice(
        `Change request sent to the Chief Editor (${res.reviewRequest.referenceCode}). They have been notified to update "${changeTitle.trim() || changeTarget.title}".`,
      );
      setChangeTarget(null);
      setChangeTitle('');
      setChangeSummary('');
      setChangeField('');
      setChangeDeadline('');
      await load(data.journal.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send change request.');
    } finally {
      setSubmittingChange(false);
    }
  }

  return (
    <DashboardShell
      title="Journal Website Preview & Supervision"
      breadcrumb="Read-Only Preview · Request Changes from Chief Editor"
      actions={
        journals.length > 0 ? (
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900"
          >
            {journals.map((j) => (
              <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
            ))}
          </select>
        ) : undefined
      }
    >
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
        <strong>Supervisory Preview Mode:</strong> The assigned Chief Editor builds and edits these pages and navigation inside the Editorial Dashboard. Inspect any page or profile below and click <strong>Ask for Changes</strong> if revisions are required.
      </div>

      {data && (
        <div className="space-y-5">
          {/* Header summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-hairline bg-white p-4 text-xs">
            <div>
              <span className="font-mono font-bold text-navy-900">{data.journal.acronym}</span>
              <h2 className="text-base font-bold text-navy-900">{data.journal.name}</h2>
              <p className="text-ink-muted">
                Status: <strong>{data.journal.status}</strong> · Chief Editor:{' '}
                <strong>{data.chiefEditors?.length ? data.chiefEditors.map((c) => c.fullName).join(', ') : 'None assigned'}</strong> ·
                Pages: <strong>{data.pages.length}</strong> · Requests: <strong>{data.reviews.length}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setChangeTitle('');
                  setChangeTarget({
                    resourceType: 'JOURNAL_PROFILE',
                    resourceId: data.journal.id,
                    title: `${data.journal.acronym} — Quality / General Change`,
                  });
                }}
                className="inline-flex items-center gap-1 rounded bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" /> Ask for Changes (Any Topic)
              </button>
              <a
                href={`${WEBSITE_URL}/journals/${data.journal.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-border-hairline px-3 py-1.5 font-semibold text-navy-900 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Live Site
              </a>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="flex flex-nowrap gap-2 overflow-x-auto border-b border-border-hairline pb-3 sm:flex-wrap">
            {[
              { k: 'pages', l: `Pages Preview (${data.pages.length})` },
              { k: 'navigation', l: `Navigation Preview (${data.navItemCount})` },
              { k: 'profile', l: 'Profile & Scope Preview' },
              { k: 'reviews', l: `Change Requests & Reviews (${data.reviews.length})` },
            ].map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setTab(t.k as typeof tab)}
                className={`rounded px-3.5 py-2 text-xs font-semibold ${tab === t.k ? 'bg-navy-900 text-white' : 'border border-border-hairline bg-white text-navy-900'}`}
              >
                {t.l}
              </button>
            ))}
          </div>

          {tab === 'pages' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {/* Page list */}
              <div className="rounded-lg border border-border-hairline bg-white overflow-hidden">
                <div className="border-b border-border-hairline bg-slate-50 px-4 py-2.5 text-xs font-bold text-navy-900">
                  Journal Pages &amp; Policies
                </div>
                <div className="max-h-[540px] divide-y divide-border-hairline overflow-y-auto text-xs">
                  {data.pages.map((p) => {
                    const active = previewPage?.baseSlug === p.baseSlug;
                    return (
                      <button
                        key={p.baseSlug}
                        type="button"
                        onClick={() => setPreviewPage(p)}
                        className={`block w-full px-4 py-3 text-left transition ${active ? 'bg-sky-50 border-l-2 border-navy-900' : 'hover:bg-slate-50'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-navy-900">{p.title}</span>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${p.isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                            {p.isPublished ? 'PUBLISHED' : 'DRAFT'}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-ink-muted">
                          <span>/{p.baseSlug}</span>
                          <span>·</span>
                          <span className="uppercase">{p.sourceType}</span>
                        </div>
                        {p.supervisoryReview && (
                          <div className="mt-1 text-[10px] font-bold text-amber-700">
                            Review: {p.supervisoryReview.status.replace(/_/g, ' ')}
                          </div>
                        )}
                      </button>
                    );
                  })}
                  {data.pages.length === 0 && (
                    <p className="p-6 text-center text-ink-muted">No pages configured.</p>
                  )}
                </div>
              </div>

              {/* Rendered preview pane */}
              <div className="rounded-lg border border-border-hairline bg-white lg:col-span-2">
                {previewPage ? (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline bg-slate-50 px-5 py-3">
                      <div>
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                          <span>{previewPage.category}</span>
                          <span>·</span>
                          <span>Source: {previewPage.sourceType}</span>
                          <span>·</span>
                          <span>Updated {formatDateOnly(previewPage.updatedAt)}</span>
                        </div>
                        <h3 className="text-base font-bold text-navy-900">{previewPage.title}</h3>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={`${WEBSITE_URL}/journals/${data.journal.slug}/${previewPage.baseSlug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2.5 py-1.5 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
                        >
                          <ExternalLink className="h-3 w-3" /> Live URL
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setChangeTarget({
                              resourceType: previewPage.category.toUpperCase().includes('POLICY')
                                ? 'JOURNAL_POLICY'
                                : 'JOURNAL_PAGE',
                              resourceId: previewPage.id,
                              title: previewPage.title,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" /> Ask for Changes
                        </button>
                      </div>
                    </div>

                    <div className="p-5 space-y-4">
                      {previewPage.summary && (
                        <p className="rounded border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                          <strong>Summary:</strong> {previewPage.summary}
                        </p>
                      )}
                      {previewPage.supervisoryReview && (
                        <div className="flex items-center justify-between rounded border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                          <span>
                            Review <strong>{previewPage.supervisoryReview.referenceCode}</strong> — {previewPage.supervisoryReview.status.replace(/_/g, ' ')}
                          </span>
                          <Link href={`/platform-admin/reviews/${previewPage.supervisoryReview.id}`} className="font-semibold underline">
                            Open Review Thread →
                          </Link>
                        </div>
                      )}
                      <div
                        className="prose prose-sm max-w-none rounded border border-border-hairline bg-white p-5 text-slate-800"
                        dangerouslySetInnerHTML={{ __html: sanitizedPreviewHtml || '<p><em>(Empty page content)</em></p>' }}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="p-10 text-center text-xs text-ink-muted">Select a page on the left to preview its content.</p>
                )}
              </div>
            </div>
          )}

          {tab === 'navigation' && (
            <div className="rounded-lg border border-border-hairline bg-white p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-navy-900">
                <Layers className="h-4 w-4 text-gold-600" /> Current Journal Navigation Structure (Read-Only)
              </h3>
              <div className="space-y-3 text-xs">
                {data.navItems
                  .filter((n) => !n.parentId)
                  .map((parent) => {
                    const children = data.navItems.filter((c) => c.parentId === parent.id);
                    return (
                      <div key={parent.id} className="rounded border border-border-hairline p-3">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-navy-900">{parent.label}</span>
                          <span className="text-[10px] uppercase text-ink-muted">
                            {parent.itemType} · {parent.isVisible ? 'VISIBLE' : 'HIDDEN'}
                          </span>
                        </div>
                        {children.length > 0 && (
                          <ul className="mt-2 space-y-1 border-l-2 border-slate-200 pl-3 text-[11px] text-slate-700">
                            {children.map((ch) => (
                              <li key={ch.id} className="flex items-center justify-between">
                                <span>{ch.label} {ch.pageSlug ? `(/${ch.pageSlug})` : ''}</span>
                                <span className="text-[10px] text-ink-muted">{ch.isVisible ? 'VISIBLE' : 'HIDDEN'}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                {data.navItems.length === 0 && (
                  <p className="py-6 text-center text-ink-muted">No navigation items configured by the Chief Editor yet.</p>
                )}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="rounded-lg border border-border-hairline bg-white p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div><strong className="text-ink-muted block">Editorial Email</strong>{data.journal.editorialEmail || '—'}</div>
                <div><strong className="text-ink-muted block">ISSN (Print / Online)</strong>{data.journal.issnPrint || '—'} / {data.journal.issnOnline || '—'}</div>
              </div>
              <div><strong className="text-ink-muted block">Short Description</strong><p className="mt-1 whitespace-pre-wrap text-slate-800">{data.journal.shortDescription || '—'}</p></div>
              <div><strong className="text-ink-muted block">Aims</strong><p className="mt-1 whitespace-pre-wrap text-slate-800">{data.journal.aims || '—'}</p></div>
              <div><strong className="text-ink-muted block">Scope</strong><p className="mt-1 whitespace-pre-wrap text-slate-800">{data.journal.scope || '—'}</p></div>
              <div><strong className="text-ink-muted block">Submission Instructions</strong><p className="mt-1 whitespace-pre-wrap text-slate-800">{data.journal.submissionInstructions || '—'}</p></div>
            </div>
          )}

          {tab === 'reviews' && (
            <div className="divide-y divide-border-hairline rounded-lg border border-border-hairline bg-white text-xs">
              {data.reviews.map((r) => (
                <div key={r.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[10px] text-gold-700">{r.referenceCode}</div>
                    <div className="font-semibold text-navy-900 break-words">{r.resourceTitle}</div>
                    {r.status === 'RESUBMITTED' && r.latestSubmission?.changeSummary && (
                      <div className="mt-1 rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] text-sky-900">
                        <strong>Editor submitted:</strong> {r.latestSubmission.changeSummary}
                      </div>
                    )}
                    <div className="mt-0.5 text-[10px] text-ink-muted">{formatDateOnly(r.submittedAt)}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      r.status === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : r.status === 'RESUBMITTED'
                          ? 'bg-sky-100 text-sky-900'
                          : 'bg-orange-100 text-orange-800'
                    }`}>
                      {r.status === 'RESUBMITTED'
                        ? 'CHANGES SUBMITTED'
                        : r.status === 'CHANGES_REQUESTED'
                          ? 'WAITING FOR EDITOR'
                          : r.status === 'APPROVED'
                            ? 'ACCEPTED'
                            : r.status.replace(/_/g, ' ')}
                    </span>
                    <Link href={`/platform-admin/reviews/${r.id}`} className="inline-flex items-center gap-1 rounded bg-navy-900 px-2.5 py-1 font-semibold text-white">
                      <Eye className="h-3 w-3" /> {r.status === 'RESUBMITTED' ? 'Check' : 'Open'}
                    </Link>
                  </div>
                </div>
              ))}
              {data.reviews.length === 0 && (
                <p className="px-5 py-10 text-center text-ink-muted">No change requests logged for this journal yet.</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Ask for Changes Modal */}
      {changeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
          <form onSubmit={submitChangeRequest} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">Ask Chief Editor for Changes</h2>
                <p className="text-xs text-ink-muted">{changeTarget.title}</p>
              </div>
              <button type="button" onClick={() => setChangeTarget(null)} className="text-slate-400 hover:text-navy-900">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold">Subject / Topic (optional)</label>
              <input
                value={changeTitle}
                onChange={(e) => setChangeTitle(e.target.value)}
                placeholder="e.g. Improve aims, ethics, or overall journal quality"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">What needs to be changed? *</label>
              <textarea
                required
                rows={4}
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="Describe exact content or policy corrections required from the Chief Editor…"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold">Section / Field</label>
                <input value={changeField} onChange={(e) => setChangeField(e.target.value)} placeholder="e.g. contentHtml" className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold">Priority</label>
                <select value={changePriority} onChange={(e) => setChangePriority(e.target.value as typeof changePriority)} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs">
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Deadline</label>
                <input type="date" value={changeDeadline} onChange={(e) => setChangeDeadline(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs" />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border-hairline pt-3">
              <button type="button" onClick={() => setChangeTarget(null)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button disabled={submittingChange} type="submit" className="rounded bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50">
                {submittingChange ? 'Sending…' : 'Send Change Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
