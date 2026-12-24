import { NextResponse } from "next/server";

import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

// ======================================================
// CONSTANTS & HELPERS
// ======================================================

const ENTITY_TYPE = "hr.questionnairegroup";
const MENU_SLUG = "questionnaire-category";
const ROOT_PARENT_LABEL = "Root (No Parent)";

const ALLOWED_SORT_FIELDS = [
  "id",
  "categoryName",
  "parentId",
  "description",
  "status",
  "createdAt",
  "updatedAt",
];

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
              ? { lt: new Date(end.getTime() + 24 * 60 * 60 * 1000) }
              : {}),
          }
        : undefined,
  };
};

/**
 * Parse single or comma-separated multi-select query parameters.
 */
const parseMultiParam = (searchParams, key) => [
  ...new Set(
    searchParams
      .getAll(key)
      .flatMap((value) => String(value ?? "").split(","))
      .map((value) => value.trim())
      .filter((value) => value && value.toLowerCase() !== "all"),
  ),
];

/**
 * Normalize ID input supporting single `id` or array `ids`.
 */
const normalizeIds = (body) => [
  ...new Set(
    (Array.isArray(body?.ids) ? body.ids : body?.id ? [body.id] : [])
      .filter((id) => id !== null && id !== undefined && String(id).trim())
      .map((id) => String(id).trim()),
  ),
];

/**
 * Build Prisma WHERE clause from request query params.
 */
