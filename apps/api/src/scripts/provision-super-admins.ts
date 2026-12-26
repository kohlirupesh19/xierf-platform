import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const idx = trimmed.indexOf('=');
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), 'apps/api/.env'));
loadEnvFile(path.resolve(process.cwd(), '.env'));

const prisma = new PrismaClient();

const INITIAL_SUPER_ADMINS = [
  { fullName: 'Anand Singh Rajawat', email: 'anandrajawatds@gmail.com' },
  { fullName: 'Rupesh Kohli', email: 'kohlirupesh12@gmail.com' },
];

async function main() {
  const superAdminRole = await prisma.role.findUnique({ where: { name: 'SUPER_ADMIN' } });
  if (!superAdminRole) {
    throw new Error('SUPER_ADMIN role not found. Apply migrations first.');
  }

  for (const target of INITIAL_SUPER_ADMINS) {
    const email = target.email.trim().toLowerCase();

    // Revoke any superseded password-based invitations so nobody can attach a password credential
    const revoked = await prisma.userInvitation.updateMany({
      where: { email, roleName: 'SUPER_ADMIN', acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count > 0) {
      console.log(`[CLEANUP] Revoked ${revoked.count} superseded password-based invitation(s) for ${email}.`);
    }

    const existing = await prisma.adminUser.findUnique({ where: { email } });
    if (existing) {
      // Preserve user ID & historical records; enforce EMAIL_OTP_ONLY & remove any password credential
      await prisma.$transaction([
        prisma.adminUser.update({
          where: { id: existing.id },
          data: {
            fullName: target.fullName,
            passwordHash: null,
            authenticationPolicy: 'EMAIL_OTP_ONLY',
            isProtectedAccount: true,
            isActive: true,
          },
        }),
        prisma.userRole.upsert({
          where: { userId_roleId: { userId: existing.id, roleId: superAdminRole.id } },
          create: { userId: existing.id, roleId: superAdminRole.id },
          update: {},
        }),
        prisma.passwordResetToken.updateMany({
          where: { userId: existing.id, usedAt: null },
          data: { usedAt: new Date() },
        }),
      ]);
      console.log(`[MIGRATED] ${email} (id=${existing.id}) enforced EMAIL_OTP_ONLY, passwordHash=NULL, isProtectedAccount=true.`);
    } else {
      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.adminUser.create({
          data: {
            email,
            fullName: target.fullName,
            passwordHash: null,
            authenticationPolicy: 'EMAIL_OTP_ONLY',
            isProtectedAccount: true,
            isActive: true,
            emailVerified: false,
            accountStatus: 'PENDING_VERIFICATION',
          },
        });
        await tx.userRole.create({
          data: { userId: user.id, roleId: superAdminRole.id },
        });
        return user;
      });
      await prisma.auditLog.create({
        data: {
          actorId: created.id,
          actorEmail: 'system:bootstrap',
          action: 'admin_user.protected_super_admin_bootstrapped',
          resourceType: 'admin_user',
          resourceId: created.id,
          outcome: 'SUCCESS',
          metadata: { email, authenticationPolicy: 'EMAIL_OTP_ONLY', isProtectedAccount: true },
        },
      });
      console.log(`[PROVISIONED] ${target.fullName} <${email}> (id=${created.id}, EMAIL_OTP_ONLY, passwordHash=NULL, PENDING_VERIFICATION).`);
    }
  }
}

main()
  .catch((err) => {
    console.error('Passwordless Super Admin bootstrap failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
