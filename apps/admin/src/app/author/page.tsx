'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { MANUSCRIPT_STATUS_LABELS, type ManuscriptStatus } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { ManuscriptPdfField, type UploadedManuscript } from '@/components/ManuscriptPdfField';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface JournalOpt {
  id: string;
  name: string;
  acronym: string;
}

interface MyManuscript {
  id: string;
  manuscriptNumber: string;
  title: string;
  status: ManuscriptStatus;
  journal: { name: string; acronym: string };
  currentVersion: number;
  submittedAt: string | null;
}

export default function AuthorWorkspacePage() {
  const [journals, setJournals] = useState<JournalOpt[]>([]);
  const [items, setItems] = useState<MyManuscript[]>([]);
  const [formOpen, setFormOpen] = useState(false);

  const [journalId, setJournalId] = useState('');
  const [title, setTitle] = useState('');
  const [abstract, setAbstract] = useState('');
  const [keywords, setKeywords] = useState('');
  const [articleType, setArticleType] = useState('ORIGINAL_RESEARCH');
  const [coverLetter, setCoverLetter] = useState('');
  const [coi, setCoi] = useState('');
  const [pdf, setPdf] = useState<UploadedManuscript | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [jr, ms] = await Promise.all([
        apiRequest<{ data: JournalOpt[] }>('/public/journals'),
        apiRequest<{ data: MyManuscript[] }>('/editorial/manuscripts?scope=mine'),
      ]);
      setJournals(jr.data);
      setJournalId((current) => current || (jr.data[0]?.id ?? ''));
      setItems(ms.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load author workspace.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitManuscript(submitImmediately: boolean) {
    setError(null);
    setNotice(null);
    // The file cannot be added to a saved draft later, so drafts need it as well.
    if (!pdf) {
      setError('Please add your manuscript PDF first.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ id: string; manuscriptNumber: string }>(
        '/editorial/manuscripts',
        {
          method: 'POST',
          body: JSON.stringify({
            journalId,
            title,
            abstract,
            keywords: keywords.split(',').map((s) => s.trim()).filter(Boolean),
            articleType,
            coverLetter: coverLetter || undefined,
            conflictDeclaration: coi || undefined,
            mediaFileId: pdf.id,
            submitImmediately,
          }),
        },
      );
      setNotice(
        submitImmediately
          ? `Manuscript submitted! Reference ID: ${res.manuscriptNumber}`
          : `Saved draft ${res.manuscriptNumber}.`,
      );
      setTitle('');
      setAbstract('');
      setKeywords('');
      setCoverLetter('');
      setCoi('');
      setPdf(null);
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <DashboardShell
      title="Author Workspace"
      breadcrumb="Manuscript Submissions"
      actions={
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white"
        >
          <Plus className="h-4 w-4" /> New Submission
        </button>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      {formOpen && (
        <div className="mb-6 space-y-4 rounded border border-border-hairline bg-white p-6">
          <h2 className="text-base font-bold text-navy-900">Submit New Manuscript</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Journal *</label>
              <select value={journalId} onChange={(e) => setJournalId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {journals.map((j) => (
                  <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Article Type</label>
              <select value={articleType} onChange={(e) => setArticleType(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                <option value="ORIGINAL_RESEARCH">Original Research Article</option>
                <option value="REVIEW_ARTICLE">Review Article</option>
                <option value="SYSTEMATIC_LITERATURE_REVIEW">Systematic Literature Review</option>
                <option value="SURVEY_ARTICLE">Survey Article</option>
                <option value="SHORT_COMMUNICATION">Short Communication</option>
                <option value="TECHNICAL_NOTE">Technical Note</option>
                <option value="PERSPECTIVE_ARTICLE">Perspective Article</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Title *</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Abstract (min 20 chars) *</label>
              <textarea rows={5} value={abstract} onChange={(e) => setAbstract(e.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2.5 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Keywords (comma-separated)</label>
              <input value={keywords} onChange={(e) => setKeywords(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Cover Letter (optional)</label>
              <textarea rows={3} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Conflict of Interest Statement</label>
              <textarea rows={3} value={coi} onChange={(e) => setCoi(e.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
            </div>
          </div>
          <ManuscriptPdfField label="Manuscript PDF *" value={pdf} onChange={setPdf} />
          <div className="flex justify-end gap-2">
            <button type="button" disabled={submitting} onClick={() => void submitManuscript(false)} className="disabled:opacity-60 rounded border border-border-hairline px-4 py-2 text-xs font-semibold">Save Draft</button>
            <button type="button" disabled={submitting} onClick={() => void submitManuscript(true)} className="disabled:opacity-60 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Submit Manuscript</button>
          </div>
        </div>
      )}

      <div className="table-wrapper rounded border border-border-hairline bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
              <th className="px-4 py-3 font-semibold">ID</th>
              <th className="px-4 py-3 font-semibold">Title</th>
              <th className="px-4 py-3 font-semibold">Journal</th>
              <th className="px-4 py-3 font-semibold">Version</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Submitted</th>
              <th className="px-4 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {items.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 font-mono font-semibold text-navy-900">{m.manuscriptNumber}</td>
                <td className="px-4 py-3 font-semibold text-navy-900">{m.title}</td>
                <td className="px-4 py-3">{m.journal.acronym}</td>
                <td className="px-4 py-3">v{m.currentVersion}</td>
                <td className="px-4 py-3">{MANUSCRIPT_STATUS_LABELS[m.status] || m.status}</td>
                <td className="px-4 py-3 text-ink-muted">{formatDateOnly(m.submittedAt)}</td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/manuscripts/${m.id}`} className="rounded border border-navy-900 px-2.5 py-1 font-semibold text-navy-900 hover:bg-slate-50">
                    Open
                  </Link>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-muted">You have not submitted any manuscripts yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
