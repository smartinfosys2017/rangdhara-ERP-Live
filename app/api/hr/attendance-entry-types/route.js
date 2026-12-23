import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";
import {
  attachUserNames,
  buildAttendanceEntryTypeWhere,
  generateReferenceCode,
  hasKey,
  isValidUUID,
  normalizeCustomFields,
  normalizeEffectOnSalary,
  parseRequiredNumber,
  textOrNull,
} from "@/lib/hr/attendance-entry-type";

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

function parseAttendanceEntryTypeBody(body, { isUpdate = false, existing = null } = {}) {
  const rawName = hasKey(body, "name") ? body.name : body.entryType;
  const name = typeof rawName === "string" ? rawName.trim() : "";

  if (!name) {
    return { error: "Entry Type is required." };
  }

  if (name.length > 255) {
    return { error: "Entry Type cannot exceed 255 characters." };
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

  let effectiveEffect = existing?.effectOnSalary ?? null;

  if (!isUpdate || hasKey(body, "effectOnSalary")) {
    const normalized = normalizeEffectOnSalary(body.effectOnSalary);
    if (normalized === undefined) {
      return {
        error: "Effect On Salary must be Addition, Deduction, or unselected.",
      };
    }
    effectiveEffect = normalized;
    data.effectOnSalary = normalized;
  }

  if (effectiveEffect === "Addition" || effectiveEffect === "Deduction") {
    const rawApproved = hasKey(body, "approved")
      ? body.approved
      : existing?.approved;
    const rawUnapproved = hasKey(body, "unapproved")
      ? body.unapproved
      : existing?.unapproved;

    const approvedCheck = parseRequiredNumber(rawApproved, "Approved");
    if (approvedCheck.error) {
      return { error: approvedCheck.error };
    }

    const unapprovedCheck = parseRequiredNumber(rawUnapproved, "Unapproved");
    if (unapprovedCheck.error) {
      return { error: unapprovedCheck.error };
    }

    data.approved = approvedCheck.value;
    data.unapproved = unapprovedCheck.value;
  } else {
    data.approved = null;
    data.unapproved = null;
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

// ======================================================
// GET - FETCH ATTENDANCE ENTRY TYPES
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("attendance-entry-type");
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (id) {
      const entryTypeId = id.trim();

      if (!isValidUUID(entryTypeId)) {
        return NextResponse.json(
          { success: false, message: "Valid Attendance Entry Type ID is required." },
          { status: 400 },
        );
      }

      const item = await prisma.attendanceEntryType.findFirst({
        where: { id: entryTypeId, deletedAt: null },
      });

      if (!item) {
        return NextResponse.json(
          { success: false, message: "Attendance Entry Type not found." },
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
      "effectOnSalary",
      "approved",
      "unapproved",
      "status",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort) ? sort : "name";
    const orderBy = { [sortField]: dir };

    const { where, normalizedFilters } = await buildAttendanceEntryTypeWhere({
      query: searchParams.get("query") || "",
      description: searchParams.get("description") || "",
      effectOnSalary: searchParams.get("effectOnSalary") || "",
      approved: searchParams.get("approved") || "",
      unapproved: searchParams.get("unapproved") || "",
      status: searchParams.get("status") || "all",
      createdBy: searchParams.getAll("createdBy"),
      updatedBy: searchParams.getAll("updatedBy"),
      createdFrom: searchParams.get("createdFrom") || "",
      createdTo: searchParams.get("createdTo") || "",
      updatedFrom: searchParams.get("updatedFrom") || "",
      updatedTo: searchParams.get("updatedTo") || "",
    });

    const [total, items] = await Promise.all([
      prisma.attendanceEntryType.count({ where }),
      prisma.attendanceEntryType.findMany({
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
    console.error("GET ATTENDANCE ENTRY TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch Attendance Entry Types.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// POST - CREATE ATTENDANCE ENTRY TYPE
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("attendance-entry-type");
    if (accessError) return accessError;

    const body = await request.json();
    const parsed = parseAttendanceEntryTypeBody(body);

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

    const existing = await prisma.attendanceEntryType.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        deletedAt: null,
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: "An Attendance Entry Type with this name already exists.",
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

    const created = await prisma.attendanceEntryType.create({
      data: {
        ...data,
        ...(customFields !== undefined && { customFields }),
        createby: String(user.id),
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    await systemLog({
      event: "create",
      userId: String(user.id),
      entityId: String(created.id),
      entityType: "hr.attendance-entry-type",
      referenceCode: generateReferenceCode(),
      description: `Attendance Entry Type created: ${created.name}`,
      ipAddress: getClientIp(request),
    });

    const [formatted] = await attachUserNames([created]);

    return NextResponse.json(
      {
        success: true,
        message: "Attendance Entry Type created successfully.",
        data: formatted,
        sync: true,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("CREATE ATTENDANCE ENTRY TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to create Attendance Entry Type.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PUT - UPDATE ATTENDANCE ENTRY TYPE
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("attendance-entry-type");
    if (accessError) return accessError;

    const body = await request.json();
    const id = String(body.id || "").trim();

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { success: false, message: "Valid Attendance Entry Type ID is required." },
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

    const existing = await prisma.attendanceEntryType.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Attendance Entry Type not found." },
        { status: 404 },
      );
    }

    const parsed = parseAttendanceEntryTypeBody(body, {
      isUpdate: true,
      existing,
    });
    if (parsed.error) {
      return NextResponse.json(
        { success: false, message: parsed.error },
        { status: 400 },
      );
    }

    const { data } = parsed;

    const duplicate = await prisma.attendanceEntryType.findFirst({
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
          message: "Another Attendance Entry Type with this name already exists.",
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

    const updated = await prisma.attendanceEntryType.update({
      where: { id },
      data: updateData,
    });

    await systemLog({
      event: "update",
      userId: String(user.id),
      entityId: String(updated.id),
      entityType: "hr.attendance-entry-type",
      referenceCode: generateReferenceCode(),
      description: `Attendance Entry Type updated: ${updated.name}`,
      ipAddress: getClientIp(request),
    });

    const [formatted] = await attachUserNames([updated]);

    return NextResponse.json({
      success: true,
      message: "Attendance Entry Type updated successfully.",
      data: formatted,
      sync: true,
    });
  } catch (error) {
    console.error("UPDATE ATTENDANCE ENTRY TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update Attendance Entry Type.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH - UPDATE ATTENDANCE ENTRY TYPE STATUS (SINGLE / BULK)
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("attendance-entry-type");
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
          message: "At least one valid Attendance Entry Type ID is required.",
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

    const existingItems = await prisma.attendanceEntryType.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: { id: true, name: true },
    });

    if (!existingItems.length) {
      return NextResponse.json(
        { success: false, message: "No Attendance Entry Types were found." },
        { status: 404 },
      );
    }

    const updateResult = await prisma.attendanceEntryType.updateMany({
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
        entityType: "hr.attendance-entry-type",
        referenceCode: generateReferenceCode(),
        description: `Attendance Entry Type marked ${body.status ? "active" : "inactive"}: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Attendance Entry Type(s) marked ${body.status ? "active" : "inactive"}.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("UPDATE ATTENDANCE ENTRY TYPE STATUS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Failed to update Attendance Entry Type status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE - SOFT DELETE ATTENDANCE ENTRY TYPE(S)
// Supports ?id=... and JSON { id } / { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("attendance-entry-type");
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
        {
          success: false,
          message: "Valid Attendance Entry Type ID is required.",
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

    const existingItems = await prisma.attendanceEntryType.findMany({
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
              ? "Attendance Entry Type not found."
              : "One or more Attendance Entry Types were not found.",
        },
        { status: 404 },
      );
    }

    const deleteResult = await prisma.attendanceEntryType.updateMany({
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
        entityType: "hr.attendance-entry-type",
        referenceCode: generateReferenceCode(),
        description: `Attendance Entry Type deleted: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Attendance Entry Type deleted successfully."
          : `${deleteResult.count} Attendance Entry Type(s) deleted successfully.`,
      count: deleteResult.count,
      deletedCount: deleteResult.count,
      deletedIds: existingItems.map((item) => item.id),
      sync: true,
    });
  } catch (error) {
    console.error("DELETE ATTENDANCE ENTRY TYPE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to delete Attendance Entry Type.",
      },
      { status: 500 },
    );
  }
}
