export const JOURNAL_IDENTITY = {
  name: 'International Journal of Frontier Models and Agents',
  abbreviation: 'IJFMA',
  tagline:
    'Advancing Intelligent Models, Autonomous Agents, and Next-Generation Computational Systems.',
  publicationModel: 'International peer-reviewed Open Access journal',
  frequency: 'Quarterly (four issues annually)',
  language: 'English',
  format: 'Online publication',
  peerReviewModel: 'Double-anonymous peer review',
} as const;

export const ROLE_NAMES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  PUBLISHER_ADMIN: 'PUBLISHER_ADMIN',
  JOURNAL_ADMIN: 'JOURNAL_ADMIN',
  CHIEF_EDITOR: 'CHIEF_EDITOR',
  MANAGING_EDITOR: 'MANAGING_EDITOR',
  EDITOR: 'EDITOR',
  EDITORIAL_BOARD: 'EDITORIAL_BOARD',
  CONTENT_ADMIN: 'CONTENT_ADMIN',
  CONTENT_EDITOR: 'CONTENT_EDITOR',
  READ_ONLY_AUDITOR: 'READ_ONLY_AUDITOR',
  REVIEWER: 'REVIEWER',
  AUTHOR: 'AUTHOR',
} as const;

export type RoleName = (typeof ROLE_NAMES)[keyof typeof ROLE_NAMES];

