'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { HtmlPreview } from '@/components/HtmlPreview';
import { apiRequest, ApiError, WEBSITE_URL } from '@/lib/api';

export interface JournalPageRecord {
  id?: string;
  baseSlug: string;
  category: string;
  title: string;
  summary: string | null;
  contentHtml: string;
  isPublished: boolean;
  isVisibleInNav: boolean;
  showInFooter: boolean;
  showInSitemap: boolean;
  navigationGroup: string;
  displayOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  isOverride: boolean;
  isCustom: boolean;
  headingId?: string | null;
  sourceType: 'override' | 'custom' | 'template';
  updatedAt?: string;
}

export interface HeadingOption {
  id: string;
  label: string;
}

type FilterMode = 'all' | 'published' | 'draft' | 'custom' | 'override';

function slugifyTitle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

interface PageDraft {
  title: string;
  summary: string;
  contentHtml: string;
  category: string;
  isPublished: boolean;
  showInSitemap: boolean;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
}

function toDraft(page: JournalPageRecord | null): PageDraft {
  return {
    title: page?.title ?? '',
    summary: page?.summary ?? '',
    contentHtml: page?.contentHtml ?? '',
    category: page?.category ?? 'General',
    isPublished: page?.isPublished ?? true,
    showInSitemap: page?.showInSitemap ?? true,
    seoTitle: page?.seoTitle ?? '',
    seoDescription: page?.seoDescription ?? '',
    canonicalUrl: page?.canonicalUrl ?? '',
  };
}

function getStatusBadge(
  p: JournalPageRecord,
  journalIsPublic: boolean,
): { label: string; className: string; title: string } {
  if (!p.isPublished) {
    return {
      label: 'Draft',
      className: 'bg-slate-200 text-slate-800',
      title: 'Unpublished draft — hidden from public visitors',
    };
  }
  if (!journalIsPublic) {
    return {
      label: 'Journal Draft',
      className: 'bg-amber-100 text-amber-900',
      title: 'Page is published, but this journal is still in DRAFT status',
    };
  }
  return {
    label: 'Live',
    className: 'bg-emerald-100 text-emerald-900',
    title: 'Published and accessible on the journal website',
  };
}

