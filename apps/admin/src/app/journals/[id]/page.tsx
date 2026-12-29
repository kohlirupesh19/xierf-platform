'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, ExternalLink, Save, Trash2, Upload } from 'lucide-react';
import { PERMISSIONS } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/AuthContext';
import { useJournal } from '@/components/JournalContext';
import { apiRequest, ApiError, isAbortError, uploadMediaFile, WEBSITE_URL } from '@/lib/api';
import { JournalPagesManager, type JournalPageRecord } from '@/components/JournalPagesManager';
import { JournalNavigationBuilder } from '@/components/JournalNavigationBuilder';

type JournalPageItem = JournalPageRecord;

export default function EditJournalPage() {
  const { id } = useParams<{ id: string }>();
  // A fresh editor per journal, so nothing typed or still loading for one can end up in another.
  return <JournalEditor key={id} id={id} />;
}

function JournalEditor({ id }: { id: string }) {
  const { user, hasPermission } = useAuth();
  const isSuperOnly = Boolean(
    user?.roles.includes('SUPER_ADMIN') &&
      !user.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)),
  );
  const { refreshJournals, setSelectedJournalSlug } = useJournal();
  const canPublish = hasPermission(PERMISSIONS.JOURNALS_PUBLISH);
  const [tab, setTab] = useState<'profile' | 'pages' | 'builder' | 'content'>('profile');
  const [form, setForm] = useState<Record<string, any>>({});
  const [pages, setPages] = useState<JournalPageItem[]>([]);
  const [headings, setHeadings] = useState<Array<{ id: string; label: string }>>([]);
  const [navMenuMap, setNavMenuMap] = useState<Record<string, string>>({});
  const [volumes, setVolumes] = useState<any[]>([]);
  const [issues, setIssues] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [data, pageRes, navRes, volRes, issRes] = await Promise.all([
        apiRequest<Record<string, any>>(`/admin/journals/${id}`, { signal }),
        apiRequest<{ data: JournalPageItem[] }>(`/admin/journals/${id}/pages`, { signal }),
        apiRequest<{ data: Array<{ id: string; label: string; parentId: string | null; itemType: string; pageSlug: string | null }> }>(`/admin/journals/${id}/navigation`, { signal }),
        apiRequest<{ data: any[] }>(`/admin/volumes?journalId=${id}`, { signal }),
        apiRequest<{ data: any[] }>(`/admin/issues?journalId=${id}`, { signal }),
      ]);
      setForm(data);
      if (data?.slug) setSelectedJournalSlug(data.slug);
      setPages(pageRes.data);
      const navRows = navRes.data || [];
      const topHeadings = navRows.filter((n) => !n.parentId).map((n) => ({ id: n.id, label: n.label }));
      setHeadings(topHeadings);
      const headingLabelById = new Map(topHeadings.map((h) => [h.id, h.label]));
      const nextNavMap: Record<string, string> = {};
      for (const n of navRows) {
        if (n.itemType === 'PAGE' && n.pageSlug && n.parentId && headingLabelById.has(n.parentId)) {
          nextNavMap[n.pageSlug] = headingLabelById.get(n.parentId)!;
        }
      }
      setNavMenuMap(nextNavMap);
      setVolumes(volRes.data);
      setIssues(issRes.data);
      setLoading(false);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load journal');
      setLoading(false);
    }
  }, [id, setSelectedJournalSlug]);

  // The loading screen is only for opening a journal: showing it after a save would close the open editor.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function set(key: string, value: unknown) {
    setForm((p) => ({ ...p, [key]: value }));
  }

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    setSuccess(null);
    try {
      const up = await uploadMediaFile(file, { visibility: 'PUBLIC', expectedKind: 'image', journalId: id });
      setForm((p) => ({ ...p, coverImageId: up.id, coverImageUrl: up.url }));
      setSuccess('Journal cover uploaded. Click "Save Journal Changes" to apply.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cover upload failed');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const requiredStrings = new Set(['name', 'acronym', 'standardAbbreviation', 'slug']);
      const fields = [
        'name', 'acronym', 'standardAbbreviation', 'slug', 'shortDescription', 'fullDescription',
        'aims', 'scope', 'coverImageId', 'issnPrint', 'issnOnline', 'coden', 'doiPrefix', 'publicationLanguage',
        'publicationFrequency', 'publishingModel', 'peerReviewModel', 'copyrightPolicy',
        'licenseName', 'licenseUrl', 'archivingPolicy', 'indexingInfo', 'editorInChiefName',
        'managingEditorName', 'editorialEmail', 'contactInfo', 'websiteUrl', 'googleFormUrl',
        'submissionsEnabled', 'submissionInstructions', 'submissionNotice', 'apcFinalized',
        'apcSubmissionFee', 'apcAmount', 'apcCurrency', 'apcWaiverPolicy', 'apcDiscountPolicy',
        'apcRefundPolicy', 'apcPaymentInstructions', 'specialIssuesEnabled', 'displayOrder',
        'seoTitle', 'seoDescription',
      ];
      const payload: Record<string, unknown> = {};
      for (const f of fields) {
        if (!(f in form)) continue;
        const val = form[f];
        if (requiredStrings.has(f)) {
          if (typeof val === 'string' && val.trim().length > 0) {
            payload[f] = f === 'slug' ? val.trim().toLowerCase() : f === 'acronym' ? val.trim().toUpperCase() : val.trim();
          }
        } else {
          payload[f] = val === '' ? null : typeof val === 'string' ? val.trim() : val;
        }
      }
      await apiRequest(`/admin/journals/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setSuccess('Journal saved and synced with the main website.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(nextStatus: 'DRAFT' | 'ACTIVE' | 'ARCHIVED') {
    setError(null);
    setSuccess(null);
    try {
      const action = nextStatus === 'ACTIVE' ? 'publish' : nextStatus === 'ARCHIVED' ? 'archive' : 'unpublish';
      await apiRequest(`/admin/journals/${id}/${action}`, { method: 'POST' });
      setSuccess(
        nextStatus === 'ACTIVE'
          ? 'Journal status changed to ACTIVE and published across the website.'
          : nextStatus === 'ARCHIVED'
            ? 'Journal status changed to ARCHIVED.'
            : 'Journal status changed to DRAFT (hidden from public).',
      );
      await Promise.all([load(), refreshJournals()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Status update failed');
    }
  }

  async function handlePublishToggle() {
    await handleStatusChange(form.isPublic ? 'DRAFT' : 'ACTIVE');
  }

  async function handleExport() {
    const data = await apiRequest(`/admin/journals/${id}/export`);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${form.slug || 'journal'}-metadata.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <DashboardShell title="Manage Journal" breadcrumb="Journals">
        <p className="text-sm text-ink-muted">Loading journal profile…</p>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title={`${form.acronym || ''} — ${form.name || 'Journal'}`}
      breadcrumb="Journals / Manage"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={String(form.status || 'DRAFT')} />
          <Link href="/journals" className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <button type="button" onClick={() => void handleExport()} className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium">
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
          {form.isPublic && (
            <a href={`${WEBSITE_URL}/journals/${form.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-accent-blue px-3 py-1.5 text-xs font-semibold text-accent-blue">
              View Public <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {canPublish && (
            <button type="button" onClick={() => void handlePublishToggle()} className={`rounded px-3.5 py-1.5 text-xs font-semibold ${form.isPublic ? 'border border-amber-300 bg-amber-50 text-amber-900' : 'bg-navy-900 text-white'}`}>
              {form.isPublic ? 'Unpublish' : 'Publish Journal'}
            </button>
          )}
        </div>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}
      {isSuperOnly && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          <span>
            <strong>Supervisory Mode:</strong> Journal pages and navigation are configured by the assigned Chief Editor. Use <strong>Journal Website Preview</strong> to inspect content and ask for changes.
          </span>
          <Link href="/platform-admin/journal-monitoring" className="rounded bg-navy-900 px-3 py-1.5 font-semibold text-white hover:bg-navy-800">
            Open Preview &amp; Request Changes
          </Link>
        </div>
      )}

      {/* Journal Hub Tabs + Main Website Scope Strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded border border-border-hairline bg-surface px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-navy-950">Journal Status &amp; Visibility:</span>
          {canPublish ? (
            <select
              aria-label="Change journal status"
              value={String(form.status || 'DRAFT')}
              onChange={(e) => void handleStatusChange(e.target.value as 'DRAFT' | 'ACTIVE' | 'ARCHIVED')}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy-950"
            >
              <option value="DRAFT">DRAFT (Hidden from Public)</option>
              <option value="ACTIVE">ACTIVE (Live on Website)</option>
              <option value="ARCHIVED">ARCHIVED (Hidden)</option>
            </select>
          ) : (
            <span
              className={`rounded px-2 py-0.5 font-semibold uppercase ${
                form.isPublic ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {form.isPublic ? 'Active (Live)' : String(form.status || 'DRAFT')}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 font-medium">
          <Link href="/publisher-settings" className="text-accent-blue hover:underline">
            Edit Main Website (XIERF)
          </Link>
          {form.isPublic && (
            <a
              href={`${WEBSITE_URL}/journals/${form.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-navy-900 hover:underline"
            >
              Open Live Journal Page &rarr;
            </a>
          )}
        </div>
      </div>

      {/* Journal Hub Tabs */}
      <div className="mb-6 flex gap-1 border-b border-border-hairline">
        {[
          { id: 'profile', label: 'Profile & Settings' },
          { id: 'pages', label: `Custom Pages (${pages.length})` },
          { id: 'builder', label: `Navigation Settings (${headings.length})` },
          { id: 'content', label: `Volumes & Issues (${volumes.length} vol · ${issues.length} iss)` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'profile' | 'pages' | 'builder' | 'content')}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
              tab === t.id ? 'border-navy-900 text-navy-950' : 'border-transparent text-ink-muted hover:text-navy-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <form onSubmit={handleSave} className="space-y-6">
          <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Journal Cover Page</h2>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <div className="w-36 shrink-0 overflow-hidden rounded border border-border-hairline bg-surface">
                {form.coverImageUrl ? (
                  <img src={String(form.coverImageUrl)} alt={`${form.acronym || 'Journal'} cover`} className="aspect-[3/4] w-full object-cover" />
                ) : (
                  <div className="flex aspect-[3/4] items-center justify-center p-3 text-center text-[11px] text-ink-muted">No cover uploaded</div>
                )}
              </div>
              <div className="space-y-3">
                <p className="max-w-lg text-xs text-ink-muted">Upload a vertical 3:4 cover image (e.g., 1200×1600 px, PNG/JPEG/WebP). Displayed across XIERF homepage, directory, and this journal&rsquo;s public page.</p>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingCover ? 'Uploading…' : form.coverImageUrl ? 'Replace Cover' : 'Upload Cover Image'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadingCover} className="sr-only" onChange={(e) => void handleCoverUpload(e)} />
                  </label>
                  {form.coverImageUrl && (
                    <button type="button" onClick={() => setForm((p) => ({ ...p, coverImageId: null, coverImageUrl: null }))} className="inline-flex items-center gap-1 rounded border border-red-200 px-3 py-2 text-xs text-red-700 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Identity &amp; ISO 4 Metadata</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="block text-xs font-semibold">Full Journal Name</label><input value={form.name || ''} onChange={(e) => set('name', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">Acronym</label><input value={form.acronym || ''} onChange={(e) => set('acronym', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono uppercase" /></div>
              <div><label className="block text-xs font-semibold">Standard Abbreviation (ISO 4)</label><input value={form.standardAbbreviation || ''} onChange={(e) => set('standardAbbreviation', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">URL Slug</label><input value={form.slug || ''} onChange={(e) => set('slug', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
              <div><label className="block text-xs font-semibold">Display Order</label><input type="number" value={form.displayOrder ?? 0} onChange={(e) => set('displayOrder', Number(e.target.value))} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div className="sm:col-span-2"><label className="block text-xs font-semibold">Short Description</label><textarea rows={2} value={form.shortDescription || ''} onChange={(e) => set('shortDescription', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div className="sm:col-span-2"><label className="block text-xs font-semibold">Aims</label><textarea rows={3} value={form.aims || ''} onChange={(e) => set('aims', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div className="sm:col-span-2"><label className="block text-xs font-semibold">Scope</label><textarea rows={3} value={form.scope || ''} onChange={(e) => set('scope', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            </div>
          </section>

          <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Verified Identifiers &amp; Publication Model</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div><label className="block text-xs font-semibold">e-ISSN</label><input value={form.issnOnline || ''} onChange={(e) => set('issnOnline', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
              <div><label className="block text-xs font-semibold">ISSN Print</label><input value={form.issnPrint || ''} onChange={(e) => set('issnPrint', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
              <div><label className="block text-xs font-semibold">DOI Prefix</label><input value={form.doiPrefix || ''} onChange={(e) => set('doiPrefix', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
              <div><label className="block text-xs font-semibold">Publishing Model</label><input value={form.publishingModel || ''} onChange={(e) => set('publishingModel', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">Frequency</label><input value={form.publicationFrequency || ''} onChange={(e) => set('publicationFrequency', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">Peer Review Model</label><input value={form.peerReviewModel || ''} onChange={(e) => set('peerReviewModel', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            </div>
          </section>

          <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Editorial &amp; Submission Settings</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div><label className="block text-xs font-semibold">Editor-in-Chief</label><input value={form.editorInChiefName || ''} onChange={(e) => set('editorInChiefName', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">Editorial Office Email</label><input type="email" value={form.editorialEmail || ''} onChange={(e) => set('editorialEmail', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div className="sm:col-span-2"><label className="block text-xs font-semibold">Manuscript Submission Email</label><input type="email" value={form.googleFormUrl || ''} onChange={(e) => set('googleFormUrl', e.target.value)} placeholder="submissions@xierf.org" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.submissionsEnabled)} onChange={(e) => set('submissionsEnabled', e.target.checked)} /> Submissions Enabled</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.apcFinalized)} onChange={(e) => set('apcFinalized', e.target.checked)} /> APC Finalized</label>
            </div>
          </section>

          <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-2">
              <h2 className="text-sm font-bold text-navy-900">Article Processing Charges (APC)</h2>
              <label className="flex items-center gap-2 text-xs font-semibold text-navy-900">
                <input
                  type="checkbox"
                  checked={Boolean(form.apcFinalized)}
                  onChange={(e) => set('apcFinalized', e.target.checked)}
                />
                APC Finalized (Show publicly)
              </label>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold">Submission Fee</label>
                <input
                  value={form.apcSubmissionFee || ''}
                  onChange={(e) => set('apcSubmissionFee', e.target.value)}
                  placeholder="e.g. 0 / Waived / $50"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">APC Amount</label>
                <input
                  value={form.apcAmount || ''}
                  onChange={(e) => set('apcAmount', e.target.value)}
                  placeholder="e.g. 0 / 250 / 500"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Currency</label>
                <input
                  value={form.apcCurrency || ''}
                  onChange={(e) => set('apcCurrency', e.target.value)}
                  placeholder="USD / INR / EUR / GBP"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold">Waiver Policy</label>
                <textarea
                  rows={2}
                  value={form.apcWaiverPolicy || ''}
                  onChange={(e) => set('apcWaiverPolicy', e.target.value)}
                  placeholder="Describe fee waiver eligibility and request instructions…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold">Discount Policy</label>
                <textarea
                  rows={2}
                  value={form.apcDiscountPolicy || ''}
                  onChange={(e) => set('apcDiscountPolicy', e.target.value)}
                  placeholder="Optional institutional or early-career discount details…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold">Refund Policy</label>
                <textarea
                  rows={2}
                  value={form.apcRefundPolicy || ''}
                  onChange={(e) => set('apcRefundPolicy', e.target.value)}
                  placeholder="Describe refund conditions…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold">Payment Instructions</label>
                <textarea
                  rows={3}
                  value={form.apcPaymentInstructions || ''}
                  onChange={(e) => set('apcPaymentInstructions', e.target.value)}
                  placeholder="Bank transfer / invoice / payment portal instructions displayed on the public APC page…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
              <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save Journal Changes'}
            </button>
          </div>
        </form>
      )}

      {tab === 'builder' && (
        <JournalNavigationBuilder
          journalId={id}
          journalSlug={form.slug || ''}
          journalAcronym={form.acronym || 'Journal'}
          pages={pages}
          onChanged={load}
        />
      )}

      {tab === 'pages' && (
        <JournalPagesManager
          journalId={id}
          journalSlug={form.slug || ''}
          journalAcronym={form.acronym || 'Journal'}
          journalIsPublic={Boolean(form.isPublic && form.status === 'ACTIVE')}
          pages={pages}
          headings={headings}
          navMenuMap={navMenuMap}
          onOpenNavigationTab={() => setTab('builder')}
          onReload={load}
        />
      )}

      {tab === 'content' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded border border-border-hairline bg-white p-5">
            <div className="flex items-center justify-between border-b border-border-hairline pb-2">
              <h2 className="text-sm font-bold text-navy-900">Volumes for {form.acronym}</h2>
              <Link href="/volumes" className="text-xs font-semibold text-accent-blue hover:underline">Manage Volumes &rarr;</Link>
            </div>
            {volumes.length === 0 ? (
              <p className="mt-4 text-xs text-ink-muted">No volumes assigned to {form.acronym} yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border-hairline text-sm">
                {volumes.map((v) => (
                  <li key={v.id} className="flex items-center justify-between py-2.5">
                    <span className="font-medium text-navy-950">Volume {v.volumeNumber} ({v.publicationYear})</span>
                    <StatusBadge status={v.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded border border-border-hairline bg-white p-5">
            <div className="flex items-center justify-between border-b border-border-hairline pb-2">
              <h2 className="text-sm font-bold text-navy-900">Issues for {form.acronym}</h2>
              <Link href="/issues" className="text-xs font-semibold text-accent-blue hover:underline">Manage Issues &rarr;</Link>
            </div>
            {issues.length === 0 ? (
              <p className="mt-4 text-xs text-ink-muted">No issues assigned to {form.acronym} yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border-hairline text-sm">
                {issues.map((i) => (
                  <li key={i.id} className="flex items-center justify-between py-2.5">
                    <Link href={`/issues/${i.id}`} className="font-medium text-navy-950 hover:text-accent-blue">
                      Vol. {i.volumeNumber}, Issue {i.issueNumber}: {i.title}
                    </Link>
                    <StatusBadge status={i.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
