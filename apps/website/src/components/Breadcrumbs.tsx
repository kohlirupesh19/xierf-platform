import Link from 'next/link';
import { SITE_URL } from '@/lib/api';
import { JsonLd } from './JsonLd';

export interface BreadcrumbItem {
  label: string;
  href: string;
}

export function Breadcrumbs({
  items,
  includeJsonLd = true,
}: {
  items: BreadcrumbItem[];
  includeJsonLd?: boolean;
}) {
  const jsonLd = includeJsonLd
    ? {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: item.label,
          item: `${SITE_URL}${item.href}`,
        })),
      }
    : null;

  return (
    <>
      {jsonLd && (
        <JsonLd data={jsonLd} />
      )}
      <nav aria-label="Breadcrumbs" className="ijfma-breadcrumbs font-sans text-xs text-ink-muted">
        <ol>
          {items.map((item, idx) => {
            const isCurrent = idx === items.length - 1;
            return (
              <li key={`${item.href}-${idx}`}>
                <Link
                  href={item.href}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={
                    isCurrent
                      ? 'font-medium text-navy-900 no-underline'
                      : 'text-ink-muted underline-offset-2 hover:text-navy-900 hover:underline'
                  }
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
