import type { ReactNode } from 'react';
import type { SubmissionTarget } from '@/lib/urls';

/** Opens the journal's submission form in a new tab, or the visitor's email program. */
export function SubmissionLink({
  target,
  className,
  children,
}: {
  target: SubmissionTarget;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={target.href}
      {...(target.isEmail ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
      className={className}
    >
      {children}
    </a>
  );
}
