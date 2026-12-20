'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Save, Trash2, Upload } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError, uploadMediaFile } from '@/lib/api';

export default function NewJournalPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverImageId, setCoverImageId] = useState<string | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    try {
      const up = await uploadMediaFile(file, { visibility: 'PUBLIC', expectedKind: 'image' });
      setCoverImageId(up.id);
      setCoverImageUrl(up.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cover upload failed');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }
  const [form, setForm] = useState({
    name: '',
    acronym: '',
    standardAbbreviation: '',
    slug: '',
    shortDescription: '',
    aims: '',
    scope: '',
    publicationLanguage: 'English',
    publicationFrequency: '',
    publishingModel: '',
    peerReviewModel: '',
    issnPrint: '',
    issnOnline: '',
    doiPrefix: '',
    editorInChiefName: '',
    editorialEmail: '',
    googleFormUrl: '',
    seoTitle: '',
    seoDescription: '',
  });

  function set(key: keyof typeof form, val: string) {
    setForm((p) => {
      const next = { ...p, [key]: val };
      if (key === 'acronym' && !p.slug) {
        next.slug = val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      }
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiRequest<{ id: string }>('/admin/journals', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          acronym: form.acronym.toUpperCase(),
          coverImageId,
          shortDescription: form.shortDescription || null,
          aims: form.aims || null,
          scope: form.scope || null,
          publicationFrequency: form.publicationFrequency || null,
          publishingModel: form.publishingModel || null,
          peerReviewModel: form.peerReviewModel || null,
          issnPrint: form.issnPrint || null,
          issnOnline: form.issnOnline || null,
          doiPrefix: form.doiPrefix || null,
          editorInChiefName: form.editorInChiefName || null,
          editorialEmail: form.editorialEmail || null,
          googleFormUrl: form.googleFormUrl || null,
          seoTitle: form.seoTitle || null,
          seoDescription: form.seoDescription || null,
        }),
      });
      router.push(`/journals/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create journal');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell
      title="Add New Journal"
      breadcrumb="Journals / New"
      actions={
        <Link href="/journals" className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Journals
        </Link>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
          <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Step 1: Basic Information &amp; Cover Page</h2>
          <div className="flex flex-col gap-4 border-b border-border-hairline pb-4 sm:flex-row sm:items-center">
            <div className="w-28 shrink-0 overflow-hidden rounded border border-border-hairline bg-surface">
              {coverImageUrl ? (
                <img src={coverImageUrl} alt="Journal cover preview" className="aspect-[3/4] w-full object-cover" />
              ) : (
                <div className="flex aspect-[3/4] items-center justify-center p-2 text-center text-[10px] text-ink-muted">No cover</div>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">Optional vertical cover image (3:4 ratio recommended, PNG/JPEG/WebP).</p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-surface px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingCover ? 'Uploading…' : coverImageUrl ? 'Replace Cover' : 'Upload Cover Page'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadingCover} className="sr-only" onChange={(e) => void handleCoverUpload(e)} />
                </label>
                {coverImageUrl && (
                  <button type="button" onClick={() => { setCoverImageId(null); setCoverImageUrl(null); }} className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50">
                    <Trash2 className="h-3 w-3" /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Full Journal Name *</label>
              <input required value={form.name} onChange={(e) => set('name', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Acronym *</label>
              <input required value={form.acronym} onChange={(e) => set('acronym', e.target.value)} placeholder="e.g., IJAI" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono uppercase" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Standard Abbreviation (ISO 4) *</label>
              <input required value={form.standardAbbreviation} onChange={(e) => set('standardAbbreviation', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">URL Slug *</label>
              <input required value={form.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} placeholder="lowercase-slug" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Language</label>
              <input value={form.publicationLanguage} onChange={(e) => set('publicationLanguage', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Short Description</label>
              <textarea rows={2} value={form.shortDescription} onChange={(e) => set('shortDescription', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
        </section>

        <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
          <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Step 2: Academic Information</h2>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold">Aims</label>
              <textarea rows={3} value={form.aims} onChange={(e) => set('aims', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Scope</label>
              <textarea rows={3} value={form.scope} onChange={(e) => set('scope', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
        </section>

        <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
          <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Step 3: Publication Details &amp; Verified Identifiers</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div><label className="block text-xs font-semibold">ISSN (Print)</label><input value={form.issnPrint} onChange={(e) => set('issnPrint', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
            <div><label className="block text-xs font-semibold">e-ISSN (Online)</label><input value={form.issnOnline} onChange={(e) => set('issnOnline', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
            <div><label className="block text-xs font-semibold">DOI Prefix</label><input value={form.doiPrefix} onChange={(e) => set('doiPrefix', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
            <div><label className="block text-xs font-semibold">Publishing Model</label><input value={form.publishingModel} onChange={(e) => set('publishingModel', e.target.value)} placeholder="e.g., Open Access" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-semibold">Publication Frequency</label><input value={form.publicationFrequency} onChange={(e) => set('publicationFrequency', e.target.value)} placeholder="e.g., Quarterly" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-semibold">Peer Review Model</label><input value={form.peerReviewModel} onChange={(e) => set('peerReviewModel', e.target.value)} placeholder="e.g., Double-anonymous" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
          </div>
        </section>

        <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
          <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Step 4: Editorial &amp; Submission Link</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label className="block text-xs font-semibold">Editor-in-Chief</label><input value={form.editorInChiefName} onChange={(e) => set('editorInChiefName', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-semibold">Editorial Office Email</label><input type="email" value={form.editorialEmail} onChange={(e) => set('editorialEmail', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div className="sm:col-span-2"><label className="block text-xs font-semibold">Google Form Submission URL</label><input type="url" value={form.googleFormUrl} onChange={(e) => set('googleFormUrl', e.target.value)} placeholder="https://docs.google.com/forms/d/e/..." className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
          </div>
        </section>

        <div className="flex justify-end gap-3">
          <Link href="/journals" className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-navy-900">Cancel</Link>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded bg-navy-900 px-5 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
            <Save className="h-4 w-4" /> {saving ? 'Saving Draft…' : 'Save Journal as Draft'}
          </button>
        </div>
      </form>
    </DashboardShell>
  );
}
