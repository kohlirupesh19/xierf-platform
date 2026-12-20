import { PrismaClient } from '@prisma/client';
import { POLICY_PAGE_TEMPLATES } from './policy-templates';

const prisma = new PrismaClient();

const SYSTEM_PERMISSIONS: Array<{ code: string; description: string; module: string }> = [
  { code: 'admins.manage', description: 'Create, update, deactivate administrator accounts', module: 'admins' },
  { code: 'roles.manage', description: 'Assign and modify administrator roles', module: 'admins' },
  { code: 'publisher.manage', description: 'Manage publisher-wide settings and identity', module: 'publisher' },
  { code: 'journals.manage', description: 'Create, edit, preview journals and journal settings', module: 'journals' },
  { code: 'journals.publish', description: 'Publish, unpublish, and archive journal profiles', module: 'journals' },
  { code: 'settings.read', description: 'Read journal and publisher settings', module: 'settings' },
  { code: 'settings.update', description: 'Modify journal settings and submission URL', module: 'settings' },
  { code: 'volumes.manage', description: 'Create, edit, archive volumes', module: 'volumes' },
  { code: 'issues.manage', description: 'Create, edit, preview, reorder issues', module: 'issues' },
  { code: 'issues.publish', description: 'Publish, unpublish, and archive issues', module: 'issues' },
  { code: 'articles.manage', description: 'Create, edit, upload PDFs for articles', module: 'articles' },
  { code: 'articles.publish', description: 'Publish, unpublish, archive, retract articles', module: 'articles' },
  { code: 'editorial.manage', description: 'Manage editorial board profiles and journal assignments', module: 'editorial' },
  { code: 'special_issues.manage', description: 'Create, edit, publish special issues', module: 'special_issues' },
  { code: 'calls.manage', description: 'Create, edit, publish calls for papers', module: 'calls' },
  { code: 'pages.manage', description: 'Create, edit, publish CMS and policy pages', module: 'pages' },
  { code: 'announcements.manage', description: 'Manage publisher and journal announcements', module: 'announcements' },
  { code: 'media.manage', description: 'Upload, inspect, delete media files', module: 'media' },
  { code: 'audit.read', description: 'View and search security audit logs', module: 'audit' },
];

const SYSTEM_ROLES: Array<{
  name: string;
  displayName: string;
  description: string;
  permissions: string[];
}> = [
  {
    name: 'SUPER_ADMIN',
    displayName: 'Super Administrator',
    description: 'Complete publisher-wide access across all journals, users, settings, publishing, and audit logs.',
    permissions: SYSTEM_PERMISSIONS.map((p) => p.code),
  },
  {
    name: 'PUBLISHER_ADMIN',
    displayName: 'Publisher Administrator',
    description: 'Manages publisher-wide pages, settings, all authorized journals, announcements, and publishing workflows.',
    permissions: [
      'publisher.manage',
      'journals.manage',
      'journals.publish',
      'settings.read',
      'settings.update',
      'volumes.manage',
      'issues.manage',
      'issues.publish',
      'articles.manage',
      'articles.publish',
      'editorial.manage',
      'special_issues.manage',
      'calls.manage',
      'pages.manage',
      'announcements.manage',
      'media.manage',
      'audit.read',
    ],
  },
  {
    name: 'JOURNAL_ADMIN',
    displayName: 'Journal Administrator',
    description: 'Manages assigned journals, including metadata, volumes, issues, articles, editorial boards, policies, and submissions.',
    permissions: [
      'settings.read',
      'settings.update',
      'journals.manage',
      'volumes.manage',
      'issues.manage',
      'issues.publish',
      'articles.manage',
      'articles.publish',
      'editorial.manage',
      'special_issues.manage',
      'calls.manage',
      'pages.manage',
      'announcements.manage',
      'media.manage',
    ],
  },
  {
    name: 'MANAGING_EDITOR',
    displayName: 'Managing Editor',
    description: 'Manages volumes, issues, articles, editorial board, announcements, and publishing workflows.',
    permissions: [
      'settings.read',
      'volumes.manage',
      'issues.manage',
      'issues.publish',
      'articles.manage',
      'articles.publish',
      'editorial.manage',
      'special_issues.manage',
      'calls.manage',
      'announcements.manage',
      'media.manage',
    ],
  },
  {
    name: 'EDITOR',
    displayName: 'Editor',
    description: 'Prepares volumes, issue drafts, article metadata, and media uploads for assigned journals.',
    permissions: [
      'settings.read',
      'volumes.manage',
      'issues.manage',
      'articles.manage',
      'media.manage',
    ],
  },
  {
    name: 'CONTENT_ADMIN',
    displayName: 'Content Administrator',
    description: 'Manages CMS pages, policies, announcements, calls, editorial info, and contact settings.',
    permissions: [
      'settings.read',
      'settings.update',
      'editorial.manage',
      'pages.manage',
      'announcements.manage',
      'calls.manage',
      'media.manage',
    ],
  },
  {
    name: 'CONTENT_EDITOR',
    displayName: 'Content Editor',
    description: 'Manages authorized CMS pages, announcements, and calls for papers without sensitive configuration access.',
    permissions: [
      'pages.manage',
      'announcements.manage',
      'calls.manage',
      'media.manage',
    ],
  },
  {
    name: 'READ_ONLY_AUDITOR',
    displayName: 'Read-Only Auditor',
    description: 'Read-only access to permitted records and security audit history. Cannot modify or publish content.',
    permissions: [
      'settings.read',
      'audit.read',
    ],
  },
];

