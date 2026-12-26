'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  MessageSquare,
  RotateCcw,
  Send,
} from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/components/AuthContext';
import { apiRequest, ApiError, formatDateOnly, formatDateTime } from '@/lib/api';

interface VersionItem {
  id: string;
  versionNumber: number;
  snapshotJson: Record<string, unknown>;
  previousSnapshotJson: Record<string, unknown> | null;
  changedFields: string[];
  changeSummary: string | null;
  isApprovedSnapshot: boolean;
  createdAt: string;
  submittedBy: { fullName: string; email: string } | null;
}

interface CommentItem {
  id: string;
  visibility: 'INTERNAL_SUPER_ADMIN' | 'EDITOR_VISIBLE' | 'GENERAL_JOURNAL';
  fieldPath: string | null;
  body: string;
  authorRole: string;
  isResolved: boolean;
  createdAt: string;
  author: { fullName: string; email: string } | null;
  resolvedBy: { fullName: string } | null;
}

interface DecisionItem {
  id: string;
  versionNumber: number;
  decision: string;
  summary: string | null;
  reason: string | null;
  deadline: string | null;
  createdAt: string;
  decidedBy: { fullName: string; email: string } | null;
}

interface ReviewDetail {
  id: string;
  referenceCode: string;
  resourceType: string;
  resourceId: string;
  resourceTitle: string;
  currentVersion: number;
  status: string;
  priority: string;
  deadline: string | null;
  submittedAt: string;
  decisionReason: string | null;
  journal: { id: string; acronym: string; name: string; status: string };
  submittedBy: { fullName: string; email: string } | null;
  liveSnapshot: Record<string, unknown> | null;
  versions: VersionItem[];
  comments: CommentItem[];
  decisions: DecisionItem[];
}

const STATUS_LABEL: Record<string, string> = {
  CHANGES_REQUESTED: 'WAITING FOR EDITOR',
  RESUBMITTED: 'CHANGES SUBMITTED',
  PENDING_REVIEW: 'NEEDS CHECK',
  UNDER_REVIEW: 'CHECKING',
  APPROVED: 'ACCEPTED',
  REJECTED: 'ASKED TO REDO',
  DRAFT: 'DRAFT',
};

