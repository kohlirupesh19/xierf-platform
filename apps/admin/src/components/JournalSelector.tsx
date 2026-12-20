'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Check, ChevronDown, Layers, Search } from 'lucide-react';
import { useJournal } from './JournalContext';

export function JournalSelector({ compact = false }: { compact?: boolean }) {
  const { journals, selectedJournal, setSelectedJournalSlug } = useJournal();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  function selectJournal(slug: string | null, id?: string) {
    setSelectedJournalSlug(slug);
    setOpen(false);
    setSearch('');
    // If currently inside a specific journal workspace (/journals/[id]), switch straight to the chosen journal
    if (/^\/journals\/[^/]+/.test(pathname) && pathname !== '/journals/new') {
      if (id) {
        router.push(`/journals/${id}`);
      } else {
        router.push('/journals');
      }
    }
  }

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filtered = journals.filter((j) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      j.acronym.toLowerCase().includes(q) ||
      j.name.toLowerCase().includes(q) ||
      j.slug.toLowerCase().includes(q)
    );
  });

  if (compact) {
    return (
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-2 rounded border border-slate-300 bg-white px-3 py-1.5 text-left text-xs font-medium text-navy-900 transition-colors hover:border-navy-900"
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-gold-600" aria-hidden="true" />
          <span className="text-ink-muted">Journal:</span>
          <span className="font-mono font-bold text-navy-950">
            {selectedJournal ? selectedJournal.acronym : 'All Journals'}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>

        {open && (
          <div className="absolute right-0 top-full z-50 mt-1 w-72 overflow-hidden rounded border border-border-hairline bg-white shadow-lg">
            <div className="relative border-b border-border-hairline p-2">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search acronym or name…"
                className="w-full rounded border border-slate-300 bg-surface py-1.5 pl-7 pr-2 text-xs text-ink focus:border-navy-900 focus:outline-none"
              />
            </div>

            <div className="max-h-64 overflow-y-auto py-1">
              <button
                type="button"
                onClick={() => selectJournal(null)}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-surface ${
                  !selectedJournal ? 'bg-surface font-semibold text-navy-950' : 'text-ink-muted'
                }`}
              >
                <span>All Journals (Publisher View)</span>
                {!selectedJournal && <Check className="h-3.5 w-3.5 text-gold-600" />}
              </button>

              <div className="my-1 border-t border-border-hairline" />

              {filtered.length === 0 ? (
                <p className="px-3 py-3 text-center text-[11px] text-ink-muted">No matching journals</p>
              ) : (
                filtered.map((j) => {
                  const active = selectedJournal?.id === j.id;
                  return (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => selectJournal(j.slug, j.id)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-surface ${
                        active ? 'bg-surface text-navy-950' : 'text-ink'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-navy-900">{j.acronym}</span>
                          <span
                            className={`rounded px-1 py-0.5 text-[9px] font-semibold uppercase ${
                              j.isPublic ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {j.isPublic ? 'Live' : j.status}
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-ink-muted">{j.name}</div>
                      </div>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-gold-600" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={ref} className="relative border-b border-slate-800 px-3 py-3">
      <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
        Managing Journal
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded border border-slate-700 bg-slate-900/90 px-2.5 py-2 text-left transition-colors hover:border-gold-500/70"
      >
        <div className="flex min-w-0 items-center gap-2">
          {selectedJournal?.coverImageUrl ? (
            <img
              src={selectedJournal.coverImageUrl}
              alt=""
              className="h-6 w-5 shrink-0 rounded-sm border border-slate-700 object-cover"
            />
          ) : (
            <Layers className="h-4 w-4 shrink-0 text-gold-500" aria-hidden="true" />
          )}
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-white">
              {selectedJournal ? selectedJournal.acronym : 'All Journals'}
            </div>
            <div className="truncate text-[10px] text-slate-400">
              {selectedJournal ? selectedJournal.name : 'Publisher-wide view'}
            </div>
          </div>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute inset-x-3 top-full z-50 mt-1 overflow-hidden rounded border border-slate-700 bg-navy-950 shadow-xl">
          <div className="relative border-b border-slate-800 p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search acronym or name…"
              className="w-full rounded border border-slate-700 bg-slate-900 py-1.5 pl-7 pr-2 text-xs text-white placeholder:text-slate-500 focus:border-gold-500 focus:outline-none"
            />
          </div>

          <div className="max-h-64 overflow-y-auto py-1">
            <button
              type="button"
              onClick={() => {
                setSelectedJournalSlug(null);
                setOpen(false);
                setSearch('');
              }}
              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-slate-800 ${
                !selectedJournal ? 'bg-slate-800/80 text-white' : 'text-slate-300'
              }`}
            >
              <div>
                <div className="font-semibold">All Journals</div>
                <div className="text-[10px] text-slate-400">Publisher-wide oversight</div>
              </div>
              {!selectedJournal && <Check className="h-3.5 w-3.5 text-gold-500" />}
            </button>

            <div className="my-1 border-t border-slate-800" />

            {filtered.length === 0 ? (
              <p className="px-3 py-3 text-center text-[11px] text-slate-400">No matching journals</p>
            ) : (
              filtered.map((j) => {
                const active = selectedJournal?.id === j.id;
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => {
                      setSelectedJournalSlug(j.slug);
                      setOpen(false);
                      setSearch('');
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-slate-800 ${
                      active ? 'bg-slate-800/80 text-white' : 'text-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-white">{j.acronym}</span>
                        <span
                          className={`rounded px-1 py-0.5 text-[9px] font-semibold uppercase ${
                            j.isPublic ? 'bg-emerald-900/70 text-emerald-300' : 'bg-slate-700 text-slate-300'
                          }`}
                        >
                          {j.isPublic ? 'Live' : j.status}
                        </span>
                      </div>
                      <div className="truncate text-[10px] text-slate-400">{j.name}</div>
                    </div>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-gold-500" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
