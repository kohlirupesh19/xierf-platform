'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Plus, Trash2, Users } from 'lucide-react';
import { apiRequest, ApiError, formatDateOnly, isAbortError } from '@/lib/api';

interface TaskRow {
  id: string;
  taskType: string;
  title: string;
  instructions: string | null;
  targetUrl: string | null;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  dueDate: string | null;
  completionNote: string | null;
  completedAt: string | null;
  createdAt: string;
  assignedTo: { id: string; fullName: string; email: string };
  assignedBy: { id: string; fullName: string } | null;
}

interface MemberWorkload {
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  todo: number;
  inProgress: number;
  done: number;
}

const BOARD_TEMPLATES = [
  { label: 'Update a Page', taskType: 'CONTENT_PAGE', title: 'Update journal page content', targetUrl: '/editorial?tab=pages' },
  { label: 'Edit Policy', taskType: 'JOURNAL_POLICY', title: 'Review and update journal policy', targetUrl: '/editorial?tab=pages' },
  { label: 'Fix Menu', taskType: 'JOURNAL_MENU', title: 'Organize journal navigation menu', targetUrl: '/editorial?tab=navigation' },
  { label: 'Journal Info', taskType: 'JOURNAL_INFO', title: 'Update aims, scope & journal info', targetUrl: '/editorial?tab=profile' },
  { label: 'Volume / Issue', taskType: 'VOLUME_ISSUE', title: 'Prepare volume and issue details', targetUrl: '/volumes' },
  { label: 'Check Article', taskType: 'ARTICLE_CHECK', title: 'Check article metadata and PDF', targetUrl: '/articles' },
  { label: 'Fix Change Request', taskType: 'CHANGE_REQUEST', title: 'Complete Super Admin change request', targetUrl: '/editorial?tab=feedback' },
] as const;

const REVIEWER_TEMPLATES = [
  { label: 'Review Paper', taskType: 'REVIEWER_TASK', title: 'Complete peer review for assigned paper', targetUrl: '/reviewer' },
  { label: 'Check Revision', taskType: 'REVIEWER_TASK', title: 'Check revised manuscript responses', targetUrl: '/reviewer' },
  { label: 'Verify References', taskType: 'REVIEWER_TASK', title: 'Check citations and reference accuracy', targetUrl: '/reviewer' },
  { label: 'Quality Check', taskType: 'REVIEWER_TASK', title: 'Perform methodology and quality review', targetUrl: '/reviewer' },
] as const;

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

