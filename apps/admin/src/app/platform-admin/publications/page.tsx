'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  BookCopy,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  RotateCcw,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { KpiCard } from '@/components/AnalyticsCharts';
import { VolumeRefusal } from '@/components/VolumeRefusal';
import { API_URL, apiRequest, ApiError, formatDateOnly } from '@/lib/api';
import { describeApproval, type VolumeApproval } from '@/lib/volume-bundle';

interface ApprovalMeta {
  id: string;
  referenceCode: string;
  status: string;
  currentVersion: number;
  decisionReason: string | null;
  submittedAt: string;
  decidedAt: string | null;
}

interface ArticleSummary {
  id: string;
  title: string;
  slug: string;
  articleType: string;
  doi: string | null;
  pageRange: string | null;
  status: string;
  publicationDate: string | null;
  authors: string[];
  pdfFileId: string | null;
  pdfFileName: string | null;
  approval: ApprovalMeta | null;
}

interface IssueSummary {
  id: string;
  issueNumber: number;
  title: string;
  slug: string;
  publicationYear: number;
  publicationDate: string | null;
  description: string | null;
  editorialNote: string | null;
  issueDoi: string | null;
  isSpecialIssue: boolean;
  status: string;
  approval: ApprovalMeta | null;
  articles: ArticleSummary[];
}

interface VolumeSummary {
  id: string;
  volumeNumber: number;
  publicationYear: number;
  title: string | null;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  approval: ApprovalMeta | null;
  issues: IssueSummary[];
  unassignedArticles: ArticleSummary[];
}

interface JournalBundle {
  id: string;
  name: string;
  acronym: string;
  slug: string;
  status: string;
  volumes: VolumeSummary[];
}

interface ArticleDetail {
  id: string;
  title: string;
  subtitle: string | null;
  abstract: string;
  keywords: string[];
  articleType: string;
  doi: string | null;
  pageRange: string | null;
  status: string;
  editorialStatus: string;
  license: string | null;
  fundingStatement: string | null;
  conflictOfInterest: string | null;
  ethicsStatement: string | null;
  aiDisclosure: string | null;
  dataAvailability: string | null;
  publicationDate: string | null;
  receivedDate: string | null;
  acceptedDate: string | null;
  journal: { name: string; acronym: string } | null;
  volume: { volumeNumber: number; publicationYear: number } | null;
  primaryIssue: { issueNumber: number; title: string } | null;
  authors: Array<{
    fullName: string;
    email: string | null;
    affiliation: string | null;
    orcid: string | null;
    isCorresponding: boolean;
  }>;
  files: Array<{
    id: string;
    role: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
  }>;
  reviews: Array<{
    id: string;
    referenceCode: string;
    status: string;
    decisionReason: string | null;
    submittedAt: string;
    decisions: Array<{
      id: string;
      decision: string;
      summary: string | null;
      reason: string | null;
      decidedByName: string;
      createdAt: string;
    }>;
  }>;
}

interface PubSummary {
  totalJournals: number;
  totalVolumes: number;
  totalIssues: number;
  totalArticles: number;
  awaitingApproval: number;
  approvedCount: number;
  changesRequestedCount: number;
}

