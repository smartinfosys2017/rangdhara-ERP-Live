import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { systemLog } from "@/services/system-log";

const getUserId = (user) => (user?.id || user?.userId ? String(user.id || user.userId) : null);

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

const jsonError = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const VALID_STATUS_VALUES = new Set(["all", "active", "inactive"]);

const parseDateInput = (value) => {
  if (value === null || value === undefined || value === "") {
    return { valid: true, value: "" };
  }

  const normalized = String(value).trim();

  if (!normalized) {
    return { valid: true, value: "" };
  }

  const dateOnlyMatch = /^\d{4}-\d{2}-\d{2}$/.test(normalized);
  const parsed = dateOnlyMatch
    ? new Date(`${normalized}T00:00:00.000Z`)
    : new Date(normalized);

  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, value: "" };
  }

  return { valid: true, value: normalized, date: parsed };
};

const normalizeFilterValue = (value) => {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value
      .map(normalizeFilterValue)
      .filter((item) => item !== undefined);
  }
  if (isPlainObject(value)) {
    const nested = {};
    for (const [key, nestedVal] of Object.entries(value)) {
      const normalizedVal = normalizeFilterValue(nestedVal);
      if (normalizedVal !== undefined) {
        nested[key] = normalizedVal;
      }
    }
    return nested;
  }
  return value;
};

const normalizeFilterOptions = (rawFilterOptions) => {
  if (rawFilterOptions === undefined) {
    return { provided: false, data: undefined };
  }

  if (!isPlainObject(rawFilterOptions)) {
    return { error: "Filter options must be a valid object." };
  }

  const sanitized = {};

  for (const [key, value] of Object.entries(rawFilterOptions)) {
    const normalizedValue = normalizeFilterValue(value);
    if (normalizedValue !== undefined) {
      sanitized[key] = normalizedValue;
    }
  }

  const search = String(sanitized.search ?? sanitized.query ?? "").trim();
  const rawStatus = sanitized.status;

  let status = "all";
  if (typeof rawStatus === "boolean") {
    status = rawStatus ? "active" : "inactive";
  } else if (rawStatus !== undefined && rawStatus !== null && rawStatus !== "") {
    const normalizedStatus = String(rawStatus).trim().toLowerCase();
    if (!VALID_STATUS_VALUES.has(normalizedStatus)) {
      return { error: "Filter status must be all, active, or inactive." };
    }
    status = normalizedStatus;
  }

  const createdFrom = parseDateInput(sanitized.createdFrom);
  const createdTo = parseDateInput(sanitized.createdTo);
  const updatedFrom = parseDateInput(sanitized.updatedFrom);
  const updatedTo = parseDateInput(sanitized.updatedTo);
  const dateFrom = parseDateInput(sanitized.dateFrom);
  const dateTo = parseDateInput(sanitized.dateTo);

  if (!createdFrom.valid || !createdTo.valid) {
    return { error: "Invalid created date filter range." };
  }

  if (!updatedFrom.valid || !updatedTo.valid) {
    return { error: "Invalid updated date filter range." };
  }

  if (!dateFrom.valid || !dateTo.valid) {
    return { error: "Invalid date filter range." };
  }

  if (createdFrom.date && createdTo.date && createdFrom.date > createdTo.date) {
    return { error: "Created From date cannot be after Created To date." };
  }

  if (updatedFrom.date && updatedTo.date && updatedFrom.date > updatedTo.date) {
    return { error: "Updated From date cannot be after Updated To date." };
  }

  if (dateFrom.date && dateTo.date && dateFrom.date > dateTo.date) {
    return { error: "From date cannot be after To date." };
  }

  const normalizeUserFilter = (val) => {
    if (Array.isArray(val)) {
      return [
        ...new Set(
          val
            .map((item) => String(item ?? "").trim())
            .filter((item) => item && item.toLowerCase() !== "all"),
        ),
      ];
    }

    const str = String(val ?? "").trim();
    return str.toLowerCase() === "all" ? "" : str;
  };

  const normalizedFilters = {
    ...sanitized,
    search,
    query: search,
    status,
    createdFrom: createdFrom.value,
    createdTo: createdTo.value,
    updatedFrom: updatedFrom.value,
    updatedTo: updatedTo.value,
    createdBy: normalizeUserFilter(sanitized.createdBy),
    updatedBy: normalizeUserFilter(sanitized.updatedBy),
  };

  if (sanitized.dateFrom !== undefined || sanitized.dateTo !== undefined) {
    normalizedFilters.dateFrom = dateFrom.value;
    normalizedFilters.dateTo = dateTo.value;
  }

  return {
    provided: true,
    data: normalizedFilters,
  };
};