export const PERMISSIONS = {
  ADMINS_MANAGE: 'admins.manage',
  ROLES_MANAGE: 'roles.manage',
  PUBLISHER_MANAGE: 'publisher.manage',
  JOURNALS_MANAGE: 'journals.manage',
  JOURNALS_PUBLISH: 'journals.publish',
  SETTINGS_READ: 'settings.read',
  SETTINGS_UPDATE: 'settings.update',
  VOLUMES_MANAGE: 'volumes.manage',
  ISSUES_MANAGE: 'issues.manage',
  ISSUES_PUBLISH: 'issues.publish',
  ARTICLES_MANAGE: 'articles.manage',
  ARTICLES_PUBLISH: 'articles.publish',
  EDITORIAL_MANAGE: 'editorial.manage',
  SPECIAL_ISSUES_MANAGE: 'special_issues.manage',
  CALLS_MANAGE: 'calls.manage',
  PAGES_MANAGE: 'pages.manage',
  ANNOUNCEMENTS_MANAGE: 'announcements.manage',
  MEDIA_MANAGE: 'media.manage',
  AUDIT_READ: 'audit.read',
  MANUSCRIPTS_VIEW_JOURNAL: 'manuscripts.view_journal',
  MANUSCRIPTS_SCREEN: 'manuscripts.screen',
  MANUSCRIPTS_ASSIGN_EDITOR: 'manuscripts.assign_editor',
  REVIEWS_INVITE: 'reviews.invite',
  REVIEWS_VIEW_ALL: 'reviews.view_all',
  REVIEWS_SUBMIT: 'reviews.submit',
  DECISIONS_RECOMMEND: 'decisions.recommend',
  DECISIONS_ISSUE: 'decisions.issue',
  INVITATIONS_MANAGE: 'invitations.manage',
  AUTHOR_SUBMIT: 'author.submit',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_DEFAULT_PERMISSIONS: Record<RoleName, PermissionCode[]> = {
  SUPER_ADMIN: Object.values(PERMISSIONS),
  PUBLISHER_ADMIN: [
    PERMISSIONS.PUBLISHER_MANAGE,
    PERMISSIONS.JOURNALS_MANAGE,
    PERMISSIONS.JOURNALS_PUBLISH,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_UPDATE,
    PERMISSIONS.VOLUMES_MANAGE,
    PERMISSIONS.ISSUES_MANAGE,
    PERMISSIONS.ISSUES_PUBLISH,
    PERMISSIONS.ARTICLES_MANAGE,
    PERMISSIONS.ARTICLES_PUBLISH,
    PERMISSIONS.EDITORIAL_MANAGE,
    PERMISSIONS.SPECIAL_ISSUES_MANAGE,
    PERMISSIONS.CALLS_MANAGE,
    PERMISSIONS.PAGES_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
    PERMISSIONS.MEDIA_MANAGE,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.MANUSCRIPTS_VIEW_JOURNAL,
    PERMISSIONS.MANUSCRIPTS_SCREEN,
    PERMISSIONS.REVIEWS_INVITE,
    PERMISSIONS.REVIEWS_VIEW_ALL,
    PERMISSIONS.DECISIONS_RECOMMEND,
  ],
  JOURNAL_ADMIN: [
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_UPDATE,
    PERMISSIONS.VOLUMES_MANAGE,
    PERMISSIONS.ISSUES_MANAGE,
    PERMISSIONS.ISSUES_PUBLISH,
    PERMISSIONS.ARTICLES_MANAGE,
    PERMISSIONS.ARTICLES_PUBLISH,
    PERMISSIONS.EDITORIAL_MANAGE,
    PERMISSIONS.SPECIAL_ISSUES_MANAGE,
    PERMISSIONS.CALLS_MANAGE,
    PERMISSIONS.PAGES_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
    PERMISSIONS.MEDIA_MANAGE,
    PERMISSIONS.MANUSCRIPTS_VIEW_JOURNAL,
    PERMISSIONS.MANUSCRIPTS_SCREEN,
    PERMISSIONS.REVIEWS_INVITE,
    PERMISSIONS.REVIEWS_VIEW_ALL,
    PERMISSIONS.DECISIONS_RECOMMEND,
  ],
  CHIEF_EDITOR: [
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.MANUSCRIPTS_VIEW_JOURNAL,
    PERMISSIONS.MANUSCRIPTS_SCREEN,
    PERMISSIONS.MANUSCRIPTS_ASSIGN_EDITOR,
    PERMISSIONS.REVIEWS_INVITE,
    PERMISSIONS.REVIEWS_VIEW_ALL,
    PERMISSIONS.DECISIONS_RECOMMEND,
    PERMISSIONS.DECISIONS_ISSUE,
    PERMISSIONS.INVITATIONS_MANAGE,
    PERMISSIONS.EDITORIAL_MANAGE,
    PERMISSIONS.VOLUMES_MANAGE,
    PERMISSIONS.ISSUES_MANAGE,
    PERMISSIONS.ARTICLES_MANAGE,
    PERMISSIONS.MEDIA_MANAGE,
  ],
  MANAGING_EDITOR: [
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.VOLUMES_MANAGE,
    PERMISSIONS.ISSUES_MANAGE,
    PERMISSIONS.ISSUES_PUBLISH,
    PERMISSIONS.ARTICLES_MANAGE,
    PERMISSIONS.ARTICLES_PUBLISH,
    PERMISSIONS.EDITORIAL_MANAGE,
    PERMISSIONS.SPECIAL_ISSUES_MANAGE,
    PERMISSIONS.CALLS_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
    PERMISSIONS.MEDIA_MANAGE,
    PERMISSIONS.MANUSCRIPTS_VIEW_JOURNAL,
    PERMISSIONS.MANUSCRIPTS_SCREEN,
    PERMISSIONS.REVIEWS_INVITE,
    PERMISSIONS.REVIEWS_VIEW_ALL,
    PERMISSIONS.DECISIONS_RECOMMEND,
  ],
  EDITOR: [
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.VOLUMES_MANAGE,
    PERMISSIONS.ISSUES_MANAGE,
    PERMISSIONS.ARTICLES_MANAGE,
    PERMISSIONS.MEDIA_MANAGE,
    PERMISSIONS.MANUSCRIPTS_VIEW_JOURNAL,
    PERMISSIONS.MANUSCRIPTS_SCREEN,
    PERMISSIONS.REVIEWS_INVITE,
    PERMISSIONS.REVIEWS_VIEW_ALL,
    PERMISSIONS.DECISIONS_RECOMMEND,
  ],
  EDITORIAL_BOARD: [
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.MANUSCRIPTS_VIEW_JOURNAL,
    PERMISSIONS.DECISIONS_RECOMMEND,
    PERMISSIONS.REVIEWS_VIEW_ALL,
  ],
  CONTENT_ADMIN: [
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_UPDATE,
    PERMISSIONS.EDITORIAL_MANAGE,
    PERMISSIONS.PAGES_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
    PERMISSIONS.CALLS_MANAGE,
    PERMISSIONS.MEDIA_MANAGE,
  ],
  CONTENT_EDITOR: [
    PERMISSIONS.PAGES_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
    PERMISSIONS.CALLS_MANAGE,
    PERMISSIONS.MEDIA_MANAGE,
  ],
  READ_ONLY_AUDITOR: [
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.AUDIT_READ,
  ],
  REVIEWER: [PERMISSIONS.REVIEWS_SUBMIT],
  AUTHOR: [PERMISSIONS.AUTHOR_SUBMIT],
};

export type VolumeStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type IssueStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';
export type ArticleStatus =
  | 'DRAFT'
  | 'UNDER_PREPARATION'
  | 'READY_FOR_PUBLICATION'
  | 'PUBLISHED'
  | 'UNPUBLISHED'
  | 'ARCHIVED'
  | 'RETRACTED';

export type ArticleEditorialStatus =
  | 'DRAFT'
  | 'UNDER_PREPARATION'
  | 'READY_FOR_PUBLICATION'
  | 'ACCEPTED'
  | 'TYPESETTING'
  | 'COMPLETED';

export type ArticleType =
  | 'ORIGINAL_RESEARCH'
  | 'REVIEW_ARTICLE'
  | 'SYSTEMATIC_LITERATURE_REVIEW'
  | 'SURVEY_ARTICLE'
  | 'SHORT_COMMUNICATION'
  | 'TECHNICAL_NOTE'
  | 'PERSPECTIVE_ARTICLE';

export const ARTICLE_TYPE_LABELS: Record<ArticleType, string> = {
  ORIGINAL_RESEARCH: 'Original Research Article',
  REVIEW_ARTICLE: 'Review Article',
  SYSTEMATIC_LITERATURE_REVIEW: 'Systematic Literature Review',
  SURVEY_ARTICLE: 'Survey Article',
  SHORT_COMMUNICATION: 'Short Communication',
  TECHNICAL_NOTE: 'Technical Note',
  PERSPECTIVE_ARTICLE: 'Perspective Article',
};

export const ARTICLE_TYPE_DESCRIPTIONS: Array<{
  type: ArticleType;
  label: string;
  description: string;
  requirements: string;
}> = [
  {
    type: 'ORIGINAL_RESEARCH',
    label: 'Original Research Article',
    description:
      'Full-length empirical, theoretical, or methodological research reporting novel scientific advances in frontier AI models, autonomous agents, or computational systems.',
    requirements:
      'Structured abstract, clear problem formulation, rigorous methodology, reproducible experimental protocol or formal proofs, comparative evaluation, limitations, and ethics/AI disclosure statements.',
  },
  {
    type: 'REVIEW_ARTICLE',
    label: 'Review Article',
    description:
      'Authoritative synthesis of an active research area examining core theories, methodological trends, benchmark evolution, and open scientific challenges.',
    requirements:
      'Comprehensive coverage of peer-reviewed literature, critical comparative analysis, taxonomy or conceptual framework, and future research directions.',
  },
  {
    type: 'SYSTEMATIC_LITERATURE_REVIEW',
    label: 'Systematic Literature Review',
    description:
      'Transparent, protocol-driven evidence synthesis answering well-defined research questions using explicit inclusion, exclusion, and quality-assessment criteria.',
    requirements:
      'Documented search strategy, databases queried, selection flow diagram, bias/quality appraisal, data extraction summary, and reproducible screening methodology.',
  },
  {
    type: 'SURVEY_ARTICLE',
    label: 'Survey Article',
    description:
      'Broad structured mapping of emerging model families, agent architectures, datasets, evaluation frameworks, or deployment paradigms.',
    requirements:
      'Well-organized taxonomy, comparative tables across methods and benchmarks, critical discussion of trade-offs, and synthesis of open problems.',
  },
  {
    type: 'SHORT_COMMUNICATION',
    label: 'Short Communication',
    description:
      'Concise report of timely, high-significance preliminary findings, new empirical observations, or focused theoretical insights warranting rapid dissemination.',
    requirements:
      'Focused scope, rigorous validation of the core claim, concise literature positioning, and transparent discussion of limitations.',
  },
  {
    type: 'TECHNICAL_NOTE',
    label: 'Technical Note',
    description:
      'Detailed description of novel algorithms, software/hardware implementations, reproducible tooling, datasets, evaluation harnesses, or engineering optimizations.',
    requirements:
      'Complete technical specification, validation against baselines, reproducibility artifacts or data/code availability statements, and clear operational boundaries.',
  },
  {
    type: 'PERSPECTIVE_ARTICLE',
    label: 'Perspective Article',
    description:
      'Evidence-grounded scholarly viewpoint examining emerging directions, evaluation standards, governance frameworks, or foundational debates in AI and agentic systems.',
    requirements:
      'Clear thesis supported by scholarly literature, balanced treatment of competing viewpoints, and concrete implications for research or practice.',
  },
];

export type EditorialRole =
  | 'EDITOR_IN_CHIEF'
  | 'ASSOCIATE_EDITOR_IN_CHIEF'
  | 'MANAGING_EDITOR'
  | 'ASSOCIATE_EDITOR'
  | 'EDITORIAL_BOARD_MEMBER'
  | 'INTERNATIONAL_ADVISORY_BOARD'
  | 'TECHNICAL_EDITOR';

export const EDITORIAL_ROLE_LABELS: Record<EditorialRole, string> = {
  EDITOR_IN_CHIEF: 'Editor-in-Chief',
  ASSOCIATE_EDITOR_IN_CHIEF: 'Associate Editor-in-Chief',
  MANAGING_EDITOR: 'Managing Editor',
  ASSOCIATE_EDITOR: 'Associate Editor',
  EDITORIAL_BOARD_MEMBER: 'Editorial Board Member',
  INTERNATIONAL_ADVISORY_BOARD: 'International Advisory Board',
  TECHNICAL_EDITOR: 'Technical Editor',
};

export const EDITORIAL_ROLE_ORDER: EditorialRole[] = [
  'EDITOR_IN_CHIEF',
  'ASSOCIATE_EDITOR_IN_CHIEF',
  'MANAGING_EDITOR',
  'ASSOCIATE_EDITOR',
  'EDITORIAL_BOARD_MEMBER',
  'INTERNATIONAL_ADVISORY_BOARD',
  'TECHNICAL_EDITOR',
];

export type AnnouncementType =
  | 'CALL_FOR_PAPERS'
  | 'NEW_ISSUE_PUBLISHED'
  | 'SPECIAL_ISSUE'
  | 'CONFERENCE_WORKSHOP'
  | 'EDITORIAL_ANNOUNCEMENT'
  | 'SUBMISSION_DEADLINE';

export const ANNOUNCEMENT_TYPE_LABELS: Record<AnnouncementType, string> = {
  CALL_FOR_PAPERS: 'Call for Papers',
  NEW_ISSUE_PUBLISHED: 'New Issue Published',
  SPECIAL_ISSUE: 'Special Issue Announcement',
  CONFERENCE_WORKSHOP: 'Conference / Workshop Notice',
  EDITORIAL_ANNOUNCEMENT: 'Editorial Announcement',
  SUBMISSION_DEADLINE: 'Submission Deadline Notice',
};

export interface ResearchScopeCategory {
  id: string;
  number: number;
  title: string;
  summary: string;
  topics: string[];
}

export const RESEARCH_SCOPE_CATEGORIES: ResearchScopeCategory[] = [
  {
    id: 'frontier-ai-models',
    number: 1,
    title: 'Frontier Artificial Intelligence Models',
    summary:
      'Architectures, scaling laws, alignment, efficiency, and domain adaptation of next-generation foundation models.',
    topics: [
      'Foundation models',
      'Large language models',
      'Multimodal foundation models',
      'Vision-language models',
      'Domain-specific foundation models',
      'Efficient and compact AI architectures',
    ],
  },
  {
    id: 'agentic-ai',
    number: 2,
    title: 'Agentic Artificial Intelligence',
    summary:
      'Autonomous reasoning, planning, tool orchestration, memory, and coordination across single- and multi-agent systems.',
    topics: [
      'Autonomous AI agents',
      'Multi-agent systems',
      'Agentic workflows',
      'Tool-using AI systems',
      'Planning and reasoning agents',
      'Cooperative and distributed agents',
    ],
  },
  {
    id: 'advanced-machine-learning',
    number: 3,
    title: 'Advanced Machine Learning',
    summary:
      'Fundamental learning paradigms, generalization theory, representation learning, and adaptive optimization.',
    topics: [
      'Deep learning',
      'Reinforcement learning',
      'Federated learning',
      'Transfer learning',
      'Meta-learning',
      'Self-supervised learning',
    ],
  },
  {
    id: 'generative-ai',
    number: 4,
    title: 'Generative Artificial Intelligence',
    summary:
      'Probabilistic synthesis, controllable generation, grounding, and retrieval-augmented architectures.',
    topics: [
      'Generative models',
      'Diffusion models',
      'GANs',
      'Generative language models',
      'Synthetic data generation',
      'Retrieval-augmented generation',
    ],
  },
  {
    id: 'embodied-physical-intelligence',
    number: 5,
    title: 'Embodied and Physical Intelligence',
    summary:
      'Perception-action loops, robotic autonomy, human-agent collaboration, and intelligent cyber-physical control.',
    topics: [
      'Embodied AI',
      'Robotics',
      'Autonomous systems',
      'Human-agent interaction',
      'Intelligent control',
      'Cyber-physical intelligence',
    ],
  },
  {
    id: 'explainable-trustworthy-ai',
    number: 6,
    title: 'Explainable and Trustworthy AI',
    summary:
      'Interpretability, governance, safety assurances, fairness, privacy preservation, and robustness under distribution shift.',
    topics: [
      'Explainable AI',
      'AI governance',
      'AI safety',
      'Algorithmic fairness',
      'Privacy-preserving AI',
      'Robustness and adversarial learning',
    ],
  },
  {
    id: 'ai-systems-infrastructure',
    number: 7,
    title: 'AI Systems and Infrastructure',
    summary:
      'Scalable training and inference systems, edge deployment, compression, and hardware-software co-design.',
    topics: [
      'Edge AI',
      'Distributed AI',
      'Cloud-native intelligence',
      'AI accelerators',
      'Model compression',
      'AI deployment and optimization',
    ],
  },
  {
    id: 'ai-for-cybersecurity',
    number: 8,
    title: 'AI for Cybersecurity',
    summary:
      'Intelligent threat analysis, model and agent security, adversarial resilience, and automated defensive operations.',
    topics: [
      'Intelligent threat detection',
      'Adversarial machine learning',
      'AI security',
      'Autonomous cyber defence',
      'Digital forensics',
    ],
  },
  {
    id: 'scientific-industrial-ai',
    number: 9,
    title: 'Scientific and Industrial AI',
    summary:
      'High-rigor interdisciplinary applications accelerating discovery and engineering across critical real-world sectors.',
    topics: [
      'AI for healthcare',
      'AI for climate science',
      'AI for engineering',
      'AI for smart manufacturing',
      'AI for energy systems',
      'AI for scientific discovery',
    ],
  },
  {
    id: 'computational-intelligence',
    number: 10,
    title: 'Computational Intelligence',
    summary:
      'Hybrid symbolic-neural paradigms, bio-inspired computation, neuromorphic architectures, and quantum-inspired methods.',
    topics: [
      'Hybrid intelligent systems',
      'Evolutionary computation',
      'Neuromorphic computing',
      'Neuro-symbolic AI',
      'Quantum-inspired AI',
    ],
  },
];

export interface CitationInput {
  title: string;
  authors: Array<{ fullName: string }>;
  publicationYear?: number | null;
  volumeNumber?: number | null;
  issueNumber?: number | null;
  pageRange?: string | null;
  articleNumber?: string | null;
  doi?: string | null;
  journalName?: string;
  journalAbbreviation?: string;
  url?: string | null;
}

function splitName(fullName: string): { family: string; given: string[] } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { family: parts[0] || '', given: [] };
  return { family: parts[parts.length - 1], given: parts.slice(0, -1) };
}