// Initial 12 journals — exact supplied titles, acronyms, and ISO 4 abbreviations verbatim.
// Registered as DRAFT (isPublic = false) with ZERO fabricated ISSNs, DOIs, editors, articles, or indexing claims.
const INITIAL_JOURNALS: Array<{
  name: string;
  acronym: string;
  standardAbbreviation: string;
  slug: string;
  displayOrder: number;
}> = [
  {
    name: 'International Journal of Frontier Models and Agents',
    acronym: 'IJFMA',
    standardAbbreviation: 'Int. J. Front. Models Agents',
    slug: 'ijfma',
    displayOrder: 1,
  },
  {
    name: 'International Journal of Trustworthy Applied AI',
    acronym: 'IJTAAI',
    standardAbbreviation: 'Int. J. Trustworthy Appl. AI',
    slug: 'ijtaai',
    displayOrder: 2,
  },
  {
    name: 'International Journal of Digital Trust and Cyber Resilience',
    acronym: 'IJDTCR',
    standardAbbreviation: 'Int. J. Digit. Trust Cyber Resil.',
    slug: 'ijdtcr',
    displayOrder: 3,
  },
  {
    name: 'International Journal of Smart Engineering Systems Review',
    acronym: 'IJSESR',
    standardAbbreviation: 'Int. J. Smart Eng. Syst. Rev.',
    slug: 'ijsesr',
    displayOrder: 4,
  },
  {
    name: 'International Journal of Digital Enterprise and Strategy',
    acronym: 'IJDES',
    standardAbbreviation: 'Int. J. Digit. Enterp. Strategy',
    slug: 'ijdes',
    displayOrder: 5,
  },
  {
    name: 'International Journal of Technology Law and Governance Review',
    acronym: 'IJTLGR',
    standardAbbreviation: 'Int. J. Technol. Law Gov. Rev.',
    slug: 'ijtlgr',
    displayOrder: 6,
  },
  {
    name: 'International Journal of Precision Health and Biosciences',
    acronym: 'IJPHB',
    standardAbbreviation: 'Int. J. Precis. Health Biosci.',
    slug: 'ijphb',
    displayOrder: 7,
  },
  {
    name: 'International Journal of Climate, Energy and Sustainability Studies',
    acronym: 'IJCESS',
    standardAbbreviation: 'Int. J. Clim. Energy Sustain. Stud.',
    slug: 'ijcess',
    displayOrder: 8,
  },
  {
    name: 'International Journal of Smart Agriculture and Food Systems',
    acronym: 'IJSAFS',
    standardAbbreviation: 'Int. J. Smart Agric. Food Syst.',
    slug: 'ijsafs',
    displayOrder: 9,
  },
  {
    name: 'International Journal of Future Learning and Pedagogy',
    acronym: 'IJFLP',
    standardAbbreviation: 'Int. J. Future Learn. Pedagog.',
    slug: 'ijflp',
    displayOrder: 10,
  },
  {
    name: 'International Journal of Humanities and Digital Society',
    acronym: 'IJHDS',
    standardAbbreviation: 'Int. J. Humanit. Digit. Soc.',
    slug: 'ijhds',
    displayOrder: 11,
  },
  {
    name: 'International Journal of Frontier Sciences and Mathematics',
    acronym: 'IJFSM',
    standardAbbreviation: 'Int. J. Front. Sci. Math.',
    slug: 'ijfsm',
    displayOrder: 12,
  },
];