export function EditorialTasksPanel({
  journalId,
  scope = 'board',
  preselectedUserId,
  onTasksChanged,
}: {
  journalId: string;
  scope?: 'board' | 'reviewer';
  preselectedUserId?: string;
  onTasksChanged?: (workload: MemberWorkload[]) => void;
}) {
  const isReviewerScope = scope === 'reviewer';
  const templates = isReviewerScope ? REVIEWER_TEMPLATES : BOARD_TEMPLATES;

  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [workload, setWorkload] = useState<MemberWorkload[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'TODO' | 'IN_PROGRESS' | 'DONE'>('ALL');

  const [assignedToId, setAssignedToId] = useState(preselectedUserId || '');
  const [taskType, setTaskType] = useState(isReviewerScope ? 'REVIEWER_TASK' : 'CONTENT_PAGE');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [targetUrl, setTargetUrl] = useState(isReviewerScope ? '/reviewer' : '/editorial?tab=pages');
  const [priority, setPriority] = useState<'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'>('NORMAL');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const onTasksChangedRef = useRef(onTasksChanged);
  onTasksChangedRef.current = onTasksChanged;

  useEffect(() => {
    if (preselectedUserId) setAssignedToId(preselectedUserId);
  }, [preselectedUserId]);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!journalId) return;
    try {
      const qs = new URLSearchParams({ scope });
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await apiRequest<{ data: TaskRow[]; workload: MemberWorkload[] }>(
        `/editorial/journals/${journalId}/tasks?${qs.toString()}`,
        { signal },
      );
      setTasks(res.data);
      setWorkload(res.workload);
      onTasksChangedRef.current?.(res.workload);
      if (res.workload.length > 0) {
        setAssignedToId((cur) => {
          if (cur && res.workload.some((m) => m.userId === cur)) return cur;
          const preferred =
            res.workload.find((m) =>
              isReviewerScope ? m.roleName === 'REVIEWER' : m.roleName === 'EDITORIAL_BOARD',
            ) ?? res.workload[0];
          return preferred.userId;
        });
      }
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Unable to load tasks.');
    }
  }, [journalId, scope, statusFilter, isReviewerScope]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function applyTemplate(tpl: { taskType: string; title: string; targetUrl: string }) {
    setTaskType(tpl.taskType);
    setTitle(tpl.title);
    setTargetUrl(tpl.targetUrl);
  }

  async function assignTask(e: React.FormEvent) {
    e.preventDefault();
    if (!assignedToId || !title.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/journals/${journalId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          assignedToId,
          taskType,
          title: title.trim(),
          instructions: instructions.trim() || null,
          targetUrl: targetUrl.trim() || null,
          priority,
          dueDate: dueDate || null,
        }),
      });
      setNotice(`Task assigned: "${title.trim()}"`);
      setTitle('');
      setInstructions('');
      setDueDate('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to assign task.');
    } finally {
      setSaving(false);
    }
  }

  async function markStatus(taskId: string, status: 'TODO' | 'IN_PROGRESS' | 'DONE') {
    setError(null);
    try {
      await apiRequest(`/editorial/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update task.');
    }
  }

  async function removeTask(taskId: string) {
    setError(null);
    try {
      await apiRequest(`/editorial/tasks/${taskId}`, { method: 'DELETE' });
      setNotice('Task removed.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete task.');
    }
  }

  return (
    <div className="space-y-5">
      {error && <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">{notice}</div>}

      {/* Workload Strip */}
      {workload.length > 0 && (
        <div className="rounded-lg border border-border-hairline bg-white p-4">
          <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-navy-900">
            <Users className="h-3.5 w-3.5 text-gold-600" />
            {isReviewerScope ? 'Reviewer Task Workload' : 'Board Member Task Workload'}
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {workload.map((m) => (
              <div key={m.userId} className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="font-semibold text-navy-900 truncate">{m.fullName}</div>
                <div className="text-[10px] text-ink-muted">{m.roleName.replace(/_/g, ' ')}</div>
                <div className="mt-1 flex gap-2 text-[10px] font-bold">
                  <span className="text-amber-700">{m.todo} to do</span>
                  <span className="text-sky-700">{m.inProgress} active</span>
                  <span className="text-emerald-700">{m.done} done</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assign New Task Form */}
      <form onSubmit={assignTask} className="rounded-lg border border-border-hairline bg-white p-4 sm:p-5 space-y-3">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
          <Plus className="h-4 w-4 text-gold-600" />
          {isReviewerScope ? 'Assign Task to a Reviewer' : 'Assign Task to a Board Member'}
        </h3>

        <div>
          <p className="mb-1.5 text-[11px] font-medium text-ink-muted">Quick pick:</p>
          <div className="flex flex-wrap gap-1.5">
            {templates.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  title === tpl.title
                    ? 'border-navy-900 bg-navy-900 text-white'
                    : 'border-slate-300 bg-white text-navy-900 hover:bg-slate-50'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold">Assign To *</label>
            <select
              required
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
            >
              {workload.length === 0 && (
                <option value="">{isReviewerScope ? 'No reviewers in this journal yet' : 'No board members yet'}</option>
              )}
              {workload.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.fullName} ({m.todo + m.inProgress} open)
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold">Task Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isReviewerScope
                  ? 'e.g. Review MS-2026-004 methodology section'
                  : 'e.g. Update Ethics Policy with plagiarism rule'
              }
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
            >
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold">Instructions (optional)</label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder={
                isReviewerScope
                  ? 'Tell the reviewer clearly what to review or check…'
                  : 'Tell the board member clearly what to do…'
              }
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Due Date (optional)</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || workload.length === 0}
          className="rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
        >
          {saving ? 'Assigning…' : isReviewerScope ? 'Assign Reviewer Task' : 'Assign Task'}
        </button>
      </form>

      {/* Task List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'TODO', 'IN_PROGRESS', 'DONE'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                statusFilter === s
                  ? 'bg-navy-900 text-white'
                  : 'border border-border-hairline bg-white text-navy-900'
              }`}
            >
              {s === 'ALL' ? 'All' : STATUS_LABEL[s]}
            </button>
          ))}
        </div>

        {tasks.map((t) => (
          <div key={t.id} className="rounded-lg border border-border-hairline bg-white p-4 text-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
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
                <h4 className="text-sm font-bold text-navy-900">{t.title}</h4>
                {t.instructions && <p className="whitespace-pre-wrap text-slate-700">{t.instructions}</p>}
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                  <span>Assigned to: <strong className="text-navy-900">{t.assignedTo.fullName}</strong></span>
                  {t.dueDate && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> Due {formatDateOnly(t.dueDate)}
                    </span>
                  )}
                </div>
                {t.completionNote && (
                  <p className="mt-1 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-900">
                    <strong>{isReviewerScope ? 'Reviewer note:' : 'Board member note:'}</strong> {t.completionNote}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {t.status !== 'DONE' && (
                  <button
                    type="button"
                    onClick={() => void markStatus(t.id, 'DONE')}
                    className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Mark Done
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void removeTask(t.id)}
                  aria-label="Delete task"
                  className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}

        {tasks.length === 0 && (
          <div className="rounded-lg border border-border-hairline bg-white p-8 text-center text-xs text-ink-muted">
            {isReviewerScope
              ? 'No reviewer tasks assigned yet. Use a quick pick above to assign a task to a reviewer.'
              : 'No board member tasks assigned yet. Use a quick pick above to assign work.'}
          </div>
        )}
      </div>
    </div>
  );
}
