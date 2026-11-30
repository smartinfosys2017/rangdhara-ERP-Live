
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient({
  log: ['query', 'info', 'warn', 'error'],
});

async function main() {
  console.log('Setting up database...');

  const password = await bcrypt.hash('Rangdhara@Fabrics', 10);

  await prisma.$transaction(
    async (tx) => {
      // Define system roles
      const roles = [
        {
          slug: 'superadmin',
          name: 'Super Administrator',
          description: 'Complete access and control over the entire system.',
          isProtected: true,
          isDefault: false,
        },
        {
          slug: 'admin',
          name: 'Administrator',
          description: 'Administrative access to manage users and system operations.',
          isProtected: true,
          isDefault: false,
        },
        {
          slug: 'staff',
          name: 'Staff',
          description: 'Staff member with limited access based on assigned permissions.',
          isProtected: false,
          isDefault: false,
        },
      ];

      // Create or update roles
      const roleMap = {};

      for (const role of roles) {
        const savedRole = await tx.userRole.upsert({
          where: { slug: role.slug },
          update: {
            name: role.name,
            description: role.description,
            isProtected: role.isProtected,
            isDefault: role.isDefault,
          },
          create: role,
        });

        roleMap[role.slug] = savedRole;
      }

      // Define users
      const users = [
        {
          name: 'Super Administrator',
          email: 'admin@rangdharafabrics.com',
          roleSlug: 'superadmin',
          isProtected: true,
        },
        {
          name: 'John Admin',
          email: 'john.admin@example.com',
          roleSlug: 'admin',
          isProtected: true,
        },
        {
          name: 'Michael Staff',
          email: 'michael.staff@example.com',
          roleSlug: 'staff',
          isProtected: false,
        },
      ];

      // Create or update users
      for (const user of users) {
        await tx.user.upsert({
          where: { email: user.email },
          update: {
            name: user.name,
            roleId: roleMap[user.roleSlug].id,
            isProtected: user.isProtected,
          },
          create: {
            name: user.name,
            email: user.email,
            password,
            roleId: roleMap[user.roleSlug].id,
            isProtected: user.isProtected,
            avatar: null,
            emailVerifiedAt: new Date(),
            status: 'ACTIVE',
          },
        });
      }

      console.log('Roles and users seeded successfully!');
    },
    {
      timeout: 120000,
      maxWait: 120000,
    },
  );

  console.log('Database setup completed!');
}

main()
  .catch((error) => {
    console.error('Error during seeding:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