function ApprovalBadge({ approval }: { approval: ApprovalMeta | null }) {
  if (!approval) {
    return (
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
        NOT SENT
      </span>
    );
  }
  const styles: Record<string, string> = {
    APPROVED: 'bg-emerald-100 text-emerald-800',
    CHANGES_REQUESTED: 'bg-orange-100 text-orange-800',
    RESUBMITTED: 'bg-sky-100 text-sky-900',
    PENDING_REVIEW: 'bg-amber-100 text-amber-800',
    UNDER_REVIEW: 'bg-indigo-100 text-indigo-800',
  };
  const labels: Record<string, string> = {
    APPROVED: 'APPROVED',
    CHANGES_REQUESTED: 'CHANGES NEEDED',
    RESUBMITTED: 'RESUBMITTED',
    PENDING_REVIEW: 'WAITING APPROVAL',
    UNDER_REVIEW: 'CHECKING',
  };
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${styles[approval.status] || 'bg-slate-100 text-slate-700'}`}>
      {labels[approval.status] || approval.status.replace(/_/g, ' ')}
    </span>
  );
}

export default function PublicationsReviewPage() {
  const [journals, setJournals] = useState<JournalBundle[]>([]);
  const [summary, setSummary] = useState<PubSummary | null>(null);
  const [journalFilter, setJournalFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expandedJournals, setExpandedJournals] = useState<Record<string, boolean>>({});
  const [expandedVolumes, setExpandedVolumes] = useState<Record<string, boolean>>({});
  const [expandedIssues, setExpandedIssues] = useState<Record<string, boolean>>({});

  // Full viewer modals
  const [openVolume, setOpenVolume] = useState<{ journal: JournalBundle; volume: VolumeSummary } | null>(null);
  const [openIssue, setOpenIssue] = useState<{ journal: JournalBundle; volume: VolumeSummary; issue: IssueSummary } | null>(null);
  const [openArticle, setOpenArticle] = useState<ArticleDetail | null>(null);

  // Ask-for-changes modal
  const [changesTarget, setChangesTarget] = useState<{
    resourceType: 'VOLUME' | 'ISSUE' | 'ARTICLE';
    resourceId: string;
    title: string;
  } | null>(null);
  const [changesReason, setChangesReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<ReactNode>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (journalFilter) qs.set('journalId', journalFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await apiRequest<{ summary: PubSummary; data: JournalBundle[] }>(
        `/supervisory/publications?${qs.toString()}`,
      );
      setSummary(res.summary);
      setJournals(res.data);
      // Auto-expand journals that have volumes on initial load
      setExpandedJournals((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const next: Record<string, boolean> = {};
        for (const j of res.data) {
          if (j.volumes.length > 0) next[j.id] = true;
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load publications.');
    }
  }, [journalFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function viewArticle(articleId: string) {
    setError(null);
    try {
      const res = await apiRequest<ArticleDetail>(`/supervisory/articles/${articleId}`);
      setOpenArticle(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open article.');
    }
  }

  async function approveItem(resourceType: 'VOLUME' | 'ISSUE' | 'ARTICLE', resourceId: string, label: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/supervisory/publications/decide', {
        method: 'POST',
        body: JSON.stringify({ resourceType, resourceId, decision: 'APPROVE' }),
      });
      setNotice(`Approved "${label}" for publishing.`);
      await load();
      if (openArticle && resourceType === 'ARTICLE' && openArticle.id === resourceId) {
        await viewArticle(resourceId);
      }
    } catch (err) {
      // The message is at the top, and the button may be far down a long list.
      setError(err instanceof ApiError ? err.message : 'Approval failed.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  async function approveWholeVolume(volume: VolumeSummary, journalAcronym: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<VolumeApproval>('/supervisory/publications/approve-volume', {
        method: 'POST',
        body: JSON.stringify({ volumeId: volume.id }),
      });
      setNotice(describeApproval(`${journalAcronym} Volume ${volume.volumeNumber}`, res));
      await load();
    } catch (err) {
      setError(<VolumeRefusal error={err} fallback="Volume approval failed." />);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  async function sendChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!changesTarget || !changesReason.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/supervisory/publications/decide', {
        method: 'POST',
        body: JSON.stringify({
          resourceType: changesTarget.resourceType,
          resourceId: changesTarget.resourceId,
          decision: 'REQUEST_CHANGES',
          reason: changesReason.trim(),
        }),
      });
      setNotice(`Sent change request to Chief Editor for "${changesTarget.title}".`);
      setChangesTarget(null);
      setChangesReason('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send change request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DashboardShell
      title="Volumes, Issues & Articles"
      breadcrumb="Open every volume, issue & article · Approve before publishing"
    >
      {/* The open article covers this place and shows the message itself. */}
      {error && !openArticle && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
        <strong>Approval Gate:</strong> Volumes, issues, and articles cannot be published until approved here by Super Admin. Open any item to inspect its details and PDF, then click <strong>Approve</strong> or <strong>Ask to Change</strong>.
      </div>

      {/* KPI Strip */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard label="Volumes" value={summary?.totalVolumes ?? '—'} tone="navy" onClick={() => setStatusFilter('ALL')} />
        <KpiCard label="Issues" value={summary?.totalIssues ?? '—'} tone="navy" onClick={() => setStatusFilter('ALL')} />
        <KpiCard label="Articles" value={summary?.totalArticles ?? '—'} tone="navy" onClick={() => setStatusFilter('ALL')} />
        <KpiCard label="Waiting Approval" value={summary?.awaitingApproval ?? '—'} tone="amber" onClick={() => setStatusFilter('PENDING')} />
        <KpiCard label="Approved" value={summary?.approvedCount ?? '—'} tone="emerald" onClick={() => setStatusFilter('APPROVED')} />
        <KpiCard label="Changes Needed" value={summary?.changesRequestedCount ?? '—'} tone="amber" onClick={() => setStatusFilter('CHANGES_REQUESTED')} />
      </div>

      {/* Filters */}
      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-border-hairline bg-white p-3 text-xs">
        <select
          value={journalFilter}
          onChange={(e) => setJournalFilter(e.target.value)}
          className="rounded-md border border-slate-200 px-2.5 py-1.5 font-medium"
        >
          <option value="">All Journals ({summary?.totalJournals ?? 0})</option>
          {journals.map((j) => (
            <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-200 px-2.5 py-1.5 font-medium"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING">Waiting for Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="CHANGES_REQUESTED">Changes Needed</option>
          <option value="NOT_SUBMITTED">Not Sent Yet</option>
        </select>
      </div>

      {/* Hierarchy Tree: Journal -> Volume -> Issue -> Article */}
      <div className="space-y-4">
        {journals.map((j) => {
          const jOpen = Boolean(expandedJournals[j.id]);
          const issCount = j.volumes.reduce((n, v) => n + v.issues.length, 0);
          const artCount = j.volumes.reduce(
            (n, v) => n + v.unassignedArticles.length + v.issues.reduce((m, i) => m + i.articles.length, 0),
            0,
          );
          return (
            <div key={j.id} className="overflow-hidden rounded-lg border border-border-hairline bg-white">
              <button
                type="button"
                onClick={() => setExpandedJournals((p) => ({ ...p, [j.id]: !jOpen }))}
                className="flex w-full flex-wrap items-center justify-between gap-2 bg-navy-900 px-4 py-3 text-left text-white hover:bg-navy-800"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {jOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                  <span className="font-mono text-xs font-bold text-gold-400">{j.acronym}</span>
                  <span className="truncate text-sm font-semibold">{j.name}</span>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] text-slate-200">
                  <span>{j.volumes.length} vol</span>
                  <span>·</span>
                  <span>{issCount} iss</span>
                  <span>·</span>
                  <span>{artCount} art</span>
                </div>
              </button>

              {jOpen && (
                <div className="divide-y divide-border-hairline p-3 sm:p-4 space-y-3">
                  {j.volumes.length === 0 && (
                    <p className="py-4 text-center text-xs text-ink-muted">No volumes in this journal yet.</p>
                  )}
                  {j.volumes.map((v) => {
                    const vOpen = Boolean(expandedVolumes[v.id]);
                    const vArtCount =
                      v.unassignedArticles.length + v.issues.reduce((m, i) => m + i.articles.length, 0);
                    return (
                      <div key={v.id} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50/60">
                        <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            onClick={() => setExpandedVolumes((p) => ({ ...p, [v.id]: !vOpen }))}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            {vOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />}
                            <BookCopy className="h-4 w-4 shrink-0 text-navy-900" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-navy-900">
                                  Volume {v.volumeNumber} ({v.publicationYear}){v.title ? ` — ${v.title}` : ''}
                                </span>
                                <ApprovalBadge approval={v.approval} />
                                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold text-slate-700">{v.status}</span>
                              </div>
                              <div className="text-[11px] text-ink-muted">
                                {v.issues.length} issue(s) · {vArtCount} article(s)
                              </div>
                            </div>
                          </button>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setOpenVolume({ journal: j, volume: v })}
                              className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-100"
                            >
                              <Eye className="h-3 w-3" /> Open
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void approveWholeVolume(v, j.acronym)}
                              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Approve Volume + All
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setChangesReason('');
                                setChangesTarget({
                                  resourceType: 'VOLUME',
                                  resourceId: v.id,
                                  title: `${j.acronym} Volume ${v.volumeNumber}`,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" /> Ask Change
                            </button>
                          </div>
                        </div>

                        {vOpen && (
                          <div className="space-y-2 border-t border-slate-200 bg-white p-3 pl-4 sm:pl-8">
                            {v.issues.map((iss) => {
                              const iOpen = Boolean(expandedIssues[iss.id]);
                              return (
                                <div key={iss.id} className="rounded-md border border-slate-200">
                                  <div className="flex flex-col gap-2 bg-slate-50 p-2.5 sm:flex-row sm:items-center sm:justify-between">
                                    <button
                                      type="button"
                                      onClick={() => setExpandedIssues((p) => ({ ...p, [iss.id]: !iOpen }))}
                                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                    >
                                      {iOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
                                      <BookOpen className="h-3.5 w-3.5 shrink-0 text-gold-600" />
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                          <span className="font-semibold text-navy-900">Issue {iss.issueNumber}: {iss.title}</span>
                                          <ApprovalBadge approval={iss.approval} />
                                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold text-slate-700">{iss.status}</span>
                                        </div>
                                        <div className="text-[10px] text-ink-muted">{iss.articles.length} article(s)</div>
                                      </div>
                                    </button>
                                    <div className="flex flex-wrap gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setOpenIssue({ journal: j, volume: v, issue: iss })}
                                        className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2 py-1 text-[10px] font-semibold text-navy-900"
                                      >
                                        <Eye className="h-3 w-3" /> Open
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void approveItem('ISSUE', iss.id, `Issue ${iss.issueNumber}: ${iss.title}`)}
                                        className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                                      >
                                        Approve
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setChangesReason('');
                                          setChangesTarget({
                                            resourceType: 'ISSUE',
                                            resourceId: iss.id,
                                            title: `${j.acronym} Vol. ${v.volumeNumber} Issue ${iss.issueNumber}`,
                                          });
                                        }}
                                        className="rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                                      >
                                        Ask Change
                                      </button>
                                    </div>
                                  </div>

                                  {iOpen && (
                                    <div className="divide-y divide-slate-100 p-2">
                                      {iss.articles.length === 0 && (
                                        <p className="py-2 text-center text-[11px] text-ink-muted">No articles in this issue.</p>
                                      )}
                                      {iss.articles.map((a) => (
                                        <div key={a.id} className="flex flex-col gap-2 py-2 px-2 sm:flex-row sm:items-center sm:justify-between">
                                          <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                              <span className="font-semibold text-navy-900 break-words">{a.title}</span>
                                              <ApprovalBadge approval={a.approval} />
                                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">{a.status}</span>
                                            </div>
                                            <div className="text-[10px] text-ink-muted truncate">
                                              {a.authors.length ? a.authors.join(', ') : 'No authors listed'}
                                              {a.doi ? ` · DOI: ${a.doi}` : ''}
                                            </div>
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => void viewArticle(a.id)}
                                              className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2 py-1 text-[10px] font-semibold text-navy-900"
                                            >
                                              <Eye className="h-3 w-3" /> Open Article
                                            </button>
                                            {a.pdfFileId && (
                                              <a
                                                href={`${API_URL}/api/admin/media/${a.pdfFileId}/download`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-900"
                                              >
                                                <Download className="h-3 w-3" /> PDF
                                              </a>
                                            )}
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => void approveItem('ARTICLE', a.id, a.title)}
                                              className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                                            >
                                              Approve
                                            </button>
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => {
                                                setChangesReason('');
                                                setChangesTarget({ resourceType: 'ARTICLE', resourceId: a.id, title: a.title });
                                              }}
                                              className="rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                                            >
                                              Ask Change
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}

                            {v.unassignedArticles.length > 0 && (
                              <div className="rounded-md border border-dashed border-slate-300 p-2.5">
                                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                                  Articles in Volume (Not in an Issue yet)
                                </p>
                                <div className="divide-y divide-slate-100">
                                  {v.unassignedArticles.map((a) => (
                                    <div key={a.id} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                          <span className="font-semibold text-navy-900 break-words">{a.title}</span>
                                          <ApprovalBadge approval={a.approval} />
                                        </div>
                                        <div className="text-[10px] text-ink-muted truncate">{a.authors.join(', ') || 'No authors'}</div>
                                      </div>
                                      <div className="flex flex-wrap gap-1.5">
                                        <button type="button" onClick={() => void viewArticle(a.id)} className="rounded border border-border-hairline px-2 py-1 text-[10px] font-semibold">Open Article</button>
                                        <button type="button" disabled={busy} onClick={() => void approveItem('ARTICLE', a.id, a.title)} className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white">Approve</button>
                                        <button type="button" disabled={busy} onClick={() => { setChangesReason(''); setChangesTarget({ resourceType: 'ARTICLE', resourceId: a.id, title: a.title }); }} className="rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white">Ask Change</button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {v.issues.length === 0 && v.unassignedArticles.length === 0 && (
                              <p className="py-2 text-center text-xs text-ink-muted">No issues or articles attached to this volume yet.</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {journals.length === 0 && (
          <div className="rounded-lg border border-border-hairline bg-white p-10 text-center text-xs text-ink-muted">
            No journals found.
          </div>
        )}
      </div>

      {/* Volume Detail Modal */}
      {openVolume && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-border-hairline pb-3">
              <div>
                <div className="font-mono text-[10px] font-bold text-gold-700">{openVolume.journal.acronym}</div>
                <h2 className="text-base font-bold text-navy-900">
                  Volume {openVolume.volume.volumeNumber} ({openVolume.volume.publicationYear})
                  {openVolume.volume.title ? ` — ${openVolume.volume.title}` : ''}
                </h2>
              </div>
              <button type="button" onClick={() => setOpenVolume(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <ApprovalBadge approval={openVolume.volume.approval} />
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{openVolume.volume.status}</span>
            </div>
            {openVolume.volume.description && <p className="whitespace-pre-wrap text-slate-700">{openVolume.volume.description}</p>}
            <div className="grid grid-cols-2 gap-3 rounded bg-slate-50 p-3">
              <div><strong>Start Date:</strong> {formatDateOnly(openVolume.volume.startDate)}</div>
              <div><strong>End Date:</strong> {formatDateOnly(openVolume.volume.endDate)}</div>
              <div><strong>Issues:</strong> {openVolume.volume.issues.length}</div>
              <div><strong>Direct Articles:</strong> {openVolume.volume.unassignedArticles.length}</div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border-hairline pt-3">
              <button type="button" onClick={() => setOpenVolume(null)} className="rounded border border-border-hairline px-3 py-1.5 font-semibold">Close</button>
              <button
                type="button"
                onClick={() => {
                  const v = openVolume.volume;
                  const ac = openVolume.journal.acronym;
                  setOpenVolume(null);
                  setChangesReason('');
                  setChangesTarget({ resourceType: 'VOLUME', resourceId: v.id, title: `${ac} Volume ${v.volumeNumber}` });
                }}
                className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white"
              >
                Ask Change
              </button>
              <button
                type="button"
                onClick={() => {
                  const v = openVolume.volume;
                  const ac = openVolume.journal.acronym;
                  setOpenVolume(null);
                  void approveWholeVolume(v, ac);
                }}
                className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white"
              >
                Approve Volume + All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Issue Detail Modal */}
      {openIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-border-hairline pb-3">
              <div>
                <div className="font-mono text-[10px] font-bold text-gold-700">
                  {openIssue.journal.acronym} · Vol. {openIssue.volume.volumeNumber} · Issue {openIssue.issue.issueNumber}
                </div>
                <h2 className="text-base font-bold text-navy-900">{openIssue.issue.title}</h2>
              </div>
              <button type="button" onClick={() => setOpenIssue(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded bg-slate-50 p-3">
              <div><strong>Publication Date:</strong> {formatDateOnly(openIssue.issue.publicationDate)}</div>
              <div><strong>Issue DOI:</strong> {openIssue.issue.issueDoi || '—'}</div>
              <div><strong>Special Issue:</strong> {openIssue.issue.isSpecialIssue ? 'Yes' : 'No'}</div>
              <div><strong>Status:</strong> {openIssue.issue.status}</div>
            </div>
            {openIssue.issue.description && (
              <div><strong className="block text-ink-muted">Description</strong><p className="mt-1 whitespace-pre-wrap text-slate-800">{openIssue.issue.description}</p></div>
            )}
            {openIssue.issue.editorialNote && (
              <div><strong className="block text-ink-muted">Editorial Note</strong><p className="mt-1 whitespace-pre-wrap text-slate-800">{openIssue.issue.editorialNote}</p></div>
            )}
            <div>
              <strong className="block mb-1.5 text-ink-muted">Articles ({openIssue.issue.articles.length})</strong>
              <div className="divide-y divide-slate-100 rounded border border-slate-200">
                {openIssue.issue.articles.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 p-2.5">
                    <span className="font-semibold text-navy-900">{a.title}</span>
                    <button type="button" onClick={() => { setOpenIssue(null); void viewArticle(a.id); }} className="shrink-0 rounded border border-border-hairline px-2 py-1 text-[10px] font-semibold">Open</button>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border-hairline pt-3">
              <button type="button" onClick={() => setOpenIssue(null)} className="rounded border border-border-hairline px-3 py-1.5 font-semibold">Close</button>
              <button type="button" onClick={() => { const iss = openIssue.issue; setOpenIssue(null); setChangesReason(''); setChangesTarget({ resourceType: 'ISSUE', resourceId: iss.id, title: iss.title }); }} className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white">Ask Change</button>
              <button type="button" onClick={() => { const iss = openIssue.issue; setOpenIssue(null); void approveItem('ISSUE', iss.id, iss.title); }} className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white">Approve Issue</button>
            </div>
          </div>
        </div>
      )}

      {/* Full Article Viewer Modal */}
      {openArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-border-hairline pb-3">
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-bold text-gold-700">
                  {openArticle.journal?.acronym}
                  {openArticle.volume ? ` · Vol. ${openArticle.volume.volumeNumber}` : ''}
                  {openArticle.primaryIssue ? ` · Issue ${openArticle.primaryIssue.issueNumber}` : ''}
                </div>
                <h2 className="text-base font-bold text-navy-900">{openArticle.title}</h2>
                {openArticle.subtitle && <p className="text-xs text-ink-muted">{openArticle.subtitle}</p>}
              </div>
              <button type="button" onClick={() => setOpenArticle(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{openArticle.articleType.replace(/_/g, ' ')}</span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">Status: {openArticle.status}</span>
              {openArticle.reviews[0] && <ApprovalBadge approval={{ ...openArticle.reviews[0], currentVersion: 1, decidedAt: openArticle.reviews[0].decisions[0]?.createdAt ?? null }} />}
            </div>

            <div>
              <strong className="block text-ink-muted">Authors</strong>
              <ul className="mt-1 space-y-0.5 text-slate-800">
                {openArticle.authors.map((au, idx) => (
                  <li key={idx}>
                    <strong>{au.fullName}</strong>{au.isCorresponding ? ' *' : ''}
                    {au.affiliation ? ` — ${au.affiliation}` : ''}
                    {au.email ? ` (${au.email})` : ''}
                    {au.orcid ? ` · ORCID: ${au.orcid}` : ''}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <strong className="block text-ink-muted">Abstract</strong>
              <p className="mt-1 whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 leading-relaxed text-slate-800">
                {openArticle.abstract}
              </p>
            </div>

            {openArticle.keywords.length > 0 && (
              <div><strong className="text-ink-muted">Keywords:</strong> {openArticle.keywords.join(', ')}</div>
            )}

            <div className="grid grid-cols-1 gap-2 rounded bg-slate-50 p-3 sm:grid-cols-2">
              <div><strong>DOI:</strong> {openArticle.doi || '—'}</div>
              <div><strong>Pages:</strong> {openArticle.pageRange || '—'}</div>
              <div><strong>Received:</strong> {formatDateOnly(openArticle.receivedDate)}</div>
              <div><strong>Accepted:</strong> {formatDateOnly(openArticle.acceptedDate)}</div>
              <div><strong>License:</strong> {openArticle.license || '—'}</div>
              <div><strong>Pub Date:</strong> {formatDateOnly(openArticle.publicationDate)}</div>
            </div>

            {(openArticle.ethicsStatement || openArticle.conflictOfInterest || openArticle.fundingStatement || openArticle.aiDisclosure) && (
              <div className="space-y-2 border-t border-border-hairline pt-3">
                {openArticle.ethicsStatement && <div><strong>Ethics:</strong> {openArticle.ethicsStatement}</div>}
                {openArticle.conflictOfInterest && <div><strong>Conflict of Interest:</strong> {openArticle.conflictOfInterest}</div>}
                {openArticle.fundingStatement && <div><strong>Funding:</strong> {openArticle.fundingStatement}</div>}
                {openArticle.aiDisclosure && <div><strong>AI Disclosure:</strong> {openArticle.aiDisclosure}</div>}
              </div>
            )}

            <div>
              <strong className="block mb-1.5 text-ink-muted">Files ({openArticle.files.length})</strong>
              <div className="flex flex-wrap gap-2">
                {openArticle.files.map((f) => (
                  <a
                    key={f.id}
                    href={`${API_URL}/api/admin/media/${f.id}/download`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded border border-sky-300 bg-sky-50 px-3 py-1.5 font-semibold text-sky-900 hover:bg-sky-100"
                  >
                    <Download className="h-3.5 w-3.5" /> {f.role}: {f.originalName}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
                {openArticle.files.length === 0 && <span className="text-ink-muted">No files attached.</span>}
              </div>
            </div>

            {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border-hairline pt-3">
              <button type="button" onClick={() => setOpenArticle(null)} className="rounded border border-border-hairline px-3 py-1.5 font-semibold">Close</button>
              <button
                type="button"
                onClick={() => {
                  const id = openArticle.id;
                  const t = openArticle.title;
                  setOpenArticle(null);
                  setChangesReason('');
                  setChangesTarget({ resourceType: 'ARTICLE', resourceId: id, title: t });
                }}
                className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white"
              >
                Ask Change
              </button>
              <button
                type="button"
                onClick={() => void approveItem('ARTICLE', openArticle.id, openArticle.title)}
                className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white"
              >
                Approve Article
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ask for Changes Modal */}
      {changesTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
          <form onSubmit={sendChanges} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">Ask Chief Editor to Change</h2>
                <p className="text-xs text-ink-muted">{changesTarget.title}</p>
              </div>
              <button type="button" onClick={() => setChangesTarget(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold">What needs to be fixed before approval? *</label>
              <textarea
                required
                rows={4}
                value={changesReason}
                onChange={(e) => setChangesReason(e.target.value)}
                placeholder="Write clear instructions for the Chief Editor…"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border-hairline pt-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setChangesTarget(null)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">Cancel</button>
              <button disabled={busy} type="submit" className="rounded bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50">
                {busy ? 'Sending…' : 'Send Change Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
