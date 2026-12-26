'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export function KpiCard({
  label,
  value,
  hint,
  tone = 'default',
  href,
  onClick,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'emerald' | 'amber' | 'red' | 'navy';
  href?: string;
  onClick?: () => void;
}) {
  const accent =
    tone === 'emerald'
      ? 'border-l-emerald-600'
      : tone === 'amber'
        ? 'border-l-amber-500'
        : tone === 'red'
          ? 'border-l-red-600'
          : tone === 'navy'
            ? 'border-l-navy-900'
            : 'border-l-slate-300';

  const interactive = Boolean(href || onClick);
  const cls = `group block w-full rounded-lg border border-border-hairline border-l-4 ${accent} bg-white p-4 text-left transition ${
    interactive ? 'hover:border-navy-900/40 hover:shadow-sm cursor-pointer' : ''
  }`;

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          {label}
        </span>
        {interactive && (
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition group-hover:text-navy-900" />
        )}
      </div>
      <div className="mt-1.5 text-2xl font-bold tracking-tight text-navy-900">{value}</div>
      {hint && <p className="mt-1 text-[11px] text-ink-muted">{hint}</p>}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={cls}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

export function TrendBarChart({
  data,
  height = 180,
}: {
  data: Array<{ month: string; count: number }>;
  height?: number;
}) {
  if (!data || data.length === 0) {
    return <p className="py-10 text-center text-xs text-ink-muted">No submission trend data available.</p>;
  }
  const maxVal = Math.max(1, ...data.map((d) => d.count));
  const chartW = 560;
  const padTop = 20;
  const padBottom = 30;
  const barAreaH = height - padTop - padBottom;
  const slotW = chartW / Math.max(1, data.length);
  const barW = Math.min(44, Math.max(16, slotW * 0.56));

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${chartW} ${height}`}
        className="w-full min-w-[320px]"
        role="img"
        aria-label="Monthly submissions trend chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padTop + barAreaH * (1 - frac);
          return (
            <line
              key={frac}
              x1={0}
              y1={y}
              x2={chartW}
              y2={y}
              stroke="#e2e8f0"
              strokeWidth={1}
              strokeDasharray={frac === 0 ? undefined : '3 3'}
            />
          );
        })}
        {data.map((d, idx) => {
          const h = (d.count / maxVal) * barAreaH;
          const x = idx * slotW + (slotW - barW) / 2;
          const y = padTop + barAreaH - h;
          const label = d.month.slice(5) + '/' + d.month.slice(2, 4);
          return (
            <g key={d.month}>
              <rect
                x={x}
                y={d.count === 0 ? padTop + barAreaH - 2 : y}
                width={barW}
                height={d.count === 0 ? 2 : h}
                rx={4}
                fill={d.count === 0 ? '#cbd5e1' : '#0f223d'}
              />
              <text
                x={x + barW / 2}
                y={Math.max(12, y - 5)}
                textAnchor="middle"
                className="fill-slate-700 text-[11px] font-semibold"
              >
                {d.count}
              </text>
              <text
                x={x + barW / 2}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const STATUS_BAR_COLORS: Record<string, string> = {
  SUBMITTED: 'bg-sky-600',
  VALIDATION: 'bg-sky-500',
  INITIAL_SCREENING: 'bg-indigo-500',
  AWAITING_EDITOR: 'bg-amber-500',
  EDITOR_ASSIGNED: 'bg-navy-800',
  REVIEWER_SELECTION: 'bg-purple-500',
  REVIEWER_INVITED: 'bg-violet-500',
  UNDER_REVIEW: 'bg-blue-600',
  REVIEWS_RECEIVED: 'bg-teal-600',
  EDITORIAL_ASSESSMENT: 'bg-cyan-600',
  DECISION_PENDING: 'bg-amber-600',
  REVISION_REQUESTED: 'bg-orange-500',
  REVISED_SUBMITTED: 'bg-indigo-600',
  RE_REVIEW: 'bg-blue-700',
  ACCEPTED: 'bg-emerald-600',
  PRODUCTION: 'bg-emerald-700',
  REJECTED: 'bg-red-600',
  WITHDRAWN: 'bg-slate-400',
  DRAFT: 'bg-slate-300',
};

export function StatusBreakdownList({
  data,
  labelMap,
  onSelectStatus,
}: {
  data: Array<{ status: string; count: number }>;
  labelMap?: Record<string, string>;
  onSelectStatus?: (status: string) => void;
}) {
  const total = data.reduce((acc, d) => acc + d.count, 0);
  if (total === 0) {
    return <p className="py-6 text-center text-xs text-ink-muted">No manuscripts recorded for the selected filters.</p>;
  }
  return (
    <div className="space-y-2.5">
      {data.map((row) => {
        const pct = Math.round((row.count / total) * 100);
        const color = STATUS_BAR_COLORS[row.status] || 'bg-navy-900';
        const label = labelMap?.[row.status] ?? row.status.replace(/_/g, ' ');
        return (
          <button
            key={row.status}
            type="button"
            disabled={!onSelectStatus}
            onClick={() => onSelectStatus?.(row.status)}
            className={`block w-full text-left ${onSelectStatus ? 'cursor-pointer hover:opacity-85' : 'cursor-default'}`}
          >
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-navy-900">{label}</span>
              <span className="font-mono text-[11px] text-ink-muted">
                {row.count} ({pct}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(3, pct)}%` }} />
            </div>
          </button>
        );
      })}
    </div>
  );
}
