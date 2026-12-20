'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderTree,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { JournalPageRecord } from '@/components/JournalPagesManager';
import { apiRequest, ApiError, WEBSITE_URL } from '@/lib/api';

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

export function JournalNavigationBuilder({
  journalId,
  journalSlug,
  journalAcronym,
  pages,
}: {
  journalId: string;
  journalSlug: string;
  journalAcronym: string;
  pages: JournalPageRecord[];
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
  const [editing, setEditing] = useState<NavItemRecord | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<NavItemRecord | null>(null);
  const [reassignHeadingId, setReassignHeadingId] = useState('');

  const [form, setForm] = useState({
    label: '',
    itemType: 'PAGE' as NavItemRecord['itemType'],
    url: '',
    pageSlug: '',
    parentId: '',
    isVisible: true,
    openInNewTab: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        data: NavItemRecord[];
        footerConfig: { copyrightText?: string | null; customLinks?: FooterCustomLink[] } | null;
      }>(`/admin/journals/${journalId}/navigation`);
      setItems(res.data || []);
      setFooterConfig({
        copyrightText: res.footerConfig?.copyrightText || '',
        customLinks: res.footerConfig?.customLinks || [],
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load navigation');
    } finally {
      setLoading(false);
    }
  }, [journalId]);

  useEffect(() => {
    void load();
  }, [load]);

  const systemRoutes = useMemo(() => {
    const base = `/journals/${journalSlug}`;
    return [
      { label: 'Journal Home', url: base },
      { label: 'About', url: `${base}/about` },
      { label: 'Aims & Scope', url: `${base}/aim-and-scope` },
      { label: 'Editorial Board', url: `${base}/editorial-board` },
      { label: 'Current Issue', url: `${base}/current-issue` },
      { label: 'Archives', url: `${base}/archives` },
      { label: 'Articles', url: `${base}/articles` },
      { label: 'Author Guidelines', url: `${base}/author-guidelines` },
      { label: 'Policies Index', url: `${base}/policies` },
      { label: 'APC', url: `${base}/apc` },
      { label: 'Submission Info', url: `${base}/submission` },
      { label: 'Contact', url: `${base}/contact` },
    ];
  }, [journalSlug]);

  // Build ordered flat tree with depth for intuitive nested editing
  const flatTree = useMemo(() => {
    const byParent = new Map<string | null, NavItemRecord[]>();
    for (const item of items) {
      const key = item.parentId || null;
      const list = byParent.get(key) ?? [];
      list.push(item);
      byParent.set(key, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.displayOrder - b.displayOrder);
    }

    const out: Array<{ item: NavItemRecord; depth: number; siblings: NavItemRecord[]; indexInSiblings: number }> = [];
    function walk(parentId: string | null, depth: number) {
      const list = byParent.get(parentId) ?? [];
      list.forEach((item, idx) => {
        out.push({ item, depth, siblings: list, indexInSiblings: idx });
        if (depth < 3) walk(item.id, depth + 1);
      });
    }
    walk(null, 0);
    return out;
  }, [items]);

  function openCreate(parentId = '') {
    setEditing(null);
    setForm({
      label: '',
      itemType: 'PAGE',
      url: '',
      pageSlug: pages[0]?.baseSlug || '',
      parentId,
      isVisible: true,
      openInNewTab: false,
    });
    setShowModal(true);
  }

  function openEdit(item: NavItemRecord) {
    setEditing(item);
    setForm({
      label: item.label,
      itemType: item.itemType,
      url: item.url || '',
      pageSlug: item.pageSlug || '',
      parentId: item.parentId || '',
      isVisible: item.isVisible,
      openInNewTab: item.openInNewTab,
    });
    setShowModal(true);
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
          ? `Navigation rebuilt for ${journalAcronym} with subpages nested under About, Author Guidelines, and Policies.`
          : `Starter navigation created for ${journalAcronym}. You can now rename, reorder, hide, delete, or add dropdowns.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to initialize navigation');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);

    const payload = {
      label: form.label.trim(),
      itemType: form.itemType,
      url:
        form.itemType === 'HOME'
          ? `/journals/${journalSlug}`
          : form.itemType === 'PAGE'
            ? null
            : form.url.trim() || null,
      pageSlug: form.itemType === 'PAGE' ? form.pageSlug || null : null,
      parentId: form.parentId || null,
      isVisible: form.isVisible,
      openInNewTab: form.openInNewTab,
      ...(editing ? {} : { displayOrder: items.length * 10 + 10 }),
    };

    try {
      if (editing) {
        await apiRequest(`/admin/journals/${journalId}/navigation/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccess(`Updated "${payload.label}" and synced with live website.`);
      } else {
        await apiRequest(`/admin/journals/${journalId}/navigation`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccess(`Added "${payload.label}" to ${journalAcronym} navigation.`);
      }
      setShowModal(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save navigation item');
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
      await load();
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
      setSuccess('Navigation order updated.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder');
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
      setSuccess(`Removed "${target.label}" from navigation.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete item');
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
      setSuccess(`Footer configuration saved for ${journalAcronym} and synced with live website.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save footer');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && <div className="rounded border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">{error}</div>}
      {success && <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{success}</div>}

      {/* Navigation Manager Card */}
      <section className="rounded border border-border-hairline bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-navy-950">
              <FolderTree className="h-4 w-4" /> Navigation Manager — {journalAcronym}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Fully rename, reorder, hide, delete, or nest ANY core tab, dropdown menu, subpage, or external link.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (window.confirm(`Rebuild ${journalAcronym}'s navigation tree so subpages nest cleanly under About, Author Guidelines, and Policies? (All page content & records are preserved.)`)) {
                    void handleSeedDefaults(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" /> Re-sync Hierarchy
              </button>
            )}
            <a
              href={`${WEBSITE_URL}/journals/${journalSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded border border-border-hairline px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-surface"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Preview Live
            </a>
            <button
              type="button"
              onClick={() => openCreate('')}
              className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add Navigation Item
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-ink-muted">Loading navigation tree…</p>
        ) : items.length === 0 ? (
          <div className="rounded border border-dashed border-slate-300 bg-surface p-8 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-navy-900" />
            <h3 className="mt-2 text-sm font-bold text-navy-950">No custom navigation saved yet</h3>
            <p className="mx-auto mt-1 max-w-lg text-xs text-ink-muted">
              Right now {journalAcronym} uses the automatic default navbar. Click below to load the starter tabs into the database so you can freely rename, reorder, nest, hide, or remove any tab.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSeedDefaults()}
              className="mt-4 inline-flex items-center gap-1.5 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" /> Initialize Starter Navigation
            </button>
          </div>
        ) : (
          <div className="divide-y divide-border-hairline rounded border border-border-hairline">
            {flatTree.map(({ item, depth, siblings, indexInSiblings }) => (
              <div
                key={item.id}
                style={{ paddingLeft: `${12 + depth * 26}px` }}
                className={`flex flex-wrap items-center justify-between gap-3 py-2.5 pr-3 text-xs ${
                  item.isVisible ? 'bg-white' : 'bg-slate-50 opacity-75'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {depth > 0 && <span className="font-mono text-slate-400">└─</span>}
                    <span className="font-semibold text-navy-950">{item.label}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-700">
                      {item.itemType.replace(/_/g, ' ')}
                    </span>
                    {!item.isVisible && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                        Hidden
                      </span>
                    )}
                    {(item.assignedPageCount ?? 0) > 0 && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-800">
                        {item.assignedPageCount} page(s)
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">
                    {item.itemType === 'PAGE' ? `Page: /${item.pageSlug || ''}` : item.url || '(dropdown container)'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={indexInSiblings === 0}
                    onClick={() => void moveSibling(siblings, indexInSiblings, -1)}
                    title="Move up"
                    className="rounded p-1 text-ink-muted hover:bg-surface disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={indexInSiblings === siblings.length - 1}
                    onClick={() => void moveSibling(siblings, indexInSiblings, 1)}
                    title="Move down"
                    className="rounded p-1 text-ink-muted hover:bg-surface disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  {depth < 2 && (
                    <button
                      type="button"
                      onClick={() => openCreate(item.id)}
                      title="Add child / sub-item"
                      className="inline-flex items-center gap-1 rounded border border-border-hairline px-2 py-1 text-[10px] font-semibold text-navy-900 hover:bg-surface"
                    >
                      <Plus className="h-3 w-3" /> Sub-item
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleVisibility(item)}
                    title={item.isVisible ? 'Hide from navbar' : 'Show in navbar'}
                    className="rounded p-1 text-ink-muted hover:bg-surface hover:text-navy-950"
                  >
                    {item.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    title="Edit item"
                    className="rounded p-1 text-navy-900 hover:bg-surface"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(item)}
                    title="Remove from navigation"
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Footer Manager Card */}
      <form onSubmit={handleSaveFooter} className="space-y-4 rounded border border-border-hairline bg-white p-5">
        <div className="border-b border-border-hairline pb-2">
          <h2 className="text-sm font-bold text-navy-950">Footer Manager — {journalAcronym}</h2>
          <p className="text-xs text-ink-muted">Customize the journal-specific footer copyright line and custom links (independent from XIERF footer).</p>
        </div>

        <div>
          <label className="block text-xs font-semibold">Custom Copyright Notice (optional)</label>
          <input
            value={footerConfig.copyrightText}
            onChange={(e) => setFooterConfig((prev) => ({ ...prev, copyrightText: e.target.value }))}
            placeholder={`© ${new Date().getFullYear()} ${journalAcronym}. All rights reserved.`}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold">Custom Footer Links</label>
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
                onClick={() =>
                  setFooterConfig((prev) => ({
                    ...prev,
                    customLinks: prev.customLinks.filter((_, i) => i !== idx),
                  }))
                }
                className="rounded p-1 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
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

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSaveItem} className="w-full max-w-lg space-y-4 rounded-lg border border-border-hairline bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <h3 className="text-base font-bold text-navy-950">
                {editing ? 'Edit Navigation Item' : 'Add Navigation Item'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="rounded p-1 hover:bg-surface">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold">Navigation Label *</label>
                <input
                  required
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="e.g. Research Resources, About the Journal…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold">Item Type</label>
                  <select
                    value={form.itemType}
                    onChange={(e) => setForm({ ...form, itemType: e.target.value as NavItemRecord['itemType'] })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="PAGE">Internal Journal Page</option>
                    <option value="SYSTEM_ROUTE">System Route (Issues/Board/etc.)</option>
                    <option value="DROPDOWN">Dropdown Container</option>
                    <option value="EXTERNAL_URL">External URL / Custom Link</option>
                    <option value="HOME">Journal Home</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold">Parent Menu (for nesting)</label>
                  <select
                    value={form.parentId}
                    onChange={(e) => setForm({ ...form, parentId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Top-Level Navbar</option>
                    {items
                      .filter((it) => it.id !== editing?.id)
                      .map((it) => (
                        <option key={it.id} value={it.id}>
                          Under: {it.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {form.itemType === 'PAGE' && (
                <div>
                  <label className="block text-xs font-semibold">Select Journal Page</label>
                  <select
                    value={form.pageSlug}
                    onChange={(e) => setForm({ ...form, pageSlug: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  >
                    {pages.map((p) => (
                      <option key={p.baseSlug} value={p.baseSlug}>
                        {p.title} (/{p.baseSlug})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {form.itemType === 'SYSTEM_ROUTE' && (
                <div>
                  <label className="block text-xs font-semibold">System Route</label>
                  <select
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Select route…</option>
                    {systemRoutes.map((r) => (
                      <option key={r.url} value={r.url}>
                        {r.label} ({r.url})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(form.itemType === 'EXTERNAL_URL' || form.itemType === 'DROPDOWN') && (
                <div>
                  <label className="block text-xs font-semibold">
                    {form.itemType === 'DROPDOWN' ? 'Optional Link URL when clicked' : 'URL *'}
                  </label>
                  <input
                    required={form.itemType === 'EXTERNAL_URL'}
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                    placeholder={form.itemType === 'DROPDOWN' ? `/journals/${journalSlug}/policies` : 'https://… or /journals/…'}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.isVisible} onChange={(e) => setForm({ ...form, isVisible: e.target.checked })} />
                  Visible in Navbar
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.openInNewTab} onChange={(e) => setForm({ ...form, openInNewTab: e.target.checked })} />
                  Open in New Tab
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (confirmDelete.assignedPageCount ?? 0) > 0 ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-lg border border-border-hairline bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-navy-950">Heading Contains {confirmDelete.assignedPageCount} Custom Page(s)</h3>
            <p className="text-xs text-ink-muted">
              Deleting <strong>&ldquo;{confirmDelete.label}&rdquo;</strong> will NOT silently delete its assigned pages. Choose what to do with them:
            </p>
            <div>
              <label className="block text-xs font-semibold">Move pages to another heading:</label>
              <select
                value={reassignHeadingId}
                onChange={(e) => setReassignHeadingId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Select destination heading…</option>
                {items
                  .filter((it) => !it.parentId && it.id !== confirmDelete.id)
                  .map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.label}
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
                Move &amp; Delete Heading
              </button>
            </div>
          </div>
        </div>
      ) : (
        <ConfirmDialog
          open={Boolean(confirmDelete)}
          title="Remove Navigation Item"
          message={`Remove "${confirmDelete?.label}" (and any nested sub-items) from ${journalAcronym}'s navigation? Underlying pages and editorial records will NOT be deleted.`}
          confirmLabel="Remove"
          destructive
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => void handleDeleteConfirmed(false)}
        />
      )}
    </div>
  );
}
