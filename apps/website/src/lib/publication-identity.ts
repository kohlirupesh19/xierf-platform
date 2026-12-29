import type { JournalSettingsPublic, PublicPublicationJournalRef } from '@ijfma/shared-types';

export interface PublicationIdentity {
  name: string;
  abbreviation: string;
  issnOnline: string | null;
  issnPrint: string | null;
  submissionTarget: string | null;
  /** Where this publication's own pages start, or `null` for records that predate separate journals. */
  homeHref: string | null;
}

/** Articles and issues are always described by the journal that published them. */
export function publicationIdentity(
  journal: PublicPublicationJournalRef | null | undefined,
  settings: JournalSettingsPublic,
): PublicationIdentity {
  if (!journal) {
    return {
      name: settings.journalName,
      abbreviation: settings.journalAbbreviation,
      issnOnline: settings.issnOnline,
      issnPrint: settings.issnPrint,
      submissionTarget: settings.googleFormUrl,
      homeHref: null,
    };
  }
  return {
    name: journal.name,
    abbreviation: journal.acronym,
    issnOnline: journal.issnOnline,
    issnPrint: journal.issnPrint,
    submissionTarget: journal.googleFormUrl,
    homeHref: `/journals/${journal.slug}`,
  };
}

/** Breadcrumb trail down to a publication: Home, then its journal when it has one. */
export function publicationBreadcrumbs(identity: PublicationIdentity): Array<{ label: string; href: string }> {
  return [
    { label: 'Home', href: '/' },
    ...(identity.homeHref
      ? [
          { label: 'Journals', href: '/journals' },
          { label: identity.abbreviation, href: identity.homeHref },
        ]
      : []),
  ];
}