const normalizeColumns = (rawColumns) => {
  if (rawColumns === undefined) {
    return { provided: false, data: undefined };
  }

  if (!Array.isArray(rawColumns)) {
    return { error: "Columns must be an array of column identifiers." };
  }

  const cleaned = [
    ...new Set(
      rawColumns
        .map((col) => (typeof col === "string" ? col.trim() : ""))
        .filter(Boolean)
    ),
  ];

  return { provided: true, data: cleaned };
};

const normalizeSortBy = (rawSortBy) => {
  if (rawSortBy === undefined) {
    return { provided: false, data: undefined };
  }

  if (Array.isArray(rawSortBy)) {
    const cleaned = rawSortBy
      .filter((item) => isPlainObject(item) && typeof item.id === "string" && item.id.trim())
      .map((item) => ({
        id: item.id.trim(),
        desc: Boolean(item.desc),
      }));

    return { provided: true, data: cleaned };
  }

  if (isPlainObject(rawSortBy)) {
    return { provided: true, data: rawSortBy };
  }

  return { error: "Sort configuration must be an array or object." };
};

const normalizeReportPayload = (body) => {
  if (!isPlainObject(body)) {
    return { error: "Invalid request payload." };
  }

  const data = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string") {
      return { error: "Report name must be a string." };
    }
    data.name = body.name.trim();
  }

  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") {
      return { error: "Description must be a string." };
    }
    data.description = body.description ? body.description.trim() : null;
  }

  if (body.moduleName !== undefined) {
    if (typeof body.moduleName !== "string") {
      return { error: "Module name must be a string." };
    }
    data.moduleName = body.moduleName.trim();
  }

  const filterResult = normalizeFilterOptions(body.filterOptions);
  if (filterResult.error) {
    return { error: filterResult.error };
  }
  if (filterResult.provided) {
    data.filterOptions = filterResult.data;
  }

  const columnsResult = normalizeColumns(body.columns);
  if (columnsResult.error) {
    return { error: columnsResult.error };
  }
  if (columnsResult.provided) {
    data.columns = columnsResult.data;
  }

  const sortResult = normalizeSortBy(body.sortBy);
  if (sortResult.error) {
    return { error: sortResult.error };
  }
  if (sortResult.provided) {
    data.sortBy = sortResult.data;
  }

  if (body.isPublic !== undefined) {
    if (typeof body.isPublic !== "boolean") {
      return { error: "isPublic must be a boolean." };
    }
    data.isPublic = body.isPublic;
  }

  if (body.isDefault !== undefined) {
    if (typeof body.isDefault !== "boolean") {
      return { error: "isDefault must be a boolean." };
    }
    data.isDefault = body.isDefault;
  }

  if (body.isProduction !== undefined) {
    if (typeof body.isProduction !== "boolean") {
      return { error: "isProduction must be a boolean." };
    }
    data.isProduction = body.isProduction;
  }

  if (body.status !== undefined) {
    if (typeof body.status !== "boolean") {
      return { error: "status must be a boolean." };
    }
    data.status = body.status;
  }

  return { data };
};

