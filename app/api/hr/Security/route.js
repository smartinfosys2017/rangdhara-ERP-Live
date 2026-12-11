import { NextResponse } from "next/server";

import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

// ======================================================
// HELPERS
// ======================================================

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

function supportsCustomFieldsOnModel() {
  return Boolean(
    prisma?._runtimeDataModel?.models?.Security?.fields?.some?.(
      (field) => field.name === "customFields",
    ),
  );
}

async function hasCustomFieldsColumn() {
  const rows = await prisma.$queryRaw`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'security'
      AND column_name = 'customFields'
    LIMIT 1
  `;

  return rows.length > 0;
}

function validateCustomFields(value) {
  if (value === undefined) return { provided: false };
  if (value === null) return { provided: true, value: {} };

  if (typeof value !== "object" || Array.isArray(value)) {
    return { error: "customFields must be a valid object." };
  }

  return {
    provided: true,
    value: JSON.parse(JSON.stringify(value)),
  };
}

async function attachCustomFieldsFallback(items) {
  if (!items.length || supportsCustomFieldsOnModel()) {
    return items;
  }

  if (!(await hasCustomFieldsColumn())) {
    return items;
  }

  const ids = items.map((item) => item.id);
  const rows = await prisma.$queryRaw`
    SELECT "id", "customFields"
    FROM "security"
    WHERE "id" = ANY(${ids})
  `;

  const customFieldsMap = new Map(
    rows.map((row) => [row.id, row.customFields ?? {}]),
  );

  return items.map((item) => ({
    ...item,
    customFields: customFieldsMap.get(item.id) ?? {},
  }));
}

