import { NextResponse } from 'next/server';

import { getServerSession } from 'next-auth/next';
import { getClientIP } from '@/lib/api';
import { isUnique } from '@/lib/db';
import { prisma } from '@/lib/prisma';
import { systemLog } from '@/services/system-log';
import {
  RoleSchema
} from

  '@/app/(protected)/user-management/roles/forms/role-schema';
import authOptions from '@/app/api/auth/[...nextauth]/auth-options';

// GET: Fetch all roles with permissions and audit details
export async function GET(request) {
  try {
    // Validate user session
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { message: "Unauthorized request" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);

    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") || "1", 10) || 1
    );

    const requestedLimit = Number.parseInt(
      searchParams.get("limit") || "10",
      10
    );

    const limit = Math.min(
      10000,
      Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 10)
    );

    const sort = searchParams.get("sort") || "createdAt";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";

    const allowedSortFields = [
      "id",
      "name",
      "slug",
      "description",
      "status",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort)
      ? sort
      : "createdAt";

    const query = searchParams.get("query")?.trim() || "";
    const status = searchParams.get("status");

    const createdFrom = searchParams.get("createdFrom");
    const createdTo = searchParams.get("createdTo");

    const updatedFrom = searchParams.get("updatedFrom");
    const updatedTo = searchParams.get("updatedTo");

    const createdBy = searchParams.get("createdBy");
    const updatedBy = searchParams.get("updatedBy");

    // Build date range conditions
    const getDateRange = (from, to) => {
      const condition = {};

      if (from) {
        const startDate = new Date(`${from}T00:00:00.000Z`);

        if (!Number.isNaN(startDate.getTime())) {
          condition.gte = startDate;
        }
      }

      if (to) {
        const endDate = new Date(`${to}T00:00:00.000Z`);

        if (!Number.isNaN(endDate.getTime())) {
          endDate.setUTCDate(endDate.getUTCDate() + 1);
          condition.lt = endDate;
        }
      }

      return Object.keys(condition).length ? condition : undefined;
    };

    // Exclude deleted roles and apply filters
    const where = {
      deletedAt: null,
      isTrashed: false,

      ...(status === "active"
        ? { status: true }
        : status === "inactive"
          ? { status: false }
          : {}),

      ...(getDateRange(createdFrom, createdTo)
        ? { createdAt: getDateRange(createdFrom, createdTo) }
        : {}),

      ...(getDateRange(updatedFrom, updatedTo)
        ? { updatedAt: getDateRange(updatedFrom, updatedTo) }
        : {}),
    };

    // Search role name, slug and description
    if (query) {
      where.OR = [
        {
          name: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          slug: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          description: {
            contains: query,
            mode: "insensitive",
          },
        },
      ];
    }

    // Created By filter
    if (createdBy) {
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { createby: createdBy },
            { createdByUserId: createdBy },
          ],
        },
      ];
    }

    // Updated By filter
    if (updatedBy) {
      where.AND = [
        ...(where.AND || []),
        {
          updateby: updatedBy,
        },
      ];
    }

    // Fetch total and role records
    const [total, records] = await Promise.all([
      prisma.userRole.count({
        where,
      }),

      prisma.userRole.findMany({
        where,
        orderBy: {
          [sortField]: dir,
        },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          permissions: {
            select: {
              permission: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                },
              },
            },
          },
          currencyid: true,
          Taxid: true,
        },
      }),
    ]);

    // Collect createdBy and updatedBy user IDs
    const userIds = [
      ...new Set(
        records
          .flatMap((item) => [
            item.createby,
            item.updateby,
            item.createdByUserId,
          ])
          .filter(Boolean)
          .map(String)
      ),
    ];

    // Fetch user names
    const users = userIds.length
      ? await prisma.user.findMany({
        where: {
          id: {
            in: userIds,
          },
        },
        select: {
          id: true,
          name: true,
        },
      })
      : [];

    const userMap = new Map(
      users.map((user) => [
        String(user.id),
        user.name || "-",
      ])
    );

    // Format role data
    const data = records.map((role) => ({
      ...role,

      // Permission details
      permissions:
        role.permissions?.map((item) => item.permission) || [],

      // Currency IDs
      currencyid:
        role.currencyid?.map((item) => String(item.id)) || [],

      // Tax IDs
      Taxid:
        role.Taxid?.map((item) => String(item.id)) || [],

      // Created / Updated user names
      createdByName:
        userMap.get(String(role.createby || role.createdByUserId)) || "-",

      updatedByName:
        userMap.get(String(role.updateby)) || "-",
    }));

    return NextResponse.json({
      success: true,
      message: "Roles fetched successfully.",
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      empty: total === 0,
    });
  } catch (error) {
    console.error("USER ROLE LIST ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to fetch roles.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { message: 'Unauthorized request' },
        { status: 401 }
      );
    }

    const clientIp = getClientIP(request);
    const body = await request.json();

    const parsedData = RoleSchema.safeParse(body);

    if (!parsedData.success) {
      return NextResponse.json(
        {
          message: 'Invalid input. Please check your data and try again.',
          errors: parsedData.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      name,
      slug,
      description,
      permissions = [],
      currencyid = [],
      Taxid = [],
      status = true,
      parentId = null,
    } = parsedData.data;

    // Normalize IDs
    const permissionIds = [...new Set(permissions.map(String))];
    const currencyIds = [...new Set(currencyid.map(Number))];
    const taxIds = [...new Set(Taxid.map(Number))];

    // Validate numeric IDs
    if (
      currencyIds.some((id) => !Number.isInteger(id) || id <= 0) ||
      taxIds.some((id) => !Number.isInteger(id) || id <= 0)
    ) {
      return NextResponse.json(
        { message: 'Invalid currency or tax ID.' },
        { status: 400 }
      );
    }

    // Check unique name and slug
    const isUniqueRole = await isUnique('userRole', { slug, name });

    if (!isUniqueRole) {
      return NextResponse.json(
        { message: 'Name and slug must be unique.' },
        { status: 400 }
      );
    }

    // Validate parent role
    if (parentId) {
      const parentRole = await prisma.userRole.findUnique({
        where: { id: parentId },
        select: { id: true },
      });

      if (!parentRole) {
        return NextResponse.json(
          { message: 'Selected parent role does not exist.' },
          { status: 400 }
        );
      }
    }

    const createdRole = await prisma.$transaction(async (tx) => {
      // Validate currencies exist
      if (currencyIds.length > 0) {
        const existingCurrencies = await tx.currency.findMany({
          where: {
            id: { in: currencyIds },
          },
          select: { id: true },
        });

        if (existingCurrencies.length !== currencyIds.length) {
          throw new Error('CURRENCY_NOT_FOUND');
        }
      }

      // Validate taxes exist
      if (taxIds.length > 0) {
        const existingTaxes = await tx.tax.findMany({
          where: {
            id: { in: taxIds },
          },
          select: { id: true },
        });

        if (existingTaxes.length !== taxIds.length) {
          throw new Error('TAX_NOT_FOUND');
        }
      }

      // Create role and connect multiple currencies and taxes
      const newRole = await tx.userRole.create({
        data: {
          name,
          slug,
          description: description || null,
          status,
          parentId: parentId || null,
          createby: session.user.id,
          currencyid: {
            connect: currencyIds.map((id) => ({ id })),
          },

          Taxid: {
            connect: taxIds.map((id) => ({ id })),
          },

          permissions: {
            create: permissionIds.map((permissionId) => ({
              permission: {
                connect: { id: permissionId },
              },
            })),
          },
        },
      });

      // Log event
      await systemLog(
        {
          event: 'create',
          userId: session.user.id,
          entityId: newRole.id,
          entityType: 'user.role',
          description: 'User role added.',
          ipAddress: clientIp,
        },
        tx
      );

      // Return role with relations
      return tx.userRole.findUnique({
        where: { id: newRole.id },
        include: {
          permissions: {
            include: {
              permission: true,
            },
          },
          currencyid: true,
          Taxid: true,
        },
      });
    });

    return NextResponse.json(
      {
        ...createdRole,
        permissions: createdRole.permissions.map(
          (item) => item.permission
        ),
        currencyid: createdRole.currencyid.map(
          (item) => String(item.id)
        ),
        Taxid: createdRole.Taxid.map(
          (item) => String(item.id)
        ),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create role error:', error);

    const messages = {
      CURRENCY_NOT_FOUND: 'One or more selected currencies do not exist.',
      TAX_NOT_FOUND: 'One or more selected tax rates do not exist.',
    };

    return NextResponse.json(
      {
        message:
          messages[error.message] ||
          'Oops! Something went wrong. Please try again in a moment.',
      },
      {
        status: messages[error.message] ? 400 : 500,
      }
    );
  }
}