// GET: Fetch personal and public report templates.
export async function GET(request) {
  try {
    const user = await getAuthenticatedUser();
    const userId = getUserId(user);

    if (!userId) {
      return jsonError("Unauthorized.", 401);
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    const moduleName = searchParams.get("moduleName")?.trim();
    const includeInactive = searchParams.get("includeInactive") === "true";
    const isProduction = searchParams.has("isProduction")
      ? searchParams.get("isProduction") === "true"
      : moduleName === "Production";
    const where = {
      deletedAt: null,
      OR: [{ createby: userId }, { isPublic: true }],
      ...(includeInactive ? {} : { status: true }),
      ...(moduleName ? { moduleName } : {}),
      ...(id ? { id } : {}),
      isProduction,
    };

    const reports = await prisma.report.findMany({
      where,
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    });

    const userIds = [
      ...new Set(
        reports
          .flatMap((item) => [item.createby, item.updateby])
          .filter(Boolean)
          .map(String)
      ),
    ];

    const users = userIds.length
      ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, email: true },
      })
      : [];

    const userMap = new Map(
      users.map((u) => [String(u.id), u.name || u.email || "-"])
    );

    const data = reports.map((report) => ({
      ...report,
      isOwner: report.createby === userId,
      createdByName: report.createby ? userMap.get(String(report.createby)) || "-" : "-",
      updatedByName: report.updateby ? userMap.get(String(report.updateby)) || "-" : "-",
    }));

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("REPORT GET ERROR:", error);

    return jsonError("Failed to fetch report templates.", 500);
  }
}

