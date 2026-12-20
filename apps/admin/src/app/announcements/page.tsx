'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { ANNOUNCEMENT_TYPE_LABELS, type AnnouncementType } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface Announcement {
  id: string;
  type: AnnouncementType;
  title: string;
  description: string;
  linkUrl: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  priority: number;
  isPublished: boolean;
}

export default function AnnouncementsPage() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [type, setType] = useState<AnnouncementType>('CALL_FOR_PAPERS');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [priority, setPriority] = useState('0');
  const [isPublished, setIsPublished] = useState(true);

  const load = useCallback(async () => {
    const res = await apiRequest<{ data: Announcement[] }>('/admin/announcements');
    setItems(res.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setType('CALL_FOR_PAPERS');
    setTitle('');
    setDescription('');
    setLinkUrl('');
    setStartsAt('');
    setExpiresAt('');
    setPriority('0');
    setIsPublished(true);
    setFormOpen(true);
  }

  function openEdit(a: Announcement) {
    setEditing(a);
    setType(a.type);
    setTitle(a.title);
    setDescription(a.description);
    setLinkUrl(a.linkUrl || '');
    setStartsAt(a.startsAt ? a.startsAt.slice(0, 10) : '');
    setExpiresAt(a.expiresAt ? a.expiresAt.slice(0, 10) : '');
    setPriority(String(a.priority));
    setIsPublished(a.isPublished);
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const payload = {
      type,
      title,
      description,
      linkUrl: linkUrl || null,
      startsAt: startsAt || null,
      expiresAt: expiresAt || null,
      priority: Number(priority) || 0,
      isPublished,
    };
    try {
      if (editing) {
        await apiRequest(`/admin/announcements/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccess('Announcement updated.');
      } else {
        await apiRequest('/admin/announcements', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccess('Announcement created.');
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Save failed');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await apiRequest(`/admin/announcements/${deleteTarget.id}`, { method: 'DELETE' });
    setDeleteTarget(null);
    setSuccess('Announcement deleted.');
    await load();
  }

  return (
    <DashboardShell
      title="Announcements"
      breadcrumb="Content"
      actions={
        <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
          <Plus className="h-4 w-4" /> New Announcement
        </button>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {formOpen && (
        <form onSubmit={handleSave} className="mb-6 rounded border border-border-hairline bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900">{editing ? 'Edit Announcement' : 'Create Announcement'}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold">Type</label>
              <select value={type} onChange={(e) => setType(e.target.value as AnnouncementType)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {Object.entries(ANNOUNCEMENT_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Title *</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold">Description *</label>
              <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">External Link URL (optional)</label>
              <input type="url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Start Date</label>
              <input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Expiration Date</label>
              <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Display Priority (0–100)</label>
              <input type="number" min={0} max={100} value={priority} onChange={(e) => setPriority(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2 pt-5">
              <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
              Active &amp; visible on homepage
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Save Announcement</button>
          </div>
        </form>
      )}

      <div className="table-wrapper rounded border border-border-hairline bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border-hairline bg-surface text-xs uppercase text-ink-muted">
              <th className="px-4 py-3 font-semibold">Title</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Window</th>
              <th className="px-4 py-3 font-semibold">Priority</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {items.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-muted">No announcements created yet.</td></tr>
            ) : (
              items.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-semibold text-navy-900">{a.title}</td>
                  <td className="px-4 py-3 text-xs">{ANNOUNCEMENT_TYPE_LABELS[a.type]}</td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{formatDateOnly(a.startsAt)} &rarr; {formatDateOnly(a.expiresAt)}</td>
                  <td className="px-4 py-3 text-xs">{a.priority}</td>
                  <td className="px-4 py-3"><StatusBadge status={a.isPublished ? 'ACTIVE' : 'DRAFT'} /></td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => openEdit(a)} className="rounded border border-border-hairline p-1.5"><Pencil className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => setDeleteTarget(a)} className="rounded border border-red-200 p-1.5 text-red-700"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Announcement?"
        message={`Delete "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </DashboardShell>
  );
}
