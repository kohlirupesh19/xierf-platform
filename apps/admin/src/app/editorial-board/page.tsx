'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { EDITORIAL_ROLE_LABELS, type EditorialRole } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { apiRequest, ApiError, isAbortError, uploadMediaFile } from '@/lib/api';

interface Member {
  id: string;
  fullName: string;
  photoFileId: string | null;
  photoUrl: string | null;
  academicDesignation: string | null;
  department: string | null;
  institution: string | null;
  country: string | null;
  biography: string | null;
  researchInterests: string[];
  orcidUrl: string | null;
  institutionalProfileUrl: string | null;
  publicEmail: string | null;
  role: EditorialRole;
  displayOrder: number;
  isActive: boolean;
  isPublished: boolean;
}

export default function EditorialBoardPage() {
  const { selectedJournal, selectedJournalId } = useJournal();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<EditorialRole>('EDITORIAL_BOARD_MEMBER');
  const [academicDesignation, setAcademicDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [institution, setInstitution] = useState('');
  const [country, setCountry] = useState('');
  const [biography, setBiography] = useState('');
  const [interests, setInterests] = useState('');
  const [orcidUrl, setOrcidUrl] = useState('');
  const [institutionalProfileUrl, setInstitutionalProfileUrl] = useState('');
  const [publicEmail, setPublicEmail] = useState('');
  const [photoFileId, setPhotoFileId] = useState<string | null>(null);
  const [displayOrder, setDisplayOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [isPublished, setIsPublished] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const qs = selectedJournalId ? `?journalId=${encodeURIComponent(selectedJournalId)}` : '';
      const res = await apiRequest<{ data: Member[] }>(`/admin/editorial-board${qs}`, { signal });
      setMembers(res.data);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Board members could not be loaded.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [selectedJournalId]);

  useEffect(() => {
    const controller = new AbortController();
    setFormOpen(false);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function openNew() {
    setEditing(null);
    setFullName('');
    setRole('EDITORIAL_BOARD_MEMBER');
    setAcademicDesignation('');
    setDepartment('');
    setInstitution('');
    setCountry('');
    setBiography('');
    setInterests('');
    setOrcidUrl('');
    setInstitutionalProfileUrl('');
    setPublicEmail('');
    setPhotoFileId(null);
    setDisplayOrder(String(members.length));
    setIsActive(true);
    setIsPublished(false);
    setFormOpen(true);
  }

  function openEdit(m: Member) {
    setEditing(m);
    setFullName(m.fullName);
    setRole(m.role);
    setAcademicDesignation(m.academicDesignation || '');
    setDepartment(m.department || '');
    setInstitution(m.institution || '');
    setCountry(m.country || '');
    setBiography(m.biography || '');
    setInterests(m.researchInterests.join(', '));
    setOrcidUrl(m.orcidUrl || '');
    setInstitutionalProfileUrl(m.institutionalProfileUrl || '');
    setPublicEmail(m.publicEmail || '');
    setPhotoFileId(m.photoFileId);
    setDisplayOrder(String(m.displayOrder));
    setIsActive(m.isActive);
    setIsPublished(m.isPublished);
    setFormOpen(true);
  }

  async function handlePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const up = await uploadMediaFile(file, { visibility: 'PUBLIC', expectedKind: 'image', journalId: selectedJournalId });
      setPhotoFileId(up.id);
      setSuccess('Profile photo uploaded.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Photo upload failed');
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const payload = {
      fullName,
      role,
      academicDesignation: academicDesignation || null,
      department: department || null,
      institution: institution || null,
      country: country || null,
      biography: biography || null,
      researchInterests: interests.split(',').map((s) => s.trim()).filter(Boolean),
      orcidUrl: orcidUrl || null,
      institutionalProfileUrl: institutionalProfileUrl || null,
      publicEmail: publicEmail || null,
      photoFileId,
      displayOrder: Number(displayOrder) || 0,
      isActive,
      // On a journal's board the appointment decides; the profile's own flag covers the publisher-wide page.
      ...(editing && selectedJournalId ? {} : { isPublished }),
    };
    const saveAppointment = (memberId: string) =>
      apiRequest('/admin/editorial-board/assignments', {
        method: 'POST',
        body: JSON.stringify({
          journalId: selectedJournalId,
          memberId,
          role,
          displayOrder: Number(displayOrder) || 0,
          isPublished,
        }),
      });
    try {
      if (editing) {
        await apiRequest(`/admin/editorial-board/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (selectedJournalId) await saveAppointment(editing.id);
        setSuccess('Editorial member updated.');
      } else {
        const created = await apiRequest<{ id: string }>('/admin/editorial-board', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (selectedJournalId && created?.id) {
          await saveAppointment(created.id);
        }
        setSuccess(
          selectedJournal
            ? `Editorial member added and assigned to ${selectedJournal.acronym}.`
            : 'Editorial member added.',
        );
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Save failed');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      if (selectedJournalId) {
        await apiRequest(`/admin/editorial-board/assignments/${selectedJournalId}/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        setSuccess(`Removed ${deleteTarget.fullName} from ${selectedJournal?.acronym} (shared profile preserved).`);
      } else {
        await apiRequest(`/admin/editorial-board/${deleteTarget.id}`, { method: 'DELETE' });
        setSuccess('Member removed.');
      }
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
    }
  }

  return (
    <DashboardShell
      title="Editorial Board Management"
      breadcrumb="People & Governance"
      actions={
        <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
          <Plus className="h-4 w-4" /> Add Member
        </button>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {formOpen && (
        <form onSubmit={handleSave} className="mb-6 rounded border border-border-hairline bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900">{editing ? 'Edit Member' : 'Add Editorial Board Member'}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold">Full Name *</label>
              <input required type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Editorial Role *</label>
              <select value={role} onChange={(e) => setRole(e.target.value as EditorialRole)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {Object.entries(EDITORIAL_ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Academic Designation</label>
              <input type="text" value={academicDesignation} onChange={(e) => setAcademicDesignation(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Department</label>
              <input type="text" value={department} onChange={(e) => setDepartment(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Institution</label>
              <input type="text" value={institution} onChange={(e) => setInstitution(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Country</label>
              <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">ORCID URL</label>
              <input type="url" value={orcidUrl} onChange={(e) => setOrcidUrl(e.target.value)} placeholder="https://orcid.org/..." className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Institutional Profile URL</label>
              <input type="url" value={institutionalProfileUrl} onChange={(e) => setInstitutionalProfileUrl(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Public Email (optional)</label>
              <input type="email" value={publicEmail} onChange={(e) => setPublicEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold">Research Interests (comma-separated)</label>
              <input type="text" value={interests} onChange={(e) => setInterests(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Display Order</label>
              <input type="number" min={0} value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold">Biography</label>
              <textarea rows={3} value={biography} onChange={(e) => setBiography(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-3 flex flex-wrap items-center gap-6">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-border-hairline bg-surface px-3 py-2 text-xs font-semibold">
                <Upload className="h-3.5 w-3.5" />
                <span>{photoFileId ? 'Replace Photo' : 'Upload Photo'}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void handlePhoto(e)} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Active member
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
                Show on the public website
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Save Profile</button>
          </div>
        </form>
      )}

      <div className="table-wrapper rounded border border-border-hairline bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border-hairline bg-surface text-xs uppercase text-ink-muted">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Institution</th>
              <th className="px-4 py-3 font-semibold">Order</th>
              <th className="px-4 py-3 font-semibold">Public website</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-muted">Loading editorial board…</td></tr>
            ) : members.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-muted">No editorial members added yet. Public page displays an announcement notice.</td></tr>
            ) : (
              members.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-semibold text-navy-900">{m.fullName}</td>
                  <td className="px-4 py-3 text-xs">{EDITORIAL_ROLE_LABELS[m.role]}</td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{[m.institution, m.country].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-4 py-3 text-xs">{m.displayOrder}</td>
                  <td className="px-4 py-3 text-xs">{!m.isActive ? 'Inactive' : m.isPublished ? 'Shown' : 'Hidden'}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => openEdit(m)} className="rounded border border-border-hairline p-1.5"><Pencil className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => setDeleteTarget(m)} className="rounded border border-red-200 p-1.5 text-red-700"><Trash2 className="h-3.5 w-3.5" /></button>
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
        title="Remove Editorial Member?"
        message={`Remove "${deleteTarget?.fullName}" from the editorial board directory?`}
        confirmLabel="Remove"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </DashboardShell>
  );
}
