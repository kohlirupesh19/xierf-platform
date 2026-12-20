'use client';

import { useCallback, useEffect, useState } from 'react';
import { Layers, Save } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';
import { apiRequest, ApiError } from '@/lib/api';

interface JournalPageItem {
  id?: string;
  baseSlug: string;
  slug?: string;
  category: string;
  title: string;
  summary: string | null;
  contentHtml: string;
  isPublished: boolean;
  isOverride?: boolean;
}

export default function PagesManagementPage() {
  const { selectedJournal, selectedJournalId } = useJournal();
  const [pages, setPages] = useState<JournalPageItem[]>([]);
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
        const res = await apiRequest<{ data: JournalPageItem[] }>(`/admin/journals/${selectedJournalId}/pages`);
        setPages(res.data);
        const current = res.data.find((p) => p.baseSlug === selectedSlug) ?? res.data[0];
        if (current) {
          setSelectedSlug(current.baseSlug);
          setDraft({
            title: current.title,
            summary: current.summary || '',
            contentHtml: current.contentHtml,
            isPublished: current.isPublished,
          });
        }
      } else {
        const res = await apiRequest<{ data: Array<{ id: string; slug: string; category: string; title: string; summary: string | null; contentHtml: string; isPublished: boolean }> }>('/admin/pages');
        const mapped = res.data.map((p) => ({
          id: p.id,
          baseSlug: p.slug,
          slug: p.slug,
          category: p.category,
          title: p.title,
          summary: p.summary,
          contentHtml: p.contentHtml,
          isPublished: p.isPublished,
          isOverride: false,
        }));
        setPages(mapped);
        const current = mapped.find((p) => p.baseSlug === selectedSlug) ?? mapped[0];
        if (current) {
          setSelectedSlug(current.baseSlug);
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

  function handleSelect(baseSlug: string) {
    setSelectedSlug(baseSlug);
    setSuccess(null);
    const p = pages.find((x) => x.baseSlug === baseSlug);
    if (p) {
      setDraft({
        title: p.title,
        summary: p.summary || '',
        contentHtml: p.contentHtml,
        isPublished: p.isPublished,
      });
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSlug) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      if (selectedJournalId) {
        await apiRequest(`/admin/journals/${selectedJournalId}/pages/${selectedSlug}`, {
          method: 'PUT',
          body: JSON.stringify(draft),
        });
        setSuccess(`Saved independent page override for ${selectedJournal?.acronym}: "${selectedSlug}". Other journals are unaffected.`);
      } else {
        const target = pages.find((p) => p.baseSlug === selectedSlug);
        if (!target?.id) throw new Error('Global page ID not found');
        await apiRequest(`/admin/pages/${target.id}`, {
          method: 'PATCH',
          body: JSON.stringify(draft),
        });
        setSuccess(`Saved global publisher template "${selectedSlug}".`);
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save page');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell
      title="Pages & Policies"
      breadcrumb={
        selectedJournal
          ? `Managing: ${selectedJournal.acronym} — ${selectedJournal.name}`
          : 'Publisher-Wide Global Templates'
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      <div className="mb-4 flex items-center gap-2 rounded border border-border-hairline bg-surface px-4 py-2.5 text-xs text-ink-muted">
        <Layers className="h-4 w-4 shrink-0 text-gold-600" />
        {selectedJournal ? (
          <span>
            Editing pages for <strong className="text-navy-950">{selectedJournal.acronym}</strong>. Saving creates/updates a journal-specific override without modifying other journals or global templates.
          </span>
        ) : (
          <span>
            Viewing <strong>Publisher-Wide Global Templates</strong>. To edit a single journal&rsquo;s pages independently, pick that journal from the <strong>Managing Journal</strong> dropdown in the left sidebar.
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading pages…</p>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="rounded border border-border-hairline bg-white p-3 lg:col-span-4">
            <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              {selectedJournal ? `${selectedJournal.acronym} Pages` : 'Global Templates'} ({pages.length})
            </p>
            <div className="max-h-[65vh] divide-y divide-border-hairline overflow-y-auto">
              {pages.map((p) => (
                <button
                  key={p.baseSlug}
                  type="button"
                  onClick={() => handleSelect(p.baseSlug)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs transition-colors ${
                    selectedSlug === p.baseSlug ? 'bg-surface font-semibold text-navy-950' : 'text-ink-muted hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate">{p.title}</div>
                    <div className="font-mono text-[10px] text-slate-400">{p.baseSlug}</div>
                  </div>
                  {selectedJournal && p.isOverride && (
                    <span className="shrink-0 rounded bg-gold-100 px-1.5 py-0.5 text-[10px] font-semibold text-navy-900">
                      Custom
                    </span>
                  )}
                </button>
              ))}
            </div>
          </aside>

          <form onSubmit={handleSave} className="space-y-4 rounded border border-border-hairline bg-white p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-2">
              <h2 className="text-sm font-bold text-navy-900">
                Editing: <span className="font-mono">{selectedSlug}</span>
              </h2>
              <span className="rounded bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase text-navy-900">
                {selectedJournal ? `${selectedJournal.acronym} Scope` : 'Global Publisher Scope'}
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
                {saving
                  ? 'Saving…'
                  : selectedJournal
                    ? `Save ${selectedJournal.acronym} Override`
                    : 'Save Global Template'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