function firstGraphemeUpper(part: string): string {
  const ch = Array.from(part)[0];
  return ch ? ch.toUpperCase() : '';
}

function escapeBibtexValue(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([{}%$&#_])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function formatApaAuthor(fullName: string): string {
  const { family, given } = splitName(fullName);
  if (given.length === 0) return family;
  const initials = given.map((g) => `${firstGraphemeUpper(g)}.`).join(' ');
  return `${family}, ${initials}`;
}

function formatIeeeAuthor(fullName: string): string {
  const { family, given } = splitName(fullName);
  if (given.length === 0) return family;
  const initials = given.map((g) => `${firstGraphemeUpper(g)}.`).join(' ');
  return `${initials} ${family}`;
}

function formatVancouverAuthor(fullName: string): string {
  const { family, given } = splitName(fullName);
  if (given.length === 0) return family;
  const initials = given.map((g) => firstGraphemeUpper(g)).join('');
  return `${family} ${initials}`;
}

export function generateCitations(input: CitationInput): {
  apa: string;
  ieee: string;
  vancouver: string;
  bibtex: string;
} {
  const journalName = input.journalName || JOURNAL_IDENTITY.name;
  const journalAbbr = input.journalAbbreviation || JOURNAL_IDENTITY.abbreviation;
  const year = input.publicationYear ? String(input.publicationYear) : 'n.d.';
  const loc = input.pageRange || (input.articleNumber ? `Article ${input.articleNumber}` : '');
  const doiLink = input.doi ? `https://doi.org/${input.doi}` : '';

  const apaAuthors =
    input.authors.length === 0
      ? 'Author(s)'
      : input.authors.length === 1
        ? formatApaAuthor(input.authors[0].fullName)
        : input.authors
            .map((a, i) =>
              i === input.authors.length - 1
                ? `& ${formatApaAuthor(a.fullName)}`
                : formatApaAuthor(a.fullName),
            )
            .join(', ');

  const volIssueApa =
    input.volumeNumber != null
      ? input.issueNumber != null
        ? `${input.volumeNumber}(${input.issueNumber})`
        : `${input.volumeNumber}`
      : '';

  const apa = `${apaAuthors} (${year}). ${input.title}. ${journalName}${volIssueApa ? `, ${volIssueApa}` : ''}${loc ? `, ${loc}` : ''}.${doiLink ? ` ${doiLink}` : input.url ? ` ${input.url}` : ''}`;

  const ieeeAuthors =
    input.authors.length === 0
      ? 'Author(s)'
      : input.authors.map((a) => formatIeeeAuthor(a.fullName)).join(', ');

  const ieeeParts = [
    `${ieeeAuthors}, "${input.title},"`,
    `${journalName},`,
    input.volumeNumber != null ? `vol. ${input.volumeNumber},` : '',
    input.issueNumber != null ? `no. ${input.issueNumber},` : '',
    loc ? `pp. ${loc},` : '',
    `${year}.`,
    input.doi ? `doi: ${input.doi}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const vancouverAuthors =
    input.authors.length === 0
      ? 'Author(s)'
      : input.authors.map((a) => formatVancouverAuthor(a.fullName)).join(', ');

  const vancouver = `${vancouverAuthors}. ${input.title}. ${journalAbbr}. ${year}${input.volumeNumber != null ? `;${input.volumeNumber}` : ''}${input.issueNumber != null ? `(${input.issueNumber})` : ''}${loc ? `:${loc}` : ''}.${input.doi ? ` doi:${input.doi}.` : ''}`;

  const firstFamily =
    input.authors.length > 0
      ? splitName(input.authors[0].fullName).family.toLowerCase().replace(/[^a-z0-9]/g, '') || 'ijfma'
      : 'ijfma';
  const titleWord =
    input.title
      .toLowerCase()
      .split(/\s+/)
      .find((w) => w.length > 3)
      ?.replace(/[^a-z0-9]/g, '') || 'article';
  const citeKey = `${firstFamily}${year === 'n.d.' ? '' : year}${titleWord}`;

  const bibLines = [
    `@article{${citeKey},`,
    `  title = {${escapeBibtexValue(input.title)}},`,
    `  author = {${input.authors.map((a) => escapeBibtexValue(a.fullName)).join(' and ')}},`,
    `  journal = {${escapeBibtexValue(journalName)}},`,
    input.volumeNumber != null ? `  volume = {${input.volumeNumber}},` : '',
    input.issueNumber != null ? `  number = {${input.issueNumber}},` : '',
    input.pageRange ? `  pages = {${escapeBibtexValue(input.pageRange)}},` : '',
    input.publicationYear ? `  year = {${input.publicationYear}},` : '',
    input.doi ? `  doi = {${escapeBibtexValue(input.doi)}},` : '',
    input.url ? `  url = {${escapeBibtexValue(input.url)}},` : '',
    `}`,
  ].filter(Boolean);

  return {
    apa,
    ieee: ieeeParts,
    vancouver,
    bibtex: bibLines.join('\n'),
  };
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/['’"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

export interface ApiResponse<T> {
  data: T;
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface JournalSettingsPublic {
  journalName: string;
  journalAbbreviation: string;
  tagline: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  journalEmail: string | null;
  editorialEmail: string | null;
  technicalEmail: string | null;
  institutionalAddress: string | null;
  websiteUrl: string | null;
  googleFormUrl: string | null;
  issnPrint: string | null;
  issnOnline: string | null;
  publisherName: string | null;
  indexingInfo: string | null;
  publicationFrequency: string;
  language: string;
  peerReviewModel: string;
  openAccessStatement: string;
  copyrightStatement: string;
  licenseName: string;
  licenseUrl: string | null;
  apcSubmissionFee: string | null;
  apcAmount: string | null;
  apcCurrency: string | null;
  apcWaiverPolicy: string | null;
  apcDiscountPolicy: string | null;
  apcRefundPolicy: string | null;
  apcPaymentInstructions: string | null;
  apcFinalized: boolean;
  specialIssuesEnabled: boolean;
  socialLinks: Record<string, string>;
  footerDescription: string | null;
  seoDefaultTitle: string | null;
  seoDefaultDescription: string | null;
}

export interface PublicVolumeSummary {
  id: string;
  volumeNumber: number;
  publicationYear: number;
  title: string | null;
  description: string | null;
  coverImageUrl: string | null;
}

export interface PublicAuthorItem {
  id: string;
  fullName: string;
  affiliation: string | null;
  country: string | null;
  orcid: string | null;
  isCorresponding: boolean;
  authorOrder: number;
}

export interface PublicPublicationJournalRef {
  id: string;
  slug: string;
  name: string;
  acronym: string;
  standardAbbreviation: string;
  issnPrint: string | null;
  issnOnline: string | null;
  googleFormUrl: string | null;
  licenseName: string | null;
  licenseUrl: string | null;
  copyrightPolicy: string | null;
}

export interface PublicArticleSummary {
  id: string;
  title: string;
  slug: string;
  articleType: ArticleType;
  abstract: string;
  keywords: string[];
  subjectCategory: string | null;
  publicationYear: number | null;
  publicationDate: string | null;
  pageRange: string | null;
  articleNumber: string | null;
  doi: string | null;
  displayOrder?: number;
  volumeNumber: number | null;
  issueNumber: number | null;
  issueSlug: string | null;
  authors: PublicAuthorItem[];
  pdfUrl: string | null;
  thumbnailUrl: string | null;
  status: ArticleStatus;
  journal?: PublicPublicationJournalRef | null;
}

export interface PublicArticleDetail extends PublicArticleSummary {
  subtitle?: string | null;
  receivedDate: string | null;
  revisedDate: string | null;
  acceptedDate: string | null;
  license: string | null;
  copyrightStatement: string | null;
  fundingStatement: string | null;
  conflictOfInterest: string | null;
  acknowledgements: string | null;
  authorContributions: string | null;
  dataAvailability: string | null;
  ethicsStatement: string | null;
  aiDisclosure: string | null;
  isCorrected?: boolean;
  correctionNotice?: string | null;
  retractedAt?: string | null;
  retractionNotice?: string | null;
  supplementaryFiles: Array<{
    id: string;
    label: string;
    fileUrl: string;
    mimeType: string;
    fileSize: number;
  }>;
  references: Array<{
    id: string;
    order: number;
    citationText: string;
    doi: string | null;
    url: string | null;
  }>;
  issue: {
    id: string;
    slug: string;
    title: string;
    issueNumber: number;
    volumeNumber: number;
    publicationYear: number;
    publicationDate: string | null;
  } | null;
  relatedArticles: PublicArticleSummary[];
  citations: {
    apa: string;
    ieee: string;
    vancouver: string;
    bibtex: string;
  };
}

export interface PublicIssueSummary {
  id: string;
  slug: string;
  issueNumber: number;
  volumeNumber: number;
  volumeTitle: string | null;
  publicationYear: number;
  publicationDate: string | null;
  title: string;
  description: string | null;
  editorialNote: string | null;
  coverImageUrl: string | null;
  issueDoi: string | null;
  isSpecialIssue: boolean;
  articleCount: number;
  journal?: PublicPublicationJournalRef | null;
}

export interface PublicIssueDetail extends PublicIssueSummary {
  articles: PublicArticleSummary[];
}

export interface PublicEditorialMember {
  id: string;
  fullName: string;
  photoUrl: string | null;
  academicDesignation: string | null;
  department: string | null;
  institution: string | null;
  country: string | null;
  biography: string | null;
  researchInterests: string[];
  orcidUrl: string | null;
  institutionalProfileUrl: string | null;
  publicEmail: string | null;
  role: EditorialRole;
  displayOrder: number;
}

export interface PublicPage {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string | null;
  contentHtml: string;
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: string;
}

export interface PublicPageNavItem {
  id: string;
  slug: string;
  title: string;
  category: 'ABOUT' | 'ETHICS' | 'AUTHOR' | 'POLICY' | 'GENERAL';
  summary: string | null;
  displayOrder: number;
  updatedAt: string;
}

const CANONICAL_PAGE_ROUTES: Record<string, string> = {
  'about-the-journal': '/about',
  'author-guidelines': '/author-guidelines',
  'manuscript-preparation': '/manuscript-preparation',
};

export function getPublicPageHref(slug: string): string {
  return CANONICAL_PAGE_ROUTES[slug] ?? `/policies/${slug}`;
}

export interface PublicAnnouncement {
  id: string;
  type: AnnouncementType;
  title: string;
  description: string;
  imageUrl: string | null;
  linkUrl: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  priority: number;
  createdAt: string;
}

export type AccountStatus =
  | 'ACTIVE'
  | 'INVITED'
  | 'PENDING_VERIFICATION'
  | 'EMAIL_VERIFIED'
  | 'PENDING_APPROVAL'
  | 'SUSPENDED'
  | 'DEACTIVATED'
  | 'LOCKED'
  | 'RECOVERY_PENDING';

export type ManuscriptStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'VALIDATION'
  | 'INITIAL_SCREENING'
  | 'AWAITING_EDITOR'
  | 'EDITOR_ASSIGNED'
  | 'REVIEWER_SELECTION'
  | 'REVIEWER_INVITED'
  | 'UNDER_REVIEW'
  | 'REVIEWS_RECEIVED'
  | 'EDITORIAL_ASSESSMENT'
  | 'DECISION_PENDING'
  | 'REVISION_REQUESTED'
  | 'REVISED_SUBMITTED'
  | 'RE_REVIEW'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'PRODUCTION';

export type ReviewerAssignmentStatus =
  | 'INVITED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'OVERDUE'
  | 'CANCELLED'
  | 'RECUSED';

export type ReviewRecommendation = 'ACCEPT' | 'MINOR_REVISION' | 'MAJOR_REVISION' | 'REJECT';
export type ReviewModel = 'DOUBLE_ANONYMOUS' | 'SINGLE_ANONYMOUS' | 'OPEN';

export interface WorkspaceOption {
  key: 'platform-admin' | 'editorial' | 'editor' | 'board' | 'reviewer' | 'author' | 'cms';
  label: string;
  href: string;
  description: string;
}

export const MANUSCRIPT_STATUS_LABELS: Record<ManuscriptStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  VALIDATION: 'Validation',
  INITIAL_SCREENING: 'Initial Screening',
  AWAITING_EDITOR: 'Awaiting Editor',
  EDITOR_ASSIGNED: 'Editor Assigned',
  REVIEWER_SELECTION: 'Reviewer Selection',
  REVIEWER_INVITED: 'Reviewer Invited',
  UNDER_REVIEW: 'Under Review',
  REVIEWS_RECEIVED: 'Reviews Received',
  EDITORIAL_ASSESSMENT: 'Editorial Assessment',
  DECISION_PENDING: 'Decision Pending',
  REVISION_REQUESTED: 'Revision Requested',
  REVISED_SUBMITTED: 'Revised Submitted',
  RE_REVIEW: 'Re-review',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  PRODUCTION: 'In Production',
};
export type MfaMethodType = 'EMAIL_OTP' | 'TOTP' | 'WEBAUTHN';
export type MfaPolicyMode =
  | 'OPTIONAL'
  | 'ALL_USERS'
  | 'ADMINS_ONLY'
  | 'SUPER_ADMINS_ONLY'
  | 'SELECTED_ROLES';

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  username?: string | null;
  fullName: string;
  authenticationPolicy?: 'EMAIL_OTP_ONLY' | 'PASSWORD_REQUIRED';
  isProtectedAccount?: boolean;
  isActive: boolean;
  emailVerified?: boolean;
  accountStatus?: AccountStatus;
  preferredMfaMethod?: MfaMethodType | null;
  mustChangePassword?: boolean;
  requireMfaReenroll?: boolean;
  twoFactorEnabled: boolean;
  mfaRequired?: boolean;
  roles: RoleName[];
  permissions: PermissionCode[];
  assignedJournalIds?: string[];
  journalRoles?: Record<string, RoleName[]>;
  taskScopes?: Record<string, string[]>;
  sessionIdleMinutes?: number;
  lastLoginAt: string | null;
}

export interface AuthSecuritySettingsDTO {
  mfaPolicyMode: MfaPolicyMode;
  mfaRequiredRoles: string[];
  allowEmailOtp: boolean;
  allowTotp: boolean;
  otpExpirySeconds: number;
  otpResendCooldownSeconds: number;
  otpMaxAttempts: number;
  maxFailedLogins: number;
  lockoutMinutes: number;
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  rememberMeDays: number;
  requireEmailVerification: boolean;
  passwordHistoryCount: number;
  smtpConfigured: boolean;
  updatedAt: string;
}

export interface SessionSummary {
  id: string;
  ipAddress: string | null;
  deviceLabel: string;
  userAgent: string | null;
  authMethod: string;
  rememberMe: boolean;
  isCurrent: boolean;
  lastSeenAt: string;
  expiresAt: string;
  createdAt: string;
}

// =========================================================
// MULTI-JOURNAL PUBLISHER TYPES
// =========================================================

export type JournalStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type SpecialIssueStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'ARCHIVED';
export type CallStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'ARCHIVED';

export interface PublicPublisher {
  id: string;
  name: string;
  shortName: string | null;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  address: string | null;
  generalEmail: string | null;
  technicalEmail: string | null;
  phone: string | null;
  websiteUrl: string | null;
  socialLinks: Record<string, string>;
  footerDescription: string | null;
  defaultLanguage: string;
  defaultTimezone: string;
  seoDefaultTitle: string | null;
  seoDefaultDescription: string | null;
  stats: {
    publicJournals: number;
    publishedIssues: number;
    publishedArticles: number;
    activeCalls: number;
  };
}

export interface PublicJournalSummary {
  id: string;
  name: string;
  acronym: string;
  standardAbbreviation: string;
  slug: string;
  shortDescription: string | null;
  subjectCategories: string[];
  logoUrl: string | null;
  coverImageUrl: string | null;
  issnPrint: string | null;
  issnOnline: string | null;
  publicationFrequency: string | null;
  publishingModel: string | null;
  peerReviewModel: string | null;
  status: JournalStatus;
  displayOrder: number;
  issueCount: number;
  articleCount: number;
}

export interface PublicJournalDetail extends PublicJournalSummary {
  fullDescription: string | null;
  aims: string | null;
  scope: string | null;
  keywords: string[];
  coden: string | null;
  doiPrefix: string | null;
  publicationLanguage: string | null;
  copyrightPolicy: string | null;
  licenseName: string | null;
  licenseUrl: string | null;
  archivingPolicy: string | null;
  indexingInfo: string | null;
  acceptedArticleTypes: string[];
  editorInChiefName: string | null;
  managingEditorName: string | null;
  editorialEmail: string | null;
  contactInfo: string | null;
  websiteUrl: string | null;
  googleFormUrl: string | null;
  submissionsEnabled: boolean;
  submissionInstructions: string | null;
  submissionNotice: string | null;
  apcFinalized: boolean;
  apcSubmissionFee: string | null;
  apcAmount: string | null;
  apcCurrency: string | null;
  apcWaiverPolicy: string | null;
  apcDiscountPolicy: string | null;
  apcRefundPolicy: string | null;
  apcPaymentInstructions: string | null;
  specialIssuesEnabled: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
}

export interface PublicCallForPapers {
  id: string;
  journalId: string | null;
  journal: { id: string; name: string; acronym: string; slug: string } | null;
  title: string;
  slug: string;
  description: string | null;
  researchTopics: string[];
  guestEditors: string | null;
  submissionDeadline: string | null;
  submissionUrl: string | null;
  status: CallStatus;
  isExpired: boolean;
  publishedAt: string | null;
}

export interface PublicSpecialIssue {
  id: string;
  journalId: string;
  journal: { id: string; name: string; acronym: string; slug: string };
  title: string;
  slug: string;
  guestEditors: string | null;
  description: string | null;
  aimsAndScope: string | null;
  keywords: string[];
  submissionDeadline: string | null;
  submissionInstructions: string | null;
  submissionUrl: string | null;
  bannerUrl: string | null;
  status: SpecialIssueStatus;
  publishedAt: string | null;
}
