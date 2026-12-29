'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { MANUSCRIPT_STATUS_LABELS, type ManuscriptStatus } from '@ijfma/shared-types';
import { Download } from 'lucide-react';
import { useAuth } from '@/components/AuthContext';
import { DashboardShell } from '@/components/DashboardShell';
import { ManuscriptPdfField, type UploadedManuscript } from '@/components/ManuscriptPdfField';
import { API_URL, apiRequest, ApiError, formatDateOnly, formatDateTime } from '@/lib/api';
import { isOwnManuscript } from '@/lib/conflict-of-interest';

interface ReviewerPoolItem {
  id: string;
  fullName: string;
  email: string;
  institution: string | null;
  country: string | null;
  activeWorkload: number;
  maxActiveReviews: number;
}

interface ManuscriptDetail {
  accessLevel: 'GLOBAL' | 'CHIEF' | 'EDITOR' | 'BOARD' | 'AUTHOR';
  capabilities?: {
    canViewAllManuscripts: boolean;
    canScreenManuscripts: boolean;
    canInviteReviewers: boolean;
    canViewReviewReports: boolean;
    canSubmitRecommendations: boolean;
    canIssueFinalDecisions: boolean;
  } | null;
  id: string;
  manuscriptNumber: string;
  journal: { id: string; name: string; acronym: string };
  title: string;
  abstract: string;
  keywords: string[];
  articleType: string;
  reviewModel: string;
  status: ManuscriptStatus;
  currentVersion: number;
  author: { fullName: string; email: string; institution: string | null } | null;
  coAuthors: Array<{ fullName: string; email?: string | null }> | null;
  versions: Array<{ id: string; versionNumber: number; mediaFileId: string | null; createdAt: string }>;
  assignedEditor: { fullName: string; email: string } | null;
  assignments: Array<{
    id: string;
    reviewerLabel?: string;
    status: string;
    deadline?: string;
    reviewer?: { fullName: string; email: string };
    report?: {
      recommendation: string;
      commentsToAuthor: string;
      confidentialCommentsToEditor?: string | null;
      isDraft?: boolean;
    } | null;
  }>;
  recommendations: Array<{ id: string; authorName: string; roleName: string; recommendation: string; notes: string; createdAt: string }>;
  decisions: Array<{ id: string; decision: string; decisionLetter: string; decidedBy: string; createdAt: string }>;
  statusHistory: Array<{ id: string; fromStatus: string | null; toStatus: string; note: string | null; changedBy: string; createdAt: string }>;
}

