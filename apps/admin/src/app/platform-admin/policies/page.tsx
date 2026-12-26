'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError } from '@/lib/api';

interface PolicyRow {
  id: string;
  journalId: string | null;
  resourceType: string;
  reviewMode: 'NOTIFICATION_ONLY' | 'REVIEW_AFTER_PUBLICATION' | 'APPROVAL_REQUIRED' | 'RESTRICTED';
  requireReasonOnReject: boolean;
  defaultDeadlineDays: number;
  journal?: { id: string; acronym: string; name: string };
}

interface JournalOpt {
  id: string;
  acronym: string;
  name: string;
}

const MODES: Array<{ value: PolicyRow['reviewMode']; label: string }> = [
  { value: 'NOTIFICATION_ONLY', label: 'Mode A — Notification Only' },
  { value: 'REVIEW_AFTER_PUBLICATION', label: 'Mode B — Review After Publication' },
  { value: 'APPROVAL_REQUIRED', label: 'Mode C — Approval Required' },
  { value: 'RESTRICTED', label: 'Mode D — Restricted / Protected' },
];

export default function SupervisoryPoliciesPage() {
  const [globalPolicies, setGlobalPolicies] = useState<PolicyRow[]>([]);
  const [overrides, setOverrides] = useState<PolicyRow[]>([]);
  const [journals, setJournals] = useState<JournalOpt[]>([]);
  const [ovJournal, setOvJournal] = useState('');
  const [ovType, setOvType] = useState('VOLUME');
  const [ovMode, setOvMode] = useState<PolicyRow['reviewMode']>('APPROVAL_REQUIRED');
  const [ovDays, setOvDays] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{
        globalPolicies: PolicyRow[];
        journalOverrides: PolicyRow[];
        journals: JournalOpt[];
      }>('/supervisory/policies');
      setGlobalPolicies(res.globalPolicies);
      setOverrides(res.journalOverrides);
      setJournals(res.journals);
      if (!ovJournal && res.journals[0]) setOvJournal(res.journals[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load supervisory policies.');
    }
  }, [ovJournal]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateGlobal = async (p: PolicyRow, reviewMode: PolicyRow['reviewMode'], days: number) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/supervisory/policies', {
        method: 'PUT',
        body: JSON.stringify({
          journalId: null,
          resourceType: p.resourceType,
          reviewMode,
          defaultDeadlineDays: days,
          requireReasonOnReject: p.requireReasonOnReject,
        }),
      });
      setNotice(`Updated global policy for ${p.resourceType.replace(/_/g, ' ')}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save policy.');
    }
  };

  const addOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ovJournal) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/supervisory/policies', {
        method: 'PUT',
        body: JSON.stringify({
          journalId: ovJournal,
          resourceType: ovType,
          reviewMode: ovMode,
          defaultDeadlineDays: ovDays,
        }),
      });
      setNotice('Journal-specific policy override saved and audited.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save journal override.');
    }
  };

  return (
    <DashboardShell title="Publisher Review Policies" breadcrumb="Publisher Governance · Supervision Rules">
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <section className="mb-6 rounded-lg border border-border-hairline bg-white overflow-x-auto">
        <div className="flex items-center gap-2 border-b border-border-hairline px-5 py-3">
          <ShieldCheck className="h-4 w-4 text-gold-600" />
          <h2 className="text-sm font-bold text-navy-900">Publisher-Wide Default Review Modes</h2>
        </div>
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-border-hairline bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-5 py-2.5">Resource Type</th>
              <th className="px-4 py-2.5">Review Mode</th>
              <th className="px-4 py-2.5">Default Deadline (Days)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {globalPolicies.map((p) => (
              <tr key={p.id}>
                <td className="px-5 py-3 font-semibold text-navy-900">{p.resourceType.replace(/_/g, ' ')}</td>
                <td className="px-4 py-3">
                  <select
                    value={p.reviewMode}
                    onChange={(e) => void updateGlobal(p, e.target.value as PolicyRow['reviewMode'], p.defaultDeadlineDays)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {MODES.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    defaultValue={p.defaultDeadlineDays}
                    onBlur={(e) => {
                      const d = Math.max(1, Math.min(60, Number(e.target.value) || 5));
                      if (d !== p.defaultDeadlineDays) void updateGlobal(p, p.reviewMode, d);
                    }}
                    className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-lg border border-border-hairline bg-white p-5 space-y-4">
        <h2 className="text-sm font-bold text-navy-900">Journal-Specific Exceptions</h2>
        <form onSubmit={addOverride} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <div>
            <label className="block text-[11px] font-semibold">Journal</label>
            <select value={ovJournal} onChange={(e) => setOvJournal(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs">
              {journals.map((j) => (
                <option key={j.id} value={j.id}>{j.acronym}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold">Resource</label>
            <select value={ovType} onChange={(e) => setOvType(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs">
              {globalPolicies.map((p) => (
                <option key={p.resourceType} value={p.resourceType}>{p.resourceType.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold">Review Mode</label>
            <select value={ovMode} onChange={(e) => setOvMode(e.target.value as PolicyRow['reviewMode'])} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs">
              {MODES.map((m) => (
                <option key={m.value} value={m.value}>{m.value.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold">Deadline (Days)</label>
            <input type="number" min={1} max={60} value={ovDays} onChange={(e) => setOvDays(Number(e.target.value))} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs" />
          </div>
          <button type="submit" className="rounded-md bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800">
            Save Override
          </button>
        </form>

        <div className="divide-y divide-border-hairline rounded border border-border-hairline text-xs">
          {overrides.map((o) => (
            <div key={o.id} className="flex items-center justify-between px-4 py-2.5">
              <span>
                <strong className="font-mono text-navy-900">{o.journal?.acronym}</strong> — {o.resourceType.replace(/_/g, ' ')}
              </span>
              <span className="font-semibold text-slate-700">
                {o.reviewMode.replace(/_/g, ' ')} ({o.defaultDeadlineDays}d)
              </span>
            </div>
          ))}
          {overrides.length === 0 && (
            <p className="px-4 py-5 text-center text-ink-muted">No journal-specific policy overrides configured yet.</p>
          )}
        </div>
      </section>
    </DashboardShell>
  );
}
