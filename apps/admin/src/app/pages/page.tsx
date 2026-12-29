'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Eye, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { HtmlPreview } from '@/components/HtmlPreview';
import { apiRequest, ApiError, WEBSITE_URL } from '@/lib/api';

interface MainSitePolicy {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string | null;
  contentHtml: string;
  isPublished: boolean;
  displayOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  updatedAt: string;
}

function slugifyTitle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const CATEGORY_SUGGESTIONS = [
  'Institutional Policy',
  'Privacy',
  'Terms & Conditions',
  'Accessibility',
  'Transparency',
  'Data Protection',
  'Website Usage',
];

export default function MainSitePoliciesPage() {
  const [policies, setPolicies] = useState<MainSitePolicy[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MainSitePolicy | null>(null);

  const [draft, setDraft] = useState({
    title: '',
    slug: '',
    summary: '',
    category: 'Institutional Policy',
    contentHtml: '',
    isPublished: false,
    displayOrder: 50,
    seoTitle: '',
    seoDescription: '',
    canonicalUrl: '',
  });

  const [newPolicy, setNewPolicy] = useState({
    title: '',
    slug: '',
    summary: '',
    category: 'Institutional Policy',
    contentHtml: '<p></p>',
    isPublished: false,
  });

  function loadIntoDraft(p: MainSitePolicy) {
    setSelectedId(p.id);
    setDraft({
      title: p.title,
      slug: p.slug,
      summary: p.summary || '',
      category: p.category || 'Institutional Policy',
      contentHtml: p.contentHtml,
      isPublished: p.isPublished,
      displayOrder: p.displayOrder ?? 50,
      seoTitle: p.seoTitle || '',
      seoDescription: p.seoDescription || '',
      canonicalUrl: p.canonicalUrl || '',
    });
    setDirty(false);
    setPreviewMode(false);
  }

  const load = useCallback(async (preferredId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: MainSitePolicy[] }>('/admin/main-website/policies');
      const rows = res.data || [];
      setPolicies(rows);
      const target =
        rows.find((r) => r.id === (preferredId || selectedId)) || rows[0] || null;
      if (target) {
        loadIntoDraft(target);
      } else {
        setSelectedId('');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load main website policies.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return policies.filter((p) => {
      if (statusFilter === 'published' && !p.isPublished) return false;
      if (statusFilter === 'draft' && p.isPublished) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [policies, search, statusFilter]);

  const selectedPolicy = policies.find((p) => p.id === selectedId) || null;

  function handleSelect(p: MainSitePolicy) {
    if (dirty && !window.confirm('You have unsaved changes. Switch policies and discard them?')) return;
    setError(null);
    setSuccess(null);
    loadIntoDraft(p);
  }

  async function handleSave(publishOverride?: boolean) {
    if (!selectedPolicy) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const nextPublished = publishOverride !== undefined ? publishOverride : draft.isPublished;
      const updated = await apiRequest<MainSitePolicy>(
        `/admin/main-website/policies/${selectedPolicy.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: draft.title.trim(),
            slug: draft.slug.trim(),
            summary: draft.summary.trim() || null,
            category: draft.category.trim() || 'Institutional Policy',
            contentHtml: draft.contentHtml,
            isPublished: nextPublished,
            displayOrder: Number(draft.displayOrder) || 50,
            seoTitle: draft.seoTitle.trim() || null,
            seoDescription: draft.seoDescription.trim() || null,
            canonicalUrl: draft.canonicalUrl.trim() || null,
          }),
        },
      );
      setDirty(false);
      setSuccess(
        nextPublished
          ? `"${updated.title}" saved and published on xierf.org.`
          : `"${updated.title}" saved as Draft.`,
      );
      await load(updated.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save policy.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await apiRequest<MainSitePolicy>('/admin/main-website/policies', {
        method: 'POST',
        body: JSON.stringify({
          title: newPolicy.title.trim(),
          slug: (newPolicy.slug || slugifyTitle(newPolicy.title)).trim(),
          summary: newPolicy.summary.trim() || null,
          category: newPolicy.category.trim() || 'Institutional Policy',
          contentHtml: newPolicy.contentHtml,
          isPublished: newPolicy.isPublished,
          displayOrder: policies.length * 10 + 10,
        }),
      });
      setShowAddModal(false);
      setNewPolicy({
        title: '',
        slug: '',
        summary: '',
        category: 'Institutional Policy',
        contentHtml: '<p></p>',
        isPublished: false,
      });
      setSuccess(`Main website policy "${created.title}" created.`);
      await load(created.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create policy.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/main-website/policies/${target.id}`, { method: 'DELETE' });
      setSuccess(`Main website policy "${target.title}" deleted.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete policy.');
    }
  }

  return (
    <DashboardShell
      title="Main Website Policies"
      breadcrumb="Main Website / Policies"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={WEBSITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded border border-border-hairline bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-surface"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Preview Main Website
          </a>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Main Site Policy
          </button>
        </div>
      }
    >
      <datalist id="main-site-policy-categories">
        {CATEGORY_SUGGESTIONS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <div className="mb-4 rounded border border-border-hairline bg-surface px-4 py-2.5 text-xs text-ink-muted">
        Organization-wide policies for <strong className="text-navy-950">xierf.org</strong> only (e.g. Privacy Policy, Terms &amp; Conditions, Accessibility). Individual journal policies are managed inside each journal under <strong>Journals &amp; Builder</strong>.
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}
      {success && (
        <div role="status" aria-live="polite" className="mb-4 rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {success}
        </div>
      )}

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded border border-border-hairline bg-white p-3">
        <div className="relative">
          <label htmlFor="main-policy-search" className="sr-only">Search main site policies</label>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input
            id="main-policy-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search policies…"
            className="rounded border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
          />
        </div>
        <select
          aria-label="Filter policies by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'published' | 'draft')}
          className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-navy-900"
        >
          <option value="all">All Policies ({policies.length})</option>
          <option value="published">Published</option>
          <option value="draft">Drafts</option>
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading main website policies…</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Policy List */}
          <aside className="rounded border border-border-hairline bg-white p-2 lg:col-span-4">
            {filtered.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-xs text-ink-muted">No main website policies yet.</p>
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="mt-3 inline-flex items-center gap-1 rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Create First Policy
                </button>
              </div>
            ) : (
              <ul role="list" className="divide-y divide-border-hairline">
                {filtered.map((p) => {
                  const active = p.id === selectedId;
                  return (
                    <li
                      key={p.id}
                      className={`flex items-start justify-between gap-2 px-3 py-2.5 ${
                        active ? 'border-l-2 border-navy-900 bg-surface' : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => handleSelect(p)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className={`truncate text-xs ${active ? 'font-bold text-navy-950' : 'font-medium text-navy-900'}`}>
                          {p.title}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">
                          /policies/{p.slug}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${p.isPublished ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>
                            {p.isPublished ? 'Live' : 'Draft'}
                          </span>
                          <span className="rounded border border-border-hairline bg-white px-1.5 py-0.5 text-[10px] text-ink-muted">
                            {p.category}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        aria-label={`Delete ${p.title}`}
                        className="inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Policy Editor */}
          {selectedPolicy ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSave();
              }}
              className="space-y-4 rounded border border-border-hairline bg-white p-5 lg:col-span-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
                <div>
                  <h2 className="text-sm font-bold text-navy-950">{selectedPolicy.title}</h2>
                  <p className="font-mono text-[11px] text-ink-muted">/policies/{draft.slug}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewMode((v) => !v)}
                    className="inline-flex items-center gap-1 rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold hover:bg-surface"
                  >
                    <Eye className="h-3.5 w-3.5" /> {previewMode ? 'Edit HTML' : 'Preview'}
                  </button>
                  <a
                    href={`${WEBSITE_URL}/policies/${selectedPolicy.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold hover:bg-surface"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Live
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold">Policy Title *</label>
                  <input
                    required
                    value={draft.title}
                    onChange={(e) => {
                      setDraft({ ...draft, title: e.target.value });
                      setDirty(true);
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">URL Slug *</label>
                  <input
                    required
                    value={draft.slug}
                    onChange={(e) => {
                      setDraft({ ...draft, slug: slugifyTitle(e.target.value) });
                      setDirty(true);
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Category</label>
                  <input
                    list="main-site-policy-categories"
                    value={draft.category}
                    onChange={(e) => {
                      setDraft({ ...draft, category: e.target.value });
                      setDirty(true);
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Display Order</label>
                  <input
                    type="number"
                    value={draft.displayOrder}
                    onChange={(e) => {
                      setDraft({ ...draft, displayOrder: Number(e.target.value) });
                      setDirty(true);
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold">Short Summary</label>
                  <input
                    value={draft.summary}
                    onChange={(e) => {
                      setDraft({ ...draft, summary: e.target.value });
                      setDirty(true);
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold">Policy Content (HTML / Safe Markup) *</label>
                {previewMode ? (
                  <HtmlPreview
                    html={draft.contentHtml}
                    className="academic-prose mt-1 max-h-[340px] overflow-y-auto rounded border border-slate-300 bg-slate-50 p-4 text-sm"
                  />
                ) : (
                  <textarea
                    rows={12}
                    required
                    value={draft.contentHtml}
                    onChange={(e) => {
                      setDraft({ ...draft, contentHtml: e.target.value });
                      setDirty(true);
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                )}
              </div>

              <details className="rounded border border-border-hairline p-3">
                <summary className="cursor-pointer text-xs font-bold text-navy-900">SEO Settings (Optional)</summary>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold">SEO Title</label>
                    <input
                      value={draft.seoTitle}
                      onChange={(e) => {
                        setDraft({ ...draft, seoTitle: e.target.value });
                        setDirty(true);
                      }}
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold">Canonical URL</label>
                    <input
                      value={draft.canonicalUrl}
                      onChange={(e) => {
                        setDraft({ ...draft, canonicalUrl: e.target.value });
                        setDirty(true);
                      }}
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold">SEO Meta Description</label>
                    <textarea
                      rows={2}
                      value={draft.seoDescription}
                      onChange={(e) => {
                        setDraft({ ...draft, seoDescription: e.target.value });
                        setDirty(true);
                      }}
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </details>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-hairline pt-3">
                <span className="text-[11px] text-ink-muted">
                  {dirty ? 'Unsaved changes' : draft.isPublished ? 'Published on xierf.org' : 'Draft (hidden)'}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave(false)}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-surface disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave(true)}
                    className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" /> {draft.isPublished ? 'Update Live Policy' : 'Publish Policy'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="rounded border border-border-hairline bg-white p-10 text-center text-sm text-ink-muted lg:col-span-8">
              Select a main website policy or create a new one.
            </div>
          )}
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-xl space-y-4 rounded-lg border border-border-hairline bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <h3 className="text-base font-bold text-navy-950">Add Main Site Policy (xierf.org)</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="rounded p-1 hover:bg-surface">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Policy Title *</label>
                <input
                  required
                  value={newPolicy.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setNewPolicy((prev) => ({
                      ...prev,
                      title,
                      slug: prev.slug || slugifyTitle(title),
                    }));
                  }}
                  placeholder="e.g. Accessibility Policy"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">URL Slug *</label>
                <input
                  required
                  value={newPolicy.slug}
                  onChange={(e) => setNewPolicy((prev) => ({ ...prev, slug: slugifyTitle(e.target.value) }))}
                  placeholder="accessibility-policy"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Category</label>
                <input
                  list="main-site-policy-categories"
                  value={newPolicy.category}
                  onChange={(e) => setNewPolicy((prev) => ({ ...prev, category: e.target.value }))}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Summary</label>
                <input
                  value={newPolicy.summary}
                  onChange={(e) => setNewPolicy((prev) => ({ ...prev, summary: e.target.value }))}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Content (HTML) *</label>
                <textarea
                  rows={6}
                  required
                  value={newPolicy.contentHtml}
                  onChange={(e) => setNewPolicy((prev) => ({ ...prev, contentHtml: e.target.value }))}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={newPolicy.isPublished}
                onChange={(e) => setNewPolicy((prev) => ({ ...prev, isPublished: e.target.checked }))}
              />
              Publish immediately on xierf.org
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                {saving ? 'Creating…' : 'Create Policy'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Main Website Policy"
        message={`Permanently delete "${deleteTarget?.title}" from xierf.org?`}
        confirmLabel="Delete Permanently"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirmed()}
      />
    </DashboardShell>
  );
}
