'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Layers, Save } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';
import { apiRequest, ApiError, WEBSITE_URL } from '@/lib/api';

export default function JournalSettingsPage() {
  const { selectedJournal, selectedJournalId, refreshJournals } = useJournal();
  const [form, setForm] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedJournalId) {
      setForm({});
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    apiRequest<Record<string, any>>(`/admin/journals/${selectedJournalId}`)
      .then(setForm)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load journal settings'))
      .finally(() => setLoading(false));
  }, [selectedJournalId]);

  function set(key: string, value: unknown) {
    setForm((p) => ({ ...p, [key]: value }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJournalId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const fields = [
        'googleFormUrl', 'submissionsEnabled', 'submissionInstructions', 'submissionNotice',
        'editorialEmail', 'contactInfo', 'issnPrint', 'issnOnline', 'doiPrefix', 'coden',
        'publicationFrequency', 'publishingModel', 'peerReviewModel', 'indexingInfo',
        'apcFinalized', 'apcSubmissionFee', 'apcAmount', 'apcCurrency',
        'apcWaiverPolicy', 'apcDiscountPolicy', 'apcRefundPolicy', 'apcPaymentInstructions',
        'licenseName', 'licenseUrl', 'copyrightPolicy', 'archivingPolicy',
        'seoTitle', 'seoDescription', 'specialIssuesEnabled',
      ];
      const payload: Record<string, unknown> = {};
      for (const f of fields) {
        if (f in form) payload[f] = form[f] === '' ? null : form[f];
      }
      await apiRequest(`/admin/journals/${selectedJournalId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshJournals();
      setSuccess(`Saved settings for ${selectedJournal?.acronym} and synced with public website.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save journal settings');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell
      title="Journal Settings"
      breadcrumb={selectedJournal ? `${selectedJournal.acronym} / Configuration` : 'Select a Journal'}
      actions={
        selectedJournal?.isPublic ? (
          <a
            href={`${WEBSITE_URL}/journals/${selectedJournal.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-900"
          >
            View {selectedJournal.acronym} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : undefined
      }
    >
      {!selectedJournal ? (
        <div className="rounded border border-border-hairline bg-white p-10 text-center">
          <Layers className="mx-auto h-8 w-8 text-navy-800" />
          <h2 className="mt-3 text-base font-bold text-navy-950">Select a journal from the sidebar</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">
            Use the <strong>Managing Journal</strong> dropdown at the top of the left sidebar to choose a journal before editing its settings, submission URL, identifiers, or APC.
          </p>
          <Link href="/journals" className="mt-4 inline-block rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
            Open Journals Directory
          </Link>
        </div>
      ) : loading ? (
        <p className="text-sm text-ink-muted">Loading settings for {selectedJournal.acronym}…</p>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {error && <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
          {success && <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

          <section className="rounded border-2 border-navy-900 bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-navy-900">
              {selectedJournal.acronym} — Manuscript Submission Email
            </h2>
            <p className="text-xs text-ink-muted">
              Enter the email address where authors should send manuscripts for {selectedJournal.acronym}.
            </p>
            <input
              type="email"
              value={form.googleFormUrl || ''}
              onChange={(e) => set('googleFormUrl', e.target.value)}
              placeholder="submissions@xierf.org"
              className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-navy-900">
              <input type="checkbox" checked={Boolean(form.submissionsEnabled)} onChange={(e) => set('submissionsEnabled', e.target.checked)} />
              Manuscript submissions enabled for {selectedJournal.acronym}
            </label>
          </section>

          <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Contact &amp; Verified Identifiers</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div><label className="block text-xs font-semibold">Editorial Email</label><input type="email" value={form.editorialEmail || ''} onChange={(e) => set('editorialEmail', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">e-ISSN (Online)</label><input value={form.issnOnline || ''} onChange={(e) => set('issnOnline', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
              <div><label className="block text-xs font-semibold">ISSN (Print)</label><input value={form.issnPrint || ''} onChange={(e) => set('issnPrint', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
              <div><label className="block text-xs font-semibold">DOI Prefix</label><input value={form.doiPrefix || ''} onChange={(e) => set('doiPrefix', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" /></div>
              <div><label className="block text-xs font-semibold">Publishing Model</label><input value={form.publishingModel || ''} onChange={(e) => set('publishingModel', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">Frequency</label><input value={form.publicationFrequency || ''} onChange={(e) => set('publicationFrequency', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div className="sm:col-span-3"><label className="block text-xs font-semibold">Verified Indexing Information</label><textarea rows={2} value={form.indexingInfo || ''} onChange={(e) => set('indexingInfo', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            </div>
          </section>

          <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
            <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Article Processing Charges (APC)</h2>
            <label className="flex items-center gap-2 text-sm font-medium text-navy-900">
              <input type="checkbox" checked={Boolean(form.apcFinalized)} onChange={(e) => set('apcFinalized', e.target.checked)} />
              APC policy finalized for {selectedJournal.acronym}
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div><label className="block text-xs font-semibold">Submission Fee</label><input value={form.apcSubmissionFee || ''} onChange={(e) => set('apcSubmissionFee', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">APC Amount</label><input value={form.apcAmount || ''} onChange={(e) => set('apcAmount', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs font-semibold">Currency</label><input value={form.apcCurrency || ''} onChange={(e) => set('apcCurrency', e.target.value)} placeholder="USD" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            </div>
          </section>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
              <Save className="h-4 w-4" /> {saving ? 'Saving…' : `Save ${selectedJournal.acronym} Settings`}
            </button>
          </div>
        </form>
      )}
    </DashboardShell>
  );
}
