'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { SELECTED_JOURNAL_STORAGE_KEY as STORAGE_KEY } from '@/lib/storage-keys';
import { useAuth } from './AuthContext';

export interface AdminJournalContextItem {
  id: string;
  name: string;
  acronym: string;
  standardAbbreviation: string;
  slug: string;
  status: string;
  isPublic: boolean;
  coverImageUrl?: string | null;
}

interface JournalContextValue {
  journals: AdminJournalContextItem[];
  selectedJournal: AdminJournalContextItem | null;
  selectedJournalId: string | null;
  selectedSlug: string | null;
  loading: boolean;
  setSelectedJournalSlug: (slug: string | null) => void;
  refreshJournals: () => Promise<void>;
}


const JournalContext = createContext<JournalContextValue>({
  journals: [],
  selectedJournal: null,
  selectedJournalId: null,
  selectedSlug: null,
  loading: false,
  setSelectedJournalSlug: () => {},
  refreshJournals: async () => {},
});

export function JournalProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  // Journals depend on who is signed in, not on each session re-check that returns the same person.
  const userId = user?.id ?? null;
  const [journals, setJournals] = useState<AdminJournalContextItem[]>([]);
  const [selectedSlug, setSelectedSlugState] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshJournals = useCallback(async () => {
    if (!userId) {
      setJournals([]);
      setSelectedSlugState(null);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ data: AdminJournalContextItem[] }>('/admin/journals');
      setJournals(res.data);

      // Hydrate selection from URL ?journal= first, then localStorage
      const params = new URLSearchParams(window.location.search);
      const urlSlug = params.get('journal');
      const storedSlug = window.localStorage.getItem(STORAGE_KEY);
      const preferred = urlSlug ?? storedSlug;
      if (preferred && preferred !== 'all' && res.data.some((j) => j.slug === preferred)) {
        setSelectedSlugState(preferred);
        window.localStorage.setItem(STORAGE_KEY, preferred);
      } else if (urlSlug === 'all') {
        setSelectedSlugState(null);
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore if unauthorized or transient error
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refreshJournals();
  }, [refreshJournals]);

  const setSelectedJournalSlug = useCallback((slug: string | null) => {
    setSelectedSlugState(slug);
    try {
      if (slug) {
        window.localStorage.setItem(STORAGE_KEY, slug);
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const selectedJournal = selectedSlug
    ? journals.find((j) => j.slug === selectedSlug) ?? null
    : null;

  return (
    <JournalContext.Provider
      value={{
        journals,
        selectedJournal,
        selectedJournalId: selectedJournal?.id ?? null,
        selectedSlug: selectedJournal?.slug ?? null,
        loading,
        setSelectedJournalSlug,
        refreshJournals,
      }}
    >
      {children}
    </JournalContext.Provider>
  );
}

export function useJournal() {
  return useContext(JournalContext);
}