const validDate = (value) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00+05:30`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) !== value
  ) {
    return null;
  }

  return date;
};

async function attachUserNames(items) {
  const userIds = [
    ...new Set(
      items
        .flatMap((item) => [item.createby, item.updateby])
        .filter(Boolean)
        .map(String),
    ),
  ];

  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
    : [];

  const userMap = new Map(
    users.map((user) => [String(user.id), user.name || "-"]),
  );

  return items.map((item) => ({
    ...item,
    createdByName: userMap.get(String(item.createby)) || "-",
    updatedByName: userMap.get(String(item.updateby)) || "-",
  }));
}

const getDateRange = (from, to) => {
  const start = validDate(from);
  const end = validDate(to);

  if ((from && !start) || (to && !end)) {
    return { error: "Invalid date filter." };
  }

  if (start && end && start > end) {
    return { error: "The From date cannot be after the To date." };
  }

  return {
    range:
      start || end
        ? {
          ...(start ? { gte: start } : {}),
          ...(end
            ? {
              lt: new Date(end.getTime() + 24 * 60 * 60 * 1000),
            }
            : {}),
        }
        : undefined,
  };
};

const getSecurityWhere = (searchParams) => {
  const query = searchParams.get("query")?.trim() || "";
  const status = searchParams.get("status") || "all";
  const createdBy = searchParams.get("createdBy")?.trim() || "";
  const updatedBy = searchParams.get("updatedBy")?.trim() || "";

  const createdRange = getDateRange(
    searchParams.get("createdFrom"),
    searchParams.get("createdTo"),
  );

  const updatedRange = getDateRange(
    searchParams.get("updatedFrom"),
    searchParams.get("updatedTo"),
  );

  if (createdRange.error || updatedRange.error) {
    return {
      error: createdRange.error || updatedRange.error,
    };
  }

  return {
    where: {
      deletedAt: null,

      ...(query
        ? {
          OR: [
            {
              securityName: {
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
          ],
        }
        : {}),

      ...(createdBy ? { createby: createdBy } : {}),

      ...(updatedBy ? { updateby: updatedBy } : {}),

      ...(status === "active"
        ? { status: true }
        : status === "inactive"
          ? { status: false }
          : {}),

      ...(createdRange.range
        ? { createdAt: createdRange.range }
        : {}),

      ...(updatedRange.range
        ? { updatedAt: updatedRange.range }
        : {}),
    },
  };
};

const logSecurity = async ({
  request,
  event,
  Security,
  user,
}) => {
  if (!Security || !user?.id) return;

  await systemLog({
    event,
    userId: String(user.id),
    entityId: String(Security.id),
    entityType: "hr.security",
    description: `Employment Bond/Security Deposit ${event === "create"
        ? "created"
        : event === "update"
          ? "updated"
          : "deleted"
      }: ${Security.securityName}`,
    ipAddress: getClientIp(request),
  });
};

// ======================================================
// GET Security LIST
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("security");

    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);

    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") || "1", 10) || 1,
    );

    const requestedLimit = Number.parseInt(
      searchParams.get("limit") || "10",
      10,
    );

    const limit = Math.min(
      10000,
      Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 10),
    );

    const sort = searchParams.get("sort") || "createdAt";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";

    // Whitelist valid Prisma sort fields.
    const allowedSortFields = [
      "id",
      "securityName",
      "description",
      "status",
      "isDefault",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort)
      ? sort
      : "createdAt";

    const filterResult = getSecurityWhere(searchParams);

    if (filterResult.error) {
      return NextResponse.json(
        {
          success: false,
          message: filterResult.error,
        },
        { status: 400 },
      );
    }

    const where = { ...filterResult.where };
    const query = searchParams.get("query")?.trim() || "";

    if (query && (await hasCustomFieldsColumn())) {
      const matchingCustomFieldRows = await prisma.$queryRaw`
        SELECT s."id"
        FROM "security" AS s
        WHERE s."deletedAt" IS NULL
          AND s."customFields" IS NOT NULL
          AND CAST(s."customFields" AS TEXT) ILIKE ${`%${query}%`}
      `;

      const customFieldIds = matchingCustomFieldRows.map((row) => row.id);
      if (customFieldIds.length > 0) {
        where.OR = [
          ...(Array.isArray(where.OR) ? where.OR : []),
          { id: { in: customFieldIds } },
        ];
      }
    }

    const [total, rawData] = await Promise.all([
      prisma.Security.count({ where }),

      prisma.Security.findMany({
        where,
        orderBy: { [sortField]: dir },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const withCustomFields = await attachCustomFieldsFallback(rawData);
    const data = await attachUserNames(withCustomFields);

    return NextResponse.json({
      success: true,
      message: "Employment Bond/Security Deposit fetched successfully.",
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Security LIST ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to fetch Employment Bond/Security Deposit.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// CREATE Security
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("security");

    if (accessError) return accessError;

    const body = await request.json();
    const securityName = body.securityName?.trim();

    if (!securityName) {
      return NextResponse.json(
        {
          success: false,
          message: "Employment Bond/Security Deposit is required.",
        },
        { status: 400 },
      );
    }
    // Security Name length validation
    if (securityName.length > 255) {
      return NextResponse.json(
        {
          success: false,
          message: "Employment Bond/Security Deposit cannot exceed 255 characters.",
        },
        { status: 400 }
      );
    }

    if (typeof body.status !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Status is required.",
        },
        { status: 400 },
      );
    }

    if (typeof body.isDefault !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Default is required.",
        },
        { status: 400 },
      );
    }

    const customFieldsCheck = validateCustomFields(body.customFields);
    if (customFieldsCheck.error) {
      return NextResponse.json(
        {
          success: false,
          message: customFieldsCheck.error,
        },
        { status: 400 },
      );
    }

    const submittedCustomFields = customFieldsCheck.provided
      ? customFieldsCheck.value
      : {};
    const modelSupportsCustomFields = supportsCustomFieldsOnModel();

    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please log in again.",
        },
        { status: 401 },
      );
    }
    // Check duplicate Security name (case-insensitive)
    const existingGroup = await prisma.Security.findFirst({
      where: {
        securityName: {
          equals: securityName,
          mode: "insensitive",
        },
        deletedAt: null,
      },
    });

    if (existingGroup) {
      return NextResponse.json(
        {
          success: false,
          message: "This Employment Bond/Security Deposit already exists. Please enter a unique name.",
        },
        { status: 409 }
      );
    }
    let Security = await prisma.$transaction(async (tx) => {
      if (body.isDefault === true) {
        await tx.Security.updateMany({
          where: {
            isDefault: true,
            deletedAt: null,
          },
          data: {
            isDefault: false,
            updateby: String(user.id),
            lastSyncAt: new Date(),
          },
        });
      }

      return tx.Security.create({
        data: {
          securityName,
          description: body.description?.trim() || null,
          status: body.status,
          isDefault: body.isDefault,
          ...(modelSupportsCustomFields
            ? { customFields: submittedCustomFields }
            : {}),
          createby: String(user.id),
          lastSyncAt: new Date(),
        },
      });
    });

    if (!modelSupportsCustomFields && (await hasCustomFieldsColumn())) {
      await prisma.$executeRaw`
        UPDATE "security"
        SET "customFields" = ${JSON.stringify(submittedCustomFields)}::jsonb
        WHERE "id" = ${Security.id}
      `;
      Security = {
        ...Security,
        customFields: submittedCustomFields,
      };
    }

    await logSecurity({
      request,
      event: "create",
      Security,
      user,
    });

    const [formatted] = await attachUserNames([Security]);

    return NextResponse.json({
      success: true,
      message: "Employment Bond/Security Deposit created successfully.",
      data: formatted,
    });
  } catch (error) {
    console.error("Security CREATE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to create Employment Bond/Security Deposit.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// UPDATE Security
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("security");

    if (accessError) return accessError;

    const body = await request.json();

    if (!body.id) {
      return NextResponse.json(
        {
          success: false,
          message: "Employment Bond/Security Deposit ID required.",
        },
        { status: 400 },
      );
    }

    if (typeof body.status !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Status is required.",
        },
        { status: 400 },
      );
    }

    if (typeof body.isDefault !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Default is required.",
        },
        { status: 400 },
      );
    }

    const customFieldsCheck = validateCustomFields(body.customFields);
    if (customFieldsCheck.error) {
      return NextResponse.json(
        {
          success: false,
          message: customFieldsCheck.error,
        },
        { status: 400 },
      );
    }

    const modelSupportsCustomFields = supportsCustomFieldsOnModel();

    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please log in again.",
        },
        { status: 401 },
      );
    }

    const existing = await prisma.Security.findFirst({
      where: {
        id: body.id,
        deletedAt: null,
      },
    });

    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          message: "Employment Bond/Security Deposit not found.",
        },
        { status: 404 },
      );
    }
    // Check duplicate name, excluding the current Security
    if (body.securityName !== undefined) {
      const trimmedName = body.securityName?.trim();
      if (!trimmedName) {
        return NextResponse.json(
          {
            success: false,
            message: "Employment Bond/Security Deposit is required.",
          },
          { status: 400 },
        );
      }
      if (trimmedName.length > 255) {
        return NextResponse.json(
          {
            success: false,
            message: "Employment Bond/Security Deposit cannot exceed 255 characters.",
          },
          { status: 400 },
        );
      }

      const duplicateSecurity = await prisma.Security.findFirst({
        where: {
          securityName: {
            equals: trimmedName,
            mode: "insensitive",
          },
          deletedAt: null,
          NOT: {
            id: body.id,
          },
        },
      });

      if (duplicateSecurity) {
        return NextResponse.json(
          {
            success: false,
            message:
              "This Employment Bond/Security Deposit already exists. Please enter a unique name.",
          },
          { status: 409 },
        );
      }
    }

    let updated = await prisma.$transaction(async (tx) => {
      if (body.isDefault === true) {
        await tx.Security.updateMany({
          where: {
            id: { not: body.id },
            isDefault: true,
            deletedAt: null,
          },
          data: {
            isDefault: false,
            updateby: String(user.id),
            lastSyncAt: new Date(),
          },
        });
      }

      const updateData = {
        updateby: String(user.id),
        lastSyncAt: new Date(),
      };

      if (body.securityName !== undefined) {
        updateData.securityName = body.securityName.trim();
      }

      if (body.description !== undefined) {
        updateData.description = body.description?.trim() || null;
      }

      if (modelSupportsCustomFields && customFieldsCheck.provided) {
        updateData.customFields = customFieldsCheck.value;
      }

      updateData.status = body.status;
      updateData.isDefault = body.isDefault;

      return tx.Security.update({
        where: { id: body.id },
        data: updateData,
      });
    });

    if (
      !modelSupportsCustomFields &&
      customFieldsCheck.provided &&
      (await hasCustomFieldsColumn())
    ) {
      await prisma.$executeRaw`
        UPDATE "security"
        SET "customFields" = ${JSON.stringify(customFieldsCheck.value)}::jsonb
        WHERE "id" = ${updated.id}
      `;
      updated = {
        ...updated,
        customFields: customFieldsCheck.value,
      };
    } else if (!modelSupportsCustomFields) {
      [updated] = await attachCustomFieldsFallback([updated]);
    }

    await logSecurity({
      request,
      event: "update",
      Security: updated,
      user,
    });

    const [formatted] = await attachUserNames([updated]);

    return NextResponse.json({
      success: true,
      message: "Employment Bond/Security Deposit updated successfully.",
      data: formatted,
      sync: true,
    });
  } catch (error) {
    console.error("Security UPDATE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to update Employment Bond/Security Deposit.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH Security STATUS
// Supports { id, status } and { ids: [], status }.
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("security");

    if (accessError) return accessError;

    const body = await request.json();

    if (typeof body.status !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "A valid status (true or false) is required.",
        },
        { status: 400 },
      );
    }

    const ids = [
      ...new Set(
        (Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [])
          .filter((id) => id !== null && id !== undefined && String(id))
          .map(String),
      ),
    ];

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one Employment Bond/Security Deposit ID is required.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please log in again.",
        },
        { status: 401 },
      );
    }

    const existingGroups = await prisma.Security.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        securityName: true,
      },
    });

    if (!existingGroups.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No active Employment Bond/Security Deposit records were found.",
        },
        { status: 404 },
      );
    }

    const updateResult = await prisma.Security.updateMany({
      where: {
        id: { in: existingGroups.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        status: body.status,
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    // Record each changed item in the system log.
    for (const item of existingGroups) {
      await systemLog({
        event: "update",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.security",
        description: `Employment Bond/Security Deposit marked ${body.status ? "active" : "inactive"
          }: ${item.securityName}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Employment Bond/Security Deposit(s) marked ${body.status ? "active" : "inactive"}.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("Security STATUS UPDATE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to update Employment Bond/Security Deposit status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE Security(S) - SOFT DELETE
// Supports { id } and { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("security");

    if (accessError) return accessError;

    const body = await request.json();

    const ids = [
      ...new Set(
        (Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [])
          .filter((id) => id !== null && id !== undefined && String(id))
          .map(String),
      ),
    ];

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one Employment Bond/Security Deposit ID is required.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please log in again.",
        },
        { status: 401 },
      );
    }

    const existingGroups = await prisma.Security.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        securityName: true,
      },
    });

    if (!existingGroups.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No active Employment Bond/Security Deposit records were found to delete.",
        },
        { status: 404 },
      );
    }

    const deleteResult = await prisma.Security.updateMany({
      where: {
        id: { in: existingGroups.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingGroups) {
      await systemLog({
        event: "delete",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.security",
        description: `Employment Bond/Security Deposit deleted: ${item.securityName}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Employment Bond/Security Deposit deleted successfully."
          : `${deleteResult.count} Employment Bond/Security Deposit records deleted successfully.`,
      count: deleteResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("Security DELETE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to delete Employment Bond/Security Deposit.",
      },
      { status: 500 },
    );
  }
}