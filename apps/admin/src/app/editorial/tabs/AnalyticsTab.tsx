'use client';

import { KpiCard, StatusBreakdownList, TrendBarChart } from '@/components/AnalyticsCharts';
import type { JournalAnalyticsPayload } from '../types';

/** Figures of one journal. */
export function AnalyticsTab({ analytics }: { analytics: JournalAnalyticsPayload | null }) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard label="Total Manuscripts" value={analytics?.kpis.totalManuscripts ?? 0} tone="navy" />
        <KpiCard label="Under Review" value={analytics?.kpis.underReview ?? 0} tone="navy" />
        <KpiCard label="Decision Pending" value={analytics?.kpis.decisionPending ?? 0} tone="amber" />
        <KpiCard label="Accepted" value={analytics?.kpis.accepted ?? 0} tone="emerald" />
        <KpiCard label="Published Articles" value={analytics?.kpis.publishedArticles ?? 0} tone="emerald" />
        <KpiCard label="Active Reviews" value={analytics?.kpis.activeReviews ?? 0} />
        <KpiCard label="Overdue Reviews" value={analytics?.kpis.overdueReviews ?? 0} tone={(analytics?.kpis.overdueReviews ?? 0) > 0 ? 'red' : 'default'} />
        <KpiCard label="Editorial Team" value={analytics?.kpis.teamMembers ?? 0} tone="navy" />
        <KpiCard
          label="Avg Review Turnaround"
          value={analytics?.kpis.avgReviewTurnaroundDays != null ? `${analytics.kpis.avgReviewTurnaroundDays}d` : 'N/A'}
        />
        <KpiCard
          label="Avg 1st Decision"
          value={analytics?.kpis.avgTimeToFirstDecisionDays != null ? `${analytics.kpis.avgTimeToFirstDecisionDays}d` : 'N/A'}
        />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-border-hairline bg-white p-5 lg:col-span-2">
          <h2 className="mb-1 text-sm font-bold text-navy-900">Journal Submissions Trend</h2>
          <p className="mb-3 text-[11px] text-ink-muted">Scoped strictly to {analytics?.journal.acronym ?? 'selected journal'}</p>
          <TrendBarChart data={analytics?.submissionsTrend ?? []} />
        </section>
        <section className="rounded-lg border border-border-hairline bg-white p-5">
          <h2 className="mb-3 text-sm font-bold text-navy-900">Status Distribution</h2>
          <StatusBreakdownList data={analytics?.statusDistribution ?? []} />
        </section>
      </div>
    </div>
  );
}
