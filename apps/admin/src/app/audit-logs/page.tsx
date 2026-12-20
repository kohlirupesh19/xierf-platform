'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError, formatDateTime } from '@/lib/api';

interface AuditLogEntry {
  id: string;
  actorEmail: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: string;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [action, setAction] = useState('');
  const [actorEmail, setActorEmail] = useState('');
  const [outcome, setOutcome] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const sp = new URLSearchParams();
      if (action.trim()) sp.set('action', action.trim());
      if (actorEmail.trim()) sp.set('actorEmail', actorEmail.trim());
      if (outcome) sp.set('outcome', outcome);
      const res = await apiRequest<{ data: AuditLogEntry[] }>(`/admin/audit-logs?${sp.toString()}`);
      setLogs(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load audit logs');
    }
  }, [action, actorEmail, outcome]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <DashboardShell title="Security Audit Logs" breadcrumb="Security & Compliance">
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      <div className="mb-4 grid grid-cols-1 gap-3 rounded border border-border-hairline bg-white p-3 sm:grid-cols-3">
        <input type="search" value={action} onChange={(e) => setAction(e.target.value)} placeholder="Filter by action (e.g. issue.published)" className="rounded border border-slate-300 px-3 py-2 text-sm" />
        <input type="search" value={actorEmail} onChange={(e) => setActorEmail(e.target.value)} placeholder="Filter by actor email" className="rounded border border-slate-300 px-3 py-2 text-sm" />
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-sm">
          <option value="">All outcomes</option>
          <option value="SUCCESS">Success</option>
          <option value="FAILURE">Failure</option>
          <option value="DENIED">Denied</option>
        </select>
      </div>

      <div className="table-wrapper rounded border border-border-hairline bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
              <th className="px-4 py-3 font-semibold">Timestamp</th>
              <th className="px-4 py-3 font-semibold">Actor</th>
              <th className="px-4 py-3 font-semibold">Action</th>
              <th className="px-4 py-3 font-semibold">Resource</th>
              <th className="px-4 py-3 font-semibold">IP</th>
              <th className="px-4 py-3 font-semibold">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {logs.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-muted">No matching audit events found.</td></tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-muted">{formatDateTime(l.createdAt)}</td>
                  <td className="px-4 py-2.5 font-medium">{l.actorEmail || 'system'}</td>
                  <td className="px-4 py-2.5 font-mono">{l.action}</td>
                  <td className="px-4 py-2.5 text-ink-muted">{l.resourceType}{l.resourceId ? ` (${l.resourceId.slice(0, 8)}…)` : ''}</td>
                  <td className="px-4 py-2.5 font-mono text-ink-muted">{l.ipAddress || '—'}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={l.outcome} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
