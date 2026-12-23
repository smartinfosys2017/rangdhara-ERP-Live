import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";
import {
  enrichAttendanceEntries,
  entryInclude,
  buildEmployeeAttendanceEntryWhere,
  formatEmployeeDetails,
  generateReferenceCode,
  hasKey,
  isValidUUID,
  normalizeCustomFields,
  normalizeEntryStatus,
  normalizeEntryTime,
  parseEntryDate,
  textOrNull,
} from "@/lib/hr/employee-attendance-entry";

const MODULE_SLUG = "employee-attendance-entry";

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

function parseEntryBody(body, { isUpdate = false } = {}) {
  const employeeId = String(body.employeeId || "").trim();
  const entryTypeId = String(body.entryTypeId || "").trim();

  if (!isValidUUID(employeeId)) {
    return { error: "Please select a valid Employee." };
  }

  if (!isValidUUID(entryTypeId)) {
    return { error: "Please select a valid Entry Type." };
  }

  const entryDate = parseEntryDate(body.entryDate ?? body.date);
  if (!entryDate) {
    return { error: "A valid Date is required." };
  }

  let entryTime = null;
  if (!isUpdate || hasKey(body, "entryTime") || hasKey(body, "time")) {
    const rawTime = hasKey(body, "entryTime") ? body.entryTime : body.time;
    const normalizedTime = normalizeEntryTime(rawTime);
    if (normalizedTime === undefined) {
      return { error: "Time must use HH:mm format." };
    }
    entryTime = normalizedTime;
  }

  const rawComment = hasKey(body, "comment") ? body.comment : undefined;
  if (
    rawComment !== undefined &&
    rawComment !== null &&
    typeof rawComment !== "string"
  ) {
    return { error: "Comment must be a valid string." };
  }
  const comment = textOrNull(rawComment);
  if (comment && comment.length > 1000) {
    return { error: "Comment must not exceed 1000 characters." };
  }

  const data = {
    employeeId,
    entryTypeId,
    entryDate,
  };

  if (!isUpdate || hasKey(body, "entryTime") || hasKey(body, "time")) {
    data.entryTime = entryTime;
  }

  if (!isUpdate || hasKey(body, "comment")) {
    data.comment = comment;
  }

  if (!isUpdate || hasKey(body, "status")) {
    const normalizedStatus = normalizeEntryStatus(body.status, "Approved");
    if (!normalizedStatus) {
      return { error: "Status must be Approved or Unapproved." };
    }
    data.status = normalizedStatus;
  }

  return { data };
}

async function validateReferences({ employeeId, entryTypeId }) {
  const [employee, entryType] = await Promise.all([
    prisma.employee.findFirst({
      where: { id: employeeId, isTrashed: false },
      select: { id: true },
    }),
    prisma.attendanceEntryType.findFirst({
      where: { id: entryTypeId, deletedAt: null },
      select: { id: true },
    }),
  ]);

  if (!employee) {
    return "Selected Employee was not found.";
  }

  if (!entryType) {
    return "Selected Entry Type was not found.";
  }

  return null;
}

function getOrderBy(sort, dir) {
  switch (sort) {
    case "employeeName":
      return [{ employee: { firstName: dir } }, { employee: { lastName: dir } }];
    case "employeeCode":
      return { employee: { empcode: dir } };
    case "entryTypeName":
      return { entryType: { name: dir } };
    case "id":
    case "entryDate":
    case "entryTime":
    case "comment":
    case "status":
    case "createdAt":
    case "updatedAt":
      return { [sort]: dir };
    default:
      return [{ entryDate: "desc" }, { createdAt: "desc" }];
  }
}