export default function ManuscriptDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const [ms, setMs] = useState<ManuscriptDetail | null>(null);
  const [pool, setPool] = useState<ReviewerPoolItem[]>([]);
  const [reviewerId, setReviewerId] = useState('');
  const [newRevName, setNewRevName] = useState('');
  const [newRevEmail, setNewRevEmail] = useState('');
  const [deadlineDays, setDeadlineDays] = useState(14);
  const [recValue, setRecValue] = useState('MINOR_REVISION');
  const [recNotes, setRecNotes] = useState('');
  const [decisionValue, setDecisionValue] = useState('REVISION_REQUESTED');
  const [decisionLetter, setDecisionLetter] = useState('');
  const [releaseReviews, setReleaseReviews] = useState(true);
  const [authorResponse, setAuthorResponse] = useState('');
  const [revisionPdf, setRevisionPdf] = useState<UploadedManuscript | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<ManuscriptDetail>(`/editorial/manuscripts/${id}`);
      setMs(data);
      if (data.capabilities?.canInviteReviewers && !isOwnManuscript(user?.email, data)) {
        const p = await apiRequest<{ data: ReviewerPoolItem[] }>(
          `/editorial/reviewers/pool?journalId=${encodeURIComponent(data.journal.id)}`,
        );
        setPool(p.data);
        setReviewerId((current) => current || (p.data[0]?.id ?? ''));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load manuscript.');
    }
  }, [id, user?.email]);

  useEffect(() => {
    void load();
  }, [load]);

  async function inviteReviewer() {
    if (!reviewerId) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/manuscripts/${id}/reviewers`, {
        method: 'POST',
        body: JSON.stringify({ reviewerId, deadlineDays }),
      });
      setNotice('Reviewer invited and notified.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to invite reviewer.');
    }
  }

  async function addRecommendation() {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/manuscripts/${id}/recommendations`, {
        method: 'POST',
        body: JSON.stringify({ recommendation: recValue, notes: recNotes }),
      });
      setRecNotes('');
      setNotice('Editorial recommendation saved.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit recommendation.');
    }
  }

  async function issueDecision() {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/manuscripts/${id}/decisions`, {
        method: 'POST',
        body: JSON.stringify({
          decision: decisionValue,
          decisionLetter,
          revisionDeadlineDays: decisionValue === 'REVISION_REQUESTED' ? 30 : undefined,
          releaseReviewsToAuthor: releaseReviews,
        }),
      });
      setDecisionLetter('');
      setNotice(`Editorial decision issued: ${decisionValue.replace(/_/g, ' ')}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to issue decision.');
    }
  }

  async function submitRevision() {
    setError(null);
    setNotice(null);
    if (!revisionPdf) {
      setError('Please add the revised manuscript PDF first.');
      return;
    }
    try {
      await apiRequest(`/editorial/manuscripts/${id}/revise`, {
        method: 'POST',
        body: JSON.stringify({ authorResponse, mediaFileId: revisionPdf.id }),
      });
      setAuthorResponse('');
      setRevisionPdf(null);
      setNotice('Revised manuscript response submitted.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit revision.');
    }
  }

  async function inviteNewReviewerByEmail() {
    if (!newRevName.trim() || !newRevEmail.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ status: string; emailSent: boolean }>(
        `/editorial/manuscripts/${id}/reviewers/invite-by-email`,
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: newRevName.trim(),
            email: newRevEmail.trim().toLowerCase(),
            deadlineDays,
          }),
        },
      );
      setNewRevName('');
      setNewRevEmail('');
      setNotice(
        res.emailSent
          ? 'Review invitation emailed to reviewer.'
          : 'Invitation created (verify SMTP delivery logs).',
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send invitation.');
    }
  }

  async function transitionStatus(toStatus: ManuscriptStatus) {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/manuscripts/${id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ toStatus }),
      });
      setNotice(`Manuscript moved to ${MANUSCRIPT_STATUS_LABELS[toStatus] || toStatus}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Transition denied.');
    }
  }

  const isOwnPaper = Boolean(ms && isOwnManuscript(user?.email, ms));
  // The API resolves delegations for every editorial viewer and sends none to authors.
  const capabilities = isOwnPaper ? null : ms?.capabilities ?? null;
  const isStaff = Boolean(ms && !isOwnPaper);
  const canDecide = Boolean(capabilities?.canIssueFinalDecisions);
  const canInviteReviewers = Boolean(capabilities?.canInviteReviewers);
  const canScreen = Boolean(capabilities?.canScreenManuscripts);
  const canRecommend = Boolean(capabilities?.canSubmitRecommendations);

  const manuscriptFiles = ms?.versions.filter((version) => version.mediaFileId) ?? [];

  return (
    <DashboardShell
      title={ms ? `${ms.manuscriptNumber} — ${ms.title}` : 'Manuscript Workspace'}
      breadcrumb={ms ? `${ms.journal.acronym} · ${MANUSCRIPT_STATUS_LABELS[ms.status] || ms.status}` : 'Manuscript'}
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      {ms && (
        <div className="space-y-6">
          <section className="rounded border border-border-hairline bg-white p-6 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded bg-navy-900 px-2 py-0.5 font-bold text-white">{MANUSCRIPT_STATUS_LABELS[ms.status] || ms.status}</span>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{ms.journal.name}</span>
              <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-900">{ms.reviewModel.replace(/_/g, ' ')}</span>
              <span className="text-ink-muted">Version v{ms.currentVersion}</span>
            </div>
            <h2 className="text-lg font-bold text-navy-900">{ms.title}</h2>
            <p className="text-sm leading-relaxed text-slate-700">{ms.abstract}</p>
            {ms.author && (
              <p className="text-xs text-ink-muted">
                <strong>Author:</strong> {ms.author.fullName} ({ms.author.email}) {ms.author.institution ? `· ${ms.author.institution}` : ''}
              </p>
            )}
            {manuscriptFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {manuscriptFiles.map((version) => (
                  <a
                    key={version.id}
                    href={`${API_URL}/api/editorial/manuscripts/${ms.id}/files/${version.mediaFileId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded border border-navy-900 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download v{version.versionNumber} PDF
                  </a>
                ))}
              </div>
            )}
          </section>

          {isOwnPaper && (
            <p className="rounded border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
              You are an author of this paper, so you see the author view. Editorial actions are handled by other editors.
            </p>
          )}

          {isOwnPaper && ms.status === 'DRAFT' && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-300 bg-amber-50 p-5">
              <p className="text-sm text-amber-950">This paper is a draft. The journal cannot see it until you submit it.</p>
              <button type="button" onClick={() => void transitionStatus('SUBMITTED')} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
                Submit to journal
              </button>
            </section>
          )}

          {isOwnPaper && ms.status === 'REVISION_REQUESTED' && (
            <section className="rounded border border-amber-300 bg-amber-50 p-5 space-y-3">
              <h3 className="text-sm font-bold text-amber-950">Submit Revision Response</h3>
              <textarea rows={4} value={authorResponse} onChange={(e) => setAuthorResponse(e.target.value)} placeholder="Summarize your revisions and point-by-point response to reviewers..." className="w-full rounded border border-amber-300 bg-white p-2.5 text-sm" />
              <ManuscriptPdfField label="Revised manuscript PDF *" value={revisionPdf} onChange={setRevisionPdf} />
              <button type="button" onClick={() => void submitRevision()} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Submit Revised Version</button>
            </section>
          )}

          {canScreen && (
            <section className="flex flex-wrap items-center gap-2 rounded border border-border-hairline bg-white px-5 py-3 text-xs">
              <span className="font-semibold text-navy-900">Workflow actions:</span>
              <button type="button" onClick={() => void transitionStatus('INITIAL_SCREENING')} className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50">Move to Screening</button>
              <button type="button" onClick={() => void transitionStatus('EDITORIAL_ASSESSMENT')} className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50">Editorial Assessment</button>
              <button type="button" onClick={() => void transitionStatus('DECISION_PENDING')} className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50">Ready for Decision</button>
            </section>
          )}

          {canInviteReviewers && (
            <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
              <h3 className="text-sm font-bold text-navy-900">Invite Peer Reviewer</h3>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[240px] flex-1">
                  <label className="block text-xs font-semibold">From Verified Reviewer Pool</label>
                  <select value={reviewerId} onChange={(e) => setReviewerId(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                    {pool.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.fullName} ({r.institution || r.email}) — {r.activeWorkload}/{r.maxActiveReviews} active
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold">Deadline (days)</label>
                  <input type="number" min={3} max={90} value={deadlineDays} onChange={(e) => setDeadlineDays(Number(e.target.value))} className="mt-1 w-24 rounded border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <button type="button" onClick={() => void inviteReviewer()} disabled={!reviewerId} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  Invite Selected
                </button>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <p className="mb-2 text-xs font-semibold text-slate-700">Or invite a new reviewer by email:</p>
                <div className="flex flex-wrap items-end gap-2">
                  <input placeholder="Reviewer Full Name" value={newRevName} onChange={(e) => setNewRevName(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-xs" />
                  <input type="email" placeholder="reviewer@university.edu" value={newRevEmail} onChange={(e) => setNewRevEmail(e.target.value)} className="rounded border border-slate-300 px-3 py-1.5 text-xs" />
                  <button type="button" onClick={() => void inviteNewReviewerByEmail()} className="rounded border border-navy-900 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50">
                    Send Email Invitation
                  </button>
                </div>
              </div>
            </section>
          )}

          {ms.assignments.length > 0 && (
            <section className="rounded border border-border-hairline bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-navy-900">Peer Reviews</h3>
              {ms.assignments.map((a) => (
                <div key={a.id} className="rounded border border-slate-200 p-3.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{a.reviewer ? `${a.reviewer.fullName} (${a.reviewer.email})` : a.reviewerLabel || 'Anonymous Reviewer'}</strong>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-bold">{a.status}</span>
                  </div>
                  {a.deadline && <p className="text-ink-muted">Deadline: {formatDateOnly(a.deadline)}</p>}
                  {a.report && (
                    <div className="mt-2 rounded bg-slate-50 p-3 space-y-1">
                      <p><strong>Recommendation:</strong> {a.report.recommendation.replace(/_/g, ' ')} {a.report.isDraft ? '(Draft)' : ''}</p>
                      <p><strong>Comments to Author:</strong> {a.report.commentsToAuthor}</p>
                      {a.report.confidentialCommentsToEditor && (
                        <p className="text-red-900"><strong>Confidential (Editor only):</strong> {a.report.confidentialCommentsToEditor}</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {isStaff && (
            <section className="rounded border border-border-hairline bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-navy-900">Editorial Recommendations</h3>
              {ms.recommendations.map((r) => (
                <div key={r.id} className="rounded border border-slate-200 p-3 text-xs">
                  <strong>{r.authorName}</strong> ({r.roleName}) → <span className="font-bold">{r.recommendation}</span>
                  <p className="mt-1 text-slate-700">{r.notes}</p>
                </div>
              ))}
              {canRecommend && <div className="grid grid-cols-1 gap-3 pt-2">
                <select value={recValue} onChange={(e) => setRecValue(e.target.value)} className="w-56 rounded border border-slate-300 px-3 py-2 text-xs">
                  <option value="ACCEPT">Accept</option>
                  <option value="MINOR_REVISION">Minor Revision</option>
                  <option value="MAJOR_REVISION">Major Revision</option>
                  <option value="REJECT">Reject</option>
                </select>
                <textarea rows={3} value={recNotes} onChange={(e) => setRecNotes(e.target.value)} placeholder="Editorial assessment / recommendation notes (min 10 chars)" className="w-full rounded border border-slate-300 p-2 text-xs" />
                <button type="button" onClick={() => void addRecommendation()} className="w-fit rounded border border-navy-900 px-4 py-1.5 text-xs font-semibold text-navy-900">
                  Submit Recommendation
                </button>
              </div>}
            </section>
          )}

          {canDecide && (
            <section className="rounded border border-border-hairline bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-navy-900">Issue Final Editorial Decision</h3>
              <select value={decisionValue} onChange={(e) => setDecisionValue(e.target.value)} className="w-56 rounded border border-slate-300 px-3 py-2 text-xs">
                <option value="ACCEPTED">Accept</option>
                <option value="REVISION_REQUESTED">Revision Requested</option>
                <option value="REJECTED">Reject</option>
              </select>
              <textarea rows={4} value={decisionLetter} onChange={(e) => setDecisionLetter(e.target.value)} placeholder="Decision letter to author (min 10 chars)" className="w-full rounded border border-slate-300 p-2.5 text-sm" />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={releaseReviews} onChange={(e) => setReleaseReviews(e.target.checked)} />
                Release anonymized reviewer comments to the author
              </label>
              <button type="button" onClick={() => void issueDecision()} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
                Issue Decision &amp; Notify Author
              </button>
            </section>
          )}

          {ms.decisions.length > 0 && (
            <section className="rounded border border-emerald-200 bg-emerald-50 p-5 space-y-2">
              <h3 className="text-sm font-bold text-emerald-950">Decision History</h3>
              {ms.decisions.map((d) => (
                <div key={d.id} className="rounded bg-white p-3 text-xs">
                  <strong>{d.decision.replace(/_/g, ' ')}</strong> · {d.decidedBy} · {formatDateTime(d.createdAt)}
                  <p className="mt-1 text-slate-700">{d.decisionLetter}</p>
                </div>
              ))}
            </section>
          )}

          <section className="rounded border border-border-hairline bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-navy-900">Workflow History</h3>
            <div className="space-y-1.5 text-xs">
              {ms.statusHistory.map((h) => (
                <div key={h.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <span>
                    <strong>{h.fromStatus ? `${h.fromStatus} → ` : ''}{h.toStatus}</strong>
                    {h.note ? ` — ${h.note}` : ''}
                  </span>
                  <span className="text-ink-muted">{h.changedBy} · {formatDateTime(h.createdAt)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
