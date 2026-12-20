'use client';

import { usePathname } from 'next/navigation';

export function MainFooterGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isJournalSite = /^\/journals\/[^/]+/.test(pathname) && pathname !== '/journals/compare';
  if (isJournalSite) return null;
  return <>{children}</>;
}
