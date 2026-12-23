import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";
import {
  attachUserNames,
  buildPayHeadTypeWhere,
  generateReferenceCode,
  hasKey,
  isValidUUID,
  normalizeCustomFields,
  normalizeEffectOnTotalSalary,
  textOrNull,
} from "@/lib/hr/payhead-type";

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

function parsePayHeadTypeBody(body, { isUpdate = false } = {}) {
  const rawName = hasKey(body, "name") ? body.name : body.payHeadType;
  const name = typeof rawName === "string" ? rawName.trim() : "";

  if (!name) {
    return { error: "PayHead Type is required." };
  }

  if (name.length > 255) {
    return { error: "PayHead Type cannot exceed 255 characters." };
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

  const data = { name };

  if (!isUpdate || hasKey(body, "description")) {
    data.description = description;
  }

  if (!isUpdate || hasKey(body, "effectOnTotalSalary")) {
    const effect = normalizeEffectOnTotalSalary(body.effectOnTotalSalary);
    if (!effect) {
      return {
        error: "Effect On Total Salary must be '+', '-', or 'neutral'.",
      };
    }
    data.effectOnTotalSalary = effect;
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

  if (!isUpdate || hasKey(body, "isDefault")) {
    if (
      hasKey(body, "isDefault") &&
      typeof body.isDefault !== "boolean" &&
      body.isDefault !== "true" &&
      body.isDefault !== "false"
    ) {
      return { error: "Default must be true or false." };
    }

    data.isDefault = hasKey(body, "isDefault")
      ? body.isDefault === true || body.isDefault === "true"
      : false;
  }

  return { data };
}

// ======================================================
// GET - FETCH PAYHEAD TYPES
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("payhead-type");
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (id) {
      const payHeadTypeId = id.trim();

      if (!isValidUUID(payHeadTypeId)) {
        return NextResponse.json(
          { success: false, message: "Valid PayHead Type ID is required." },
          { status: 400 },
        );
      }

      const item = await prisma.payHeadType.findFirst({
        where: { id: payHeadTypeId, deletedAt: null },
      });

      if (!item) {
        return NextResponse.json(
          { success: false, message: "PayHead Type not found." },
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

    const allowedSortFields = [
      "id",
      "name",
      "description",
      "effectOnTotalSalary",
      "status",
      "isDefault",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort) ? sort : "name";
    const orderBy = { [sortField]: dir };

    const { where, normalizedFilters } = await buildPayHeadTypeWhere({
      query: searchParams.get("query") || "",
      description: searchParams.get("description") || "",
      effectOnTotalSalary: searchParams.get("effectOnTotalSalary") || "",
      status: searchParams.get("status") || "all",
      isDefault: searchParams.get("isDefault") || "",
      createdBy: searchParams.getAll("createdBy"),
      updatedBy: searchParams.getAll("updatedBy"),
      createdFrom: searchParams.get("createdFrom") || "",
      createdTo: searchParams.get("createdTo") || "",
      updatedFrom: searchParams.get("updatedFrom") || "",
      updatedTo: searchParams.get("updatedTo") || "",
    });

    const [total, items] = await Promise.all([
      prisma.payHeadType.count({ where }),
      prisma.payHeadType.findMany({
        where,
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
      sorting: { sort: sortField, dir },
    });
  } catch (error) {
    console.error("GET PAYHEAD TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch PayHead Types.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// POST - CREATE PAYHEAD TYPE
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("payhead-type");
    if (accessError) return accessError;

    const body = await request.json();
    const parsed = parsePayHeadTypeBody(body);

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

    const existing = await prisma.payHeadType.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        deletedAt: null,
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: "A PayHead Type with this name already exists.",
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

    const created = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.payHeadType.updateMany({
          where: { isDefault: true, deletedAt: null },
          data: {
            isDefault: false,
            updateby: String(user.id),
            lastSyncAt: new Date(),
          },
        });
      }

      return tx.payHeadType.create({
        data: {
          ...data,
          ...(customFields !== undefined && { customFields }),
          createby: String(user.id),
          updateby: String(user.id),
          lastSyncAt: new Date(),
        },
      });
    });

    await systemLog({
      event: "create",
      userId: String(user.id),
      entityId: String(created.id),
      entityType: "hr.payhead-type",
      referenceCode: generateReferenceCode(),
      description: `PayHead Type created: ${created.name}`,
      ipAddress: getClientIp(request),
    });

    const [formatted] = await attachUserNames([created]);

    return NextResponse.json(
      {
        success: true,
        message: "PayHead Type created successfully.",
        data: formatted,
        sync: true,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("CREATE PAYHEAD TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to create PayHead Type.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PUT - UPDATE PAYHEAD TYPE
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("payhead-type");
    if (accessError) return accessError;

    const body = await request.json();
    const id = String(body.id || "").trim();

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { success: false, message: "Valid PayHead Type ID is required." },
        { status: 400 },
      );
    }

    const parsed = parsePayHeadTypeBody(body, { isUpdate: true });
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

    const existing = await prisma.payHeadType.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "PayHead Type not found." },
        { status: 404 },
      );
    }

    const { data } = parsed;

    const duplicate = await prisma.payHeadType.findFirst({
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
          message: "Another PayHead Type with this name already exists.",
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

    const updated = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.payHeadType.updateMany({
          where: { isDefault: true, NOT: { id }, deletedAt: null },
          data: {
            isDefault: false,
            updateby: String(user.id),
            lastSyncAt: new Date(),
          },
        });
      }

      return tx.payHeadType.update({
        where: { id },
        data: updateData,
      });
    });

    await systemLog({
      event: "update",
      userId: String(user.id),
      entityId: String(updated.id),
      entityType: "hr.payhead-type",
      referenceCode: generateReferenceCode(),
      description: `PayHead Type updated: ${updated.name}`,
      ipAddress: getClientIp(request),
    });

    const [formatted] = await attachUserNames([updated]);

    return NextResponse.json({
      success: true,
      message: "PayHead Type updated successfully.",
      data: formatted,
      sync: true,
    });
  } catch (error) {
    console.error("UPDATE PAYHEAD TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update PayHead Type.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH - UPDATE PAYHEAD TYPE STATUS (SINGLE / BULK)
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("payhead-type");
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
          message: "At least one valid PayHead Type ID is required.",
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

    const existingItems = await prisma.payHeadType.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: { id: true, name: true },
    });

    if (!existingItems.length) {
      return NextResponse.json(
        { success: false, message: "No PayHead Types were found." },
        { status: 404 },
      );
    }

    const updateResult = await prisma.payHeadType.updateMany({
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
        entityType: "hr.payhead-type",
        referenceCode: generateReferenceCode(),
        description: `PayHead Type marked ${body.status ? "active" : "inactive"}: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `PayHead Type(s) marked ${body.status ? "active" : "inactive"}.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("UPDATE PAYHEAD TYPE STATUS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update PayHead Type status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE - SOFT DELETE PAYHEAD TYPE(S)
// Supports ?id=... and JSON { id } / { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("payhead-type");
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
        { success: false, message: "Valid PayHead Type ID is required." },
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

    const existingItems = await prisma.payHeadType.findMany({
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
              ? "PayHead Type not found."
              : "One or more PayHead Types were not found.",
        },
        { status: 404 },
      );
    }

    const deleteResult = await prisma.payHeadType.updateMany({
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
        entityType: "hr.payhead-type",
        referenceCode: generateReferenceCode(),
        description: `PayHead Type deleted: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "PayHead Type deleted successfully."
          : `${deleteResult.count} PayHead Type(s) deleted successfully.`,
      count: deleteResult.count,
      deletedCount: deleteResult.count,
      deletedIds: existingItems.map((item) => item.id),
      sync: true,
    });
  } catch (error) {
    console.error("DELETE PAYHEAD TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to delete PayHead Type.",
      },
      { status: 500 },
    );
  }
}
