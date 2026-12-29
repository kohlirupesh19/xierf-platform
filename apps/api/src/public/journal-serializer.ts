import type { Prisma } from '@prisma/client';

/** Everything `serializeJournalDetail` needs, with counts limited to published content. */
export const PUBLIC_JOURNAL_INCLUDE = {
  logo: { select: { id: true } },
  coverImage: { select: { id: true } },
  _count: {
    select: {
      issues: { where: { status: 'PUBLISHED' } },
      articles: { where: { status: 'PUBLISHED', deletedAt: null } },
    },
  },
} satisfies Prisma.JournalInclude;

type JournalWithMedia = Prisma.JournalGetPayload<{ include: typeof PUBLIC_JOURNAL_INCLUDE }>;
type MediaUrlBuilder = (id?: string | null) => string | null;

export function serializeJournalSummary(j: JournalWithMedia, mediaUrl: MediaUrlBuilder) {
  return {
    id: j.id,
    name: j.name,
    acronym: j.acronym,
    standardAbbreviation: j.standardAbbreviation,
    slug: j.slug,
    shortDescription: j.shortDescription,
    subjectCategories: j.subjectCategories,
    logoUrl: mediaUrl(j.logo?.id),
    coverImageUrl: mediaUrl(j.coverImage?.id),
    issnPrint: j.issnPrint,
    issnOnline: j.issnOnline,
    publicationFrequency: j.publicationFrequency,
    publishingModel: j.publishingModel,
    peerReviewModel: j.peerReviewModel,
    status: j.status,
    displayOrder: j.displayOrder,
    issueCount: j._count?.issues ?? 0,
    articleCount: j._count?.articles ?? 0,
  };
}

export function serializeJournalDetail(j: JournalWithMedia, mediaUrl: MediaUrlBuilder) {
  return {
    ...serializeJournalSummary(j, mediaUrl),
    fullDescription: j.fullDescription,
    aims: j.aims,
    scope: j.scope,
    keywords: j.keywords,
    coden: j.coden,
    doiPrefix: j.doiPrefix,
    publicationLanguage: j.publicationLanguage,
    copyrightPolicy: j.copyrightPolicy,
    licenseName: j.licenseName,
    licenseUrl: j.licenseUrl,
    archivingPolicy: j.archivingPolicy,
    indexingInfo: j.indexingInfo,
    acceptedArticleTypes: j.acceptedArticleTypes,
    editorInChiefName: j.editorInChiefName,
    managingEditorName: j.managingEditorName,
    editorialEmail: j.editorialEmail,
    contactInfo: j.contactInfo,
    websiteUrl: j.websiteUrl,
    googleFormUrl: j.googleFormUrl,
    submissionsEnabled: j.submissionsEnabled,
    submissionInstructions: j.submissionInstructions,
    submissionNotice: j.submissionNotice,
    apcFinalized: j.apcFinalized,
    apcSubmissionFee: j.apcSubmissionFee,
    apcAmount: j.apcAmount,
    apcCurrency: j.apcCurrency,
    apcWaiverPolicy: j.apcWaiverPolicy,
    apcDiscountPolicy: j.apcDiscountPolicy,
    apcRefundPolicy: j.apcRefundPolicy,
    apcPaymentInstructions: j.apcPaymentInstructions,
    specialIssuesEnabled: j.specialIssuesEnabled,
    seoTitle: j.seoTitle,
    seoDescription: j.seoDescription,
    publishedAt: j.publishedAt?.toISOString() ?? null,
  };
}
