'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExternalLink, FileUp, Plus, Trash2 } from 'lucide-react';
import {
  ARTICLE_TYPE_LABELS,
  PERMISSIONS,
  RESEARCH_SCOPE_CATEGORIES,
  type ArticleType,
} from '@ijfma/shared-types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/AuthContext';
import { useJournal } from '@/components/JournalContext';
import { apiRequest, ApiError, formatDateTime, isAbortError, uploadMediaFile, WEBSITE_URL } from '@/lib/api';

interface AuthorRow {
  fullName: string;
  affiliation: string;
  country: string;
  email: string;
  orcid: string;
  isCorresponding: boolean;
}

interface RefRow {
  order: number;
  citationText: string;
  doi: string;
  url: string;
}

interface IssueOption {
  id: string;
  journalId: string | null;
  title: string;
  volumeNumber: number;
  issueNumber: number;
  publicationYear: number;
  volumeId: string;
}

export function ArticleEditor({
  articleId,
  initialIssueId,
}: {
  articleId?: string;
  initialIssueId?: string | null;
}) {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canPublish = hasPermission(PERMISSIONS.ARTICLES_PUBLISH);

  const { journals, selectedJournalId } = useJournal();
  const [issues, setIssues] = useState<IssueOption[]>([]);
  // Set by the saved article or by the user's choice; until then a new article follows its issue or the open journal.
  const [chosenJournalId, setChosenJournalId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [articleType, setArticleType] = useState<ArticleType>('ORIGINAL_RESEARCH');
  const [abstract, setAbstract] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [subjectCategory, setSubjectCategory] = useState('');
  const [editorialStatus, setEditorialStatus] = useState('DRAFT');
  const [status, setStatus] = useState('DRAFT');
  const [issueId, setIssueId] = useState(initialIssueId || '');
  const [publicationYear, setPublicationYear] = useState('');
  const [publicationDate, setPublicationDate] = useState('');
  const [receivedDate, setReceivedDate] = useState('');
  const [revisedDate, setRevisedDate] = useState('');
  const [acceptedDate, setAcceptedDate] = useState('');
  const [pageRange, setPageRange] = useState('');
  const [articleNumber, setArticleNumber] = useState('');
  const [doi, setDoi] = useState('');
  const [license, setLicense] = useState('');
  const [copyrightStatement, setCopyrightStatement] = useState('');
  const [fundingStatement, setFundingStatement] = useState('');
  const [conflictOfInterest, setConflictOfInterest] = useState('');
  const [acknowledgements, setAcknowledgements] = useState('');
  const [authorContributions, setAuthorContributions] = useState('');
  const [dataAvailability, setDataAvailability] = useState('');
  const [ethicsStatement, setEthicsStatement] = useState('');
  const [aiDisclosure, setAiDisclosure] = useState('');

  const [mainPdfId, setMainPdfId] = useState<string | null>(null);
  const [originalPdfId, setOriginalPdfId] = useState<string | null>(null);
  const [mainPdfUrl, setMainPdfUrl] = useState<string | null>(null);
  const [mainPdfName, setMainPdfName] = useState<string | null>(null);
  const [confirmSubstantiveChange, setConfirmSubstantiveChange] = useState(false);
  const [changeReason, setChangeReason] = useState('');

  const [authors, setAuthors] = useState<AuthorRow[]>([
    { fullName: '', affiliation: '', country: '', email: '', orcid: '', isCorresponding: true },
  ]);
  const [references, setReferences] = useState<RefRow[]>([]);
  const [history, setHistory] = useState<
    Array<{
      id: string;
      changeType: string;
      changeReason: string | null;
      createdAt: string;
      changedBy: { email: string } | null;
    }>
  >([]);

  const [loading, setLoading] = useState(Boolean(articleId));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [unpublishConfirm, setUnpublishConfirm] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ data: IssueOption[] }>('/admin/issues', { signal: controller.signal })
      .then((res) => setIssues(res.data))
      .catch((err: unknown) => {
        if (!isAbortError(err)) setError('The list of issues could not be loaded, so an issue cannot be assigned right now.');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!articleId) return;
    const controller = new AbortController();
    setLoading(true);
    apiRequest<Record<string, unknown>>(`/admin/articles/${articleId}`, { signal: controller.signal })
      .then((a) => {
        setChosenJournalId((a.journalId as string | null) ?? null);
        setTitle(String(a.title || ''));
        setSlug(String(a.slug || ''));
        setArticleType((a.articleType as ArticleType) || 'ORIGINAL_RESEARCH');
        setAbstract(String(a.abstract || ''));
        setKeywordsText(Array.isArray(a.keywords) ? a.keywords.join(', ') : '');
        setSubjectCategory(String(a.subjectCategory || ''));
        setEditorialStatus(String(a.editorialStatus || 'DRAFT'));
        setStatus(String(a.status || 'DRAFT'));
        setIssueId(String(a.issueId || ''));
        setPublicationYear(a.publicationYear ? String(a.publicationYear) : '');
        setPublicationDate(a.publicationDate ? String(a.publicationDate).slice(0, 10) : '');
        setReceivedDate(a.receivedDate ? String(a.receivedDate).slice(0, 10) : '');
        setRevisedDate(a.revisedDate ? String(a.revisedDate).slice(0, 10) : '');
        setAcceptedDate(a.acceptedDate ? String(a.acceptedDate).slice(0, 10) : '');
        setPageRange(String(a.pageRange || ''));
        setArticleNumber(String(a.articleNumber || ''));
        setDoi(String(a.doi || ''));
        setLicense(String(a.license || ''));
        setCopyrightStatement(String(a.copyrightStatement || ''));
        setFundingStatement(String(a.fundingStatement || ''));
        setConflictOfInterest(String(a.conflictOfInterest || ''));
        setAcknowledgements(String(a.acknowledgements || ''));
        setAuthorContributions(String(a.authorContributions || ''));
        setDataAvailability(String(a.dataAvailability || ''));
        setEthicsStatement(String(a.ethicsStatement || ''));
        setAiDisclosure(String(a.aiDisclosure || ''));
        setMainPdfId((a.mainPdfId as string | null) ?? null);
        setOriginalPdfId((a.mainPdfId as string | null) ?? null);
        setMainPdfUrl((a.mainPdfUrl as string | null) ?? null);
        setMainPdfName((a.mainPdfName as string | null) ?? null);
        const loadedAuthors = (a.authors as AuthorRow[]) || [];
        if (loadedAuthors.length > 0) {
          setAuthors(
            loadedAuthors.map((au) => ({
              fullName: au.fullName || '',
              affiliation: au.affiliation || '',
              country: au.country || '',
              email: au.email || '',
              orcid: au.orcid || '',
              isCorresponding: Boolean(au.isCorresponding),
            })),
          );
        }
        const loadedRefs = (a.references as Array<{ order: number; citationText: string; doi?: string; url?: string }>) || [];
        setReferences(
          loadedRefs.map((r) => ({
            order: r.order,
            citationText: r.citationText,
            doi: r.doi || '',
            url: r.url || '',
          })),
        );
        setHistory((a.metadataHistory as typeof history) || []);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) setError(err instanceof ApiError ? err.message : 'Failed to load article');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [articleId]);

  const initialIssueJournalId = issues.find((i) => i.id === initialIssueId)?.journalId;
  const onlyJournalId = journals.length === 1 ? journals[0].id : null;
  const journalId = articleId
    ? chosenJournalId
    : chosenJournalId ?? initialIssueJournalId ?? selectedJournalId ?? onlyJournalId;
  const journalIssues = issues.filter((i) => i.journalId === journalId);

  function handleJournalChange(nextJournalId: string) {
    setChosenJournalId(nextJournalId);
    // The issue and the uploaded PDF belong to the previous journal.
    setIssueId('');
    setMainPdfId(null);
    setMainPdfUrl(null);
    setMainPdfName(null);
  }

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadMediaFile(file, { visibility: 'PUBLIC', expectedKind: 'pdf', journalId });
      setMainPdfId(uploaded.id);
      setMainPdfUrl(uploaded.url);
      setMainPdfName(uploaded.originalName);
      setSuccess(`PDF uploaded (${uploaded.originalName}). Save the article to attach it.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'PDF upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);

    const selectedIssue = journalIssues.find((i) => i.id === issueId);
    const cleanedAuthors = authors
      .filter((a) => a.fullName.trim().length > 0)
      .map((a, idx) => ({
        fullName: a.fullName.trim(),
        affiliation: a.affiliation.trim() || null,
        country: a.country.trim() || null,
        email: a.email.trim() || null,
        orcid: a.orcid.trim() || null,
        isCorresponding: a.isCorresponding,
        authorOrder: idx,
      }));

    const cleanedRefs = references
      .filter((r) => r.citationText.trim().length > 0)
      .map((r, idx) => ({
        order: idx + 1,
        citationText: r.citationText.trim(),
        doi: r.doi.trim() || null,
        url: r.url.trim() || null,
      }));

    const payload = {
      ...(articleId ? {} : { journalId }),
      title: title.trim(),
      ...(slug.trim() ? { slug: slug.trim() } : {}),
      articleType,
      abstract: abstract.trim(),
      keywords: keywordsText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      subjectCategory: subjectCategory || null,
      editorialStatus,
      issueId: selectedIssue?.id ?? null,
      volumeId: selectedIssue?.volumeId ?? null,
      publicationYear: publicationYear ? Number(publicationYear) : selectedIssue?.publicationYear ?? null,
      publicationDate: publicationDate || null,
      receivedDate: receivedDate || null,
      revisedDate: revisedDate || null,
      acceptedDate: acceptedDate || null,
      pageRange: pageRange.trim() || null,
      articleNumber: articleNumber.trim() || null,
      doi: doi.trim() || null,
      license: license.trim() || null,
      copyrightStatement: copyrightStatement.trim() || null,
      fundingStatement: fundingStatement.trim() || null,
      conflictOfInterest: conflictOfInterest.trim() || null,
      acknowledgements: acknowledgements.trim() || null,
      authorContributions: authorContributions.trim() || null,
      dataAvailability: dataAvailability.trim() || null,
      ethicsStatement: ethicsStatement.trim() || null,
      aiDisclosure: aiDisclosure.trim() || null,
      mainPdfId,
      authors: cleanedAuthors,
      references: cleanedRefs,
      ...(articleId && status === 'PUBLISHED' && mainPdfId !== originalPdfId
        ? { confirmSubstantiveChange, changeReason: changeReason.trim() || undefined }
        : { changeReason: changeReason.trim() || undefined }),
    };

    try {
      if (articleId) {
        await apiRequest(`/admin/articles/${articleId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setOriginalPdfId(mainPdfId);
        setConfirmSubstantiveChange(false);
        setChangeReason('');
        setSuccess('Article updated successfully.');
      } else {
        const created = await apiRequest<{ id: string }>('/admin/articles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        router.replace(`/articles/${created.id}`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const details = Array.isArray(err.errors)
          ? err.errors
              .map((e) => (typeof e === 'string' ? e : `${e.path}: ${e.message}`))
              .join(' | ')
          : '';
        setError(details ? `${err.message} (${details})` : err.message);
      } else {
        setError('Failed to save article');
      }
    } finally {
      setSaving(false);
    }
  }

  async function openWebsitePreview() {
    if (!articleId) return;
    setError(null);
    try {
      const res = await apiRequest<{ token: string }>('/admin/preview-token', {
        method: 'POST',
        body: JSON.stringify({ kind: 'article', id: articleId }),
      });
      window.open(
        `${WEBSITE_URL}/preview/article?token=${encodeURIComponent(res.token)}`,
        '_blank',
        'noopener,noreferrer',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate website preview');
    }
  }

  async function handlePublish() {
    if (!articleId) return;
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/articles/${articleId}/publish`, { method: 'POST' });
      setStatus('PUBLISHED');
      setSuccess('Article published.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Publish failed');
    }
  }

  async function handleUnpublish() {
    if (!articleId) return;
    setUnpublishConfirm(false);
    try {
      await apiRequest(`/admin/articles/${articleId}/unpublish`, { method: 'POST' });
      setStatus('UNPUBLISHED');
      setSuccess('Article unpublished and removed from public discovery.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unpublish failed');
    }
  }

  if (loading) return <p className="text-sm text-ink-muted">Loading article editor…</p>;

  const replacingPublishedPdf = Boolean(
    articleId && status === 'PUBLISHED' && mainPdfId && mainPdfId !== originalPdfId,
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border-hairline bg-white p-4">
        <div className="flex items-center gap-3">
          <StatusBadge status={status} />
          <span className="text-xs text-ink-muted">Editorial: {editorialStatus.replace(/_/g, ' ')}</span>
          {articleId && status === 'PUBLISHED' && slug && (
            <a href={`${WEBSITE_URL}/article/${slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-navy-800 underline">
              View Public Article <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {articleId && (
            <button
              type="button"
              onClick={() => void openWebsitePreview()}
              className="inline-flex items-center gap-1 rounded border border-navy-900 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Website Preview
            </button>
          )}
          {articleId && canPublish && status !== 'PUBLISHED' && (
            <button type="button" onClick={() => void handlePublish()} className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
              Publish Article
            </button>
          )}
          {articleId && canPublish && status === 'PUBLISHED' && (
            <button type="button" onClick={() => setUnpublishConfirm(true)} className="rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">
              Unpublish
            </button>
          )}
          <button type="submit" disabled={saving} className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
            {saving ? 'Saving…' : articleId ? 'Save Changes' : 'Create Draft Article'}
          </button>
        </div>
      </div>

      {error && <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {/* Basic Info */}
      <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
        <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">1. Basic Information</h2>
        {!articleId && (
          <div>
            <label htmlFor="art-journal" className="block text-xs font-semibold text-navy-900">Journal *</label>
            <select id="art-journal" required value={journalId ?? ''} onChange={(e) => handleJournalChange(e.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="" disabled>Select journal…</option>
              {journals.map((j) => (
                <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="art-title" className="block text-xs font-semibold text-navy-900">Article Title *</label>
          <input id="art-title" required type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="art-slug" className="block text-xs font-semibold text-navy-900">URL Slug (auto-generated if blank)</label>
            <input id="art-slug" type="text" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="cooperative-planning-agents" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" />
          </div>
          <div>
            <label htmlFor="art-type" className="block text-xs font-semibold text-navy-900">Article Type</label>
            <select id="art-type" value={articleType} onChange={(e) => setArticleType(e.target.value as ArticleType)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
              {Object.entries(ARTICLE_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="art-cat" className="block text-xs font-semibold text-navy-900">Subject Category</label>
            <select id="art-cat" value={subjectCategory} onChange={(e) => setSubjectCategory(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
              <option value="">Select category…</option>
              {RESEARCH_SCOPE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.title}>{c.title}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="art-abstract" className="block text-xs font-semibold text-navy-900">Abstract *</label>
          <textarea id="art-abstract" required rows={5} value={abstract} onChange={(e) => setAbstract(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="art-keywords" className="block text-xs font-semibold text-navy-900">Keywords (comma-separated)</label>
          <input id="art-keywords" type="text" value={keywordsText} onChange={(e) => setKeywordsText(e.target.value)} placeholder="foundation models, multi-agent systems, planning" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </section>

      {/* Authors */}
      <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-border-hairline pb-2">
          <h2 className="text-sm font-bold text-navy-900">2. Authors</h2>
          <button
            type="button"
            onClick={() =>
              setAuthors((prev) => [
                ...prev,
                { fullName: '', affiliation: '', country: '', email: '', orcid: '', isCorresponding: false },
              ])
            }
            className="inline-flex items-center gap-1 rounded border border-navy-900 px-2.5 py-1 text-xs font-semibold text-navy-900"
          >
            <Plus className="h-3.5 w-3.5" /> Add Author
          </button>
        </div>
        {authors.map((a, idx) => (
          <div key={idx} className="grid grid-cols-1 gap-3 rounded border border-border-hairline bg-surface p-3 sm:grid-cols-6">
            <input type="text" placeholder="Full name *" value={a.fullName} onChange={(e) => setAuthors((p) => p.map((r, i) => (i === idx ? { ...r, fullName: e.target.value } : r)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2" />
            <input type="text" placeholder="Affiliation" value={a.affiliation} onChange={(e) => setAuthors((p) => p.map((r, i) => (i === idx ? { ...r, affiliation: e.target.value } : r)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2" />
            <input type="text" placeholder="Country" value={a.country} onChange={(e) => setAuthors((p) => p.map((r, i) => (i === idx ? { ...r, country: e.target.value } : r)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setAuthors((p) => p.filter((_, i) => i !== idx))} className="text-red-700 hover:underline text-xs" title="Remove author">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <input type="email" placeholder="Private email" value={a.email} onChange={(e) => setAuthors((p) => p.map((r, i) => (i === idx ? { ...r, email: e.target.value } : r)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2" />
            <input type="text" placeholder="ORCID (0000-0000-0000-0000)" value={a.orcid} onChange={(e) => setAuthors((p) => p.map((r, i) => (i === idx ? { ...r, orcid: e.target.value } : r)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2" />
            <label className="flex items-center gap-1.5 text-xs font-medium text-navy-900 sm:col-span-2">
              <input type="checkbox" checked={a.isCorresponding} onChange={(e) => setAuthors((p) => p.map((r, i) => (i === idx ? { ...r, isCorresponding: e.target.checked } : r)))} />
              Corresponding author
            </label>
          </div>
        ))}
      </section>

      {/* Main PDF File */}
      <section className="rounded border border-border-hairline bg-white p-5 space-y-3">
        <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">3. Article PDF File</h2>
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800">
            <FileUp className="h-4 w-4" />
            <span>{uploading ? 'Uploading PDF…' : mainPdfId ? 'Replace PDF' : 'Upload Main PDF'}</span>
            <input type="file" accept="application/pdf" className="sr-only" onChange={(e) => void handlePdfUpload(e)} />
          </label>
          {mainPdfUrl && (
            <a href={mainPdfUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-navy-800 underline">
              {mainPdfName || 'View attached PDF'}
            </a>
          )}
          {!mainPdfId && <span className="text-xs text-red-700">Required before publishing.</span>}
        </div>
        {replacingPublishedPdf && (
          <div className="rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" required checked={confirmSubstantiveChange} onChange={(e) => setConfirmSubstantiveChange(e.target.checked)} />
              Confirm replacing the PDF on an already published article (will be recorded in metadata history and audit log).
            </label>
            <input type="text" placeholder="Reason for replacement / correction note" value={changeReason} onChange={(e) => setChangeReason(e.target.value)} className="w-full rounded border border-amber-400 bg-white px-2.5 py-1.5" />
          </div>
        )}
      </section>

      {/* Publication Metadata */}
      <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
        <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">4. Publication Metadata</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="art-issue" className="block text-xs font-semibold text-navy-900">Assign to Issue</label>
            <select id="art-issue" value={issueId} onChange={(e) => setIssueId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
              <option value="">Unassigned</option>
              {journalIssues.map((i) => (
                <option key={i.id} value={i.id}>Vol. {i.volumeNumber}, Issue {i.issueNumber} ({i.publicationYear}) — {i.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="art-edstatus" className="block text-xs font-semibold text-navy-900">Editorial Processing Status</label>
            <select id="art-edstatus" value={editorialStatus} onChange={(e) => setEditorialStatus(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
              <option value="DRAFT">Draft</option>
              <option value="UNDER_PREPARATION">Under Preparation</option>
              <option value="READY_FOR_PUBLICATION">Ready for Publication</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="TYPESETTING">Typesetting</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </div>
          <div>
            <label htmlFor="art-doi" className="block text-xs font-semibold text-navy-900">DOI (only if officially registered)</label>
            <input id="art-doi" type="text" value={doi} onChange={(e) => setDoi(e.target.value)} placeholder="10.xxxxx/ijfma.2026.001" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono" />
          </div>
          <div>
            <label htmlFor="art-pages" className="block text-xs font-semibold text-navy-900">Page Range</label>
            <input id="art-pages" type="text" value={pageRange} onChange={(e) => setPageRange(e.target.value)} placeholder="1–18" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-num" className="block text-xs font-semibold text-navy-900">Article Number</label>
            <input id="art-num" type="text" value={articleNumber} onChange={(e) => setArticleNumber(e.target.value)} placeholder="e1001" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-year" className="block text-xs font-semibold text-navy-900">Publication Year</label>
            <input id="art-year" type="number" value={publicationYear} onChange={(e) => setPublicationYear(e.target.value)} placeholder="2026" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-rec" className="block text-xs font-semibold text-navy-900">Received Date</label>
            <input id="art-rec" type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-rev" className="block text-xs font-semibold text-navy-900">Revised Date</label>
            <input id="art-rev" type="date" value={revisedDate} onChange={(e) => setRevisedDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-acc" className="block text-xs font-semibold text-navy-900">Accepted Date</label>
            <input id="art-acc" type="date" value={acceptedDate} onChange={(e) => setAcceptedDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-pub" className="block text-xs font-semibold text-navy-900">Publication Date</label>
            <input id="art-pub" type="date" value={publicationDate} onChange={(e) => setPublicationDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-lic" className="block text-xs font-semibold text-navy-900">License Override</label>
            <input id="art-lic" type="text" value={license} onChange={(e) => setLicense(e.target.value)} placeholder="CC BY 4.0" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="art-copy" className="block text-xs font-semibold text-navy-900">Copyright Statement</label>
            <input id="art-copy" type="text" value={copyrightStatement} onChange={(e) => setCopyrightStatement(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>
      </section>

      {/* Declarations */}
      <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
        <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">5. Statements &amp; Declarations</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[
            { id: 'dec-fund', label: 'Funding Statement', val: fundingStatement, set: setFundingStatement },
            { id: 'dec-coi', label: 'Conflict of Interest', val: conflictOfInterest, set: setConflictOfInterest },
            { id: 'dec-contrib', label: 'Author Contributions', val: authorContributions, set: setAuthorContributions },
            { id: 'dec-data', label: 'Data Availability', val: dataAvailability, set: setDataAvailability },
            { id: 'dec-ethics', label: 'Ethics Statement', val: ethicsStatement, set: setEthicsStatement },
            { id: 'dec-ai', label: 'AI Disclosure Statement', val: aiDisclosure, set: setAiDisclosure },
            { id: 'dec-ack', label: 'Acknowledgements', val: acknowledgements, set: setAcknowledgements },
          ].map((f) => (
            <div key={f.id}>
              <label htmlFor={f.id} className="block text-xs font-semibold text-navy-900">{f.label}</label>
              <textarea id={f.id} rows={2} value={f.val} onChange={(e) => f.set(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
          ))}
        </div>
      </section>

      {/* References */}
      <section className="rounded border border-border-hairline bg-white p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-border-hairline pb-2">
          <h2 className="text-sm font-bold text-navy-900">6. References ({references.length})</h2>
          <button
            type="button"
            onClick={() =>
              setReferences((prev) => [
                ...prev,
                { order: prev.length + 1, citationText: '', doi: '', url: '' },
              ])
            }
            className="inline-flex items-center gap-1 rounded border border-navy-900 px-2.5 py-1 text-xs font-semibold text-navy-900"
          >
            <Plus className="h-3.5 w-3.5" /> Add Reference
          </button>
        </div>
        {references.map((r, idx) => (
          <div key={idx} className="grid grid-cols-1 gap-2 rounded border border-border-hairline bg-surface p-3 sm:grid-cols-12">
            <input type="text" placeholder={`[${idx + 1}] Full reference text`} value={r.citationText} onChange={(e) => setReferences((p) => p.map((x, i) => (i === idx ? { ...x, citationText: e.target.value } : x)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-7" />
            <input type="text" placeholder="DOI (optional)" value={r.doi} onChange={(e) => setReferences((p) => p.map((x, i) => (i === idx ? { ...x, doi: e.target.value } : x)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2" />
            <input type="url" placeholder="URL (optional)" value={r.url} onChange={(e) => setReferences((p) => p.map((x, i) => (i === idx ? { ...x, url: e.target.value } : x)))} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2" />
            <button type="button" onClick={() => setReferences((p) => p.filter((_, i) => i !== idx))} className="flex items-center justify-center text-red-700">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </section>

      {history.length > 0 && (
        <section className="rounded border border-border-hairline bg-white p-5">
          <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
            Metadata Change History
          </h2>
          <ul className="mt-3 divide-y divide-border-hairline text-xs">
            {history.map((h) => (
              <li key={h.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-semibold text-navy-900">{h.changeType}</span>
                  {h.changeReason && <span className="ml-2 text-ink-muted">— {h.changeReason}</span>}
                  <span className="ml-2 text-ink-muted">by {h.changedBy?.email || 'system'}</span>
                </div>
                <span className="text-ink-muted">{formatDateTime(h.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex justify-end gap-3">
        <Link href="/articles" className="rounded border border-border-hairline bg-white px-4 py-2 text-xs font-semibold text-slate-700">
          Back to Articles
        </Link>
        <button type="submit" disabled={saving} className="rounded bg-navy-900 px-5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
          {saving ? 'Saving…' : 'Save Article'}
        </button>
      </div>

      <ConfirmDialog
        open={unpublishConfirm}
        title="Unpublish Article?"
        message="Unpublishing removes this article from public listings and article URLs while keeping all metadata and history intact."
        confirmLabel="Unpublish Article"
        destructive
        onConfirm={() => void handleUnpublish()}
        onCancel={() => setUnpublishConfirm(false)}
      />
    </form>
  );
}
