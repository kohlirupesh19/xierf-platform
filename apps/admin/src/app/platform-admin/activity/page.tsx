'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError, formatDateTime } from '@/lib/api';

interface ActivityEvent {
  id: string;
  actorEmail: string | null;
  actorRole: string | null;
  resourceType: string;
  resourceTitle: string | null;
  reviewRequestId: string | null;
  action: string;
  summary: string;
  createdAt: string;
  journal: { id: string; acronym: string; name: string } | null;
}

export default function ActivityTimelinePage() {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [resourceType, setResourceType] = useState('ALL');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = resourceType !== 'ALL' ? `?resourceType=${encodeURIComponent(resourceType)}` : '';
      const res = await apiRequest<{ data: ActivityEvent[] }>(`/supervisory/activity${qs}`);
      setEvents(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load activity timeline.');
    }
  }, [resourceType]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <DashboardShell title="Editorial Activity Timeline" breadcrumb="Editorial Oversight · Immutable History">
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      <div className="mb-4 flex items-center gap-2 rounded-lg border border-border-hairline bg-white p-3 text-xs">
        <span className="font-semibold text-navy-900">Filter by Resource:</span>
        <select value={resourceType} onChange={(e) => setResourceType(e.target.value)} className="rounded border border-slate-200 px-2.5 py-1.5">
          <option value="ALL">All Types</option>
          <option value="VOLUME">Volumes</option>
          <option value="ISSUE">Issues</option>
          <option value="ARTICLE">Articles</option>
          <option value="SPECIAL_ISSUE">Special Issues</option>
          <option value="CALL_FOR_PAPERS">Calls for Papers</option>
          <option value="JOURNAL_PAGE">Journal Pages</option>
          <option value="JOURNAL_POLICY">Journal Policies</option>
        </select>
      </div>

      <div className="divide-y divide-border-hairline rounded-lg border border-border-hairline bg-white">
        {events.map((ev) => (
          <div key={ev.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 text-xs">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {ev.journal && <span className="font-mono font-bold text-navy-900">{ev.journal.acronym}</span>}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                  {ev.resourceType.replace(/_/g, ' ')}
                </span>
                <span className="font-semibold text-navy-900">{ev.summary}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-ink-muted">
                {ev.actorEmail || 'System'} ({ev.actorRole || 'SYSTEM'}) · {ev.action} · {formatDateTime(ev.createdAt)}
              </div>
            </div>
            {ev.reviewRequestId && (
              <Link
                href={`/platform-admin/reviews/${ev.reviewRequestId}`}
                className="shrink-0 rounded border border-border-hairline px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
              >
                Open Review →
              </Link>
            )}
          </div>
        ))}
        {events.length === 0 && (
          <p className="px-5 py-10 text-center text-xs text-ink-muted">No editorial activity recorded yet.</p>
        )}
      </div>
    </DashboardShell>
  );
}
