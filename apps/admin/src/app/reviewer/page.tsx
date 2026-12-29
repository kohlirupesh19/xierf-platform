'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Download, FileCheck2, Play, XCircle } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { API_URL, apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface AssignmentItem {
  id: string;
  status: string;
  deadline: string;
  invitedAt: string;
  submittedAt: string | null;
  extensionRequestedDays: number | null;
  journal: { name: string; acronym: string };
  manuscript: {
    id: string;
    manuscriptNumber: string;
    title: string;
    abstract: string;
    keywords: string[];
    articleType: string;
    reviewModel: string;
    latestFileId: string | null;
  };
  reviewReport: {
    recommendation: string;
    commentsToAuthor: string;
    confidentialCommentsToEditor: string | null;
    isDraft: boolean;
  } | null;
}

interface ReviewerTaskItem {
  id: string;
  taskType: string;
  title: string;
  instructions: string | null;
  priority: string;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  dueDate: string | null;
  completionNote: string | null;
  journal: { acronym: string; name: string };
  assignedBy: { fullName: string } | null;
}

export default function ReviewerWorkspacePage() {
  const [items, setItems] = useState<AssignmentItem[]>([]);
  const [myTasks, setMyTasks] = useState<ReviewerTaskItem[]>([]);
  const [doneTaskId, setDoneTaskId] = useState<string | null>(null);
  const [doneTaskNote, setDoneTaskNote] = useState('');
  const [selected, setSelected] = useState<AssignmentItem | null>(null);
  const [recommendation, setRecommendation] = useState('MINOR_REVISION');
  const [commentsToAuthor, setCommentsToAuthor] = useState('');
  const [confidentialComments, setConfidentialComments] = useState('');
  const [coiNotes, setCoiNotes] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [extensionDays, setExtensionDays] = useState(7);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, tRes] = await Promise.all([
        apiRequest<{ data: AssignmentItem[] }>('/editorial/reviewer/assignments'),
        apiRequest<{ data: ReviewerTaskItem[] }>('/editorial/my-tasks'),
      ]);
      setItems(res.data);
      setMyTasks(tRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assigned reviews.');
    }
  }, []);

  async function updateMyTask(id: string, status: 'IN_PROGRESS' | 'DONE', completionNote?: string) {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(completionNote !== undefined ? { completionNote } : {}),
        }),
      });
      setNotice(status === 'DONE' ? 'Task marked done! Chief Editor notified.' : 'Task started.');
      setDoneTaskId(null);
      setDoneTaskNote('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update task.');
    }
  }

  useEffect(() => {
    void load();
  }, [load]);

  function openAssignment(a: AssignmentItem) {
    setSelected(a);
    setRecommendation(a.reviewReport?.recommendation || 'MINOR_REVISION');
    setCommentsToAuthor(a.reviewReport?.commentsToAuthor || '');
    setConfidentialComments(a.reviewReport?.confidentialCommentsToEditor || '');
    setError(null);
    setNotice(null);
  }

  async function respond(id: string, action: 'ACCEPT' | 'DECLINE' | 'RECUSE') {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/reviewer/assignments/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          coiDeclared: action === 'RECUSE',
          coiNotes: coiNotes.trim() || undefined,
          declineReason: declineReason.trim() || undefined,
        }),
      });
      setNotice(`Invitation ${action.toLowerCase()}ed.`);
      setSelected(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to respond.');
    }
  }

  async function saveReview(isDraft: boolean) {
    if (!selected) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/reviewer/assignments/${selected.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          recommendation,
          commentsToAuthor,
          confidentialCommentsToEditor: confidentialComments || undefined,
          isDraft,
        }),
      });
      setNotice(isDraft ? 'Review draft saved.' : 'Final review submitted. Thank you!');
      setSelected(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save review.');
    }
  }

  async function requestExtension(id: string) {
    setError(null);
    try {
      await apiRequest(`/editorial/reviewer/assignments/${id}/extension`, {
        method: 'POST',
        body: JSON.stringify({ days: extensionDays }),
      });
      setNotice(`Extension request (${extensionDays} days) recorded.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Extension request failed.');
    }
  }

  const invited = items.filter((i) => i.status === 'INVITED').length;
  const active = items.filter((i) => ['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(i.status)).length;
  const done = items.filter((i) => i.status === 'SUBMITTED').length;

  return (
    <DashboardShell title="Reviewer Workspace" breadcrumb="Peer Review (Restricted Access)">
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded border border-border-hairline bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-ink-muted">Total Assigned</div>
          <div className="mt-1 text-2xl font-bold text-navy-900">{items.length}</div>
        </div>
        <div className="rounded border border-border-hairline bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-ink-muted">Pending Invitations</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{invited}</div>
        </div>
        <div className="rounded border border-border-hairline bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-ink-muted">Active Reviews</div>
          <div className="mt-1 text-2xl font-bold text-blue-700">{active}</div>
        </div>
        <div className="rounded border border-border-hairline bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-ink-muted">Completed</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">{done}</div>
        </div>
      </div>

      {/* Reviewer Tasks from Chief Editor */}
      {myTasks.length > 0 && (
        <section className="mb-6 space-y-2.5">
          <h2 className="text-sm font-bold text-navy-900">
            Tasks from Chief Editor ({myTasks.filter((t) => t.status !== 'DONE').length} open)
          </h2>
          {myTasks.map((t) => (
            <div key={t.id} className="rounded-lg border border-border-hairline bg-white p-4 text-xs space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold text-gold-700">{t.journal.acronym}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      t.status === 'DONE'
                        ? 'bg-emerald-100 text-emerald-800'
                        : t.status === 'IN_PROGRESS'
                          ? 'bg-sky-100 text-sky-900'
                          : 'bg-amber-100 text-amber-800'
                    }`}>
                      {t.status === 'IN_PROGRESS' ? 'WORKING ON IT' : t.status}
                    </span>
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">{t.priority}</span>
                  </div>
                  <div className="text-sm font-bold text-navy-900">{t.title}</div>
                  {t.instructions && <p className="whitespace-pre-wrap text-slate-700">{t.instructions}</p>}
                  {t.dueDate && (
                    <div className="inline-flex items-center gap-1 text-[10px] text-ink-muted">
                      <Clock className="h-3 w-3" /> Due {formatDateOnly(t.dueDate)}
                    </div>
                  )}
                  {t.completionNote && (
                    <p className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] text-emerald-900">
                      <strong>Your note:</strong> {t.completionNote}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {t.status === 'TODO' && (
                    <button
                      type="button"
                      onClick={() => void updateMyTask(t.id, 'IN_PROGRESS')}
                      className="inline-flex items-center gap-1 rounded bg-sky-700 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                    >
                      <Play className="h-3 w-3" /> Start Work
                    </button>
                  )}
                  {t.status !== 'DONE' && (
                    <button
                      type="button"
                      onClick={() => {
                        setDoneTaskId(t.id);
                        setDoneTaskNote(t.completionNote || '');
                      }}
                      className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Mark Done
                    </button>
                  )}
                </div>
              </div>
              {doneTaskId === t.id && (
                <div className="space-y-2 rounded border border-emerald-200 bg-emerald-50/60 p-3">
                  <textarea
                    rows={2}
                    value={doneTaskNote}
                    onChange={(e) => setDoneTaskNote(e.target.value)}
                    placeholder="Short note on what you completed…"
                    className="w-full rounded border border-emerald-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => void updateMyTask(t.id, 'DONE', doneTaskNote.trim())} className="rounded bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white">
                      Confirm Done
                    </button>
                    <button type="button" onClick={() => setDoneTaskId(null)} className="rounded border border-border-hairline bg-white px-3 py-1 text-[11px] font-semibold">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      <div className="space-y-3">
        {items.map((a) => (
          <div key={a.id} className="rounded border border-border-hairline bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-bold text-navy-900">{a.manuscript.manuscriptNumber}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{a.journal.acronym}</span>
                  <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">{a.manuscript.reviewModel.replace(/_/g, ' ')}</span>
                  <span className={`rounded px-2 py-0.5 font-bold ${
                    a.status === 'SUBMITTED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : a.status === 'OVERDUE'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-900'
                  }`}>
                    {a.status}
                  </span>
                </div>
                <h2 className="mt-2 text-base font-bold text-navy-900">{a.manuscript.title}</h2>
                <p className="mt-1 text-xs text-ink-muted line-clamp-2">{a.manuscript.abstract}</p>
                <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-ink-muted">
                  <Clock className="h-3.5 w-3.5" /> Deadline: {formatDateOnly(a.deadline)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openAssignment(a)}
                className="rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                {a.status === 'INVITED' ? 'Respond to Invitation' : a.status === 'SUBMITTED' ? 'View Report' : 'Review Manuscript'}
              </button>
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <div className="rounded border border-border-hairline bg-white p-8 text-center text-sm text-ink-muted">
            You currently have no assigned review invitations or manuscripts.
          </div>
        )}
      </div>

      {selected && (
        <div className="mt-6 rounded border-2 border-navy-900 bg-white p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
            <div>
              <h3 className="text-base font-bold text-navy-900">{selected.manuscript.manuscriptNumber} — {selected.manuscript.title}</h3>
              <p className="text-xs text-ink-muted">{selected.journal.name} · Anonymity policy: {selected.manuscript.reviewModel.replace(/_/g, ' ')}</p>
            </div>
            <button type="button" onClick={() => setSelected(null)} className="rounded border border-border-hairline px-3 py-1 text-xs font-semibold">Close</button>
          </div>

          <p className="text-xs leading-relaxed text-slate-700">{selected.manuscript.abstract}</p>

          {selected.manuscript.latestFileId && (
            <a
              href={`${API_URL}/api/editorial/manuscripts/${selected.manuscript.id}/files/${selected.manuscript.latestFileId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded border border-navy-900 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Download Manuscript File
            </a>
          )}

          {selected.status === 'INVITED' && (
            <div className="space-y-3 rounded border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold text-amber-950">Conflict of Interest &amp; Response</p>
              <textarea
                rows={2}
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="Optional reason if declining or declaring a conflict of interest"
                className="w-full rounded border border-amber-300 bg-white p-2 text-xs"
              />
              <textarea
                rows={2}
                value={coiNotes}
                onChange={(e) => setCoiNotes(e.target.value)}
                placeholder="Conflict-of-interest notes (if recusing)"
                className="w-full rounded border border-amber-300 bg-white p-2 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void respond(selected.id, 'ACCEPT')} className="inline-flex items-center gap-1 rounded bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Accept Invitation
                </button>
                <button type="button" onClick={() => void respond(selected.id, 'DECLINE')} className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700">
                  <XCircle className="h-3.5 w-3.5" /> Decline
                </button>
                <button type="button" onClick={() => void respond(selected.id, 'RECUSE')} className="rounded border border-slate-400 bg-white px-4 py-2 text-xs font-semibold text-slate-800">
                  Recuse (COI)
                </button>
              </div>
            </div>
          )}

          {['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(selected.status) && (
            <div className="space-y-4 border-t border-border-hairline pt-4">
              <div>
                <label className="block text-xs font-semibold">Recommendation</label>
                <select value={recommendation} onChange={(e) => setRecommendation(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm sm:w-auto">
                  <option value="ACCEPT">Accept</option>
                  <option value="MINOR_REVISION">Minor Revision</option>
                  <option value="MAJOR_REVISION">Major Revision</option>
                  <option value="REJECT">Reject</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Comments to Author (min 20 chars) *</label>
                <textarea rows={5} value={commentsToAuthor} onChange={(e) => setCommentsToAuthor(e.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2.5 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold">Confidential Comments to Editor (never shown to author)</label>
                <textarea rows={3} value={confidentialComments} onChange={(e) => setConfidentialComments(e.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2.5 text-sm" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void saveReview(true)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">
                    Save Draft
                  </button>
                  <button type="button" onClick={() => void saveReview(false)} className="inline-flex items-center gap-1 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
                    <FileCheck2 className="h-3.5 w-3.5" /> Submit Final Review
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input type="number" min={1} max={60} value={extensionDays} onChange={(e) => setExtensionDays(Number(e.target.value))} className="w-16 rounded border border-slate-300 px-2 py-1" />
                  <button type="button" onClick={() => void requestExtension(selected.id)} className="rounded border border-slate-300 px-2.5 py-1 font-semibold">
                    Request Extension (days)
                  </button>
                </div>
              </div>
            </div>
          )}

          {selected.status === 'SUBMITTED' && selected.reviewReport && (
            <div className="rounded border border-emerald-200 bg-emerald-50 p-4 text-xs space-y-2">
              <p><strong>Submitted Recommendation:</strong> {selected.reviewReport.recommendation.replace(/_/g, ' ')}</p>
              <p><strong>Comments to Author:</strong> {selected.reviewReport.commentsToAuthor}</p>
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
