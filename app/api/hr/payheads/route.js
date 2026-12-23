import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";
import {
  attachUserNames,
  buildPayHeadWhere,
  generateReferenceCode,
  hasKey,
  isValidUUID,
  normalizeCustomFields,
  normalizePayHeadEntryType,
  payHeadInclude,
  textOrNull,
} from "@/lib/hr/payhead";

const MODULE_SLUG = "payhead";

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

function parsePayHeadBody(body, { isUpdate = false } = {}) {
  const rawName = hasKey(body, "name") ? body.name : body.payHeadName;
  const name = typeof rawName === "string" ? rawName.trim() : "";

  if (!name) {
    return { error: "PayHead Name is required." };
  }

  if (name.length > 255) {
    return { error: "PayHead Name cannot exceed 255 characters." };
  }

  const payHeadTypeId = String(body.payHeadTypeId || "").trim();
  if (!isValidUUID(payHeadTypeId)) {
    return { error: "Please select a valid PayHead Type." };
  }

  const unitId = String(body.unitId || "").trim();
  if (!isValidUUID(unitId)) {
    return { error: "Please select a valid Unit Of Measure." };
  }

  const payHeadEntryType = normalizePayHeadEntryType(body.payHeadEntryType);
  if (!payHeadEntryType) {
    return { error: "Please select a valid PayHead Entry Type." };
  }

  if (
    hasKey(body, "description") &&
    body.description !== null &&
    body.description !== undefined &&
    typeof body.description !== "string"
  ) {
    return { error: "Description must be a valid string." };
  }

  const description = textOrNull(body.description);
  if (description && description.length > 1000) {
    return { error: "Description must not exceed 1000 characters." };
  }

  const data = {
    name,
    payHeadTypeId,
    unitId,
    payHeadEntryType,
  };

  if (!isUpdate || hasKey(body, "description")) {
    data.description = description;
  }

  if (!isUpdate || hasKey(body, "status")) {
    if (
      hasKey(body, "status") &&
      typeof body.status !== "boolean" &&
      body.status !== "true" &&
      body.status !== "false"
    ) {
      return { error: "A valid status (true or false) is required." };
    }

    data.status = hasKey(body, "status")
      ? body.status === true || body.status === "true"
      : true;
  }

  return { data };
}

async function validateReferences({ payHeadTypeId, unitId }) {
  const [payHeadType, unit] = await Promise.all([
    prisma.payHeadType.findFirst({
      where: { id: payHeadTypeId, deletedAt: null },
      select: { id: true },
    }),
    prisma.unit.findFirst({
      where: { id: unitId, deletedAt: null },
      select: { id: true },
    }),
  ]);

  if (!payHeadType) {
    return "Selected PayHead Type was not found.";
  }

  if (!unit) {
    return "Selected Unit Of Measure was not found.";
  }

  return null;
}

function getOrderBy(sort, dir) {
  switch (sort) {
    case "payHeadTypeName":
      return { payHeadType: { name: dir } };
    case "unitName":
    case "unitLabel":
      return { unit: { unitName: dir } };
    case "id":
    case "name":
    case "payHeadEntryType":
    case "description":
    case "status":
    case "createdAt":
    case "updatedAt":
      return { [sort]: dir };
    default:
      return { name: dir };
  }
}

