'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Link2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { JournalPageRecord } from '@/components/JournalPagesManager';
import { apiRequest, ApiError, isAbortError, WEBSITE_URL } from '@/lib/api';

export interface NavItemRecord {
  id: string;
  label: string;
  itemType: 'HOME' | 'SYSTEM_ROUTE' | 'PAGE' | 'DROPDOWN' | 'EXTERNAL_URL';
  url: string | null;
  pageSlug: string | null;
  parentId: string | null;
  displayOrder: number;
  isVisible: boolean;
  openInNewTab: boolean;
  assignedPageCount?: number;
}

interface FooterCustomLink {
  label: string;
  url: string;
  openInNewTab: boolean;
}

interface FooterConfigState {
  copyrightText: string;
  customLinks: FooterCustomLink[];
}

type SimpleLinkKind = 'PAGE' | 'BUILT_IN' | 'EXTERNAL_URL';

export function JournalNavigationBuilder({
  journalId,
  journalSlug,
  journalAcronym,
  pages,
  onChanged,
}: {
  journalId: string;
  journalSlug: string;
  journalAcronym: string;
  pages: JournalPageRecord[];
  onChanged?: () => Promise<void>;
}) {
  const [items, setItems] = useState<NavItemRecord[]>([]);
  const [footerConfig, setFooterConfig] = useState<FooterConfigState>({
    copyrightText: '',
    customLinks: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal state: either managing a Menu Category (Heading) or assigning a Link inside a Heading
  const [modalMode, setModalMode] = useState<'category' | 'link' | null>(null);
  const [editing, setEditing] = useState<NavItemRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<NavItemRecord | null>(null);
  const [reassignHeadingId, setReassignHeadingId] = useState('');

  const [categoryForm, setCategoryForm] = useState({
    label: '',
    isVisible: true,
  });

  const [linkForm, setLinkForm] = useState<{
    label: string;
    kind: SimpleLinkKind;
    parentId: string;
    pageSlug: string;
    url: string;
    isVisible: boolean;
    openInNewTab: boolean;
  }>({
    label: '',
    kind: 'PAGE',
    parentId: '',
    pageSlug: '',
    url: '',
    isVisible: true,
    openInNewTab: false,
  });

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        data: NavItemRecord[];
        footerConfig: { copyrightText?: string | null; customLinks?: FooterCustomLink[] } | null;
      }>(`/admin/journals/${journalId}/navigation`, { signal });
      setItems(res.data || []);
      setFooterConfig({
        copyrightText: res.footerConfig?.copyrightText || '',
        customLinks: res.footerConfig?.customLinks || [],
      });
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load navigation');
    } finally {
      setLoading(false);
    }
  }, [journalId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const builtInFeatures = useMemo(() => {
    const base = `/journals/${journalSlug}`;
    return [
      { label: 'Journal Home', url: base },
      { label: 'About the Journal', url: `${base}/about` },
      { label: 'Aims & Scope', url: `${base}/aim-and-scope` },
      { label: 'Editorial Board', url: `${base}/editorial-board` },
      { label: 'Current Issue', url: `${base}/current-issue` },
      { label: 'Archives', url: `${base}/archives` },
      { label: 'Articles', url: `${base}/articles` },
      { label: 'Author Guidelines', url: `${base}/author-guidelines` },
      { label: 'APC (Fees)', url: `${base}/apc` },
      { label: 'Submission Info', url: `${base}/submission` },
      { label: 'Policies Overview', url: `${base}/policies` },
      { label: 'Contact', url: `${base}/contact` },
    ];
  }, [journalSlug]);

  // Strict simple 2-level structure: Top-level Menu Categories → Links inside them
  const categories = useMemo(
    () => items.filter((i) => !i.parentId).sort((a, b) => a.displayOrder - b.displayOrder),
    [items],
  );

  const childrenByCategory = useMemo(() => {
    const map = new Map<string, NavItemRecord[]>();
    for (const item of items) {
      if (!item.parentId) continue;
      const list = map.get(item.parentId) ?? [];
      list.push(item);
      map.set(item.parentId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.displayOrder - b.displayOrder);
    }
    return map;
  }, [items]);

  // Also show any legacy pages that are linked directly via headingId so nothing is invisible
  const legacyPagesByHeading = useMemo(() => {
    const map = new Map<string, JournalPageRecord[]>();
    for (const p of pages) {
      if (!p.headingId) continue;
      const list = map.get(p.headingId) ?? [];
      list.push(p);
      map.set(p.headingId, list);
    }
    return map;
  }, [pages]);

  const pageMap = useMemo(() => new Map(pages.map((p) => [p.baseSlug, p])), [pages]);

  function openNewCategory() {
    setEditing(null);
    setCategoryForm({ label: '', isVisible: true });
    setModalMode('category');
  }

  function openEditCategory(item: NavItemRecord) {
    setEditing(item);
    setCategoryForm({ label: item.label, isVisible: item.isVisible });
    setModalMode('category');
  }

  function openNewLink(parentId?: string) {
    setEditing(null);
    setLinkForm({
      label: pages[0]?.title || '',
      kind: 'PAGE',
      parentId: parentId || categories[0]?.id || '',
      pageSlug: pages[0]?.baseSlug || '',
      url: builtInFeatures[0]?.url || '',
      isVisible: true,
      openInNewTab: false,
    });
    setModalMode('link');
  }

  function openEditLink(item: NavItemRecord) {
    setEditing(item);
    const kind: SimpleLinkKind =
      item.itemType === 'PAGE'
        ? 'PAGE'
        : item.itemType === 'EXTERNAL_URL'
          ? 'EXTERNAL_URL'
          : 'BUILT_IN';
    setLinkForm({
      label: item.label,
      kind,
      parentId: item.parentId || categories[0]?.id || '',
      pageSlug: item.pageSlug || pages[0]?.baseSlug || '',
      url: item.url || '',
      isVisible: item.isVisible,
      openInNewTab: item.openInNewTab,
    });
    setModalMode('link');
  }

  async function refreshAll() {
    await load();
    if (onChanged) await onChanged();
  }

  async function handleSeedDefaults(resync = false) {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const endpoint = resync
        ? `/admin/journals/${journalId}/navigation/resync-defaults`
        : `/admin/journals/${journalId}/navigation/seed-defaults`;
      await apiRequest(endpoint, { method: 'POST' });
      setSuccess(
        resync
          ? `Menu categories rebuilt cleanly for ${journalAcronym}.`
          : `Starter menu categories created for ${journalAcronym}.`,
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to initialize menu');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      if (editing) {
        await apiRequest(`/admin/journals/${journalId}/navigation/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            label: categoryForm.label.trim(),
            isVisible: categoryForm.isVisible,
          }),
        });
        setSuccess(`Renamed menu category to "${categoryForm.label.trim()}".`);
      } else {
        await apiRequest(`/admin/journals/${journalId}/navigation`, {
          method: 'POST',
          body: JSON.stringify({
            label: categoryForm.label.trim(),
            itemType: 'DROPDOWN',
            url: null,
            parentId: null,
            isVisible: categoryForm.isVisible,
            displayOrder: categories.length * 10 + 10,
          }),
        });
        setSuccess(`Created menu category "${categoryForm.label.trim()}". Now assign pages under it.`);
      }
      setModalMode(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save menu category');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveLink(e: React.FormEvent) {
    e.preventDefault();
    if (!linkForm.parentId) {
      setError('Please select a Menu Category first.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);

    const isHome = linkForm.kind === 'BUILT_IN' && linkForm.url === `/journals/${journalSlug}`;
    const payload = {
      label: linkForm.label.trim(),
      itemType:
        linkForm.kind === 'PAGE'
          ? 'PAGE'
          : linkForm.kind === 'EXTERNAL_URL'
            ? 'EXTERNAL_URL'
            : isHome
              ? 'HOME'
              : 'SYSTEM_ROUTE',
      parentId: linkForm.parentId,
      pageSlug: linkForm.kind === 'PAGE' ? linkForm.pageSlug || null : null,
      url: linkForm.kind === 'PAGE' ? null : linkForm.url.trim() || null,
      isVisible: linkForm.isVisible,
      openInNewTab: linkForm.kind === 'EXTERNAL_URL' ? linkForm.openInNewTab : false,
      ...(editing ? {} : { displayOrder: (childrenByCategory.get(linkForm.parentId)?.length ?? 0) * 10 + 10 }),
    };

    try {
      if (editing) {
        await apiRequest(`/admin/journals/${journalId}/navigation/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccess(`Updated link "${payload.label}".`);
      } else {
        await apiRequest(`/admin/journals/${journalId}/navigation`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccess(`Assigned "${payload.label}" to the selected menu category.`);
      }
      setModalMode(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save menu link');
    } finally {
      setSaving(false);
    }
  }

  async function toggleVisibility(item: NavItemRecord) {
    setError(null);
    try {
      await apiRequest(`/admin/journals/${journalId}/navigation/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isVisible: !item.isVisible }),
      });
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update visibility');
    }
  }

  async function moveSibling(siblings: NavItemRecord[], index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= siblings.length) return;
    const next = [...siblings];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    try {
      await apiRequest(`/admin/journals/${journalId}/navigation/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({
          items: next.map((it, idx) => ({ id: it.id, displayOrder: (idx + 1) * 10 })),
        }),
      });
      setSuccess('Order saved.');
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder');
    }
  }

  async function handleRemoveLegacyHeadingAssignment(page: JournalPageRecord) {
    setError(null);
    try {
      await apiRequest(`/admin/journals/${journalId}/pages/${page.baseSlug}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: page.title,
          summary: page.summary,
          contentHtml: page.contentHtml,
          category: page.category,
          isPublished: page.isPublished,
          headingId: null,
        }),
      });
      setSuccess(`Removed "${page.title}" from this menu category (page content kept safe).`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to unassign page');
    }
  }

  async function handleDeleteConfirmed(unassignToDraft = false) {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setError(null);
    try {
      await apiRequest(`/admin/journals/${journalId}/navigation/${target.id}`, {
        method: 'DELETE',
        body: JSON.stringify(
          (target.assignedPageCount ?? 0) > 0
            ? unassignToDraft
              ? { unassignToDraft: true }
              : { reassignToHeadingId: reassignHeadingId || undefined }
            : {},
        ),
      });
      setConfirmDelete(null);
      setReassignHeadingId('');
      setSuccess(`Removed "${target.label}" from navigation (page content preserved).`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove');
    }
  }

  async function handleSaveFooter(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/journals/${journalId}/footer-config`, {
        method: 'PUT',
        body: JSON.stringify(footerConfig),
      });
      setSuccess(`Footer saved for ${journalAcronym}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save footer');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}
      {success && (
        <div role="status" aria-live="polite" className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {success}
        </div>
      )}

      {/* Simple Clear Guide */}
      <div className="rounded border border-border-hairline bg-surface px-4 py-3 text-xs text-navy-900">
        <strong>How Navigation Works:</strong> Create simple <strong>Menu Categories</strong> (top dropdowns like <em>About</em>, <em>Publication</em>, <em>Policies</em>), then <strong>Assign Links</strong> under each category from your <strong>Custom Pages</strong>, <strong>Built-in Features</strong>, or external URLs. Build &amp; edit page content in the <strong>Custom Pages</strong> tab.
      </div>

      {/* Navigation Card */}
      <section className="space-y-4 rounded border border-border-hairline bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline pb-3">
          <div>
            <h2 className="text-sm font-bold text-navy-950">Menu Categories &amp; Assigned Pages — {journalAcronym}</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Only place to control what appears in {journalAcronym}&rsquo;s navbar and in what order.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {categories.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (window.confirm(`Rebuild ${journalAcronym}'s default menu categories? (All page content & records stay safe.)`)) {
                    void handleSeedDefaults(true);
                  }
                }}
                className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Reset Defaults
              </button>
            )}
            <a
              href={`${WEBSITE_URL}/journals/${journalSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-border-hairline px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-surface"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Preview Live
            </a>
            <button
              type="button"
              onClick={openNewCategory}
              className="inline-flex items-center gap-1 rounded border border-navy-900 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-surface"
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" /> + Add Menu Category
            </button>
            {categories.length > 0 && (
              <button
                type="button"
                onClick={() => openNewLink()}
                className="inline-flex items-center gap-1 rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> + Assign Link
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-ink-muted">Loading navigation…</p>
        ) : categories.length === 0 ? (
          <div className="rounded border border-dashed border-slate-300 bg-surface p-8 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-navy-900" aria-hidden="true" />
            <h3 className="mt-2 text-sm font-bold text-navy-950">No menu categories yet</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-ink-muted">
              Click below to create clean starter categories (About, Publication, Editorial, Author Resources, Policies) or add your own custom category above.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSeedDefaults(false)}
              className="mt-4 inline-flex items-center gap-1.5 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" /> Create Starter Categories
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {categories.map((cat, catIndex) => {
              const directChildren = childrenByCategory.get(cat.id) ?? [];
              const linkedPageSlugs = new Set(
                directChildren.filter((c) => c.itemType === 'PAGE' && c.pageSlug).map((c) => c.pageSlug!),
              );
              const extraAssignedPages = (legacyPagesByHeading.get(cat.id) ?? []).filter(
                (p) => !linkedPageSlugs.has(p.baseSlug),
              );
              const totalCount = directChildren.length + extraAssignedPages.length;

              return (
                <div
                  key={cat.id}
                  className={`overflow-hidden rounded border ${cat.isVisible ? 'border-border-hairline bg-white' : 'border-dashed border-slate-300 bg-slate-50'}`}
                >
                  {/* Category Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline bg-surface px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <FolderOpen className="h-4 w-4 text-navy-900" aria-hidden="true" />
                      <span className="text-sm font-bold text-navy-950">{cat.label}</span>
                      <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-muted ring-1 ring-border-hairline">
                        {totalCount} {totalCount === 1 ? 'link' : 'links'}
                      </span>
                      {!cat.isVisible && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                          Hidden
                        </span>
                      )}
                      {cat.isVisible && totalCount === 0 && (
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          Empty (hidden on site)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openNewLink(cat.id)}
                        className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" /> Assign Link
                      </button>
                      <button
                        type="button"
                        disabled={catIndex === 0}
                        onClick={() => void moveSibling(categories, catIndex, -1)}
                        aria-label={`Move ${cat.label} up`}
                        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded text-ink-muted hover:bg-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={catIndex === categories.length - 1}
                        onClick={() => void moveSibling(categories, catIndex, 1)}
                        aria-label={`Move ${cat.label} down`}
                        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded text-ink-muted hover:bg-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleVisibility(cat)}
                        aria-label={cat.isVisible ? `Hide ${cat.label}` : `Show ${cat.label}`}
                        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded text-ink-muted hover:bg-white hover:text-navy-950"
                      >
                        {cat.isVisible ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditCategory(cat)}
                        aria-label={`Rename ${cat.label}`}
                        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded text-navy-900 hover:bg-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(cat)}
                        aria-label={`Delete ${cat.label}`}
                        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Assigned Links inside Category */}
                  {totalCount === 0 ? (
                    <p className="px-4 py-3 text-xs text-ink-muted">
                      No pages assigned yet. Click <strong>+ Assign Link</strong> to add a Custom Page, Built-in Feature, or External Link.
                    </p>
                  ) : (
                    <ul role="list" className="divide-y divide-border-hairline">
                      {directChildren.map((child, idx) => {
                        const pageMeta = child.pageSlug ? pageMap.get(child.pageSlug) : undefined;
                        return (
                          <li
                            key={child.id}
                            className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs ${child.isVisible ? 'bg-white' : 'bg-slate-50 opacity-75'}`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-navy-950">{child.label}</span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                  {child.itemType === 'PAGE'
                                    ? 'Custom Page'
                                    : child.itemType === 'EXTERNAL_URL'
                                      ? 'External Link'
                                      : 'Built-in'}
                                </span>
                                {child.itemType === 'PAGE' && pageMeta && !pageMeta.isPublished && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                                    Draft Page
                                  </span>
                                )}
                                {!child.isVisible && (
                                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                                    Hidden
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">
                                {child.itemType === 'PAGE' ? `/${child.pageSlug}` : child.url}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => void moveSibling(directChildren, idx, -1)}
                                aria-label={`Move ${child.label} up`}
                                className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-ink-muted hover:bg-surface disabled:opacity-30"
                              >
                                <ArrowUp className="h-3 w-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === directChildren.length - 1}
                                onClick={() => void moveSibling(directChildren, idx, 1)}
                                aria-label={`Move ${child.label} down`}
                                className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-ink-muted hover:bg-surface disabled:opacity-30"
                              >
                                <ArrowDown className="h-3 w-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void toggleVisibility(child)}
                                aria-label={child.isVisible ? `Hide ${child.label}` : `Show ${child.label}`}
                                className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-ink-muted hover:bg-surface"
                              >
                                {child.isVisible ? <Eye className="h-3 w-3" aria-hidden="true" /> : <EyeOff className="h-3 w-3" aria-hidden="true" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditLink(child)}
                                aria-label={`Edit ${child.label}`}
                                className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-navy-900 hover:bg-surface"
                              >
                                <Edit3 className="h-3 w-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(child)}
                                aria-label={`Remove ${child.label} from ${cat.label}`}
                                className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}

                      {/* Assigned pages linked directly via headingId */}
                      {extraAssignedPages.map((pg) => (
                        <li key={`page-${pg.baseSlug}`} className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-navy-950">{pg.title}</span>
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-900">
                                Custom Page
                              </span>
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${pg.isPublished ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>
                                {pg.isPublished ? 'Live' : 'Draft'}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">/{pg.baseSlug}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRemoveLegacyHeadingAssignment(pg)}
                            aria-label={`Remove ${pg.title} from ${cat.label}`}
                            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Footer Settings */}
      <form onSubmit={handleSaveFooter} className="space-y-4 rounded border border-border-hairline bg-white p-5">
        <div className="border-b border-border-hairline pb-2">
          <h2 className="text-sm font-bold text-navy-950">Footer Settings — {journalAcronym}</h2>
          <p className="text-xs text-ink-muted">Customize the copyright line and extra footer links for {journalAcronym}.</p>
        </div>

        <div>
          <label htmlFor="journal-footer-copyright" className="block text-xs font-semibold">Custom Copyright Notice (optional)</label>
          <input
            id="journal-footer-copyright"
            value={footerConfig.copyrightText}
            onChange={(e) => setFooterConfig((prev) => ({ ...prev, copyrightText: e.target.value }))}
            placeholder={`© ${new Date().getFullYear()} ${journalAcronym}. All rights reserved.`}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Extra Footer Links</span>
            <button
              type="button"
              onClick={() =>
                setFooterConfig((prev) => ({
                  ...prev,
                  customLinks: [...prev.customLinks, { label: '', url: '', openInNewTab: false }],
                }))
              }
              className="inline-flex items-center gap-1 rounded border border-border-hairline px-2.5 py-1 text-[11px] font-semibold hover:bg-surface"
            >
              <Plus className="h-3 w-3" /> Add Link
            </button>
          </div>
          {footerConfig.customLinks.map((lnk, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <input
                value={lnk.label}
                onChange={(e) => {
                  const next = [...footerConfig.customLinks];
                  next[idx] = { ...lnk, label: e.target.value };
                  setFooterConfig((prev) => ({ ...prev, customLinks: next }));
                }}
                placeholder="Label"
                className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                value={lnk.url}
                onChange={(e) => {
                  const next = [...footerConfig.customLinks];
                  next[idx] = { ...lnk, url: e.target.value };
                  setFooterConfig((prev) => ({ ...prev, customLinks: next }));
                }}
                placeholder="/journals/slug/page or https://…"
                className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
              <label className="flex items-center gap-1 text-[11px]">
                <input
                  type="checkbox"
                  checked={lnk.openInNewTab}
                  onChange={(e) => {
                    const next = [...footerConfig.customLinks];
                    next[idx] = { ...lnk, openInNewTab: e.target.checked };
                    setFooterConfig((prev) => ({ ...prev, customLinks: next }));
                  }}
                />
                New tab
              </label>
              <button
                type="button"
                aria-label={`Remove footer link ${lnk.label || idx + 1}`}
                onClick={() =>
                  setFooterConfig((prev) => ({
                    ...prev,
                    customLinks: prev.customLinks.filter((_, i) => i !== idx),
                  }))
                }
                className="rounded p-1 text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save Footer Settings'}
          </button>
        </div>
      </form>

      {/* Menu Category Modal */}
      {modalMode === 'category' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSaveCategory} className="w-full max-w-md space-y-4 rounded-lg border border-border-hairline bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <h3 className="text-base font-bold text-navy-950">
                {editing ? 'Rename Menu Category' : 'Add Menu Category'}
              </h3>
              <button type="button" onClick={() => setModalMode(null)} className="rounded p-1 hover:bg-surface">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label htmlFor="cat-label" className="block text-xs font-semibold">Category Name *</label>
              <input
                id="cat-label"
                required
                value={categoryForm.label}
                onChange={(e) => setCategoryForm({ ...categoryForm, label: e.target.value })}
                placeholder="e.g. About, Publication, Editorial, Policies"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={categoryForm.isVisible}
                onChange={(e) => setCategoryForm({ ...categoryForm, isVisible: e.target.checked })}
              />
              Show category in navbar
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalMode(null)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                {saving ? 'Saving…' : editing ? 'Save Category' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Link Modal (Simple 3-choice flow) */}
      {modalMode === 'link' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSaveLink} className="w-full max-w-lg space-y-4 rounded-lg border border-border-hairline bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <h3 className="text-base font-bold text-navy-950">
                {editing ? 'Edit Menu Link' : 'Assign Link Under Menu Category'}
              </h3>
              <button type="button" onClick={() => setModalMode(null)} className="rounded p-1 hover:bg-surface">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="link-category" className="block text-xs font-semibold">Menu Category *</label>
                <select
                  id="link-category"
                  required
                  value={linkForm.parentId}
                  onChange={(e) => setLinkForm({ ...linkForm, parentId: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs font-medium"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="link-kind" className="block text-xs font-semibold">What do you want to link?</label>
                <select
                  id="link-kind"
                  value={linkForm.kind}
                  onChange={(e) => {
                    const kind = e.target.value as SimpleLinkKind;
                    setLinkForm((prev) => ({
                      ...prev,
                      kind,
                      label:
                        kind === 'PAGE'
                          ? pages.find((p) => p.baseSlug === prev.pageSlug)?.title || prev.label
                          : kind === 'BUILT_IN'
                            ? builtInFeatures.find((f) => f.url === prev.url)?.label || prev.label
                            : prev.label,
                    }));
                  }}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs font-medium"
                >
                  <option value="PAGE">Custom Page (from Custom Pages tab)</option>
                  <option value="BUILT_IN">Built-in Journal Feature (Issues, Board, Contact…)</option>
                  <option value="EXTERNAL_URL">External Website URL</option>
                </select>
              </div>

              {linkForm.kind === 'PAGE' && (
                <div>
                  <label htmlFor="link-page" className="block text-xs font-semibold">Select Custom Page *</label>
                  <select
                    id="link-page"
                    required
                    value={linkForm.pageSlug}
                    onChange={(e) => {
                      const slug = e.target.value;
                      const match = pages.find((p) => p.baseSlug === slug);
                      setLinkForm((prev) => ({
                        ...prev,
                        pageSlug: slug,
                        label: prev.label && editing ? prev.label : match?.title || prev.label,
                      }));
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  >
                    {pages.map((p) => (
                      <option key={p.baseSlug} value={p.baseSlug}>
                        {p.title} ({p.isPublished ? 'Published' : 'Draft'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {linkForm.kind === 'BUILT_IN' && (
                <div>
                  <label htmlFor="link-builtin" className="block text-xs font-semibold">Select Built-in Feature *</label>
                  <select
                    id="link-builtin"
                    required
                    value={linkForm.url}
                    onChange={(e) => {
                      const url = e.target.value;
                      const match = builtInFeatures.find((f) => f.url === url);
                      setLinkForm((prev) => ({
                        ...prev,
                        url,
                        label: prev.label && editing ? prev.label : match?.label || prev.label,
                      }));
                    }}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  >
                    {builtInFeatures.map((f) => (
                      <option key={f.url} value={f.url}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {linkForm.kind === 'EXTERNAL_URL' && (
                <div>
                  <label htmlFor="link-url" className="block text-xs font-semibold">Website URL *</label>
                  <input
                    id="link-url"
                    required
                    type="url"
                    value={linkForm.url}
                    onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })}
                    placeholder="https://example.org"
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
              )}

              <div>
                <label htmlFor="link-label" className="block text-xs font-semibold">Menu Label *</label>
                <input
                  id="link-label"
                  required
                  value={linkForm.label}
                  onChange={(e) => setLinkForm({ ...linkForm, label: e.target.value })}
                  placeholder="Text shown inside the dropdown"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={linkForm.isVisible}
                    onChange={(e) => setLinkForm({ ...linkForm, isVisible: e.target.checked })}
                  />
                  Visible in navbar
                </label>
                {linkForm.kind === 'EXTERNAL_URL' && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={linkForm.openInNewTab}
                      onChange={(e) => setLinkForm({ ...linkForm, openInNewTab: e.target.checked })}
                    />
                    Open in new tab
                  </label>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalMode(null)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Assign to Menu'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (confirmDelete.assignedPageCount ?? 0) > 0 ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-lg border border-border-hairline bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-navy-950">Category Contains {confirmDelete.assignedPageCount} Assigned Page(s)</h3>
            <p className="text-xs text-ink-muted">
              Deleting <strong>&ldquo;{confirmDelete.label}&rdquo;</strong> will NOT delete your page content. Choose what to do with assigned pages:
            </p>
            <div>
              <label htmlFor="reassign-cat" className="block text-xs font-semibold">Move pages to another category:</label>
              <select
                id="reassign-cat"
                value={reassignHeadingId}
                onChange={(e) => setReassignHeadingId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Select destination category…</option>
                {categories
                  .filter((c) => c.id !== confirmDelete.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfirmDelete(null)} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteConfirmed(true)}
                className="rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Unassign to Draft &amp; Delete
              </button>
              <button
                type="button"
                disabled={!reassignHeadingId}
                onClick={() => void handleDeleteConfirmed(false)}
                className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                Move &amp; Delete Category
              </button>
            </div>
          </div>
        </div>
      ) : (
        <ConfirmDialog
          open={Boolean(confirmDelete)}
          title={confirmDelete?.parentId ? 'Remove Menu Link' : 'Delete Menu Category'}
          message={`Remove "${confirmDelete?.label}" from ${journalAcronym}'s navigation? Underlying page content and journal data will NOT be deleted.`}
          confirmLabel="Remove"
          destructive
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => void handleDeleteConfirmed(false)}
        />
      )}
    </div>
  );
}
