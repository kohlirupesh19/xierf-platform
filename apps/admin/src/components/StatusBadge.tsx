'use client';

const BADGE_MAP: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  ACTIVE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  SUCCESS: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  COMPLETED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  SCHEDULED: 'bg-blue-50 text-blue-800 border-blue-200',
  READY_FOR_PUBLICATION: 'bg-blue-50 text-blue-800 border-blue-200',
  ACCEPTED: 'bg-blue-50 text-blue-800 border-blue-200',
  UNDER_PREPARATION: 'bg-amber-50 text-amber-800 border-amber-200',
  TYPESETTING: 'bg-amber-50 text-amber-800 border-amber-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  UNPUBLISHED: 'bg-amber-50 text-amber-900 border-amber-300',
  ARCHIVED: 'bg-slate-200 text-slate-700 border-slate-300',
  RETRACTED: 'bg-red-50 text-red-800 border-red-200',
  FAILURE: 'bg-red-50 text-red-800 border-red-200',
  DENIED: 'bg-red-50 text-red-800 border-red-200',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = BADGE_MAP[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}