async function main() {
  console.log('Seeding multi-journal publisher platform roles, permissions, default publisher, policy templates, and 12 draft journals...');
  console.log('NOTE: No fake articles, issues, editorial members, ISSNs, DOIs, or indexing claims are seeded.');

  for (const perm of SYSTEM_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { description: perm.description, module: perm.module },
      create: perm,
    });
  }

  for (const roleDef of SYSTEM_ROLES) {
    const role = await prisma.role.upsert({
      where: { name: roleDef.name },
      update: { displayName: roleDef.displayName, description: roleDef.description },
      create: {
        name: roleDef.name,
        displayName: roleDef.displayName,
        description: roleDef.description,
        isSystem: true,
      },
    });

    for (const permCode of roleDef.permissions) {
      const perm = await prisma.permission.findUniqueOrThrow({ where: { code: permCode } });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
        update: {},
        create: { roleId: role.id, permissionId: perm.id },
      });
    }
  }

  await prisma.publisher.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      name: 'Frontier Academic Publishing',
      shortName: 'FAP',
      tagline: 'Independent scholarly publishing across frontier computing, engineering, sciences, and society.',
      description:
        'A central multi-journal academic publishing platform supporting peer-reviewed scholarly journals, structured metadata, and transparent editorial standards.',
      defaultLanguage: 'English',
      defaultTimezone: 'UTC',
      footerDescription:
        'Central multi-journal academic publishing platform. Individual journal policies, publication schedules, and identifiers are managed per journal.',
      seoDefaultTitle: 'Frontier Academic Publishing — Multi-Journal Scholarly Platform',
      seoDefaultDescription:
        'Explore peer-reviewed academic journals, current issues, published articles, calls for papers, and scholarly policies.',
    },
  });

  await prisma.journalSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      journalName: 'International Journal of Frontier Models and Agents',
      journalAbbreviation: 'IJFMA',
      tagline:
        'Advancing Intelligent Models, Autonomous Agents, and Next-Generation Computational Systems.',
      publicationFrequency: 'Quarterly (four issues annually)',
      language: 'English',
      peerReviewModel: 'Double-anonymous peer review',
      openAccessStatement:
        'IJFMA is an open-access, peer-reviewed online scholarly journal committed to immediate, barrier-free global access to published research.',
      copyrightStatement:
        'Authors retain rights as specified in the applicable article license. Copyright and licensing terms are displayed clearly on every published article.',
      licenseName: 'Creative Commons Attribution 4.0 International (CC BY 4.0)',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      apcFinalized: false,
      specialIssuesEnabled: false,
      footerDescription:
        'International peer-reviewed open-access journal publishing original contributions in frontier AI models, autonomous intelligent agents, advanced machine learning, and next-generation computational systems.',
      seoDefaultTitle: 'International Journal of Frontier Models and Agents (IJFMA)',
      seoDefaultDescription:
        'Advancing Intelligent Models, Autonomous Agents, and Next-Generation Computational Systems. Quarterly open-access double-anonymous peer-reviewed scholarly journal.',
    },
  });

  // Register the 12 initial journals in DRAFT status (unpublished until authorized administrator completes & publishes them)
  let ijfmaJournalId: string | null = null;
  for (const j of INITIAL_JOURNALS) {
    const existing = await prisma.journal.findFirst({
      where: {
        OR: [{ slug: j.slug }, { acronym: j.acronym }],
      },
      select: { id: true },
    });
    const record = existing
      ? await prisma.journal.update({
          where: { id: existing.id },
          data: {
            // Preserve admin edits; only ensure core reference fields remain intact if untouched
          },
          select: { id: true, slug: true },
        })
      : await prisma.journal.create({
          data: {
            publisherId: 'default',
            name: j.name,
            acronym: j.acronym,
            standardAbbreviation: j.standardAbbreviation,
            slug: j.slug,
            status: 'DRAFT',
            isPublic: false,
            displayOrder: j.displayOrder,
            apcFinalized: false,
            submissionsEnabled: true,
            specialIssuesEnabled: true,
          },
          select: { id: true, slug: true },
        });
    if (record.slug === 'ijfma') {
      ijfmaJournalId = record.id;
    }
  }

  // Safely associate any legacy unscoped volumes, issues, or articles with IJFMA
  if (ijfmaJournalId) {
    await prisma.volume.updateMany({ where: { journalId: null }, data: { journalId: ijfmaJournalId } });
    await prisma.issue.updateMany({ where: { journalId: null }, data: { journalId: ijfmaJournalId } });
    await prisma.article.updateMany({ where: { journalId: null }, data: { journalId: ijfmaJournalId } });
  }

  // Seed publisher-wide policy page templates (journalId = null)
  for (const tpl of POLICY_PAGE_TEMPLATES) {
    await prisma.journalPage.upsert({
      where: { slug: tpl.slug },
      update: {},
      create: {
        slug: tpl.slug,
        title: tpl.title,
        category: tpl.category,
        summary: tpl.summary,
        contentHtml: tpl.contentHtml.trim(),
        seoTitle: tpl.title,
        seoDescription: tpl.summary,
        displayOrder: tpl.displayOrder,
        isPublished: true,
      },
    });
  }

  console.log(`Seed completed successfully. ${INITIAL_JOURNALS.length} journals registered in DRAFT status.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
