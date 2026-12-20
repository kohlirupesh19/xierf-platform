'use client';

import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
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

type FilterMode = 'all' | 'published' | 'draft' | 'unassigned' | 'hidden' | 'override' | 'custom';

const CORE_DROPDOWN_PARENTS: Array<{ value: string; label: string }> = [
  { value: 'dropdown:about', label: 'Dropdown under: About' },
  { value: 'dropdown:aim-and-scope', label: 'Dropdown under: Aims & Scope' },
  { value: 'dropdown:editorial-board', label: 'Dropdown under: Editorial Board' },
  { value: 'dropdown:author-guidelines', label: 'Dropdown under: Author Guidelines' },
  { value: 'dropdown:apc', label: 'Dropdown under: APC' },
  { value: 'dropdown:contact', label: 'Dropdown under: Contact' },
];

function slugifyTitle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function getDynamicStatusInfo(
  p: JournalPageRecord,
  hasHeadings: boolean,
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
  if (hasHeadings && !p.headingId && (p.isVisibleInNav ?? true)) {
    return {
      label: 'Unassigned',
      className: 'bg-amber-100 text-amber-900',
      title: 'Published, but not assigned under any main navigation heading',
    };
  }
  if (!(p.isVisibleInNav ?? true) || p.navigationGroup === 'hidden') {
    return {
      label: 'Unlisted',
      className: 'bg-slate-100 text-slate-800 ring-1 ring-slate-300',
      title: 'Live at direct URL, hidden from navbar',
    };
  }
  return {
    label: 'Live',
    className: 'bg-emerald-100 text-emerald-900',
    title: 'Published and live on the journal website',
  };
}

function getDynamicPlacementBadge(
  p: JournalPageRecord,
  headingMap: Map<string, string>,
  hasHeadings: boolean,
): { label: string; isUnassigned: boolean } {
  if (hasHeadings) {
    if (p.headingId && headingMap.has(p.headingId)) {
      return { label: `${headingMap.get(p.headingId)} ▾`, isUnassigned: false };
    }
    if (p.headingId) {
      return { label: 'Missing Heading', isUnassigned: true };
    }
    return { label: 'No Heading', isUnassigned: true };
  }
  if (!(p.isVisibleInNav ?? true) || p.navigationGroup === 'hidden') {
    return { label: 'Hidden', isUnassigned: false };
  }
  if (p.navigationGroup === 'main') return { label: 'Main Nav', isUnassigned: false };
  if (p.navigationGroup === 'policies') return { label: 'Policies ▾', isUnassigned: false };
  if (p.navigationGroup === 'more') return { label: 'More ▾', isUnassigned: false };
  if (p.navigationGroup === 'footer') return { label: 'Footer', isUnassigned: false };
  if (p.navigationGroup.startsWith('dropdown:')) {
    const parent = p.navigationGroup.slice('dropdown:'.length).replace(/-/g, ' ');
    return { label: `Under ${parent}`, isUnassigned: false };
  }
  return { label: p.navigationGroup || 'Unassigned', isUnassigned: !p.navigationGroup };
}

