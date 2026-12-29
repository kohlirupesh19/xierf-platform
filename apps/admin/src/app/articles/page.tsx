'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { FilePlus2, Pencil, Search } from 'lucide-react';
import { ARTICLE_TYPE_LABELS, type ArticleType } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';
import { useAuth } from '@/components/AuthContext';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError, formatDateTime, isAbortError } from '@/lib/api';
import { useDebouncedValue } from '@/lib/use-debounced-value';

interface ArticleRow {
  id: string;
  journalId?: string | null;
  journal?: { id: string; acronym: string; name: string } | null;
  title: string;
  articleType: ArticleType;
  status: string;
  doi: string | null;
  volumeNumber: number | null;
  issue: { id: string; title: string; issueNumber: number } | null;
  authors: string[];
  hasPdf: boolean;
  updatedAt: string;
}

const colHelper = createColumnHelper<ArticleRow>();

export default function ArticlesPage() {
  const { user } = useAuth();
  const isSuperOnly = Boolean(
    user?.roles.includes('SUPER_ADMIN') &&
      !user.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)),
  );
  const { selectedJournalId } = useJournal();
  const [rows, setRows] = useState<ArticleRow[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const debouncedQuery = useDebouncedValue(q.trim());

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (selectedJournalId) sp.set('journalId', selectedJournalId);
      if (debouncedQuery) sp.set('q', debouncedQuery);
      if (statusFilter) sp.set('status', statusFilter);
      const res = await apiRequest<{ data: ArticleRow[] }>(`/admin/articles?${sp.toString()}`, { signal });
      setRows(res.data);
      setError(null);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load articles.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [debouncedQuery, statusFilter, selectedJournalId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const columns = useMemo(
    () => [
      colHelper.accessor('title', {
        header: 'Title',
        cell: (info) => (
          <div className="max-w-md">
            <Link href={`/articles/${info.row.original.id}`} className="font-semibold text-navy-900 hover:underline">
              {info.getValue()}
            </Link>
            <div className="mt-0.5 truncate text-xs text-ink-muted">
              {info.row.original.authors.join(', ') || 'No authors'}
            </div>
          </div>
        ),
      }),
      colHelper.accessor('articleType', {
        header: 'Type',
        cell: (info) => <span className="text-xs text-slate-700">{ARTICLE_TYPE_LABELS[info.getValue()]}</span>,
      }),
      colHelper.display({
        id: 'issue',
        header: 'Issue',
        cell: (info) => {
          const r = info.row.original;
          return r.issue ? (
            <span className="text-xs text-slate-700">
              Vol. {r.volumeNumber ?? '?'}, No. {r.issue.issueNumber}
            </span>
          ) : (
            <span className="text-xs text-ink-muted">Unassigned</span>
          );
        },
      }),
      colHelper.accessor('hasPdf', {
        header: 'PDF',
        cell: (info) => (
          <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${info.getValue() ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>
            {info.getValue() ? 'Ready' : 'Missing'}
          </span>
        ),
      }),
      colHelper.accessor('status', {
        header: 'Status',
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      colHelper.accessor('updatedAt', {
        header: 'Updated',
        cell: (info) => <span className="whitespace-nowrap text-xs text-ink-muted">{formatDateTime(info.getValue())}</span>,
      }),
      colHelper.display({
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        cell: (info) => (
          <Link
            href={`/articles/${info.row.original.id}`}
            className="inline-flex items-center gap-1 rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-100"
          >
            <Pencil className="h-3 w-3" /> Edit
          </Link>
        ),
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <DashboardShell
      title={isSuperOnly ? 'Article Review & Supervision' : 'Article Management'}
      breadcrumb={isSuperOnly ? 'Journal Supervision' : 'Publishing'}
      actions={
        isSuperOnly ? (
          <Link href="/platform-admin/publications" className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800">
            Open Volumes &amp; Articles
          </Link>
        ) : (
          <Link href="/articles/new" className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800">
            <FilePlus2 className="h-4 w-4" /> New Article
          </Link>
        )
      }
    >
      {isSuperOnly && (
        <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          Supervisory mode: Routine article creation and editing belong to each journal&apos;s Chief Editor and Editors. Inspect articles here or review &amp; approve them in <strong>Volumes &amp; Articles</strong>.
        </div>
      )}
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded border border-border-hairline bg-white p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by title, author, or DOI…"
            className="w-full rounded border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="PUBLISHED">Published</option>
          <option value="UNPUBLISHED">Unpublished</option>
          <option value="ARCHIVED">Archived</option>
          <option value="RETRACTED">Retracted</option>
        </select>
      </div>

      <div className="table-wrapper rounded border border-border-hairline bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-border-hairline bg-surface text-xs uppercase tracking-wider text-ink-muted">
                {hg.headers.map((header) => (
                  <th key={header.id} className="px-4 py-3 font-semibold">
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {loading ? (
              <tr><td colSpan={columns.length} className="px-4 py-8 text-center text-ink-muted">Loading articles…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-ink-muted">No articles found.</td></tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
