
/* eslint-disable @typescript-eslint/no-require-imports */

const { PrismaClient } = require('@prisma/client');
const { faker } = require('@faker-js/faker');
const bcrypt = require('bcrypt');

const rolesData = require('./data/roles');
const usersData = require('./data/users');
const permissionsData = require('./data/permissions');
const menusData = require('./data/menu');

const prisma = new PrismaClient();

const slugify = (text) => {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

async function main() {
  console.log('Running database seeding...');

  const hashedPassword = await bcrypt.hash('Rangdhara@Fabrics', 10);

  await prisma.$transaction(
    async (tx) => {
      // Validate role and user configuration.
      const superadminRoleData = rolesData.find(
        (role) => role.slug === 'superadmin',
      );

      const superadminUserData = usersData.find(
        (user) => user.roleSlug === 'superadmin',
      );

      if (!superadminRoleData || !superadminUserData) {
        throw new Error(
          'Superadmin role or superadmin user is missing from seed data.',
        );
      }

      // -------------------------------------------------
      // SEED SUPERADMIN ROLE
      // -------------------------------------------------

      const superadminRole = await tx.userRole.upsert({
        where: { slug: 'superadmin' },
        update: {
          name: superadminRoleData.name,
          description: superadminRoleData.description,
          isProtected: true,
          isDefault: false,
        },
        create: {
          slug: superadminRoleData.slug,
          name: superadminRoleData.name,
          description: superadminRoleData.description,
          isProtected: true,
          isDefault: false,
          createdAt: new Date(),
        },
      });

      // -------------------------------------------------
      // SEED SUPERADMIN USER
      // -------------------------------------------------

      const superadminUser = await tx.user.upsert({
        where: { email: superadminUserData.email },
        update: {
          name: superadminUserData.name,
          roleId: superadminRole.id,
          avatar: superadminUserData.avatar
            ? '/media/avatars/' + superadminUserData.avatar
            : null,
        },
        create: {
          email: superadminUserData.email,
          name: superadminUserData.name,
          password: hashedPassword,
          roleId: superadminRole.id,
          avatar: superadminUserData.avatar
            ? '/media/avatars/' + superadminUserData.avatar
            : null,
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
          createdAt: new Date(),
        },
      });

      console.log('Superadmin user seeded.');

      // -------------------------------------------------
      // SEED REMAINING ROLES
      // -------------------------------------------------

      for (const role of rolesData) {
        await tx.userRole.upsert({
          where: { slug: role.slug },
          update: {
            name: role.name,
            description: role.description,
            isDefault: role.isDefault || false,
            isProtected: role.isProtected || false,
          },
          create: {
            slug: role.slug,
            name: role.name,
            description: role.description,
            isDefault: role.isDefault || false,
            isProtected: role.isProtected || false,
            createdAt: new Date(),
            createdByUserId: superadminUser.id,
          },
        });
      }

      console.log('Roles seeded.');

      // -------------------------------------------------
      // SEED PERMISSIONS
      // -------------------------------------------------

      for (const permission of permissionsData) {
        await tx.userPermission.upsert({
          where: { slug: permission.slug },
          update: {
            name: permission.name,
            description: permission.description,
          },
          create: {
            slug: permission.slug,
            name: permission.name,
            description: permission.description,
            createdAt: new Date(),
            createdByUserId: superadminUser.id,
          },
        });
      }

      console.log('Permissions seeded.');

      // -------------------------------------------------
      // SEED ROLE PERMISSIONS
      // Superadmin receives all permissions.
      // Admin and Staff permissions can be assigned later.
      // -------------------------------------------------

      const seededRoles = await tx.userRole.findMany({
        where: {
          slug: {
            in: rolesData.map((role) => role.slug),
          },
        },
      });

      const seededPermissions = await tx.userPermission.findMany();

      const roleIds = seededRoles.map((role) => role.id);

      // Clear previous random role-permission assignments.
      await tx.userRolePermission.deleteMany({
        where: {
          roleId: {
            in: roleIds,
          },
        },
      });

      const superadminRoleRecord = seededRoles.find(
        (role) => role.slug === 'superadmin',
      );

      if (superadminRoleRecord) {
        await Promise.all(
          seededPermissions.map((permission) =>
            tx.userRolePermission.create({
              data: {
                roleId: superadminRoleRecord.id,
                permissionId: permission.id,
                assignedAt: new Date(),
              },
            }),
          ),
        );
      }

      console.log('UserRolePermissions seeded.');

      // -------------------------------------------------
      // SEED USERS
      // -------------------------------------------------

      for (const user of usersData) {
        const role = seededRoles.find(
          (item) => item.slug === user.roleSlug,
        );

        if (!role) {
          throw new Error(
            `Role "${user.roleSlug}" not found for user "${user.email}".`,
          );
        }

        await tx.user.upsert({
          where: { email: user.email },
          update: {
            name: user.name,
            roleId: role.id,
            avatar: user.avatar
              ? '/media/avatars/' + user.avatar
              : null,
          },
          create: {
            email: user.email,
            name: user.name,
            password: hashedPassword,
            avatar: user.avatar
              ? '/media/avatars/' + user.avatar
              : null,
            roleId: role.id,
            emailVerifiedAt: new Date(),
            status: 'ACTIVE',
            createdAt: new Date(),
          },
        });
      }

      console.log('Users seeded.');

      // -------------------------------------------------
      // FETCH SEEDED USERS FOR AUDIT LOGS
      // -------------------------------------------------

      const seededUsers = await tx.user.findMany({
        where: {
          email: {
            in: usersData.map((user) => user.email),
          },
        },
      });

      if (seededUsers.length > 0) {
        // -------------------------------------------------
        // SEED AUDIT LOGS
        // -------------------------------------------------

        const verbMap = {
          CREATE: ['created', 'added', 'initialized', 'generated'],
          UPDATE: ['updated', 'modified', 'changed', 'edited'],
          DELETE: ['deleted', 'removed', 'cleared', 'erased'],
          FETCH: ['fetched', 'retrieved', 'requested', 'accessed'],
        };

        const systemLogPromises = Array.from({ length: 20 }).map(() => {
          const selectedUser = faker.helpers.arrayElement(seededUsers);
          const event = faker.helpers.arrayElement([
            'CREATE',
            'UPDATE',
            'DELETE',
            'FETCH',
          ]);

          const descriptionVerb = faker.helpers.arrayElement(
            verbMap[event],
          );

          return tx.systemLog.create({
            data: {
              event,
              userId: selectedUser.id,
              entityId: selectedUser.id,
              entityType: 'user',
              description: `user was ${descriptionVerb}`,
              createdAt: new Date(),
              ipAddress: faker.internet.ipv4(),
            },
          });
        });

        await Promise.all(systemLogPromises);

        console.log('Audit logs seeded.');
      }

      // -------------------------------------------------
      // SEED SETTINGS
      // -------------------------------------------------

      await tx.systemSetting.create({
        data: {
          name: 'Metronic',
        },
      });

      console.log('Settings seeded.');

      // -------------------------------------------------
      // SEED MENUS
      // -------------------------------------------------

      await tx.menu.deleteMany({});

      async function seedMenuTree(items, parentId = null) {
        for (let index = 0; index < items.length; index++) {
          const item = items[index];

          const hasChildren =
            Array.isArray(item.children) && item.children.length > 0;

          const menuType =
            item.menuType ||
            (item.heading
              ? 'label'
              : hasChildren
                ? 'group'
                : 'item');

          const title = item.title || item.heading;

          const menu = await tx.menu.create({
            data: {
              title,
              slug: item.slug || slugify(title),
              path: item.path || null,
              icon: item.icon || null,
              parentId,
              module: item.module || null,
              permission: item.permission || null,
              sortOrder: index + 1,
              status: item.status !== false,
              menuType,
              target: item.target || '_self',
            },
          });

          if (hasChildren) {
            await seedMenuTree(item.children, menu.id);
          }
        }
      }

      await seedMenuTree(menusData);

      console.log('Menus seeded successfully.');
      console.log('Database seeding completed!');
    },
    {
      timeout: 520000,
      maxWait: 520000,
    },
  );
}

main()
  .catch((error) => {
    console.error('Error during seeding:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
