'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock, MessageSquare, Send } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError, formatDateTime } from '@/lib/api';

interface MessageRow {
  id: string;
  visibility: 'INTERNAL_SUPER_ADMIN' | 'EDITOR_VISIBLE' | 'GENERAL_JOURNAL';
  fieldPath: string | null;
  body: string;
  authorRole: string;
  isResolved: boolean;
  createdAt: string;
  journal: { id: string; acronym: string; name: string };
  author: { fullName: string; email: string } | null;
  reviewRequest: { id: string; referenceCode: string; resourceTitle: string; status: string } | null;
}

interface JournalOpt {
  id: string;
  acronym: string;
  name: string;
}

export default function SupervisoryMessagesPage() {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [journals, setJournals] = useState<JournalOpt[]>([]);
  const [journalFilter, setJournalFilter] = useState('');
  const [visFilter, setVisFilter] = useState('ALL');
  const [unresolvedOnly, setUnresolvedOnly] = useState(false);

  const [newJournal, setNewJournal] = useState('');
  const [newVis, setNewVis] = useState<'GENERAL_JOURNAL' | 'INTERNAL_SUPER_ADMIN'>('GENERAL_JOURNAL');
  const [newBody, setNewBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (journalFilter) qs.set('journalId', journalFilter);
      if (visFilter !== 'ALL') qs.set('visibility', visFilter);
      if (unresolvedOnly) qs.set('unresolvedOnly', 'true');
      const [mRes, jRes] = await Promise.all([
        apiRequest<{ data: MessageRow[] }>(`/supervisory/messages?${qs.toString()}`),
        apiRequest<{ data: JournalOpt[] }>('/admin/journals'),
      ]);
      setMessages(mRes.data);
      setJournals(jRes.data);
      if (!newJournal && jRes.data[0]) setNewJournal(jRes.data[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load supervisory messages.');
    }
  }, [journalFilter, visFilter, unresolvedOnly, newJournal]);

  useEffect(() => {
    void load();
  }, [load]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newJournal || !newBody.trim()) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/supervisory/messages', {
        method: 'POST',
        body: JSON.stringify({
          journalId: newJournal,
          visibility: newVis,
          body: newBody.trim(),
        }),
      });
      setNewBody('');
      setNotice(newVis === 'INTERNAL_SUPER_ADMIN' ? 'Private internal note saved.' : 'Message sent to journal Chief Editor.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send message.');
    }
  };

  const toggleResolve = async (m: MessageRow) => {
    try {
      await apiRequest(`/supervisory/comments/${m.id}/resolve`, {
        method: 'PATCH',
        body: JSON.stringify({ resolved: !m.isResolved }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update discussion state.');
    }
  };

  return (
    <DashboardShell title="Supervisory Communication" breadcrumb="Messages & Discussions">
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <form onSubmit={sendMessage} className="mb-5 rounded-lg border border-border-hairline bg-white p-4 space-y-3">
        <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-900">
          <MessageSquare className="h-3.5 w-3.5 text-gold-600" /> New Journal Message or Private Supervisory Note
        </h2>
        <div className="flex flex-wrap gap-2">
          <select value={newJournal} onChange={(e) => setNewJournal(e.target.value)} className="rounded border border-slate-300 px-2.5 py-1.5 text-xs">
            {journals.map((j) => (
              <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
            ))}
          </select>
          <select value={newVis} onChange={(e) => setNewVis(e.target.value as typeof newVis)} className="rounded border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="GENERAL_JOURNAL">Visible to Chief Editor</option>
            <option value="INTERNAL_SUPER_ADMIN">Internal Super Admin Note (Private)</option>
          </select>
        </div>
        <div className="flex gap-2">
          <textarea
            required
            rows={2}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Write message or governance note…"
            className="flex-1 rounded border border-slate-300 px-3 py-2 text-xs"
          />
          <button type="submit" className="self-end inline-flex items-center gap-1 rounded-md bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800">
            <Send className="h-3.5 w-3.5" /> Send
          </button>
        </div>
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-border-hairline bg-white p-3 text-xs">
        <select value={journalFilter} onChange={(e) => setJournalFilter(e.target.value)} className="rounded border border-slate-200 px-2.5 py-1.5">
          <option value="">All Journals</option>
          {journals.map((j) => (
            <option key={j.id} value={j.id}>{j.acronym}</option>
          ))}
        </select>
        <select value={visFilter} onChange={(e) => setVisFilter(e.target.value)} className="rounded border border-slate-200 px-2.5 py-1.5">
          <option value="ALL">All Types</option>
          <option value="EDITOR_VISIBLE">Review Comments</option>
          <option value="GENERAL_JOURNAL">General Journal Messages</option>
          <option value="INTERNAL_SUPER_ADMIN">Internal Private Notes</option>
        </select>
        <label className="flex items-center gap-1.5 px-2">
          <input type="checkbox" checked={unresolvedOnly} onChange={(e) => setUnresolvedOnly(e.target.checked)} />
          Unresolved only
        </label>
      </div>

      <div className="space-y-2.5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-lg border p-4 text-xs ${
              m.visibility === 'INTERNAL_SUPER_ADMIN'
                ? 'border-purple-200 bg-purple-50/70'
                : m.isResolved
                  ? 'border-slate-200 bg-slate-50 opacity-75'
                  : 'border-border-hairline bg-white'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold text-navy-900">{m.journal.acronym}</span>
                <span className="font-semibold text-navy-900">{m.author?.fullName || m.authorRole}</span>
                {m.visibility === 'INTERNAL_SUPER_ADMIN' && (
                  <span className="inline-flex items-center gap-1 rounded bg-purple-200 px-1.5 py-0.5 text-[9px] font-bold text-purple-900">
                    <Lock className="h-2.5 w-2.5" /> INTERNAL ONLY
                  </span>
                )}
                {m.reviewRequest && (
                  <Link href={`/platform-admin/reviews/${m.reviewRequest.id}`} className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-900 hover:underline">
                    {m.reviewRequest.referenceCode}
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-2 text-[10px] text-ink-muted">
                <span>{formatDateTime(m.createdAt)}</span>
                <button type="button" onClick={() => void toggleResolve(m)} className="font-semibold text-navy-900 hover:underline">
                  {m.isResolved ? 'Reopen' : 'Mark Resolved'}
                </button>
              </div>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap text-slate-800">{m.body}</p>
          </div>
        ))}
        {messages.length === 0 && (
          <div className="rounded-lg border border-border-hairline bg-white p-10 text-center text-xs text-ink-muted">
            No supervisory discussions yet.
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