// ======================================================
// GET - FETCH PAYHEADS OR DROPDOWNS
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");

    if (type === "dropdowns") {
      const [payHeadTypes, units] = await Promise.all([
        prisma.payHeadType.findMany({
          where: { deletedAt: null },
          orderBy: [{ isDefault: "desc" }, { name: "asc" }],
          select: {
            id: true,
            name: true,
            effectOnTotalSalary: true,
            isDefault: true,
            status: true,
          },
        }),
        prisma.unit.findMany({
          where: { deletedAt: null },
          orderBy: { unitName: "asc" },
          select: {
            id: true,
            unitName: true,
            abbreviation: true,
            status: true,
          },
        }),
      ]);

      return NextResponse.json({
        success: true,
        data: {
          payHeadTypes,
          units,
        },
      });
    }

    const id = searchParams.get("id");

    if (id) {
      const payHeadId = id.trim();

      if (!isValidUUID(payHeadId)) {
        return NextResponse.json(
          { success: false, message: "Valid PayHead ID is required." },
          { status: 400 },
        );
      }

      const item = await prisma.payHead.findFirst({
        where: { id: payHeadId, deletedAt: null },
        include: payHeadInclude,
      });

      if (!item) {
        return NextResponse.json(
          { success: false, message: "PayHead not found." },
          { status: 404 },
        );
      }

      const [data] = await attachUserNames([item]);
      return NextResponse.json({ success: true, data });
    }

    const page = Math.max(Number(searchParams.get("page") || 1), 1);
    const requestedLimit = Number(searchParams.get("limit") || 10);
    const limit = Math.min(
      Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 10, 1),
      10000,
    );

    const sort = searchParams.get("sort") || "name";
    const dir = searchParams.get("dir") === "desc" ? "desc" : "asc";
    const orderBy = getOrderBy(sort, dir);

    let where;
    let normalizedFilters;
    try {
      const result = await buildPayHeadWhere({
        query: searchParams.get("query") || "",
        description: searchParams.get("description") || "",
        payHeadTypeId: searchParams.getAll("payHeadTypeId"),
        unitId: searchParams.getAll("unitId"),
        payHeadEntryType: searchParams.getAll("payHeadEntryType"),
        status: searchParams.get("status") || "all",
        createdBy: searchParams.getAll("createdBy"),
        updatedBy: searchParams.getAll("updatedBy"),
        createdFrom: searchParams.get("createdFrom") || "",
        createdTo: searchParams.get("createdTo") || "",
        updatedFrom: searchParams.get("updatedFrom") || "",
        updatedTo: searchParams.get("updatedTo") || "",
      });
      where = result.where;
      normalizedFilters = result.normalizedFilters;
    } catch (filterError) {
      return NextResponse.json(
        { success: false, message: filterError.message },
        { status: 400 },
      );
    }

    const [total, items] = await Promise.all([
      prisma.payHead.count({ where }),
      prisma.payHead.findMany({
        where,
        include: payHeadInclude,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const data = await attachUserNames(items);

    return NextResponse.json({
      success: true,
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      filters: normalizedFilters,
      sorting: { sort, dir },
    });
  } catch (error) {
    console.error("GET PAYHEAD ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch PayHeads.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// POST - CREATE PAYHEAD
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const body = await request.json();
    const parsed = parsePayHeadBody(body);

    if (parsed.error) {
      return NextResponse.json(
        { success: false, message: parsed.error },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const { data } = parsed;

    const refError = await validateReferences({
      payHeadTypeId: data.payHeadTypeId,
      unitId: data.unitId,
    });
    if (refError) {
      return NextResponse.json(
        { success: false, message: refError },
        { status: 400 },
      );
    }

    const existing = await prisma.payHead.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        deletedAt: null,
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: "A PayHead with this name already exists.",
        },
        { status: 409 },
      );
    }

    let customFields;
    try {
      customFields = normalizeCustomFields(body.customFields);
    } catch (cfError) {
      return NextResponse.json(
        { success: false, message: cfError.message },
        { status: 400 },
      );
    }

    const created = await prisma.payHead.create({
      data: {
        ...data,
        ...(customFields !== undefined && { customFields }),
        createby: String(user.id),
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
      include: payHeadInclude,
    });

    await systemLog({
      event: "create",
      userId: String(user.id),
      entityId: String(created.id),
      entityType: "hr.payhead",
      referenceCode: generateReferenceCode(),
      description: `PayHead created: ${created.name}`,
      ipAddress: getClientIp(request),
    });

    const [formatted] = await attachUserNames([created]);

    return NextResponse.json(
      {
        success: true,
        message: "PayHead created successfully.",
        data: formatted,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("CREATE PAYHEAD ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to create PayHead.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PUT - UPDATE PAYHEAD
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const body = await request.json();
    const id = String(body.id || "").trim();

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { success: false, message: "Valid PayHead ID is required." },
        { status: 400 },
      );
    }

    const parsed = parsePayHeadBody(body, { isUpdate: true });
    if (parsed.error) {
      return NextResponse.json(
        { success: false, message: parsed.error },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existing = await prisma.payHead.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "PayHead not found." },
        { status: 404 },
      );
    }

    const { data } = parsed;

    const refError = await validateReferences({
      payHeadTypeId: data.payHeadTypeId,
      unitId: data.unitId,
    });
    if (refError) {
      return NextResponse.json(
        { success: false, message: refError },
        { status: 400 },
      );
    }

    const duplicate = await prisma.payHead.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        NOT: { id },
        deletedAt: null,
      },
    });

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: "Another PayHead with this name already exists.",
        },
        { status: 409 },
      );
    }

    const updateData = {
      ...data,
      updateby: String(user.id),
      lastSyncAt: new Date(),
    };

    if (hasKey(body, "customFields")) {
      try {
        updateData.customFields = normalizeCustomFields(body.customFields);
      } catch (cfError) {
        return NextResponse.json(
          { success: false, message: cfError.message },
          { status: 400 },
        );
      }
    }

    const updated = await prisma.payHead.update({
      where: { id },
      data: updateData,
      include: payHeadInclude,
    });

    await systemLog({
      event: "update",
      userId: String(user.id),
      entityId: String(updated.id),
      entityType: "hr.payhead",
      referenceCode: generateReferenceCode(),
      description: `PayHead updated: ${updated.name}`,
      ipAddress: getClientIp(request),
    });

    const [formatted] = await attachUserNames([updated]);

    return NextResponse.json({
      success: true,
      message: "PayHead updated successfully.",
      data: formatted,
    });
  } catch (error) {
    console.error("UPDATE PAYHEAD ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update PayHead.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH - UPDATE PAYHEAD STATUS (SINGLE / BULK)
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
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

    const rawIds = Array.isArray(body.ids)
      ? body.ids
      : body.id !== undefined && body.id !== null
        ? [body.id]
        : [];

    const ids = [
      ...new Set(
        rawIds.map((value) => String(value).trim()).filter(isValidUUID),
      ),
    ];

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one valid PayHead ID is required.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existingItems = await prisma.payHead.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: { id: true, name: true },
    });

    if (!existingItems.length) {
      return NextResponse.json(
        { success: false, message: "No PayHeads were found." },
        { status: 404 },
      );
    }

    const updateResult = await prisma.payHead.updateMany({
      where: {
        id: { in: existingItems.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        status: body.status,
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingItems) {
      await systemLog({
        event: "update",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.payhead",
        referenceCode: generateReferenceCode(),
        description: `PayHead marked ${body.status ? "active" : "inactive"}: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `PayHead(s) marked ${body.status ? "active" : "inactive"}.`,
      count: updateResult.count,
    });
  } catch (error) {
    console.error("UPDATE PAYHEAD STATUS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update PayHead status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE - SOFT DELETE PAYHEAD(S)
// Supports ?id=... and JSON { id } / { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const queryId = searchParams.get("id");

    let body = {};
    try {
      const rawBody = await request.text();
      if (rawBody) {
        body = JSON.parse(rawBody);
      }
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const rawIds = [
      ...(Array.isArray(body?.ids) ? body.ids : []),
      ...(body?.id !== undefined && body?.id !== null ? [body.id] : []),
      ...(queryId !== null ? [queryId] : []),
    ];

    const ids = [
      ...new Set(
        rawIds.map((value) => String(value).trim()).filter(isValidUUID),
      ),
    ];

    if (!ids.length) {
      return NextResponse.json(
        { success: false, message: "Valid PayHead ID is required." },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existingItems = await prisma.payHead.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: { id: true, name: true },
    });

    if (existingItems.length !== ids.length) {
      return NextResponse.json(
        {
          success: false,
          message:
            ids.length === 1
              ? "PayHead not found."
              : "One or more PayHeads were not found.",
        },
        { status: 404 },
      );
    }

    const deleteResult = await prisma.payHead.updateMany({
      where: {
        id: { in: existingItems.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingItems) {
      await systemLog({
        event: "delete",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.payhead",
        referenceCode: generateReferenceCode(),
        description: `PayHead deleted: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "PayHead deleted successfully."
          : `${deleteResult.count} PayHead(s) deleted successfully.`,
      count: deleteResult.count,
      deletedCount: deleteResult.count,
      deletedIds: existingItems.map((item) => item.id),
    });
  } catch (error) {
    console.error("DELETE PAYHEAD ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to delete PayHead.",
      },
      { status: 500 },
    );
  }
}