export function JournalPagesManager({
  journalId,
  journalSlug,
  journalAcronym,
  journalIsPublic = true,
  pages,
  headings = [],
  navMenuMap,
  onOpenNavigationTab,
  onReload,
}: {
  journalId: string;
  journalSlug: string;
  journalAcronym: string;
  journalIsPublic?: boolean;
  pages: JournalPageRecord[];
  headings?: HeadingOption[];
  navMenuMap?: Record<string, string>;
  onOpenNavigationTab?: () => void;
  onReload: () => Promise<void>;
}) {
  const headingMap = useMemo(() => new Map(headings.map((h) => [h.id, h.label])), [headings]);

  const [selectedSlug, setSelectedSlug] = useState<string>(pages[0]?.baseSlug || '');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    mode: 'delete-custom' | 'restore-template' | 'remove-from-journal';
    page: JournalPageRecord;
  } | null>(null);

  const selectedPage = useMemo(
    () => pages.find((p) => p.baseSlug === selectedSlug) || pages[0] || null,
    [pages, selectedSlug],
  );

  const categorySuggestions = useMemo(() => {
    const defaults = [
      'About',
      'Policy',
      'Ethics',
      'Author Guidelines',
      'Editorial',
      'Special Issues',
      'Research',
      'Announcements',
      'General',
    ];
    const existing = pages.map((p) => p.category?.trim()).filter((c): c is string => Boolean(c));
    return Array.from(new Set([...defaults, ...existing]));
  }, [pages]);

  const [draft, setDraft] = useState<PageDraft>(() => toDraft(selectedPage));

  // Pages can arrive after this form is on screen. Without this the form would stay blank while a page
  // counts as selected, and saving would erase that page. Unsaved edits are never replaced.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!dirtyRef.current) setDraft(toDraft(selectedPage));
  }, [selectedPage]);

  const [newPage, setNewPage] = useState({
    title: '',
    slug: '',
    summary: '',
    contentHtml: '<p></p>',
    category: 'General',
    isPublished: true,
    showInSitemap: true,
  });

  function loadPageIntoDraft(p: JournalPageRecord) {
    setSelectedSlug(p.baseSlug);
    setDraft(toDraft(p));
    setDirty(false);
    setPreviewMode(false);
    setError(null);
    setSuccess(null);
  }

  function handleSelectPage(p: JournalPageRecord) {
    if (dirty && !window.confirm('You have unsaved changes. Switch pages and discard them?')) {
      return;
    }
    loadPageIntoDraft(p);
  }

  function updateDraft<K extends keyof PageDraft>(key: K, value: PageDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }

  function getMenuLocationLabel(p: JournalPageRecord): string | null {
    if (navMenuMap?.[p.baseSlug]) return navMenuMap[p.baseSlug];
    if (p.headingId && headingMap.has(p.headingId)) return headingMap.get(p.headingId)!;
    return null;
  }

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pages.filter((p) => {
      if (filter === 'published' && !p.isPublished) return false;
      if (filter === 'draft' && p.isPublished) return false;
      if (filter === 'override' && !p.isOverride) return false;
      if (filter === 'custom' && !p.isCustom) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.baseSlug.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [pages, search, filter]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPage) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/journals/${journalId}/pages/${selectedPage.baseSlug}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: draft.title.trim(),
          summary: draft.summary.trim() || null,
          contentHtml: draft.contentHtml,
          category: draft.category.trim() || 'General',
          isPublished: draft.isPublished,
          showInSitemap: draft.showInSitemap,
          seoTitle: draft.seoTitle.trim() || null,
          seoDescription: draft.seoDescription.trim() || null,
          canonicalUrl: draft.canonicalUrl.trim() || null,
        }),
      });
      setDirty(false);
      setSuccess(`Saved "${draft.title}" for ${journalAcronym}.`);
      await onReload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save page.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCustom(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await apiRequest<JournalPageRecord>(`/admin/journals/${journalId}/pages`, {
        method: 'POST',
        body: JSON.stringify({
          title: newPage.title.trim(),
          slug: (newPage.slug || slugifyTitle(newPage.title)).trim(),
          summary: newPage.summary.trim() || null,
          contentHtml: newPage.contentHtml,
          category: newPage.category.trim() || 'General',
          isPublished: newPage.isPublished,
          isVisibleInNav: true,
          showInSitemap: newPage.showInSitemap,
          navigationGroup: 'hidden',
          headingId: null,
          displayOrder: pages.length * 10 + 10,
        }),
      });
      setShowAddModal(false);
      setNewPage({
        title: '',
        slug: '',
        summary: '',
        contentHtml: '<p></p>',
        category: 'General',
        isPublished: true,
        showInSitemap: true,
      });
      await onReload();
      loadPageIntoDraft(created);
      setSuccess(`Custom page "${created.title}" created. Assign it to a menu in Navigation Settings whenever you are ready.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create custom page.');
    } finally {
      setSaving(false);
    }
  }

  async function executeConfirmAction() {
    if (!confirmAction) return;
    const { mode, page } = confirmAction;
    setConfirmAction(null);
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      if (mode === 'delete-custom' || mode === 'restore-template') {
        await apiRequest(`/admin/journals/${journalId}/pages/${page.baseSlug}`, {
          method: 'DELETE',
        });
        setDirty(false);
        setSuccess(
          mode === 'delete-custom'
            ? `Custom page "${page.title}" permanently deleted.`
            : `Override removed. "${page.title}" now inherits the default template.`,
        );
      } else {
        await apiRequest(`/admin/journals/${journalId}/pages/${page.baseSlug}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: page.title,
            summary: page.summary,
            contentHtml: page.contentHtml,
            category: page.category,
            isPublished: false,
            isVisibleInNav: false,
            showInFooter: false,
            showInSitemap: false,
            headingId: null,
          }),
        });
        setDirty(false);
        if (selectedPage?.baseSlug === page.baseSlug) {
          setDraft((prev) => ({ ...prev, isPublished: false, showInSitemap: false }));
        }
        setSuccess(`"${page.title}" unpublished and hidden on ${journalAcronym}.`);
      }
      await onReload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed.');
    } finally {
      setSaving(false);
    }
  }

  const publicUrl = selectedPage
    ? selectedPage.isCustom || Boolean(selectedPage.headingId)
      ? `${WEBSITE_URL}/journals/${journalSlug}/${selectedPage.baseSlug}`
      : `${WEBSITE_URL}/journals/${journalSlug}/policies/${selectedPage.baseSlug}`
    : `${WEBSITE_URL}/journals/${journalSlug}`;

  const draftCount = pages.filter((p) => !p.isPublished).length;
  const liveCount = pages.filter((p) => p.isPublished).length;

  return (
    <div className="space-y-4">
      <datalist id="journal-page-categories">
        {categorySuggestions.map((cat) => (
          <option key={cat} value={cat} />
        ))}
      </datalist>

      {/* Clear Single-Purpose Notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border-hairline bg-surface px-4 py-2.5 text-xs text-navy-900">
        <span>
          <strong>Build &amp; edit page content here.</strong> To place pages into navbar dropdowns or change their order, use <strong>Navigation Settings</strong>.
        </span>
        {onOpenNavigationTab && (
          <button
            type="button"
            onClick={onOpenNavigationTab}
            className="inline-flex items-center gap-1 font-semibold text-navy-950 underline decoration-gold-500 decoration-2 underline-offset-4 hover:text-navy-800"
          >
            <span>Open Navigation Settings</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border-hairline bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <label htmlFor="journal-pages-search" className="sr-only">Search journal pages</label>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input
              id="journal-pages-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, slug, category…"
              className="rounded border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
          <label htmlFor="journal-pages-filter" className="sr-only">Filter pages</label>
          <select
            id="journal-pages-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value as FilterMode)}
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-navy-900"
          >
            <option value="all">All Pages ({pages.length})</option>
            <option value="published">Published ({liveCount})</option>
            <option value="draft">Drafts ({draftCount})</option>
            <option value="custom">Custom Pages</option>
            <option value="override">Edited Templates</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`${WEBSITE_URL}/journals/${journalSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1.5 rounded border border-border-hairline bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-surface"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> View Live Journal
          </a>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Custom Page
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}
      {success && (
        <div role="status" aria-live="polite" className="rounded border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Page List (clean, NO competing ordering arrows or nav dropdown controls) */}
        <aside aria-label="Journal pages list" className="rounded border border-border-hairline bg-white p-2 lg:col-span-4">
          {filteredPages.length === 0 ? (
            <p className="p-6 text-center text-xs text-ink-muted">No pages match this filter.</p>
          ) : (
            <ul role="list" className="max-h-[70vh] divide-y divide-border-hairline overflow-y-auto">
              {filteredPages.map((p) => {
                const active = selectedPage?.baseSlug === p.baseSlug;
                const statusInfo = getStatusBadge(p, journalIsPublic);
                const menuLoc = getMenuLocationLabel(p);
                return (
                  <li
                    key={p.baseSlug}
                    className={`flex items-start justify-between gap-2 px-2.5 py-2.5 transition-colors ${
                      active ? 'border-l-2 border-navy-900 bg-surface' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => handleSelectPage(p)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900"
                    >
                      <p className={`truncate text-xs ${active ? 'font-bold text-navy-950' : 'font-medium text-navy-900'}`}>
                        {p.title}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">/{p.baseSlug}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {p.isCustom ? (
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-blue-900">
                            Custom
                          </span>
                        ) : p.isOverride ? (
                          <span className="rounded bg-gold-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-navy-950">
                            Edited
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                            Template
                          </span>
                        )}
                        <span
                          title={statusInfo.title}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${statusInfo.className}`}
                        >
                          {statusInfo.label}
                        </span>
                        <span className="rounded border border-border-hairline bg-white px-1.5 py-0.5 text-[10px] text-ink-muted">
                          {menuLoc ? `In: ${menuLoc}` : 'Not in menu'}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          mode: p.isCustom ? 'delete-custom' : 'remove-from-journal',
                          page: p,
                        })
                      }
                      aria-label={p.isCustom ? `Delete custom page ${p.title}` : `Remove ${p.title} from ${journalAcronym}`}
                      className="inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded text-red-700 hover:bg-red-50 hover:text-red-900"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Page Content Editor */}
        {selectedPage ? (
          <form onSubmit={handleSave} className="space-y-4 rounded border border-border-hairline bg-white p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
              <div>
                <h2 className="text-sm font-bold text-navy-900">
                  Editing: <span className="font-mono">{selectedPage.baseSlug}</span>
                </h2>
                <p className="text-[11px] text-ink-muted">
                  {selectedPage.isCustom
                    ? `Custom page belonging only to ${journalAcronym}`
                    : selectedPage.isOverride
                      ? `Customized for ${journalAcronym}`
                      : `Default template — saving customizes it for ${journalAcronym} only`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-surface"
                >
                  <Eye className="h-3.5 w-3.5" /> {previewMode ? 'Edit HTML' : 'Preview'}
                </button>
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-surface"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Live
                </a>
                {selectedPage.isOverride && !selectedPage.isCustom && (
                  <button
                    type="button"
                    onClick={() => setConfirmAction({ mode: 'restore-template', page: selectedPage })}
                    className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restore Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setConfirmAction({
                      mode: selectedPage.isCustom ? 'delete-custom' : 'remove-from-journal',
                      page: selectedPage,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  {selectedPage.isCustom ? <Trash2 className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>{selectedPage.isCustom ? 'Delete Page' : 'Unpublish & Hide'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="page-edit-title" className="block text-xs font-semibold">Page Title</label>
                <input
                  id="page-edit-title"
                  required
                  value={draft.title}
                  onChange={(e) => updateDraft('title', e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="page-edit-summary" className="block text-xs font-semibold">Summary</label>
                <input
                  id="page-edit-summary"
                  value={draft.summary}
                  onChange={(e) => updateDraft('summary', e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="page-edit-category" className="block text-xs font-semibold">Category (type any label)</label>
                <input
                  id="page-edit-category"
                  list="journal-page-categories"
                  value={draft.category}
                  onChange={(e) => updateDraft('category', e.target.value)}
                  placeholder="e.g. Policy, Ethics, Research Highlights…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="page-edit-content" className="block text-xs font-semibold">Content (HTML / Safe Markup)</label>
              {previewMode ? (
                <HtmlPreview
                  html={draft.contentHtml}
                  className="academic-prose mt-1 max-h-[340px] overflow-y-auto rounded border border-slate-300 bg-slate-50 p-4 text-sm"
                />
              ) : (
                <textarea
                  id="page-edit-content"
                  rows={12}
                  required
                  value={draft.contentHtml}
                  onChange={(e) => updateDraft('contentHtml', e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-6 rounded border border-border-hairline bg-surface p-3 text-xs font-medium">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={draft.isPublished} onChange={(e) => updateDraft('isPublished', e.target.checked)} />
                Published
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={draft.showInSitemap} onChange={(e) => updateDraft('showInSitemap', e.target.checked)} />
                Include in Google Sitemap
              </label>
            </div>

            <details className="rounded border border-border-hairline p-3">
              <summary className="cursor-pointer text-xs font-bold text-navy-900">SEO Settings (Optional)</summary>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="page-seo-title" className="block text-[11px] font-semibold">SEO Title</label>
                  <input id="page-seo-title" value={draft.seoTitle} onChange={(e) => updateDraft('seoTitle', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
                </div>
                <div>
                  <label htmlFor="page-seo-canonical" className="block text-[11px] font-semibold">Canonical URL</label>
                  <input id="page-seo-canonical" value={draft.canonicalUrl} onChange={(e) => updateDraft('canonicalUrl', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="page-seo-desc" className="block text-[11px] font-semibold">Meta Description</label>
                  <textarea id="page-seo-desc" rows={2} value={draft.seoDescription} onChange={(e) => updateDraft('seoDescription', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
                </div>
              </div>
            </details>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-ink-muted">
                {dirty ? 'Unsaved changes' : 'All changes saved'}
              </span>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving…' : 'Save Page'}
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded border border-border-hairline bg-white p-10 text-center text-sm text-ink-muted lg:col-span-8">
            Select a page to edit or click <strong>Add Custom Page</strong>.
          </div>
        )}
      </div>

      {/* Add Custom Page Modal (Clean — NO navigation dropdowns here!) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleCreateCustom} className="w-full max-w-2xl space-y-4 rounded-lg border border-border-hairline bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <h3 className="text-base font-bold text-navy-950">Add Custom Page for {journalAcronym}</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="rounded p-1 hover:bg-surface">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="new-page-title" className="block text-xs font-semibold">Page Title *</label>
                <input
                  id="new-page-title"
                  required
                  value={newPage.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setNewPage((prev) => ({
                      ...prev,
                      title,
                      slug: prev.slug || slugifyTitle(title),
                    }));
                  }}
                  placeholder="e.g. Research Highlights"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-page-slug" className="block text-xs font-semibold">URL Slug *</label>
                <input
                  id="new-page-slug"
                  required
                  value={newPage.slug}
                  onChange={(e) => setNewPage((prev) => ({ ...prev, slug: slugifyTitle(e.target.value) }))}
                  placeholder="research-highlights"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="new-page-cat" className="block text-xs font-semibold">Category (type any label)</label>
                <input
                  id="new-page-cat"
                  list="journal-page-categories"
                  value={newPage.category}
                  onChange={(e) => setNewPage((prev) => ({ ...prev, category: e.target.value }))}
                  placeholder="e.g. Research Highlights, Awards, Indexing…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="new-page-summary" className="block text-xs font-semibold">Summary</label>
                <input
                  id="new-page-summary"
                  value={newPage.summary}
                  onChange={(e) => setNewPage((prev) => ({ ...prev, summary: e.target.value }))}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="new-page-content" className="block text-xs font-semibold">Content (HTML / Safe Markup) *</label>
                <textarea
                  id="new-page-content"
                  rows={6}
                  required
                  value={newPage.contentHtml}
                  onChange={(e) => setNewPage((prev) => ({ ...prev, contentHtml: e.target.value }))}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>
            <p className="text-[11px] text-ink-muted">
              After creating this page, assign it to any menu category under <strong>Navigation Settings</strong>.
            </p>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={newPage.isPublished} onChange={(e) => setNewPage((prev) => ({ ...prev, isPublished: e.target.checked }))} />
              Publish immediately
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                {saving ? 'Creating…' : 'Create Page'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.mode === 'delete-custom'
            ? 'Delete Custom Page'
            : confirmAction?.mode === 'restore-template'
              ? 'Restore Default Template'
              : `Unpublish from ${journalAcronym}`
        }
        message={
          confirmAction?.mode === 'delete-custom'
            ? `Permanently delete "${confirmAction?.page.title}" from ${journalAcronym}?`
            : confirmAction?.mode === 'restore-template'
              ? `Discard your custom edits for "${confirmAction?.page.title}" and restore the default template?`
              : `Unpublish and hide "${confirmAction?.page.title}" on ${journalAcronym}?`
        }
        confirmLabel={
          confirmAction?.mode === 'delete-custom'
            ? 'Delete Permanently'
            : confirmAction?.mode === 'restore-template'
              ? 'Restore Default'
              : 'Unpublish & Hide'
        }
        destructive={confirmAction?.mode !== 'restore-template'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void executeConfirmAction()}
      />
    </div>
  );
}
