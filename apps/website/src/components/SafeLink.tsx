import Link from 'next/link';
import type { ReactNode } from 'react';
import { isExternalHref, safeHref } from '@/lib/urls';

interface SafeLinkProps {
  href: string | null | undefined;
  openInNewTab?: boolean;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}

/** Link for addresses entered in the CMS. An unsafe address is shown as plain text instead of a link. */
export function SafeLink({ href, openInNewTab = false, className, onClick, children }: SafeLinkProps) {
  const target = safeHref(href);
  if (!target) return <span className={className}>{children}</span>;
  if (openInNewTab || isExternalHref(target) || target.startsWith('mailto:')) {
    return (
      <a
        href={target}
        target={openInNewTab ? '_blank' : undefined}
        rel="noopener noreferrer"
        onClick={onClick}
        className={className}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={target} onClick={onClick} className={className}>
      {children}
    </Link>
  );
}
