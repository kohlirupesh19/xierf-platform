'use client';

import { apiRequest } from '@/lib/api';
import type { OperationalProfile } from '../types';
import type { TabMessages } from '../useTabMessages';

interface ProfileTabProps {
  journalId: string;
  profile: OperationalProfile;
  onProfileChange: (profile: OperationalProfile) => void;
  messages: TabMessages;
}

/** The parts of the journal description that the editorial team may change. */
export function ProfileTab({ journalId, profile, onProfileChange, messages }: ProfileTabProps) {
  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    await messages.run(async () => {
      await apiRequest(`/editorial/journals/${journalId}/operational-profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          shortDescription: profile.shortDescription || null,
          fullDescription: profile.fullDescription || null,
          aims: profile.aims || null,
          scope: profile.scope || null,
          editorialEmail: profile.editorialEmail || null,
          contactInfo: profile.contactInfo || null,
          submissionInstructions: profile.submissionInstructions || null,
          submissionNotice: profile.submissionNotice || null,
        }),
      });
      return 'Journal operational profile updated.';
    }, 'Failed to save journal profile.');
  }

  return (
    <form onSubmit={saveProfile} className="space-y-4 rounded border border-border-hairline bg-white p-6 text-xs">
      <div className="rounded border border-slate-200 bg-slate-50 p-3 text-slate-700">
        <strong>Protected platform fields (Super Admin only):</strong>{' '}
        {profile.name} ({profile.acronym}) · Status: {profile.status} · ISSN: {profile.issnPrint || '—'} / {profile.issnOnline || '—'}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block font-semibold">Editorial Email</label>
          <input type="email" value={profile.editorialEmail || ''} onChange={(e) => onProfileChange({ ...profile, editorialEmail: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block font-semibold">Submission Notice</label>
          <input value={profile.submissionNotice || ''} onChange={(e) => onProfileChange({ ...profile, submissionNotice: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold">Short Description</label>
          <textarea rows={2} value={profile.shortDescription || ''} onChange={(e) => onProfileChange({ ...profile, shortDescription: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold">Aims</label>
          <textarea rows={3} value={profile.aims || ''} onChange={(e) => onProfileChange({ ...profile, aims: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold">Scope &amp; Objectives</label>
          <textarea rows={4} value={profile.scope || ''} onChange={(e) => onProfileChange({ ...profile, scope: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold">Submission Instructions</label>
          <textarea rows={3} value={profile.submissionInstructions || ''} onChange={(e) => onProfileChange({ ...profile, submissionInstructions: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
        </div>
      </div>
      <button type="submit" className="rounded bg-navy-900 px-4 py-2 font-semibold text-white">
        Save Permitted Journal Profile
      </button>
    </form>
  );
}