function fmtVal(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (Array.isArray(v)) return v.length ? v.join(', ') : '[]';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export default function ReviewDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { user } = useAuth();
  const isSuperAdmin = Boolean(user?.roles.includes('SUPER_ADMIN'));

  const [review, setReview] = useState<ReviewDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Chief Editor submit-changes form
  const [submitSummary, setSubmitSummary] = useState('');
  const [submitRefUrl, setSubmitRefUrl] = useState('');
  const [submittingChanges, setSubmittingChanges] = useState(false);

  // Comment composer
  const [commentBody, setCommentBody] = useState('');
  const [commentVis, setCommentVis] = useState<'EDITOR_VISIBLE' | 'INTERNAL_SUPER_ADMIN'>('EDITOR_VISIBLE');

  // Reject & Ask to Redo modal (Super Admin only)
  const [showRedoModal, setShowRedoModal] = useState(false);
  const [redoNote, setRedoNote] = useState('');
  const [redoDeadline, setRedoDeadline] = useState('');
  const [redoPriority, setRedoPriority] = useState<'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL'>('NORMAL');
  const [sendingRedo, setSendingRedo] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<ReviewDetail>(`/supervisory/reviews/${id}`);
      setReview(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load change request.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const acceptChanges = async () => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/supervisory/reviews/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision: 'APPROVE',
          summary: 'Changes accepted by Super Admin.',
        }),
      });
      setNotice('Changes accepted! The Chief Editor has been notified.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to accept changes.');
    }
  };

  const sendRedoRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redoNote.trim()) return;
    setSendingRedo(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/supervisory/reviews/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision: 'REQUEST_CHANGES',
          summary: redoNote.trim(),
          reason: redoNote.trim(),
          priority: redoPriority,
          deadline: redoDeadline || undefined,
          resubmissionRequired: true,
        }),
      });
      setNotice('Sent back to Chief Editor to redo the changes.');
      setShowRedoModal(false);
      setRedoNote('');
      setRedoDeadline('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send redo request.');
    } finally {
      setSendingRedo(false);
    }
  };

  const handleSubmitChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitSummary.trim()) return;
    setSubmittingChanges(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/supervisory/reviews/${id}/submit-changes`, {
        method: 'POST',
        body: JSON.stringify({
          changeSummary: submitSummary.trim(),
          referenceUrl: submitRefUrl.trim() || null,
        }),
      });
      setNotice('Your changes have been submitted to Super Admin!');
      setSubmitSummary('');
      setSubmitRefUrl('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit changes.');
    } finally {
      setSubmittingChanges(false);
    }
  };

  const postComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setError(null);
    try {
      await apiRequest(`/supervisory/reviews/${id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          visibility: isSuperAdmin ? commentVis : 'EDITOR_VISIBLE',
          body: commentBody.trim(),
        }),
      });
      setCommentBody('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to post message.');
    }
  };

  const latestVersion = review?.versions[0] ?? null;
  const canSuperAdminAcceptOrRedo =
    isSuperAdmin &&
    review !== null &&
    ['RESUBMITTED', 'PENDING_REVIEW', 'UNDER_REVIEW'].includes(review.status);
  const canEditorSubmit =
    !isSuperAdmin &&
    review !== null &&
    review.status !== 'APPROVED';

  return (
    <DashboardShell
      title={review ? `${review.referenceCode} — ${review.resourceTitle}` : 'Change Request'}
      breadcrumb={review ? `${review.journal.acronym} · ${review.resourceType.replace(/_/g, ' ')}` : 'Change Request'}
      actions={
        <Link
          href={isSuperAdmin ? '/platform-admin/reviews' : '/editorial?tab=feedback'}
          className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-3 py-1.5 text-xs font-semibold text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </Link>
      }
    >
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      {review && (
        <div className="space-y-5">
          {/* Status + Action Bar */}
          <div className="flex flex-col gap-3 rounded-lg border border-border-hairline bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                review.status === 'APPROVED'
                  ? 'bg-emerald-100 text-emerald-800'
                  : review.status === 'RESUBMITTED'
                    ? 'bg-sky-100 text-sky-900'
                    : 'bg-orange-100 text-orange-800'
              }`}>
                {STATUS_LABEL[review.status] || review.status.replace(/_/g, ' ')}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                {review.journal.acronym}
              </span>
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                Priority: {review.priority === 'CRITICAL' ? 'Urgent' : review.priority}
              </span>
              {review.deadline && (
                <span className="text-ink-muted">Due: <strong>{formatDateOnly(review.deadline)}</strong></span>
              )}
            </div>

            {isSuperAdmin && (
              <div className="flex flex-wrap gap-2">
                {canSuperAdminAcceptOrRedo ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void acceptChanges()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Accept Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRedoModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reject &amp; Ask to Redo
                    </button>
                  </>
                ) : review.status === 'CHANGES_REQUESTED' ? (
                  <button
                    type="button"
                    onClick={() => setShowRedoModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Send Follow-up Message
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowRedoModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Ask for More Changes
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Highlighted Super Admin View: Chief Editor's Submitted Changes */}
          {isSuperAdmin && review.status === 'RESUBMITTED' && latestVersion && (
            <div className="rounded-lg border-2 border-sky-300 bg-sky-50 p-4 sm:p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-sky-950">
                  Chief Editor Submitted Changes (v{latestVersion.versionNumber})
                </h2>
                <span className="text-[11px] font-medium text-sky-800">
                  By {latestVersion.submittedBy?.fullName || 'Chief Editor'} · {formatDateTime(latestVersion.createdAt)}
                </span>
              </div>
              <p className="whitespace-pre-wrap rounded bg-white p-3 text-xs text-slate-800 border border-sky-200">
                {latestVersion.changeSummary || 'Changes submitted for review.'}
              </p>
              <p className="text-[11px] text-sky-900">
                Review the changes below. Click <strong>Accept Changes</strong> if everything looks good, or <strong>Reject &amp; Ask to Redo</strong> to send it back to the Chief Editor.
              </p>
            </div>
          )}

          {/* Highlighted Chief Editor View: Super Admin Instruction + Submit Changes Form */}
          {canEditorSubmit && (
            <form onSubmit={handleSubmitChanges} className="rounded-lg border-2 border-amber-300 bg-amber-50 p-4 sm:p-5 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-navy-900">
                  {review.status === 'CHANGES_REQUESTED'
                    ? 'Action Needed: Make Changes & Submit to Super Admin'
                    : 'Update Your Submitted Changes'}
                </h2>
                {review.decisionReason && (
                  <p className="mt-1.5 rounded border border-amber-200 bg-white px-3 py-2 text-xs text-slate-800">
                    <strong>Super Admin asked:</strong> {review.decisionReason}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">
                  What changes did you make? *
                </label>
                <textarea
                  required
                  rows={3}
                  value={submitSummary}
                  onChange={(e) => setSubmitSummary(e.target.value)}
                  placeholder="Describe clearly what you updated or fixed…"
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">
                  Link to updated page / reference (optional)
                </label>
                <input
                  value={submitRefUrl}
                  onChange={(e) => setSubmitRefUrl(e.target.value)}
                  placeholder="e.g. /journals/ijfma/about-the-journal"
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={submittingChanges}
                className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> {submittingChanges ? 'Submitting…' : 'Submit Changes to Super Admin'}
              </button>
            </form>
          )}

          {/* Main 2-column content */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="space-y-5 lg:col-span-2">
              {/* Conversation Thread */}
              <section className="rounded-lg border border-border-hairline bg-white p-4 sm:p-5">
                <h2 className="mb-3 flex items-center gap-2 border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
                  <MessageSquare className="h-4 w-4 text-gold-600" />
                  Messages ({review.comments.length})
                </h2>

                <div className="mb-4 space-y-2.5">
                  {review.comments.map((c) => {
                    const isInternal = c.visibility === 'INTERNAL_SUPER_ADMIN';
                    return (
                      <div
                        key={c.id}
                        className={`rounded-lg border p-3 text-xs ${
                          isInternal
                            ? 'border-purple-200 bg-purple-50/70'
                            : c.authorRole === 'SUPER_ADMIN'
                              ? 'border-amber-200 bg-amber-50/50'
                              : 'border-sky-200 bg-sky-50/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-navy-900">{c.author?.fullName || c.authorRole}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-700">
                              {c.authorRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Chief Editor'}
                            </span>
                            {isInternal && (
                              <span className="inline-flex items-center gap-1 rounded bg-purple-200 px-1.5 py-0.5 text-[9px] font-bold text-purple-900">
                                <Lock className="h-2.5 w-2.5" /> Private Note
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-ink-muted">{formatDateTime(c.createdAt)}</span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-slate-800">{c.body}</p>
                      </div>
                    );
                  })}
                  {review.comments.length === 0 && (
                    <p className="py-4 text-center text-xs text-ink-muted">No messages yet.</p>
                  )}
                </div>

                <form onSubmit={postComment} className="space-y-2 border-t border-border-hairline pt-3">
                  {isSuperAdmin && (
                    <select
                      value={commentVis}
                      onChange={(e) => setCommentVis(e.target.value as typeof commentVis)}
                      className="rounded border border-slate-200 px-2.5 py-1.5 text-xs"
                    >
                      <option value="EDITOR_VISIBLE">Visible to Chief Editor</option>
                      <option value="INTERNAL_SUPER_ADMIN">Private Note (Only Super Admin)</option>
                    </select>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <textarea
                      required
                      rows={2}
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      placeholder="Write a message…"
                      className="flex-1 rounded border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button type="submit" className="self-end inline-flex items-center gap-1 rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800">
                      <Send className="h-3.5 w-3.5" /> Send
                    </button>
                  </div>
                </form>
              </section>

              {/* Current Snapshot */}
              {latestVersion && (
                <section className="rounded-lg border border-border-hairline bg-white p-4 sm:p-5">
                  <h2 className="mb-3 border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
                    Details (v{latestVersion.versionNumber})
                  </h2>
                  <div className="divide-y divide-border-hairline text-xs">
                    {Object.entries(latestVersion.snapshotJson).map(([k, v]) => (
                      <div key={k} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-2">
                        <div className="font-semibold text-slate-600">{k}</div>
                        <div className="sm:col-span-2 break-words text-navy-900">{fmtVal(v)}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Right Column: History */}
            <div className="space-y-5">
              <section className="rounded-lg border border-border-hairline bg-white p-4">
                <h2 className="mb-2 border-b border-border-hairline pb-2 text-xs font-bold uppercase tracking-wider text-navy-900">
                  Submissions &amp; Versions ({review.versions.length})
                </h2>
                <div className="space-y-2 text-xs">
                  {review.versions.map((v) => (
                    <div key={v.id} className="rounded border border-border-hairline p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-navy-900">v{v.versionNumber}</span>
                        {v.isApprovedSnapshot && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">ACCEPTED</span>
                        )}
                      </div>
                      <p className="text-[10px] text-ink-muted">
                        {v.submittedBy?.fullName || 'User'} · {formatDateTime(v.createdAt)}
                      </p>
                      {v.changeSummary && <p className="mt-1 break-words text-slate-700">{v.changeSummary}</p>}
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-lg border border-border-hairline bg-white p-4">
                <h2 className="mb-2 border-b border-border-hairline pb-2 text-xs font-bold uppercase tracking-wider text-navy-900">
                  Super Admin Actions
                </h2>
                <div className="space-y-2 text-xs">
                  {review.decisions.map((d) => (
                    <div key={d.id} className="rounded border border-border-hairline bg-slate-50 p-2.5">
                      <div className="font-bold text-navy-900">
                        {d.decision === 'APPROVE'
                          ? 'Accepted Changes'
                          : d.decision === 'REJECT' || d.decision === 'REQUEST_CHANGES'
                            ? 'Asked to Change / Redo'
                            : d.decision.replace(/_/g, ' ')}
                      </div>
                      <p className="text-[10px] text-ink-muted">{d.decidedBy?.fullName || 'Super Admin'} · {formatDateTime(d.createdAt)}</p>
                      {(d.summary || d.reason) && <p className="mt-1 break-words text-slate-700">{d.summary || d.reason}</p>}
                    </div>
                  ))}
                  {review.decisions.length === 0 && (
                    <p className="py-3 text-center text-xs text-ink-muted">No actions yet.</p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Reject & Ask to Redo Modal */}
      {showRedoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
          <form onSubmit={sendRedoRequest} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <h2 className="text-base font-bold text-navy-900">
              {canSuperAdminAcceptOrRedo ? 'Reject & Ask Chief Editor to Redo' : 'Send Change Instructions'}
            </h2>
            <div>
              <label className="block text-xs font-semibold">What needs to be redone or fixed? *</label>
              <textarea
                required
                rows={4}
                value={redoNote}
                onChange={(e) => setRedoNote(e.target.value)}
                placeholder="Write clear instructions so the Chief Editor can fix it and resubmit…"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Priority</label>
                <select value={redoPriority} onChange={(e) => setRedoPriority(e.target.value as typeof redoPriority)} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs">
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Urgent</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Due Date (optional)</label>
                <input type="date" value={redoDeadline} onChange={(e) => setRedoDeadline(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs" />
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border-hairline pt-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowRedoModal(false)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button disabled={sendingRedo} type="submit" className="rounded bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50">
                {sendingRedo ? 'Sending…' : 'Send to Chief Editor'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