const buildWhereClause = (searchParams) => {
  const query = searchParams.get("query")?.trim() || "";
  const status = searchParams.get("status") || "all";
  const createdByIds = parseMultiParam(searchParams, "createdBy");
  const updatedByIds = parseMultiParam(searchParams, "updatedBy");
  const parentIdFilter = searchParams.get("parentId")?.trim() || "";

  const createdRange = getDateRange(
    searchParams.get("createdFrom"),
    searchParams.get("createdTo"),
  );
  const updatedRange = getDateRange(
    searchParams.get("updatedFrom"),
    searchParams.get("updatedTo"),
  );

  if (createdRange.error || updatedRange.error) {
    return { error: createdRange.error || updatedRange.error };
  }

  return {
    where: {
      deletedAt: null,

      ...(query
        ? {
            OR: [
              { categoryName: { contains: query, mode: "insensitive" } },
              { description: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),

      ...(status === "active"
        ? { status: true }
        : status === "inactive"
          ? { status: false }
          : {}),

      ...(parentIdFilter === "root"
        ? { parentId: null }
        : parentIdFilter && parentIdFilter !== "all"
          ? { parentId: parentIdFilter }
          : {}),

      ...(createdRange.range ? { createdAt: createdRange.range } : {}),
      ...(updatedRange.range ? { updatedAt: updatedRange.range } : {}),

      ...(createdByIds.length ? { createby: { in: createdByIds } } : {}),
      ...(updatedByIds.length ? { updateby: { in: updatedByIds } } : {}),
    },
  };
};

/**
 * Validate parent group existence and prevent self/descendant cycles.
 */
const validateParentGroup = async (tx, parentId, currentId = null) => {
  if (!parentId) return { valid: true };

  const parent = await tx.QuestionnaireCategory.findFirst({
    where: { id: parentId, deletedAt: null },
    select: { id: true, categoryName: true },
  });

  if (!parent) {
    return {
      valid: false,
      message: "Selected parent category does not exist or has been deleted.",
    };
  }

  if (!currentId) return { valid: true };

  if (parentId === currentId) {
    return {
      valid: false,
      message: "A questionnaire group cannot be its own parent.",
    };
  }

  // BFS to collect all descendants and prevent circular hierarchy.
  const allGroups = await tx.QuestionnaireCategory.findMany({
    where: { deletedAt: null },
    select: { id: true, parentId: true },
  });

  const childrenMap = new Map();
  for (const group of allGroups) {
    if (!group.parentId) continue;
    if (!childrenMap.has(group.parentId)) {
      childrenMap.set(group.parentId, []);
    }
    childrenMap.get(group.parentId).push(group.id);
  }

  const descendants = new Set();
  const queue = [currentId];

  while (queue.length > 0) {
    const nodeId = queue.shift();
    const children = childrenMap.get(nodeId) || [];

    for (const childId of children) {
      if (!descendants.has(childId)) {
        descendants.add(childId);
        queue.push(childId);
      }
    }
  }

  if (descendants.has(parentId)) {
    return {
      valid: false,
      message: "You cannot select a child group as its parent.",
    };
  }

  return { valid: true };
};

/**
 * Batch-enrich questionnaire group rows with parentName, createdByName, updatedByName.
 */
const enrichQuestionnaireGroups = async (items) => {
  if (!items.length) return [];

  const parentIds = [
    ...new Set(items.map((item) => item.parentId).filter(Boolean).map(String)),
  ];
  const userIds = [
    ...new Set(
      items
        .flatMap((item) => [item.createby, item.updateby])
        .filter(Boolean)
        .map(String),
    ),
  ];

  const [parentGroups, users] = await Promise.all([
    parentIds.length
      ? prisma.QuestionnaireCategory.findMany({
          where: { id: { in: parentIds } },
          select: { id: true, categoryName: true },
        })
      : Promise.resolve([]),
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const parentMap = new Map(
    parentGroups.map((parent) => [String(parent.id), parent.categoryName || "-"]),
  );
  const userMap = new Map(
    users.map((user) => [String(user.id), user.name || "-"]),
  );

  return items.map((item) => ({
    ...item,
    parentName: item.parentId
      ? parentMap.get(String(item.parentId)) || "-"
      : ROOT_PARENT_LABEL,
    createdByName: userMap.get(String(item.createby)) || "-",
    updatedByName: userMap.get(String(item.updateby)) || "-",
  }));
};

const logQuestionnaireGroup = async ({ request, event, group, user }) => {
  if (!group || !user?.id) return;

  const actionLabel =
    event === "create" ? "created" : event === "update" ? "updated" : "deleted";

  await systemLog({
    event,
    userId: String(user.id),
    entityId: String(group.id),
    entityType: ENTITY_TYPE,
    description: `Questionnaire Group ${actionLabel}: ${group.categoryName}`,
    ipAddress: getClientIp(request),
  });
};

// ======================================================
// GET QUESTIONNAIRE GROUP LIST
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess(MENU_SLUG);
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
    const sortField = ALLOWED_SORT_FIELDS.includes(sort) ? sort : "createdAt";

    const filterResult = buildWhereClause(searchParams);
    if (filterResult.error) {
      return NextResponse.json(
        { success: false, message: filterResult.error },
        { status: 400 },
      );
    }

    const where = filterResult.where;
    const [total, rawGroups] = await Promise.all([
      prisma.QuestionnaireCategory.count({ where }),
      prisma.QuestionnaireCategory.findMany({
        where,
        orderBy: { [sortField]: dir },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const data = await enrichQuestionnaireGroups(rawGroups);

    return NextResponse.json({
      success: true,
      message: "Questionnaire Groups fetched successfully.",
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("QUESTIONNAIRE GROUP LIST ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to fetch Questionnaire Groups.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// CREATE QUESTIONNAIRE GROUP
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess(MENU_SLUG);
    if (accessError) return accessError;

    const body = await request.json();
    const categoryName = body.categoryName?.trim();
    const parentId = body.parentId ? String(body.parentId).trim() : null;

    if (!categoryName) {
      return NextResponse.json(
        { success: false, message: "Questionnaire Group Name is required." },
        { status: 400 },
      );
    }

    if (categoryName.length > 255) {
      return NextResponse.json(
        {
          success: false,
          message: "Questionnaire Group name cannot exceed 255 characters.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    // Check duplicate Questionnaire Group name (case-insensitive)
    const existingGroup = await prisma.QuestionnaireCategory.findFirst({
      where: {
        deletedAt: null,
        categoryName: {
          equals: categoryName,
          mode: "insensitive",
        },
      },
    });

    if (existingGroup) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This Questionnaire Group name already exists. Please enter a unique group name.",
        },
        { status: 409 },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const parentCheck = await validateParentGroup(tx, parentId);
      if (!parentCheck.valid) {
        return { error: parentCheck.message, status: 400 };
      }

      const created = await tx.QuestionnaireCategory.create({
        data: {
          categoryName,
          parentId,
          description: body.description?.trim() || null,
          status: body.status ?? true,
          createby: String(user.id),
          updateby: String(user.id),
          lastSyncAt: new Date(),
        },
      });

      return { created };
    });

    if (result.error) {
      return NextResponse.json(
        { success: false, message: result.error },
        { status: result.status || 400 },
      );
    }

    await logQuestionnaireGroup({
      request,
      event: "create",
      group: result.created,
      user,
    });

    const [enriched] = await enrichQuestionnaireGroups([result.created]);

    return NextResponse.json({
      success: true,
      message: "Questionnaire Group created successfully.",
      data: enriched || result.created,
    });
  } catch (error) {
    console.error("QUESTIONNAIRE GROUP CREATE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to create Questionnaire Group.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// UPDATE QUESTIONNAIRE GROUP
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess(MENU_SLUG);
    if (accessError) return accessError;

    const body = await request.json();

    if (!body.id) {
      return NextResponse.json(
        { success: false, message: "Questionnaire Group ID is required." },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existing = await prisma.QuestionnaireCategory.findFirst({
      where: { id: body.id, deletedAt: null },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Questionnaire Group not found." },
        { status: 404 },
      );
    }

    if (body.categoryName !== undefined) {
      const trimmedName = body.categoryName?.trim();

      if (!trimmedName) {
        return NextResponse.json(
          { success: false, message: "Questionnaire Group name is required." },
          { status: 400 },
        );
      }

      if (trimmedName.length > 255) {
        return NextResponse.json(
          {
            success: false,
            message: "Questionnaire Group name cannot exceed 255 characters.",
          },
          { status: 400 },
        );
      }

      const duplicate = await prisma.QuestionnaireCategory.findFirst({
        where: {
          deletedAt: null,
          categoryName: { equals: trimmedName, mode: "insensitive" },
          NOT: { id: body.id },
        },
      });

      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            message:
              "This Questionnaire Group name already exists. Please enter a unique group name.",
          },
          { status: 409 },
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const updateData = {
        updateby: String(user.id),
        lastSyncAt: new Date(),
      };

      if (body.categoryName !== undefined) {
        updateData.categoryName = body.categoryName.trim();
      }

      if (body.parentId !== undefined) {
        const nextParentId = body.parentId ? String(body.parentId).trim() : null;
        const parentCheck = await validateParentGroup(tx, nextParentId, body.id);
        if (!parentCheck.valid) {
          return { error: parentCheck.message, status: 400 };
        }
        updateData.parentId = nextParentId;
      }

      if (body.description !== undefined) {
        updateData.description = body.description?.trim() || null;
      }

      if (body.status !== undefined) {
        updateData.status = Boolean(body.status);
      }

      const updated = await tx.QuestionnaireCategory.update({
        where: { id: body.id },
        data: updateData,
      });

      return { updated };
    });

    if (result.error) {
      return NextResponse.json(
        { success: false, message: result.error },
        { status: result.status || 400 },
      );
    }

    await logQuestionnaireGroup({
      request,
      event: "update",
      group: result.updated,
      user,
    });

    const [enriched] = await enrichQuestionnaireGroups([result.updated]);

    return NextResponse.json({
      success: true,
      message: "Questionnaire Group updated successfully.",
      data: enriched || result.updated,
      sync: true,
    });
  } catch (error) {
    console.error("QUESTIONNAIRE GROUP UPDATE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to update Questionnaire Group.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH QUESTIONNAIRE GROUP STATUS
// Supports { id, status } and { ids: [], status }.
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess(MENU_SLUG);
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

    const ids = normalizeIds(body);
    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one Questionnaire Group ID is required.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existingGroups = await prisma.QuestionnaireCategory.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, categoryName: true },
    });

    if (!existingGroups.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No active Questionnaire Groups were found.",
        },
        { status: 404 },
      );
    }

    const updateResult = await prisma.QuestionnaireCategory.updateMany({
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

    await Promise.all(
      existingGroups.map((item) =>
        systemLog({
          event: "update",
          userId: String(user.id),
          entityId: String(item.id),
          entityType: ENTITY_TYPE,
          description: `Questionnaire Group marked ${
            body.status ? "active" : "inactive"
          }: ${item.categoryName}`,
          ipAddress: getClientIp(request),
        }),
      ),
    );

    return NextResponse.json({
      success: true,
      message: `${updateResult.count} Questionnaire Group(s) marked ${
        body.status ? "active" : "inactive"
      }.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("QUESTIONNAIRE GROUP STATUS UPDATE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message || "Failed to update Questionnaire Group status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE QUESTIONNAIRE GROUP(S) - SOFT DELETE
// Supports { id } and { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess(MENU_SLUG);
    if (accessError) return accessError;

    const body = await request.json();
    const ids = normalizeIds(body);

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one Questionnaire Group ID is required.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existingGroups = await prisma.QuestionnaireCategory.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, categoryName: true },
    });

    if (!existingGroups.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No active Questionnaire Groups were found to delete.",
        },
        { status: 404 },
      );
    }

    const deleteResult = await prisma.QuestionnaireCategory.updateMany({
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

    await Promise.all(
      existingGroups.map((item) =>
        systemLog({
          event: "delete",
          userId: String(user.id),
          entityId: String(item.id),
          entityType: ENTITY_TYPE,
          description: `Questionnaire Group deleted: ${item.categoryName}`,
          ipAddress: getClientIp(request),
        }),
      ),
    );

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Questionnaire Group deleted successfully."
          : `${deleteResult.count} Questionnaire Groups deleted successfully.`,
      count: deleteResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("QUESTIONNAIRE GROUP DELETE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to delete Questionnaire Group.",
      },
      { status: 500 },
    );
  }
}
