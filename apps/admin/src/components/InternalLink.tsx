import type { ReactNode } from 'react';
import Link from 'next/link';
import { toSafeInternalPath } from '@/lib/safe-path';

interface InternalLinkProps {
  href: string | null | undefined;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}

/** Link to an address another user typed or triggered. Renders nothing when it does not stay in the dashboard. */
export function InternalLink({ href, className, onClick, children }: InternalLinkProps) {
  const path = toSafeInternalPath(href);
  if (!path) return null;
  return (
    <Link href={path} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}
