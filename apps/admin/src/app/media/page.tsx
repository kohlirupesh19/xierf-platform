'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Trash2, Upload } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useJournal } from '@/components/JournalContext';
import { apiRequest, ApiError, formatBytes, formatDateTime, isAbortError, uploadMediaFile } from '@/lib/api';

interface MediaItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  visibility: 'PUBLIC' | 'PRIVATE';
  referenceCount: number;
  url: string;
  uploadedBy: string | null;
  createdAt: string;
}

export default function MediaLibraryPage() {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);

  const { selectedJournal, selectedJournalId } = useJournal();

  const load = useCallback(async (signal?: AbortSignal) => {
    const qs = selectedJournalId ? `?journalId=${encodeURIComponent(selectedJournalId)}` : '';
    try {
      const res = await apiRequest<{ data: MediaItem[] }>(`/admin/media${qs}`, { signal });
      setItems(res.data);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Files could not be loaded.');
    }
  }, [selectedJournalId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      await uploadMediaFile(file, { visibility, journalId: selectedJournalId });
      setSuccess(`Uploaded ${file.name} (${visibility})${selectedJournal ? ` to ${selectedJournal.acronym}` : ''}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setError(null);
    try {
      await apiRequest(`/admin/media/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccess('Unused file deleted.');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
      setDeleteTarget(null);
    }
  }

  return (
    <DashboardShell
      title="Media Library"
      breadcrumb="Storage"
      actions={
        <div className="flex items-center gap-2">
          <select value={visibility} onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
            <option value="PUBLIC">Public (Published PDFs/Images)</option>
            <option value="PRIVATE">Private (Admin Only)</option>
          </select>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
            <Upload className="h-4 w-4" />
            <span>{uploading ? 'Uploading…' : 'Upload File'}</span>
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void handleUpload(e)} />
          </label>
        </div>
      }
    >
      <p className="mb-4 text-xs text-ink-muted">
        All uploads are validated via file signature (magic bytes). Only verified PDF, PNG, JPEG, and WebP files up to 25 MB are accepted. Files are stored under server-generated UUID keys.
      </p>
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      <div className="table-wrapper rounded border border-border-hairline bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border-hairline bg-surface text-xs uppercase text-ink-muted">
              <th className="px-4 py-3 font-semibold">File Name</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Size</th>
              <th className="px-4 py-3 font-semibold">Visibility</th>
              <th className="px-4 py-3 font-semibold">Links</th>
              <th className="px-4 py-3 font-semibold">Uploaded</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {items.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-ink-muted">No files uploaded yet.</td></tr>
            ) : (
              items.map((f) => (
                <tr key={f.id}>
                  <td className="px-4 py-3 font-medium text-navy-900">{f.originalName}</td>
                  <td className="px-4 py-3 text-xs font-mono text-ink-muted">{f.mimeType}</td>
                  <td className="px-4 py-3 text-xs">{formatBytes(f.sizeBytes)}</td>
                  <td className="px-4 py-3 text-xs font-semibold">{f.visibility}</td>
                  <td className="px-4 py-3 text-xs">{f.referenceCount}</td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{formatDateTime(f.createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="rounded border border-border-hairline p-1.5 text-navy-900" title="Open">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <button type="button" disabled={f.referenceCount > 0} onClick={() => setDeleteTarget(f)} className="rounded border border-red-200 p-1.5 text-red-700 disabled:opacity-30" title="Delete unused file">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
        title="Delete Media File?"
        message={`Permanently delete "${deleteTarget?.originalName}" from storage?`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </DashboardShell>
  );
}