export function JournalPagesManager({
  journalId,
  journalSlug,
  journalAcronym,
  journalIsPublic = true,
  pages,
  headings = [],
  onReload,
}: {
  journalId: string;
  journalSlug: string;
  journalAcronym: string;
  journalIsPublic?: boolean;
  pages: JournalPageRecord[];
  headings?: HeadingOption[];
  onReload: () => Promise<void>;
}) {
  const hasHeadings = headings.length > 0;
  const headingMap = useMemo(() => new Map(headings.map((h) => [h.id, h.label])), [headings]);
  const [selectedSlug, setSelectedSlug] = useState<string>(pages[0]?.baseSlug || '');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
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

  // Dynamic dropdown parent options include built-in journal tabs + any custom/template page set to Main Nav
  const placementOptions = useMemo(() => {
    const dynamicMainParents = pages
      .filter(
        (p) =>
          p.isPublished &&
          p.isVisibleInNav &&
          p.navigationGroup === 'main' &&
          p.baseSlug !== selectedPage?.baseSlug,
      )
      .map((p) => ({
        value: `dropdown:${p.baseSlug}`,
        label: `Dropdown under: ${p.title}`,
      }));

    return [
      { value: 'main', label: 'Main Navbar (Top-Level Tab)' },
      { value: 'policies', label: 'Dropdown: Policies' },
      { value: 'more', label: 'Dropdown: More' },
      ...CORE_DROPDOWN_PARENTS,
      ...dynamicMainParents,
      { value: 'footer', label: 'Footer Only' },
      { value: 'hidden', label: 'Unlisted (Direct URL Only)' },
    ];
  }, [pages, selectedPage?.baseSlug]);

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

  const [draft, setDraft] = useState<{
    title: string;
    summary: string;
    contentHtml: string;
    category: string;
    isPublished: boolean;
    isVisibleInNav: boolean;
    showInFooter: boolean;
    showInSitemap: boolean;
    navigationGroup: string;
    headingId: string;
    displayOrder: number;
    seoTitle: string;
    seoDescription: string;
    canonicalUrl: string;
  }>(() => ({
    title: selectedPage?.title || '',
    summary: selectedPage?.summary || '',
    contentHtml: selectedPage?.contentHtml || '',
    category: selectedPage?.category || 'POLICY',
    isPublished: selectedPage?.isPublished ?? true,
    isVisibleInNav: selectedPage?.isVisibleInNav ?? true,
    showInFooter: selectedPage?.showInFooter ?? false,
    showInSitemap: selectedPage?.showInSitemap ?? true,
    navigationGroup: selectedPage?.navigationGroup || 'policies',
    headingId: selectedPage?.headingId || '',
    displayOrder: selectedPage?.displayOrder ?? 0,
    seoTitle: selectedPage?.seoTitle || '',
    seoDescription: selectedPage?.seoDescription || '',
    canonicalUrl: selectedPage?.canonicalUrl || '',
  }));

  const [newPage, setNewPage] = useState({
    title: '',
    slug: '',
    summary: '',
    contentHtml: '<p></p>',
    category: 'General',
    navigationGroup: 'main',
    headingId: headings[0]?.id || '',
    isPublished: true,
    isVisibleInNav: true,
    showInFooter: false,
    showInSitemap: true,
  });

  function loadPageIntoDraft(p: JournalPageRecord) {
    setSelectedSlug(p.baseSlug);
    setDraft({
      title: p.title,
      summary: p.summary || '',
      contentHtml: p.contentHtml,
      category: p.category,
      isPublished: p.isPublished,
      isVisibleInNav: p.isVisibleInNav ?? true,
      showInFooter: p.showInFooter ?? false,
      showInSitemap: p.showInSitemap ?? true,
      navigationGroup: p.navigationGroup || (p.isCustom ? 'main' : 'policies'),
      headingId: p.headingId || '',
      displayOrder: p.displayOrder ?? 0,
      seoTitle: p.seoTitle || '',
      seoDescription: p.seoDescription || '',
      canonicalUrl: p.canonicalUrl || '',
    });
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

  function updateDraft<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pages.filter((p) => {
      if (filter === 'published' && !p.isPublished) return false;
      if (filter === 'draft' && p.isPublished) return false;
      if (filter === 'unassigned' && (!hasHeadings || Boolean(p.headingId))) return false;
      if (filter === 'hidden' && (p.isVisibleInNav ?? true)) return false;
      if (filter === 'override' && !p.isOverride) return false;
      if (filter === 'custom' && !p.isCustom) return false;
      if (!q) return true;
      const headingLabel = p.headingId ? headingMap.get(p.headingId) || '' : '';
      return (
        p.title.toLowerCase().includes(q) ||
        p.baseSlug.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        headingLabel.toLowerCase().includes(q)
      );
    });
  }, [pages, search, filter, hasHeadings, headingMap]);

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
          category: draft.category,
          isPublished: draft.isPublished,
          isVisibleInNav: draft.isVisibleInNav,
          showInFooter: draft.showInFooter,
          showInSitemap: draft.showInSitemap,
          navigationGroup: draft.navigationGroup,
          headingId: draft.headingId || null,
          displayOrder: Number(draft.displayOrder) || 0,
          seoTitle: draft.seoTitle.trim() || null,
          seoDescription: draft.seoDescription.trim() || null,
          canonicalUrl: draft.canonicalUrl.trim() || null,
        }),
      });
      setDirty(false);
      setSuccess(`Saved "${draft.title}" for ${journalAcronym} and synced with the live website.`);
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
          category: newPage.category,
          navigationGroup: newPage.navigationGroup,
          headingId: newPage.headingId || null,
          isPublished: newPage.isPublished,
          isVisibleInNav: newPage.isVisibleInNav,
          showInFooter: newPage.showInFooter,
          showInSitemap: newPage.showInSitemap,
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
        navigationGroup: 'main',
        headingId: headings[0]?.id || '',
        isPublished: true,
        isVisibleInNav: true,
        showInFooter: false,
        showInSitemap: true,
      });
      await onReload();
      loadPageIntoDraft(created);
      setSuccess(`Custom page "${created.title}" created and synced for ${journalAcronym}.`);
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
            ? `Custom page "${page.title}" permanently deleted from ${journalAcronym}.`
            : `Override removed. "${page.title}" now inherits the global template again.`,
        );
      } else {
        // Remove/disable ANY template or overridden page for this journal only (keeps global template safe)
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
            navigationGroup: 'hidden',
            displayOrder: page.displayOrder,
          }),
        });
        setDirty(false);
        if (selectedPage?.baseSlug === page.baseSlug) {
          setDraft((prev) => ({
            ...prev,
            isPublished: false,
            isVisibleInNav: false,
            showInFooter: false,
            showInSitemap: false,
            navigationGroup: 'hidden',
          }));
        }
        setSuccess(`"${page.title}" removed from ${journalAcronym}'s live website and navigation.`);
      }
      await onReload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed.');
    } finally {
      setSaving(false);
    }
  }

  async function moveOrder(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    const reordered = [...pages];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);

    setReordering(true);
    setError(null);
    try {
      await apiRequest(`/admin/journals/${journalId}/pages/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({
          items: reordered.map((p, idx) => ({
            baseSlug: p.baseSlug,
            displayOrder: (idx + 1) * 10,
          })),
        }),
      });
      setSuccess('Page order saved and synced.');
      await onReload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder pages.');
    } finally {
      setReordering(false);
    }
  }

  const publicUrl = selectedPage
    ? selectedPage.isCustom || Boolean(selectedPage.headingId) || selectedPage.navigationGroup === 'main' || selectedPage.navigationGroup.startsWith('dropdown:')
      ? `${WEBSITE_URL}/journals/${journalSlug}/${selectedPage.baseSlug}`
      : `${WEBSITE_URL}/journals/${journalSlug}/policies/${selectedPage.baseSlug}`
    : `${WEBSITE_URL}/journals/${journalSlug}`;

  const unassignedCount = hasHeadings ? pages.filter((p) => !p.headingId).length : 0;
  const draftCount = pages.filter((p) => !p.isPublished).length;
  const liveCount = pages.filter((p) => p.isPublished).length;

  return (
    <div className="space-y-4">
      <datalist id="journal-page-categories">
        {categorySuggestions.map((cat) => (
          <option key={cat} value={cat} />
        ))}
      </datalist>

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
          <label htmlFor="journal-pages-filter" className="sr-only">Filter pages by status</label>
          <select
            id="journal-pages-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value as FilterMode)}
            className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-navy-900"
          >
            <option value="all">All Pages ({pages.length})</option>
            <option value="published">Published ({liveCount})</option>
            <option value="draft">Drafts ({draftCount})</option>
            {hasHeadings && <option value="unassigned">Unassigned ({unassignedCount})</option>}
            <option value="hidden">Hidden from Nav</option>
            <option value="override">Journal Overrides</option>
            <option value="custom">Custom Pages</option>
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

      {/* Live Dynamic Navbar Preview */}
      <div className="flex flex-wrap items-center gap-2 rounded border border-border-hairline bg-surface px-4 py-2.5 text-[11px] text-navy-900">
        <span className="font-bold uppercase tracking-wide">Live Headings:</span>
        {!journalIsPublic && (
          <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
            Journal is DRAFT — publish journal to make pages public
          </span>
        )}
        {hasHeadings ? (
          headings.map((h) => {
            const count = pages.filter((p) => p.isPublished && p.headingId === h.id).length;
            return (
              <span
                key={h.id}
                className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2 py-0.5 font-medium text-navy-900"
              >
                <span>{h.label}</span>
                <span className="text-ink-muted">▾ ({count})</span>
              </span>
            );
          })
        ) : (
          <span className="text-ink-muted">
            No custom headings initialized yet — go to the <strong>Navigation Headings</strong> tab to create or initialize headings.
          </span>
        )}
        {hasHeadings && unassignedCount > 0 && (
          <button
            type="button"
            onClick={() => setFilter('unassigned')}
            className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-bold text-amber-900 hover:bg-amber-100"
          >
            {unassignedCount} Unassigned — Review
          </button>
        )}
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
        {/* Page List */}
        <aside aria-label="Journal pages list" className="rounded border border-border-hairline bg-white p-2 lg:col-span-4">
          {filteredPages.length === 0 ? (
            <p className="p-6 text-center text-xs text-ink-muted">No pages match this filter.</p>
          ) : (
            <ul role="list" className="max-h-[70vh] divide-y divide-border-hairline overflow-y-auto">
              {filteredPages.map((p) => {
                const fullIndex = pages.findIndex((x) => x.baseSlug === p.baseSlug);
                const active = selectedPage?.baseSlug === p.baseSlug;
                const statusInfo = getDynamicStatusInfo(p, hasHeadings, journalIsPublic);
                const placement = getDynamicPlacementBadge(p, headingMap, hasHeadings);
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
                            Override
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
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            placement.isUnassigned
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-border-hairline bg-white text-ink-muted'
                          }`}
                        >
                          {placement.label}
                        </span>
                      </div>
                    </button>

                    <div className="flex shrink-0 flex-col items-center gap-0.5">
                      <button
                        type="button"
                        disabled={reordering || fullIndex <= 0}
                        onClick={() => void moveOrder(fullIndex, -1)}
                        aria-label={`Move ${p.title} up`}
                        className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-ink-muted hover:bg-slate-200 hover:text-navy-950 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={reordering || fullIndex === pages.length - 1}
                        onClick={() => void moveOrder(fullIndex, 1)}
                        aria-label={`Move ${p.title} down`}
                        className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-ink-muted hover:bg-slate-200 hover:text-navy-950 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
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
                        className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-red-700 hover:bg-red-50 hover:text-red-900"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Page Editor */}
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
                      ? `Overrides global template for ${journalAcronym}`
                      : `Inheriting global template — saving creates an override for ${journalAcronym}`}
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
                    <RotateCcw className="h-3.5 w-3.5" /> Restore Template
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
                  <span>{selectedPage.isCustom ? 'Delete Page' : 'Remove from Journal'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Page Title</label>
                <input
                  required
                  value={draft.title}
                  onChange={(e) => updateDraft('title', e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Summary</label>
                <input
                  value={draft.summary}
                  onChange={(e) => updateDraft('summary', e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Category (type any custom category)</label>
                <input
                  list="journal-page-categories"
                  value={draft.category}
                  onChange={(e) => updateDraft('category', e.target.value)}
                  placeholder="e.g. Research Highlights, Ethics, Indexing…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Assign Under Main Navigation Heading</label>
                {headings.length > 0 ? (
                  <select
                    value={draft.headingId}
                    onChange={(e) => updateDraft('headingId', e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    <option value="">(Unassigned — draft/fallback placement)</option>
                    {headings.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label} ▾
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={draft.navigationGroup}
                    onChange={(e) => updateDraft('navigationGroup', e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    {placementOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold">Content (HTML / Safe Markup)</label>
              {previewMode ? (
                <div
                  className="academic-prose mt-1 max-h-[340px] overflow-y-auto rounded border border-slate-300 bg-slate-50 p-4 text-sm"
                  dangerouslySetInnerHTML={{ __html: draft.contentHtml }}
                />
              ) : (
                <textarea
                  rows={12}
                  required
                  value={draft.contentHtml}
                  onChange={(e) => updateDraft('contentHtml', e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 rounded border border-border-hairline bg-surface p-3 sm:grid-cols-4">
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={draft.isPublished} onChange={(e) => updateDraft('isPublished', e.target.checked)} />
                Published
              </label>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={draft.isVisibleInNav} onChange={(e) => updateDraft('isVisibleInNav', e.target.checked)} />
                Show in Navbar
              </label>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={draft.showInFooter} onChange={(e) => updateDraft('showInFooter', e.target.checked)} />
                Show in Footer
              </label>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={draft.showInSitemap} onChange={(e) => updateDraft('showInSitemap', e.target.checked)} />
                In Sitemap
              </label>
            </div>

            <details className="rounded border border-border-hairline p-3">
              <summary className="cursor-pointer text-xs font-bold text-navy-900">SEO Settings (Optional)</summary>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold">SEO Title</label>
                  <input value={draft.seoTitle} onChange={(e) => updateDraft('seoTitle', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold">Canonical URL</label>
                  <input value={draft.canonicalUrl} onChange={(e) => updateDraft('canonicalUrl', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold">Meta Description</label>
                  <textarea rows={2} value={draft.seoDescription} onChange={(e) => updateDraft('seoDescription', e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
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
                {saving ? 'Saving…' : selectedPage.isCustom ? 'Save Custom Page' : `Save ${journalAcronym} Page Override`}
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded border border-border-hairline bg-white p-10 text-center text-sm text-ink-muted lg:col-span-8">
            Select a page to edit or create a custom page.
          </div>
        )}
      </div>

      {/* Add Custom Page Modal */}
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
                <label className="block text-xs font-semibold">Page Title *</label>
                <input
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
                <label className="block text-xs font-semibold">URL Slug *</label>
                <input
                  required
                  value={newPage.slug}
                  onChange={(e) => setNewPage((prev) => ({ ...prev, slug: slugifyTitle(e.target.value) }))}
                  placeholder="research-highlights"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Category (type your own or pick)</label>
                <input
                  list="journal-page-categories"
                  value={newPage.category}
                  onChange={(e) => setNewPage((prev) => ({ ...prev, category: e.target.value }))}
                  placeholder="e.g. Research Highlights, Awards, Indexing…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Assign Under Main Navigation Heading</label>
                {headings.length > 0 ? (
                  <select
                    value={newPage.headingId}
                    onChange={(e) => setNewPage((prev) => ({ ...prev, headingId: e.target.value }))}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs font-medium"
                  >
                    <option value="">Select Heading…</option>
                    {headings.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label} ▾
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={newPage.navigationGroup}
                    onChange={(e) => setNewPage((prev) => ({ ...prev, navigationGroup: e.target.value }))}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  >
                    {placementOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Summary</label>
                <input value={newPage.summary} onChange={(e) => setNewPage((prev) => ({ ...prev, summary: e.target.value }))} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold">Content (HTML / Safe Markup) *</label>
                <textarea rows={6} required value={newPage.contentHtml} onChange={(e) => setNewPage((prev) => ({ ...prev, contentHtml: e.target.value }))} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2"><input type="checkbox" checked={newPage.isPublished} onChange={(e) => setNewPage((prev) => ({ ...prev, isPublished: e.target.checked }))} /> Publish immediately</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={newPage.isVisibleInNav} onChange={(e) => setNewPage((prev) => ({ ...prev, isVisibleInNav: e.target.checked }))} /> Show in Navbar</label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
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
              ? 'Restore Global Template'
              : `Remove Page from ${journalAcronym}`
        }
        message={
          confirmAction?.mode === 'delete-custom'
            ? `Permanently delete "${confirmAction?.page.title}" from ${journalAcronym}?`
            : confirmAction?.mode === 'restore-template'
              ? `Discard your ${journalAcronym} override for "${confirmAction?.page.title}" and restore the global template?`
              : `Hide and unpublish "${confirmAction?.page.title}" on ${journalAcronym}'s live website and navbar? (Global template and other journals will NOT be affected.)`
        }
        confirmLabel={
          confirmAction?.mode === 'delete-custom'
            ? 'Delete Permanently'
            : confirmAction?.mode === 'restore-template'
              ? 'Restore Template'
              : 'Remove from Journal'
        }
        destructive={confirmAction?.mode !== 'restore-template'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void executeConfirmAction()}
      />
    </div>
  );
}
