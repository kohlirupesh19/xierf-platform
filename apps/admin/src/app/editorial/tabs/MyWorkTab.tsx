'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, ExternalLink, Play } from 'lucide-react';
import { MANUSCRIPT_STATUS_LABELS, type ManuscriptStatus } from '@ijfma/shared-types';
import { useAuth } from '@/components/AuthContext';
import { InternalLink } from '@/components/InternalLink';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';
import { withJournal } from '@/lib/editorial-tabs';

interface TaskItem {
  id: string;
  taskType: string;
  title: string;
  instructions: string | null;
  targetUrl: string | null;
  priority: string;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  dueDate: string | null;
  completionNote: string | null;
  journal: { id: string; acronym: string; name: string };
  assignedBy: { id: string; fullName: string } | null;
}

interface ManuscriptRow {
  id: string;
  manuscriptNumber: string;
  title: string;
  status: ManuscriptStatus;
  journal: { acronym: string; name: string };
}

const STATUS_BADGE: Record<string, string> = {
  TODO: 'bg-amber-100 text-amber-800',
  IN_PROGRESS: 'bg-sky-100 text-sky-900',
  DONE: 'bg-emerald-100 text-emerald-800',
};

const STATUS_LABEL: Record<string, string> = {
  TODO: 'TO DO',
  IN_PROGRESS: 'WORKING ON IT',
  DONE: 'DONE',
};

/** Tasks and papers of the signed-in person, across all their journals. */
export function MyWorkTab() {
  const { refresh } = useAuth();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [manuscripts, setManuscripts] = useState<ManuscriptRow[]>([]);
  const [doneTargetId, setDoneTargetId] = useState<string | null>(null);
  const [doneNote, setDoneNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [tRes, mRes] = await Promise.all([
        apiRequest<{ data: TaskItem[] }>('/editorial/my-tasks'),
        apiRequest<{ data: ManuscriptRow[] }>('/editorial/manuscripts'),
      ]);
      setTasks(tRes.data);
      setManuscripts(mRes.data);
      // Open tasks decide which tabs this person may use, so a new or finished task must take effect here too.
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load your workspace.');
    }
  }, [refresh]);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateTask(id: string, status: 'IN_PROGRESS' | 'DONE', completionNote?: string) {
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
      setNotice(status === 'DONE' ? 'Task marked done! Chief Editor has been notified.' : 'Task started.');
      setDoneTargetId(null);
      setDoneNote('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update task.');
    }
  }

  return (
    <div>
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      {/* Tasks from Chief Editor */}
      <section className="mb-8 space-y-3">
        <div>
          <h2 className="text-base font-bold text-navy-900">
            My Tasks from Chief Editor ({tasks.filter((t) => t.status !== 'DONE').length} open)
          </h2>
          <p className="text-xs text-ink-muted">
            Follow the instructions, open the work area, and mark done when finished.
          </p>
        </div>

        {tasks.map((t) => (
          <div key={t.id} className="rounded-lg border border-border-hairline bg-white p-4 text-xs space-y-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold text-gold-700">{t.journal.acronym}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[t.status]}`}>
                    {STATUS_LABEL[t.status]}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                    {t.taskType.replace(/_/g, ' ')}
                  </span>
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    {t.priority}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-navy-900">{t.title}</h3>
                {t.instructions && <p className="whitespace-pre-wrap text-slate-700">{t.instructions}</p>}
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                  {t.assignedBy && <span>From: <strong>{t.assignedBy.fullName}</strong></span>}
                  {t.dueDate && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> Due {formatDateOnly(t.dueDate)}
                    </span>
                  )}
                </div>
                {t.completionNote && (
                  <p className="rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-900">
                    <strong>Your note:</strong> {t.completionNote}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <InternalLink
                  href={withJournal(t.targetUrl, t.journal.id)}
                  className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2.5 py-1.5 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3 w-3" /> Open Work Area
                </InternalLink>
                {t.status === 'TODO' && (
                  <button
                    type="button"
                    onClick={() => void updateTask(t.id, 'IN_PROGRESS')}
                    className="inline-flex items-center gap-1 rounded bg-sky-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-800"
                  >
                    <Play className="h-3 w-3" /> Start Work
                  </button>
                )}
                {t.status !== 'DONE' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDoneTargetId(t.id);
                      setDoneNote(t.completionNote || '');
                    }}
                    className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Mark Done
                  </button>
                )}
              </div>
            </div>

            {doneTargetId === t.id && (
              <div className="space-y-2 rounded border border-emerald-200 bg-emerald-50/60 p-3">
                <label className="block text-[11px] font-semibold text-emerald-950">
                  Short note on what you finished (sent to Chief Editor):
                </label>
                <textarea
                  rows={2}
                  value={doneNote}
                  onChange={(e) => setDoneNote(e.target.value)}
                  placeholder="e.g. Updated the Ethics Policy and added the plagiarism rule."
                  className="w-full rounded border border-emerald-300 bg-white px-3 py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void updateTask(t.id, 'DONE', doneNote.trim())}
                    className="rounded bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Confirm Done
                  </button>
                  <button
                    type="button"
                    onClick={() => setDoneTargetId(null)}
                    className="rounded border border-border-hairline bg-white px-3 py-1.5 text-[11px] font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}

        {tasks.length === 0 && (
          <div className="rounded-lg border border-border-hairline bg-white p-6 text-center text-xs text-ink-muted">
            No tasks assigned to you yet.
          </div>
        )}
      </section>

      {/* Assigned Manuscripts */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-navy-900">My Assigned Papers ({manuscripts.length})</h2>
          <p className="text-xs text-ink-muted">
            Papers from your assigned journal ready for your editorial check.
          </p>
        </div>

        <div className="table-wrapper rounded-lg border border-border-hairline bg-white">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
                <th className="px-4 py-3 font-semibold">ID</th>
                <th className="px-4 py-3 font-semibold">Title</th>
                <th className="px-4 py-3 font-semibold">Journal</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {manuscripts.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-navy-900">{m.manuscriptNumber}</td>
                  <td className="px-4 py-3 font-semibold text-navy-900">{m.title}</td>
                  <td className="px-4 py-3">{m.journal.acronym}</td>
                  <td className="px-4 py-3">{MANUSCRIPT_STATUS_LABELS[m.status] || m.status}</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/manuscripts/${m.id}`} className="rounded border border-navy-900 px-2.5 py-1 font-semibold text-navy-900 hover:bg-slate-50">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
              {manuscripts.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-muted">No assigned papers yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
