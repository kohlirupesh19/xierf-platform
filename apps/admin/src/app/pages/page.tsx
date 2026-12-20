'use client';

import { useCallback, useEffect, useState } from 'react';
import { Layers, Save } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';
import { JournalPagesManager, type HeadingOption, type JournalPageRecord } from '@/components/JournalPagesManager';
import { apiRequest, ApiError } from '@/lib/api';

interface GlobalPageItem {
  id: string;
  slug: string;
  category: string;
  title: string;
  summary: string | null;
  contentHtml: string;
  isPublished: boolean;
}

export default function PagesManagementPage() {
  const { selectedJournal, selectedJournalId } = useJournal();
  const [journalPages, setJournalPages] = useState<JournalPageRecord[]>([]);
  const [headings, setHeadings] = useState<HeadingOption[]>([]);
  const [globalPages, setGlobalPages] = useState<GlobalPageItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [draft, setDraft] = useState({ title: '', summary: '', contentHtml: '', isPublished: true });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (selectedJournalId) {
        const [res, navRes] = await Promise.all([
          apiRequest<{ data: JournalPageRecord[] }>(`/admin/journals/${selectedJournalId}/pages`),
          apiRequest<{ data: Array<{ id: string; label: string; parentId: string | null }> }>(`/admin/journals/${selectedJournalId}/navigation`),
        ]);
        setJournalPages(res.data);
        setHeadings((navRes.data || []).filter((n) => !n.parentId).map((n) => ({ id: n.id, label: n.label })));
      } else {
        const res = await apiRequest<{ data: GlobalPageItem[] }>('/admin/pages');
        setGlobalPages(res.data);
        const current = res.data.find((p) => p.slug === selectedSlug) ?? res.data[0];
        if (current) {
          setSelectedSlug(current.slug);
          setDraft({
            title: current.title,
            summary: current.summary || '',
            contentHtml: current.contentHtml,
            isPublished: current.isPublished,
          });
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load pages');
    } finally {
      setLoading(false);
    }
  }, [selectedJournalId]);

  useEffect(() => {
    void load();
  }, [load]);

  function handleSelectGlobal(slug: string) {
    setSelectedSlug(slug);
    const p = globalPages.find((x) => x.slug === slug);
    if (p) {
      setDraft({
        title: p.title,
        summary: p.summary || '',
        contentHtml: p.contentHtml,
        isPublished: p.isPublished,
      });
    }
    setSuccess(null);
    setError(null);
  }

  async function handleSaveGlobal(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSlug) return;
    const target = globalPages.find((x) => x.slug === selectedSlug);
    if (!target?.id) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/pages/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: draft.title.trim(),
          summary: draft.summary.trim() || null,
          contentHtml: draft.contentHtml,
          isPublished: draft.isPublished,
        }),
      });
      setSuccess('Global template updated and synced.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save global template');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell
      title={selectedJournal ? `${selectedJournal.acronym} — Pages & Policies` : 'Pages & Policies'}
      breadcrumb={
        selectedJournal
          ? `Journals / ${selectedJournal.acronym} / Pages & Policies`
          : 'Global Templates / Pages & Policies'
      }
    >
      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}
      {success && (
        <div className="mb-4 rounded border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</div>
      )}

      <div className="mb-4 flex items-center gap-2 rounded border border-border-hairline bg-surface px-4 py-2.5 text-xs text-ink-muted">
        <Layers className="h-4 w-4 shrink-0 text-gold-600" />
        {selectedJournal ? (
          <span>
            Managing pages for <strong className="text-navy-950">{selectedJournal.acronym}</strong>. Use <strong>Add Custom Page</strong>, <strong>Delete / Restore Template</strong>, and ordering arrows to customize this journal independently.
          </span>
        ) : (
          <span>
            Viewing <strong>Publisher-Wide Global Templates</strong>. To add, remove, or reorder pages for a specific journal, select that journal from the <strong>Managing Journal</strong> dropdown in the left sidebar.
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading pages…</p>
      ) : selectedJournal && selectedJournalId ? (
        <JournalPagesManager
          journalId={selectedJournalId}
          journalSlug={selectedJournal.slug}
          journalAcronym={selectedJournal.acronym}
          journalIsPublic={Boolean(selectedJournal.isPublic && selectedJournal.status === 'ACTIVE')}
          pages={journalPages}
          headings={headings}
          onReload={load}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="rounded border border-border-hairline bg-white p-3 lg:col-span-4">
            <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Global Templates ({globalPages.length})
            </p>
            <div className="max-h-[65vh] divide-y divide-border-hairline overflow-y-auto">
              {globalPages.map((p) => (
                <button
                  key={p.slug}
                  type="button"
                  onClick={() => handleSelectGlobal(p.slug)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs transition-colors ${
                    selectedSlug === p.slug ? 'bg-surface font-semibold text-navy-950' : 'text-ink-muted hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate">{p.title}</div>
                    <div className="font-mono text-[10px] text-slate-400">{p.slug}</div>
                  </div>
                </button>
              ))}
            </div>
          </aside>

          <form onSubmit={handleSaveGlobal} className="space-y-4 rounded border border-border-hairline bg-white p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-2">
              <h2 className="text-sm font-bold text-navy-900">
                Editing: <span className="font-mono">{selectedSlug}</span>
              </h2>
              <span className="rounded bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase text-navy-900">
                Global Publisher Scope
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold">Page Title</label>
              <input
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold">Summary</label>
              <input
                value={draft.summary}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold">Content (HTML / Safe Markup)</label>
              <textarea
                rows={14}
                required
                value={draft.contentHtml}
                onChange={(e) => setDraft({ ...draft, contentHtml: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <label className="flex items-center gap-2 text-xs font-medium text-navy-900">
                <input
                  type="checkbox"
                  checked={draft.isPublished}
                  onChange={(e) => setDraft({ ...draft, isPublished: e.target.checked })}
                />
                Published
              </label>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving…' : 'Save Global Template'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
