import { PrismaClient } from '@prisma/client';

/**
 * Creates/updates local-only dev preview accounts for reviewing the 3 separate localhost
 * dashboards with real DB foreign keys, RBAC permissions, and journal assignments.
 * Strictly refuses to run when NODE_ENV === 'production'.
 */
async function main() {
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  if (nodeEnv !== 'development') {
    throw new Error(
      `Refusing to seed dev preview accounts outside NODE_ENV=development (got "${nodeEnv}").`,
    );
  }

  const prisma = new PrismaClient();
  try {
    const journals = await prisma.journal.findMany({
      where: { deletedAt: null },
      orderBy: [{ acronym: 'asc' }],
      select: { id: true, acronym: true, name: true },
    });
    if (journals.length === 0) {
      throw new Error('No journals found in database. Seed journals first.');
    }

    const primaryJournal = journals.find((j) => j.acronym === 'IJFMA') ?? journals[0];
    const secondaryJournal = journals.find((j) => j.id !== primaryJournal.id) ?? primaryJournal;

    const roles = await prisma.role.findMany({
      where: { name: { in: ['CHIEF_EDITOR', 'EDITORIAL_BOARD', 'REVIEWER'] } },
    });
    const roleMap = new Map(roles.map((r) => [r.name, r]));

    const specs = [
      {
        email: 'dev.chief@xierf.local',
        username: 'dev.chief',
        fullName: 'Dev Editor in Chief',
        roleName: 'CHIEF_EDITOR',
        designation: 'Editor in Chief',
        journalIds: Array.from(new Set([primaryJournal.id, secondaryJournal.id])),
        permissionsOverride: undefined,
        isReviewerEligible: false,
      },
      {
        email: 'dev.board@xierf.local',
        username: 'dev.board',
        fullName: 'Dev Editorial Board Member',
        roleName: 'EDITORIAL_BOARD',
        designation: 'Associate Editor',
        journalIds: [primaryJournal.id],
        permissionsOverride: {
          canViewAllManuscripts: false,
          canScreenManuscripts: true,
          canInviteReviewers: true,
          canViewReviewReports: true,
          canSubmitRecommendations: true,
          canIssueFinalDecisions: false,
        },
        isReviewerEligible: false,
      },
      {
        email: 'dev.reviewer@xierf.local',
        username: 'dev.reviewer',
        fullName: 'Dev Peer Reviewer',
        roleName: 'REVIEWER',
        designation: 'Peer Reviewer',
        journalIds: [primaryJournal.id],
        permissionsOverride: undefined,
        isReviewerEligible: true,
      },
    ];

    for (const s of specs) {
      const role = roleMap.get(s.roleName);
      if (!role) {
        throw new Error(`Missing role ${s.roleName} in DB.`);
      }

      const user = await prisma.adminUser.upsert({
        where: { email: s.email },
        create: {
          email: s.email,
          username: s.username,
          fullName: s.fullName,
          passwordHash: null,
          authenticationPolicy: 'PASSWORD_REQUIRED',
          isProtectedAccount: false,
          isActive: true,
          emailVerified: true,
          emailVerifiedAt: new Date(),
          accountStatus: 'ACTIVE',
          approvalStatus: 'APPROVED',
          institution: 'XIERF Local Preview',
          isReviewerEligible: s.isReviewerEligible,
          reviewerAvailable: s.isReviewerEligible,
        },
        update: {
          fullName: s.fullName,
          isActive: true,
          emailVerified: true,
          accountStatus: 'ACTIVE',
          approvalStatus: 'APPROVED',
          isReviewerEligible: s.isReviewerEligible,
        },
      });

      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: role.id } },
        create: { userId: user.id, roleId: role.id },
        update: {},
      });

      for (const journalId of s.journalIds) {
        await prisma.userJournalAssignment.upsert({
          where: { userId_journalId: { userId: user.id, journalId } },
          create: {
            userId: user.id,
            journalId,
            roleId: role.id,
            designation: s.designation,
            permissionsOverride: s.permissionsOverride,
            isActive: true,
            status: 'ACTIVE',
            appointmentStart: new Date(),
          },
          update: {
            roleId: role.id,
            designation: s.designation,
            permissionsOverride: s.permissionsOverride,
            isActive: true,
            status: 'ACTIVE',
          },
        });
      }

      const assigned = journals
        .filter((j) => s.journalIds.includes(j.id))
        .map((j) => j.acronym)
        .join(', ');
      console.log(`✔ ${s.roleName} -> ${s.email} (journals: ${assigned})`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