// POST: Create a report template.
export async function POST(request) {
  try {
    const user = await getAuthenticatedUser();
    const userId = getUserId(user);

    if (!userId) {
      return jsonError("Unauthorized.", 401);
    }

    const body = await request.json();
    const { data, error } = normalizeReportPayload(body);

    if (error) {
      return jsonError(error, 400);
    }

    if (!data.name) {
      return jsonError("Report name is required.");
    }

    if (data.name.length > 255) {
      return jsonError("Report name must not exceed 255 characters.");
    }

    if (!data.moduleName) {
      return jsonError("Module name is required.");
    }

    if (data.moduleName.length > 255) {
      return jsonError("Module name must not exceed 255 characters.");
    }

    const duplicate = await prisma.report.findFirst({
      where: {
        moduleName: data.moduleName,
        createby: userId,
        deletedAt: null,
        name: {
          equals: data.name,
          mode: "insensitive",
        },
      },
      select: { id: true },
    });

    if (duplicate) {
      return jsonError(
        "A report template with this name already exists.",
        409
      );
    }

    data.filterOptions = data.filterOptions ?? {
      search: "",
      query: "",
      status: "all",
      createdFrom: "",
      createdTo: "",
      updatedFrom: "",
      updatedTo: "",
      createdBy: "",
      updatedBy: "",
    };
    data.columns = data.columns ?? [];
    data.sortBy = data.sortBy ?? [];
    data.isPublic = data.isPublic ?? false;
    data.isDefault = data.isDefault ?? false;
    data.status = data.status ?? true;
    data.isProduction = data.isProduction ?? data.moduleName === "Production";

    const report = await prisma.$transaction(async (tx) => {
      // Only one default personal template per user and module.
      if (data.isDefault) {
        await tx.report.updateMany({
          where: {
            moduleName: data.moduleName,
            createby: userId,
            deletedAt: null,
            isDefault: true,
          },
          data: {
            isDefault: false,
          },
        });
      }

      return tx.report.create({
        data: {
          ...data,
          lastSyncAt: new Date(),
          createby: userId,
          updateby: null,
          updatedAt: null,
        },
      });
    });

    await systemLog({
      event: "create",
      userId,
      entityId: String(report.id),
      entityType: "inventory.report",
      description: `Report template created (${report.moduleName}): ${report.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      {
        success: true,
        message: "Report template saved successfully.",
        data: {
          ...report,
          isOwner: true,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("REPORT POST ERROR:", error);

    return jsonError("Failed to create report template.", 500);
  }
}

// PUT: Update an existing report template.
export async function PUT(request) {
  try {
    const user = await getAuthenticatedUser();
    const userId = getUserId(user);

    if (!userId) {
      return jsonError("Unauthorized.", 401);
    }

    const body = await request.json();
    const id = typeof body?.id === "string" ? body.id.trim() : "";

    if (!id) {
      return jsonError("Report ID is required.");
    }

    const existingReport = await prisma.report.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    });

    if (!existingReport) {
      return jsonError("Report template not found.", 404);
    }

    // Only the creator can update their template.
    if (existingReport.createby !== userId) {
      return jsonError(
        "You do not have permission to update this report template.",
        403
      );
    }

    const { data, error } = normalizeReportPayload(body);

    if (error) {
      return jsonError(error, 400);
    }

    if (data.name !== undefined) {
      if (!data.name) {
        return jsonError("Report name is required.");
      }

      if (data.name.length > 255) {
        return jsonError("Report name must not exceed 255 characters.");
      }
    }

    if (data.moduleName !== undefined) {
      if (!data.moduleName) {
        return jsonError("Module name is required.");
      }

      if (data.moduleName.length > 255) {
        return jsonError("Module name must not exceed 255 characters.");
      }
    }

    const nextModuleName = data.moduleName ?? existingReport.moduleName;
    if (data.moduleName !== undefined && data.isProduction === undefined) {
      data.isProduction = data.moduleName === "Production";
    }
    const nextName = data.name ?? existingReport.name;
    const nextIsDefault = data.isDefault ?? existingReport.isDefault;

    if (data.name !== undefined || data.moduleName !== undefined) {
      const duplicate = await prisma.report.findFirst({
        where: {
          moduleName: nextModuleName,
          createby: userId,
          deletedAt: null,
          id: { not: id },
          name: {
            equals: nextName,
            mode: "insensitive",
          },
        },
        select: { id: true },
      });

      if (duplicate) {
        return jsonError(
          "A report template with this name already exists.",
          409
        );
      }
    }

    const report = await prisma.$transaction(async (tx) => {
      if (nextIsDefault) {
        await tx.report.updateMany({
          where: {
            moduleName: nextModuleName,
            createby: userId,
            deletedAt: null,
            isDefault: true,
            id: { not: id },
          },
          data: {
            isDefault: false,
          },
        });
      }

      return tx.report.update({
        where: { id },
        data: {
          ...data,
          lastSyncAt: new Date(),
          updateby: userId,
          updatedAt: new Date(),
        },
      });
    });

    await systemLog({
      event: "update",
      userId,
      entityId: String(report.id),
      entityType: "inventory.report",
      description: `Report template updated (${report.moduleName}): ${report.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: "Report template updated successfully.",
      data: {
        ...report,
        isOwner: true,
      },
    });
  } catch (error) {
    console.error("REPORT PUT ERROR:", error);

    return jsonError("Failed to update report template.", 500);
  }
}

// DELETE: Soft-delete a report template.
export async function DELETE(request) {
  try {
    const user = await getAuthenticatedUser();
    const userId = getUserId(user);

    if (!userId) {
      return jsonError("Unauthorized.", 401);
    }

    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const id = String(body?.id ?? searchParams.get("id") ?? "").trim();

    if (!id) {
      return jsonError("Report ID is required.");
    }

    const existingReport = await prisma.report.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    });

    if (!existingReport) {
      return jsonError("Report template not found.", 404);
    }

    if (existingReport.createby !== userId) {
      return jsonError(
        "You do not have permission to delete this report template.",
        403
      );
    }

    await prisma.report.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        isDefault: false,
        lastSyncAt: new Date(),
        updateby: userId,
        updatedAt: new Date(),
      },
    });

    await systemLog({
      event: "delete",
      userId,
      entityId: String(existingReport.id),
      entityType: "inventory.report",
      description: `Report template deleted (${existingReport.moduleName}): ${existingReport.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: "Report template deleted successfully.",
    });
  } catch (error) {
    console.error("REPORT DELETE ERROR:", error);

    return jsonError("Failed to delete report template.", 500);
  }
}