// ======================================================
// GET - DROPDOWNS, EMPLOYEE DETAILS, SINGLE, OR LIST
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");

    // ---------------- DROPDOWNS ----------------
    if (type === "dropdowns") {
      const [employees, entryTypes] = await Promise.all([
        prisma.employee.findMany({
          where: { isTrashed: false },
          select: {
            id: true,
            empcode: true,
            firstName: true,
            middleName: true,
            lastName: true,
            emailId: true,
            mobile: true,
            status: true,
            professionalDetail: {
              select: {
                department: true,
                designation: true,
                shift: true,
                breakTime: true,
                jobLocation: true,
                jobType: true,
                employmentStatus: true,
                joinDate: true,
              },
            },
          },
          orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        }),
        prisma.attendanceEntryType.findMany({
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            description: true,
            effectOnSalary: true,
            approved: true,
            unapproved: true,
            status: true,
          },
          orderBy: { name: "asc" },
        }),
      ]);

      return NextResponse.json({
        success: true,
        data: {
          employees: employees.map((emp) => formatEmployeeDetails(emp)),
          entryTypes,
        },
      });
    }

    // ---------------- DYNAMIC EMPLOYEE DETAILS ----------------
    if (type === "employee-details") {
      const employeeId = String(searchParams.get("employeeId") || "").trim();

      if (!isValidUUID(employeeId)) {
        return NextResponse.json(
          { success: false, message: "Valid Employee ID is required." },
          { status: 400 },
        );
      }

      const employee = await prisma.employee.findFirst({
        where: { id: employeeId, isTrashed: false },
        select: {
          id: true,
          empcode: true,
          firstName: true,
          middleName: true,
          lastName: true,
          emailId: true,
          mobile: true,
          status: true,
          professionalDetail: {
            select: {
              department: true,
              designation: true,
              shift: true,
              breakTime: true,
              jobLocation: true,
              jobType: true,
              employmentStatus: true,
              joinDate: true,
            },
          },
        },
      });

      if (!employee) {
        return NextResponse.json(
          { success: false, message: "Employee not found." },
          { status: 404 },
        );
      }

      return NextResponse.json({
        success: true,
        data: formatEmployeeDetails(employee),
      });
    }

    // ---------------- SINGLE ENTRY ----------------
    const id = searchParams.get("id");
    if (id) {
      const entryId = id.trim();
      if (!isValidUUID(entryId)) {
        return NextResponse.json(
          {
            success: false,
            message: "Valid Attendance Entry ID is required.",
          },
          { status: 400 },
        );
      }

      const item = await prisma.employeeAttendanceEntry.findFirst({
        where: { id: entryId, deletedAt: null },
        include: entryInclude,
      });

      if (!item) {
        return NextResponse.json(
          { success: false, message: "Employee Attendance Entry not found." },
          { status: 404 },
        );
      }

      const [data] = await enrichAttendanceEntries([item]);
      return NextResponse.json({ success: true, data });
    }

    // ---------------- LIST ----------------
    const page = Math.max(Number(searchParams.get("page") || 1), 1);
    const requestedLimit = Number(searchParams.get("limit") || 10);
    const limit = Math.min(
      Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 10, 1),
      10000,
    );

    const sort = searchParams.get("sort") || "entryDate";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";

    const { where, normalizedFilters } =
      await buildEmployeeAttendanceEntryWhere({
        query: searchParams.get("query") || "",
        employeeId: searchParams.getAll("employeeId"),
        entryTypeId: searchParams.getAll("entryTypeId"),
        status: searchParams.get("status") || "all",
        comment: searchParams.get("comment") || "",
        entryDateFrom: searchParams.get("entryDateFrom") || "",
        entryDateTo: searchParams.get("entryDateTo") || "",
        createdBy: searchParams.getAll("createdBy"),
        updatedBy: searchParams.getAll("updatedBy"),
        createdFrom: searchParams.get("createdFrom") || "",
        createdTo: searchParams.get("createdTo") || "",
        updatedFrom: searchParams.get("updatedFrom") || "",
        updatedTo: searchParams.get("updatedTo") || "",
      });

    const [total, items] = await Promise.all([
      prisma.employeeAttendanceEntry.count({ where }),
      prisma.employeeAttendanceEntry.findMany({
        where,
        include: entryInclude,
        orderBy: getOrderBy(sort, dir),
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const data = await enrichAttendanceEntries(items);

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
    console.error("GET EMPLOYEE ATTENDANCE ENTRY ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Failed to fetch Employee Attendance Entries.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// BULK CREATE HANDLER
// ======================================================

async function createBulkEntries({ request, entries, user }) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return NextResponse.json(
      {
        success: false,
        message: "Please provide at least one attendance entry.",
      },
      { status: 400 },
    );
  }

  if (entries.length > 500) {
    return NextResponse.json(
      {
        success: false,
        message: "A maximum of 500 entries can be submitted at once.",
      },
      { status: 400 },
    );
  }

  const results = [];
  const createdRecords = [];

  for (let index = 0; index < entries.length; index += 1) {
    const body = entries[index];
    const rowId = body?.rowId ?? null;

    try {
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new Error("Invalid attendance entry payload.");
      }

      const parsed = parseEntryBody(body);
      if (parsed.error) {
        throw new Error(parsed.error);
      }

      const refError = await validateReferences(parsed.data);
      if (refError) {
        throw new Error(refError);
      }

      const customFields = normalizeCustomFields(body.customFields);

      const created = await prisma.employeeAttendanceEntry.create({
        data: {
          ...parsed.data,
          ...(customFields !== undefined && { customFields }),
          createby: String(user.id),
          updateby: String(user.id),
          lastSyncAt: new Date(),
        },
        include: entryInclude,
      });

      createdRecords.push(created);

      results.push({
        rowId,
        index,
        success: true,
        data: created,
        message: "Attendance entry created successfully.",
      });
    } catch (error) {
      results.push({
        rowId,
        index,
        success: false,
        data: null,
        message: error?.message || "Failed to create attendance entry.",
      });
    }
  }

  const enriched = await enrichAttendanceEntries(createdRecords);
  const enrichedById = new Map(
    enriched.map((record) => [String(record.id), record]),
  );

  for (const record of enriched) {
    await systemLog({
      event: "create",
      userId: String(user.id),
      entityId: String(record.id),
      entityType: "hr.employee-attendance-entry",
      referenceCode: generateReferenceCode(),
      description: `Employee Attendance Entry created: ${record.employeeName} - ${record.entryTypeName}`,
      ipAddress: getClientIp(request),
    }).catch((err) => console.error("SYSTEM LOG ERROR:", err));
  }

  const finalResults = results.map((result) => ({
    ...result,
    ...(result.success
      ? { data: enrichedById.get(String(result.data.id)) || result.data }
      : {}),
  }));

  const successful = finalResults.filter((item) => item.success).length;
  const failed = finalResults.length - successful;

  return NextResponse.json({
    success: true,
    message:
      failed === 0
        ? "All attendance entries saved successfully."
        : `${successful} entries saved and ${failed} entries failed.`,
    data: enriched,
    results: finalResults,
    summary: {
      total: entries.length,
      successful,
      failed,
    },
    sync: successful > 0,
  });
}

// ======================================================
// POST - CREATE ENTRY (SINGLE OR BULK)
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const body = await request.json();

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    if (body.bulk === true) {
      return createBulkEntries({
        request,
        entries: body.entries,
        user,
      });
    }

    const parsed = parseEntryBody(body);
    if (parsed.error) {
      return NextResponse.json(
        { success: false, message: parsed.error },
        { status: 400 },
      );
    }

    const refError = await validateReferences(parsed.data);
    if (refError) {
      return NextResponse.json(
        { success: false, message: refError },
        { status: 400 },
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

    const created = await prisma.employeeAttendanceEntry.create({
      data: {
        ...parsed.data,
        ...(customFields !== undefined && { customFields }),
        createby: String(user.id),
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
      include: entryInclude,
    });

    const [formatted] = await enrichAttendanceEntries([created]);

    await systemLog({
      event: "create",
      userId: String(user.id),
      entityId: String(created.id),
      entityType: "hr.employee-attendance-entry",
      referenceCode: generateReferenceCode(),
      description: `Employee Attendance Entry created: ${formatted.employeeName} - ${formatted.entryTypeName}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      {
        success: true,
        message: "Employee Attendance Entry created successfully.",
        data: formatted,
        sync: true,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("CREATE EMPLOYEE ATTENDANCE ENTRY ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Failed to create Employee Attendance Entry.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PUT - UPDATE ENTRY
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const body = await request.json();
    const id = String(body.id || "").trim();

    if (!isValidUUID(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Valid Employee Attendance Entry ID is required.",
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

    const existing = await prisma.employeeAttendanceEntry.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Employee Attendance Entry not found." },
        { status: 404 },
      );
    }

    const parsed = parseEntryBody(body, { isUpdate: true });
    if (parsed.error) {
      return NextResponse.json(
        { success: false, message: parsed.error },
        { status: 400 },
      );
    }

    const refError = await validateReferences(parsed.data);
    if (refError) {
      return NextResponse.json(
        { success: false, message: refError },
        { status: 400 },
      );
    }

    const updateData = {
      ...parsed.data,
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

    const updated = await prisma.employeeAttendanceEntry.update({
      where: { id },
      data: updateData,
      include: entryInclude,
    });

    const [formatted] = await enrichAttendanceEntries([updated]);

    await systemLog({
      event: "update",
      userId: String(user.id),
      entityId: String(updated.id),
      entityType: "hr.employee-attendance-entry",
      referenceCode: generateReferenceCode(),
      description: `Employee Attendance Entry updated: ${formatted.employeeName} - ${formatted.entryTypeName}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: "Employee Attendance Entry updated successfully.",
      data: formatted,
      sync: true,
    });
  } catch (error) {
    console.error("UPDATE EMPLOYEE ATTENDANCE ENTRY ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Failed to update Employee Attendance Entry.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH - UPDATE STATUS (Approved / Unapproved, SINGLE / BULK)
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess(MODULE_SLUG);
    if (accessError) return accessError;

    const body = await request.json();
    const normalizedStatus = normalizeEntryStatus(body.status, null);

    if (!normalizedStatus) {
      return NextResponse.json(
        {
          success: false,
          message: "A valid status (Approved or Unapproved) is required.",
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
          message:
            "At least one valid Employee Attendance Entry ID is required.",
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

    const existingItems = await prisma.employeeAttendanceEntry.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      include: {
        employee: { select: { firstName: true, middleName: true, lastName: true } },
        entryType: { select: { name: true } },
      },
    });

    if (!existingItems.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No Employee Attendance Entries were found.",
        },
        { status: 404 },
      );
    }

    const updateResult = await prisma.employeeAttendanceEntry.updateMany({
      where: {
        id: { in: existingItems.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        status: normalizedStatus,
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingItems) {
      const empName = [
        item.employee?.firstName,
        item.employee?.middleName,
        item.employee?.lastName,
      ]
        .filter(Boolean)
        .join(" ");
      await systemLog({
        event: "update",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.employee-attendance-entry",
        referenceCode: generateReferenceCode(),
        description: `Employee Attendance Entry marked ${normalizedStatus}: ${empName} - ${item.entryType?.name || ""}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Employee Attendance Entry(s) marked ${normalizedStatus}.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("UPDATE EMPLOYEE ATTENDANCE ENTRY STATUS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message ||
          "Failed to update Employee Attendance Entry status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE - SOFT DELETE ENTRY(S)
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
        {
          success: false,
          message: "Valid Employee Attendance Entry ID is required.",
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

    const existingItems = await prisma.employeeAttendanceEntry.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      include: {
        employee: { select: { firstName: true, middleName: true, lastName: true } },
        entryType: { select: { name: true } },
      },
    });

    if (existingItems.length !== ids.length) {
      return NextResponse.json(
        {
          success: false,
          message:
            ids.length === 1
              ? "Employee Attendance Entry not found."
              : "One or more Employee Attendance Entries were not found.",
        },
        { status: 404 },
      );
    }

    const deleteResult = await prisma.employeeAttendanceEntry.updateMany({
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
      const empName = [
        item.employee?.firstName,
        item.employee?.middleName,
        item.employee?.lastName,
      ]
        .filter(Boolean)
        .join(" ");
      await systemLog({
        event: "delete",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.employee-attendance-entry",
        referenceCode: generateReferenceCode(),
        description: `Employee Attendance Entry deleted: ${empName} - ${item.entryType?.name || ""}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Employee Attendance Entry deleted successfully."
          : `${deleteResult.count} Employee Attendance Entry(s) deleted successfully.`,
      count: deleteResult.count,
      deletedCount: deleteResult.count,
      deletedIds: existingItems.map((item) => item.id),
      sync: true,
    });
  } catch (error) {
    console.error("DELETE EMPLOYEE ATTENDANCE ENTRY ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Failed to delete Employee Attendance Entry.",
      },
      { status: 500 },
    );
  }
}
