import { getPublicPageHref } from '@ijfma/shared-types';
import type { PublicMainSitePolicy } from './api';

/** Links to the publisher-wide policies. Journal policies live under `/journals/[slug]/policies`. */
export function commonPolicyLinks(
  policies: ReadonlyArray<Pick<PublicMainSitePolicy, 'slug' | 'title' | 'displayOrder'>>,
): Array<{ label: string; href: string }> {
  if (policies.length === 0) {
    return [
      { label: 'Privacy Policy', href: '/policies/privacy-policy' },
      { label: 'Disclaimer & Terms', href: '/policies/disclaimer' },
    ];
  }
  return [...policies]
    .sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title))
    .map((policy) => ({ label: policy.title, href: getPublicPageHref(policy.slug) }));
}
