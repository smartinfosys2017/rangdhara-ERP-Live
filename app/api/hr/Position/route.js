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

const validDate = (value) => {
  if (!value) return null;

  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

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

const parseDepartmentId = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : NaN;
};

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getPositionIds = (body) => [
  ...new Set(
    (Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [])
      .filter(
        (id) => id !== null && id !== undefined && String(id).trim() !== "",
      )
      .map(String),
  ),
];

const getPositionWhere = (searchParams) => {
  const query = searchParams.get("query")?.trim() || "";
  const status = searchParams.get("status") || "all";
  const rawDepartmentId = searchParams.get("departmentId")?.trim() || "";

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

  const departmentId = parseDepartmentId(rawDepartmentId);
  if (rawDepartmentId && Number.isNaN(departmentId)) {
    return { error: "Invalid department filter." };
  }

  return {
    where: {
      deletedAt: null,

      ...(query
        ? {
            OR: [
              {
                positionName: {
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
              {
                department: {
                  name: {
                    contains: query,
                    mode: "insensitive",
                  },
                },
              },
            ],
          }
        : {}),

      ...(departmentId ? { departmentId } : {}),

      ...(status === "active"
        ? { status: true }
        : status === "inactive"
          ? { status: false }
          : {}),

      ...(createdRange.range ? { createdAt: createdRange.range } : {}),

      ...(updatedRange.range ? { updatedAt: updatedRange.range } : {}),
    },
  };
};

const logPosition = async ({ request, event, Position, user }) => {
  if (!Position || !user?.id) return;

  await systemLog({
    event,
    userId: String(user.id),
    entityId: String(Position.id),
    entityType: "hr.position",
    description: `Job Position/Designation ${
      event === "create"
        ? "created"
        : event === "update"
          ? "updated"
          : "deleted"
    }: ${Position.positionName}`,
    ipAddress: getClientIp(request),
  });
};

const attachMetadata = async (items) => {
  const userIds = [
    ...new Set(
      items.flatMap((item) => [item.createby, item.updateby]).filter(Boolean),
    ),
  ];

  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
    : [];

  const userMap = new Map(users.map((user) => [user.id, user.name]));

  return items.map((item) => ({
    ...item,
    departmentName: item.department?.name || "-",
    createdByName: userMap.get(item.createby) || "-",
    updatedByName: userMap.get(item.updateby) || "-",
  }));
};

// ======================================================
// GET JOB POSITION/DESIGNATION LIST
// Supports search, pagination, sorting, status, department, users, dates, and custom fields.
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("position");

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

    const allowedSortFields = [
      "id",
      "positionName",
      "departmentId",
      "department",
      "description",
      "status",
      "isDefault",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort) ? sort : "createdAt";

    const orderBy =
      sortField === "department"
        ? { department: { name: dir } }
        : { [sortField]: dir };

    const filterResult = getPositionWhere(searchParams);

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

    const createdBy = searchParams.get("createdBy")?.trim() || "";
    if (createdBy) {
      where.createby = createdBy;
    }

    const updatedBy = searchParams.get("updatedBy")?.trim() || "";
    if (updatedBy) {
      where.updateby = updatedBy;
    }

    const query = searchParams.get("query")?.trim() || "";

    if (query) {
      const customFieldMatches = await prisma.$queryRaw`
        SELECT DISTINCT
          p."id"::text AS "id"
        FROM public."position" AS p
        CROSS JOIN LATERAL jsonb_path_query(
          p."customFields"::jsonb,
          '$.**'
        ) AS json_value(value)
        WHERE
          p."deletedAt" IS NULL
          AND p."customFields" IS NOT NULL
          AND jsonb_typeof(json_value.value) IN (
            'string',
            'number',
            'boolean'
          )
          AND (json_value.value #>> '{}')
              ILIKE ${`%${query}%`}
      `;

      const customFieldIds = customFieldMatches.map((item) => item.id);

      where.OR = [
        {
          positionName: {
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
        {
          department: {
            name: {
              contains: query,
              mode: "insensitive",
            },
          },
        },
        ...(customFieldIds.length
          ? [
              {
                id: {
                  in: customFieldIds,
                },
              },
            ]
          : []),
      ];
    }

    const [total, data] = await Promise.all([
      prisma.Position.count({ where }),

      prisma.Position.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          department: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
    ]);

    const formattedData = await attachMetadata(data);

    return NextResponse.json({
      success: true,
      message: "Job Position/Designation fetched successfully.",
      data: formattedData,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Position LIST ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to fetch Job Position/Designation.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// CREATE JOB POSITION/DESIGNATION
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("position");

    if (accessError) return accessError;

    const body = await request.json();

    if (typeof body.positionName !== "string" || !body.positionName.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Job Position/Designation is required.",
        },
        { status: 400 },
      );
    }

    const positionName = body.positionName.trim();

    if (positionName.length > 255) {
      return NextResponse.json(
        {
          success: false,
          message: "Job Position/Designation cannot exceed 255 characters.",
        },
        { status: 400 },
      );
    }

    const departmentId = parseDepartmentId(body.departmentId);
    if (!departmentId || Number.isNaN(departmentId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Department is required.",
        },
        { status: 400 },
      );
    }

    if (
      body.description !== undefined &&
      body.description !== null &&
      typeof body.description !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Description must be a valid string.",
        },
        { status: 400 },
      );
    }

    const description = body.description?.trim() || null;

    if (description && description.length > 1000) {
      return NextResponse.json(
        {
          success: false,
          message: "Description must not exceed 1000 characters.",
        },
        { status: 400 },
      );
    }

    if (typeof body.status !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be true or false.",
        },
        { status: 400 },
      );
    }

    if (typeof body.isDefault !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Default must be true or false.",
        },
        { status: 400 },
      );
    }

    let submittedCustomFields = {};
    if (body.customFields !== undefined) {
      if (!isPlainObject(body.customFields)) {
        return NextResponse.json(
          {
            success: false,
            message: "customFields must be a valid object.",
          },
          { status: 400 },
        );
      }

      submittedCustomFields = body.customFields;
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

    const department = await prisma.department.findUnique({
      where: { id: departmentId },
      select: { id: true, name: true },
    });

    if (!department) {
      return NextResponse.json(
        {
          success: false,
          message: "Selected department was not found.",
        },
        { status: 404 },
      );
    }

    const existingGroup = await prisma.Position.findFirst({
      where: {
        positionName: {
          equals: positionName,
          mode: "insensitive",
        },
        deletedAt: null,
      },
    });

    if (existingGroup) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This Job Position/Designation name already exists. Please enter a unique name.",
        },
        { status: 409 },
      );
    }

    const position = await prisma.$transaction(async (tx) => {
      if (body.isDefault === true) {
        await tx.Position.updateMany({
          where: {
            isDefault: true,
            deletedAt: null,
          },
          data: {
            isDefault: false,
            updateby: user.id,
            lastSyncAt: new Date(),
          },
        });
      }

      return tx.Position.create({
        data: {
          positionName,
          departmentId,
          description,
          status: body.status,
          isDefault: body.isDefault,
          customFields: submittedCustomFields,
          createby: user.id,
          updateby: user.id,
          lastSyncAt: new Date(),
        },
        include: {
          department: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    });

    await logPosition({
      request,
      event: "create",
      Position: position,
      user,
    });

    const [formatted] = await attachMetadata([position]);

    return NextResponse.json(
      {
        success: true,
        message: "Job Position/Designation created successfully.",
        data: formatted,
        sync: true,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Position CREATE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to create Job Position/Designation.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// UPDATE JOB POSITION/DESIGNATION
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("position");

    if (accessError) return accessError;

    const body = await request.json();

    if (!body.id) {
      return NextResponse.json(
        {
          success: false,
          message: "Job Position/Designation ID is required.",
        },
        { status: 400 },
      );
    }

    if (body.positionName !== undefined) {
      if (typeof body.positionName !== "string" || !body.positionName.trim()) {
        return NextResponse.json(
          {
            success: false,
            message: "Job Position/Designation is required.",
          },
          { status: 400 },
        );
      }

      if (body.positionName.trim().length > 255) {
        return NextResponse.json(
          {
            success: false,
            message: "Job Position/Designation cannot exceed 255 characters.",
          },
          { status: 400 },
        );
      }
    }

    const departmentId = parseDepartmentId(body.departmentId);
    if (!departmentId || Number.isNaN(departmentId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Department is required.",
        },
        { status: 400 },
      );
    }

    if (
      body.description !== undefined &&
      body.description !== null &&
      typeof body.description !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Description must be a valid string.",
        },
        { status: 400 },
      );
    }

    if (
      typeof body.description === "string" &&
      body.description.trim().length > 1000
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Description must not exceed 1000 characters.",
        },
        { status: 400 },
      );
    }

    if (typeof body.status !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be true or false.",
        },
        { status: 400 },
      );
    }

    if (typeof body.isDefault !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Default must be true or false.",
        },
        { status: 400 },
      );
    }

    if (body.customFields !== undefined && !isPlainObject(body.customFields)) {
      return NextResponse.json(
        {
          success: false,
          message: "customFields must be a valid object.",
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

    const existing = await prisma.Position.findFirst({
      where: {
        id: body.id,
        deletedAt: null,
      },
    });

    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          message: "Job Position/Designation not found.",
        },
        { status: 404 },
      );
    }

    const department = await prisma.department.findUnique({
      where: { id: departmentId },
      select: { id: true, name: true },
    });

    if (!department) {
      return NextResponse.json(
        {
          success: false,
          message: "Selected department was not found.",
        },
        { status: 404 },
      );
    }

    if (body.positionName !== undefined) {
      const duplicatePosition = await prisma.Position.findFirst({
        where: {
          positionName: {
            equals: body.positionName.trim(),
            mode: "insensitive",
          },
          id: { not: body.id },
          deletedAt: null,
        },
      });

      if (duplicatePosition) {
        return NextResponse.json(
          {
            success: false,
            message:
              "This Job Position/Designation name already exists. Please enter a unique name.",
          },
          { status: 409 },
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (body.isDefault === true) {
        await tx.Position.updateMany({
          where: {
            id: { not: body.id },
            isDefault: true,
            deletedAt: null,
          },
          data: {
            isDefault: false,
            updateby: user.id,
            lastSyncAt: new Date(),
          },
        });
      }

      const updateData = {
        departmentId,
        status: body.status,
        isDefault: body.isDefault,
        updateby: user.id,
        lastSyncAt: new Date(),
      };

      if (body.positionName !== undefined) {
        updateData.positionName = body.positionName.trim();
      }

      if (body.description !== undefined) {
        updateData.description = body.description?.trim() || null;
      }

      if (body.customFields !== undefined) {
        updateData.customFields = body.customFields;
      }

      return tx.Position.update({
        where: { id: body.id },
        data: updateData,
        include: {
          department: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    });

    await logPosition({
      request,
      event: "update",
      Position: updated,
      user,
    });

    const [formatted] = await attachMetadata([updated]);

    return NextResponse.json({
      success: true,
      message: "Job Position/Designation updated successfully.",
      data: formatted,
      sync: true,
    });
  } catch (error) {
    console.error("Position UPDATE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to update Job Position/Designation.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH JOB POSITION/DESIGNATION STATUS
// Supports { id, status } and { ids: [], status }.
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("position");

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

    const ids = getPositionIds(body);

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one Job Position/Designation ID is required.",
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

    const existingGroups = await prisma.Position.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        positionName: true,
      },
    });

    if (!existingGroups.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No active Job Position/Designation records were found.",
        },
        { status: 404 },
      );
    }

    const updateResult = await prisma.Position.updateMany({
      where: {
        id: { in: existingGroups.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        status: body.status,
        updateby: user.id,
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingGroups) {
      await systemLog({
        event: "update",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.position",
        description: `Job Position/Designation marked ${
          body.status ? "active" : "inactive"
        }: ${item.positionName}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Job Position/Designation(s) marked ${
        body.status ? "active" : "inactive"
      }.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("Position STATUS UPDATE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message || "Failed to update Job Position/Designation status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE JOB POSITION/DESIGNATION(S) - SOFT DELETE
// Supports { id } and { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("position");

    if (accessError) return accessError;

    const body = await request.json();

    const ids = getPositionIds(body);

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one Job Position/Designation ID is required.",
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

    const existingGroups = await prisma.Position.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        positionName: true,
      },
    });

    if (!existingGroups.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No active Job Position/Designation records were found to delete.",
        },
        { status: 404 },
      );
    }

    const deleteResult = await prisma.Position.updateMany({
      where: {
        id: { in: existingGroups.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
        updateby: user.id,
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingGroups) {
      await systemLog({
        event: "delete",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.position",
        description: `Job Position/Designation deleted: ${item.positionName}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Job Position/Designation deleted successfully."
          : `${deleteResult.count} Job Position/Designation(s) deleted successfully.`,
      count: deleteResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("Position DELETE ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to delete Job Position/Designation.",
      },
      { status: 500 },
    );
  }
}
