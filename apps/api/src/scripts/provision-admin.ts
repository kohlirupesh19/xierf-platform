import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { passwordSchema } from '@ijfma/validation';

const prisma = new PrismaClient();

async function prompt(rl: readline.Interface, label: string): Promise<string> {
  const answer = await rl.question(label);
  return answer.trim();
}

async function main() {
  let email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase() || '';
  let fullName = process.env.INITIAL_ADMIN_NAME?.trim() || '';
  let password = process.env.INITIAL_ADMIN_PASSWORD || '';

  if (!email || !fullName || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!email) email = (await prompt(rl, 'Super Admin Email: ')).toLowerCase();
      if (!fullName) fullName = await prompt(rl, 'Super Admin Full Name: ');
      if (!password) password = await rl.question('Super Admin Password (min 12 chars, mixed + symbol): ');
    } finally {
      rl.close();
    }
  }

  if (!email || !email.includes('@')) {
    throw new Error('A valid email address is required.');
  }
  if (!fullName || fullName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }
  const pwCheck = passwordSchema.safeParse(password);
  if (!pwCheck.success) {
    throw new Error(`Password policy failed: ${pwCheck.error.issues.map((i) => i.message).join('; ')}`);
  }

  const superAdminRole = await prisma.role.findUnique({ where: { name: 'SUPER_ADMIN' } });
  if (!superAdminRole) {
    throw new Error('SUPER_ADMIN role not found. Run `npm run prisma:seed` first.');
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    await prisma.$transaction([
      prisma.adminUser.update({
        where: { id: existing.id },
        data: { fullName, passwordHash, isActive: true, failedLoginAttempts: 0, lockedUntil: null },
      }),
      prisma.userRole.upsert({
        where: { userId_roleId: { userId: existing.id, roleId: superAdminRole.id } },
        update: {},
        create: { userId: existing.id, roleId: superAdminRole.id },
      }),
    ]);
    console.log(`Updated existing administrator and ensured SUPER_ADMIN role for ${email}.`);
  } else {
    const user = await prisma.adminUser.create({
      data: {
        email,
        fullName,
        passwordHash,
        isActive: true,
        passwordChangedAt: new Date(),
      },
    });
    await prisma.userRole.create({
      data: { userId: user.id, roleId: superAdminRole.id },
    });
    console.log(`Provisioned SUPER_ADMIN account for ${email}.`);
  }

  await prisma.auditLog.create({
    data: {
      actorEmail: email,
      action: 'admin_user.cli_provisioned',
      resourceType: 'admin_user',
      outcome: 'SUCCESS',
      metadata: { role: 'SUPER_ADMIN' },
    },
  });
}

main()
  .catch((err) => {
    console.error('Admin provisioning failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
