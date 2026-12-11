import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

const ENTITY_TYPE = "breakTime";
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const BREAK_TYPES = ["paid", "unpaid"];

function errorResponse(message, status = 400) {
  return NextResponse.json(
    { success: false, message },
    { status },
  );
}

function getClientIp(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    null
  );
}

function validTime(value) {
  return typeof value === "string" && TIME_REGEX.test(value);
}

function parseStatus(value, defaultValue) {
  if (value === undefined || value === null || value === "") {
    return defaultValue;
  }

  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;

  return null;
}

function parseIntegerFilter(value) {
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  if (!trimmed) return undefined;
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function getDuration(fromTime, toTime) {
  const [fromHour, fromMinute] = fromTime.split(":").map(Number);
  const [toHour, toMinute] = toTime.split(":").map(Number);

  const start = fromHour * 60 + fromMinute;
  let end = toHour * 60 + toMinute;

  // Support breaks that cross midnight.
  if (end <= start) {
    end += 24 * 60;
  }

  return end - start;
}

function supportsCustomFieldsOnModel() {
  return Boolean(
    prisma?._runtimeDataModel?.models?.BreakTime?.fields?.some?.(
      (field) => field.name === "customFields",
    ),
  );
}

async function hasCustomFieldsColumn() {
  const rows = await prisma.$queryRaw`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'BreakTime'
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

function buildTimeSearchConditions(query) {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  const conditions = [
    { fromTime: { contains: trimmed, mode: "insensitive" } },
    { toTime: { contains: trimmed, mode: "insensitive" } },
  ];

  const timeMatch = /^(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/i.exec(trimmed);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = timeMatch[2];
    const meridiem = timeMatch[3]?.toLowerCase();

    if (hour >= 0 && hour <= 23 && Number(minute) <= 59) {
      if (meridiem === "am") {
        if (hour === 12) hour = 0;
        const hhmm = `${String(hour).padStart(2, "0")}:${minute}`;
        conditions.push({ fromTime: hhmm }, { toTime: hhmm });
      } else if (meridiem === "pm") {
        if (hour >= 1 && hour <= 11) hour += 12;
        const hhmm = `${String(hour).padStart(2, "0")}:${minute}`;
        conditions.push({ fromTime: hhmm }, { toTime: hhmm });
      } else {
        const padded = `${String(hour).padStart(2, "0")}:${minute}`;
        conditions.push({ fromTime: padded }, { toTime: padded });
        if (hour >= 1 && hour <= 11) {
          const pm = `${String(hour + 12).padStart(2, "0")}:${minute}`;
          conditions.push({ fromTime: pm }, { toTime: pm });
        }
      }
    }
  } else if (/^(\d{1,2})\s*(am|pm)$/i.test(trimmed)) {
    const hourMatch = /^(\d{1,2})\s*(am|pm)$/i.exec(trimmed);
    let hour = Number(hourMatch[1]);
    const meridiem = hourMatch[2].toLowerCase();
    if (hour >= 1 && hour <= 12) {
      if (meridiem === "am" && hour === 12) hour = 0;
      if (meridiem === "pm" && hour < 12) hour += 12;
      const prefix = `${String(hour).padStart(2, "0")}:`;
      conditions.push(
        { fromTime: { startsWith: prefix } },
        { toTime: { startsWith: prefix } },
      );
    }
  } else if (lower === "am") {
    conditions.push(
      { fromTime: { lt: "12:00" } },
      { toTime: { lt: "12:00" } },
    );
  } else if (lower === "pm") {
    conditions.push(
      { fromTime: { gte: "12:00" } },
      { toTime: { gte: "12:00" } },
    );
  }

  return conditions;
}

function validateBreak(body, isUpdate = false) {
  const name =
    typeof body.name === "string" ? body.name.trim() : "";

  if (isUpdate && !body.id) {
    return { error: "Rest/Break time ID is required." };
  }

  if (!name || name.length > 255) {
    return {
      error: "Name is required and must not exceed 255 characters.",
    };
  }

  if (!validTime(body.fromTime) || !validTime(body.toTime)) {
    return {
      error: "From time and to time must use HH:mm format.",
    };
  }

  const calculatedDuration = getDuration(
    body.fromTime,
    body.toTime,
  );

  const durationMinutes =
    body.durationMinutes === undefined ||
      body.durationMinutes === "" ||
      body.durationMinutes === null
      ? calculatedDuration
      : Number(body.durationMinutes);

  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes <= 0 ||
    durationMinutes > 1440
  ) {
    return {
      error:
        "Duration must be a whole number between 1 and 1440 minutes.",
    };
  }

  const breakType = body.breakType ?? "paid";

  if (
    typeof breakType !== "string" ||
    !BREAK_TYPES.includes(breakType.toLowerCase())
  ) {
    return {
      error: "Break type must be paid or unpaid.",
    };
  }

  const isFlexible = body.isFlexible ?? false;

  if (
    typeof isFlexible !== "boolean" &&
    !["true", "false"].includes(isFlexible)
  ) {
    return {
      error: "Flexible setting must be true or false.",
    };
  }

  const status = parseStatus(body.status, true);

  if (status === null) {
    return {
      error: "Status must be true or false.",
    };
  }

  return {
    data: {
      name,
      fromTime: body.fromTime,
      toTime: body.toTime,
      durationMinutes,
      breakType: breakType.toLowerCase(),
      isFlexible:
        isFlexible === true || isFlexible === "true",
      status,
    },
  };
}

/**
 * Parse a date query parameter (IST, UTC+05:30).
 * Date-only end values include the entire selected day.
 */
function parseFilterDate(value, endOfDay = false) {
  if (!value) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00+05:30`);

    if (
      Number.isNaN(date.getTime()) ||
      date.toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
      }) !== value
    ) {
      return null;
    }

    if (endOfDay) {
      date.setTime(date.getTime() + 24 * 60 * 60 * 1000 - 1);
    }

    return date;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

async function attachUserNames(breakTimes) {
  const userIds = [
    ...new Set(
      breakTimes
        .flatMap((item) => [item.createby, item.updateby])
        .filter(Boolean)
        .map(String),
    ),
  ];

  const users = userIds.length
    ? await prisma.user.findMany({
        where: {
          id: { in: userIds },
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
    ]),
  );

  return breakTimes.map((item) => ({
    ...item,
    createdByName: item.createby
      ? userMap.get(String(item.createby)) || "-"
      : "-",
    updatedByName: item.updateby
      ? userMap.get(String(item.updateby)) || "-"
      : "-",
  }));
}

async function attachCustomFieldsFallback(breakTimes) {
  if (!breakTimes.length || supportsCustomFieldsOnModel()) {
    return breakTimes;
  }

  const hasColumn = await hasCustomFieldsColumn();
  if (!hasColumn) {
    return breakTimes;
  }

  const ids = breakTimes.map((item) => item.id);
  const rows = await prisma.$queryRaw`
    SELECT "id", "customFields"
    FROM "BreakTime"
    WHERE "id" = ANY(${ids})
  `;

  const customFieldsMap = new Map(
    rows.map((row) => [row.id, row.customFields ?? {}]),
  );

  return breakTimes.map((item) => ({
    ...item,
    customFields: customFieldsMap.get(item.id) ?? {},
  }));
}

/**
 * GET /api/hr/BreakTime
 */
export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("breaktime");
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);

    // Pagination
    const requestedPage = Number(searchParams.get("page")) || 1;
    const requestedLimit = Number(searchParams.get("limit")) || 10;

    const page = Math.max(1, Math.floor(requestedPage));
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(requestedLimit)),
    );

    // Search
    const query = (searchParams.get("query") || "").trim();

    // Sorting (default: name ascending)
    const sort = searchParams.get("sort") || "name";
    const dir = searchParams.get("dir") === "desc" ? "desc" : "asc";

    const allowedSort = [
      "id",
      "name",
      "fromTime",
      "toTime",
      "durationMinutes",
      "breakType",
      "isFlexible",
      "status",
      "createdAt",
      "updatedAt",
    ];

    const orderBy = allowedSort.includes(sort)
      ? sort
      : "name";

    // Filter parameters
    const fromTimeFilter = searchParams.get("fromTime")?.trim() || "";
    const toTimeFilter = searchParams.get("toTime")?.trim() || "";
    const breakTypeFilter = searchParams.get("breakType")?.trim() || "";
    const durationMinutesFilter =
      searchParams.get("durationMinutes")?.trim() || "";
    const isFlexibleFilter = searchParams.get("isFlexible")?.trim() || "";
    const statusFilter = searchParams.get("status");
    const createdBy = searchParams.get("createdBy")?.trim() || "";
    const updatedBy = searchParams.get("updatedBy")?.trim() || "";
    const createdFrom = searchParams.get("createdFrom")?.trim() || "";
    const createdTo = searchParams.get("createdTo")?.trim() || "";
    const updatedFrom = searchParams.get("updatedFrom")?.trim() || "";
    const updatedTo = searchParams.get("updatedTo")?.trim() || "";

    // Base query: exclude soft-deleted records.
    const where = {
      deletedAt: null,
    };

    if (fromTimeFilter) {
      where.fromTime = {
        contains: fromTimeFilter,
        mode: "insensitive",
      };
    }

    if (toTimeFilter) {
      where.toTime = {
        contains: toTimeFilter,
        mode: "insensitive",
      };
    }

    if (breakTypeFilter && breakTypeFilter.toLowerCase() !== "all") {
      const normalizedType = breakTypeFilter.toLowerCase();
      if (!BREAK_TYPES.includes(normalizedType)) {
        return errorResponse(
          "Invalid breakType filter. Use all, paid, or unpaid.",
        );
      }
      where.breakType = normalizedType;
    }

    const parsedDuration = parseIntegerFilter(durationMinutesFilter);
    if (parsedDuration === null) {
      where.durationMinutes = -1;
    } else if (parsedDuration !== undefined) {
      where.durationMinutes = parsedDuration;
    }

    if (isFlexibleFilter === "true" || isFlexibleFilter === "false") {
      where.isFlexible = isFlexibleFilter === "true";
    }

    // Status filter.
    if (
      statusFilter !== null &&
      statusFilter !== "" &&
      statusFilter.toLowerCase() !== "all"
    ) {
      const normalizedStatus = statusFilter.toLowerCase();

      if (["active", "true", "1"].includes(normalizedStatus)) {
        where.status = true;
      } else if (
        ["inactive", "false", "0"].includes(normalizedStatus)
      ) {
        where.status = false;
      } else {
        return errorResponse(
          "Invalid status filter. Use all, active, or inactive.",
        );
      }
    }

    if (createdBy && createdBy !== "all") {
      where.createby = createdBy;
    }

    if (updatedBy && updatedBy !== "all") {
      where.updateby = updatedBy;
    }

    // Created date range.
    const createdAt = {};

    const createdFromDate = parseFilterDate(createdFrom);
    const createdToDate = parseFilterDate(createdTo, true);

    if (createdFrom && !createdFromDate) {
      return errorResponse("Invalid createdFrom date.");
    }

    if (createdTo && !createdToDate) {
      return errorResponse("Invalid createdTo date.");
    }

    if (createdFromDate) {
      createdAt.gte = createdFromDate;
    }

    if (createdToDate) {
      createdAt.lte = createdToDate;
    }

    if (Object.keys(createdAt).length > 0) {
      where.createdAt = createdAt;
    }

    // Updated date range.
    const updatedAt = {};

    const updatedFromDate = parseFilterDate(updatedFrom);
    const updatedToDate = parseFilterDate(updatedTo, true);

    if (updatedFrom && !updatedFromDate) {
      return errorResponse("Invalid updatedFrom date.");
    }

    if (updatedTo && !updatedToDate) {
      return errorResponse("Invalid updatedTo date.");
    }

    if (updatedFromDate) {
      updatedAt.gte = updatedFromDate;
    }

    if (updatedToDate) {
      updatedAt.lte = updatedToDate;
    }

    if (Object.keys(updatedAt).length > 0) {
      where.updatedAt = updatedAt;
    }

    // Validate date range order.
    if (
      createdFromDate &&
      createdToDate &&
      createdFromDate > createdToDate
    ) {
      return errorResponse(
        "Created-from date cannot be after created-to date.",
      );
    }

    if (
      updatedFromDate &&
      updatedToDate &&
      updatedFromDate > updatedToDate
    ) {
      return errorResponse(
        "Updated-from date cannot be after updated-to date.",
      );
    }

    // Search across visible fields and customFields.
    if (query) {
      const lower = query.toLowerCase();
      const searchConditions = [
        {
          name: {
            contains: query,
            mode: "insensitive",
          },
        },
        ...buildTimeSearchConditions(query),
      ];

      if (lower === "paid" || lower === "unpaid") {
        searchConditions.push({ breakType: lower });
      } else {
        searchConditions.push({
          breakType: {
            contains: query,
            mode: "insensitive",
          },
        });
      }

      if (["yes", "true", "flexible"].includes(lower)) {
        searchConditions.push({ isFlexible: true });
      } else if (["no", "false"].includes(lower)) {
        searchConditions.push({ isFlexible: false });
      }

      const numericMatch = /^(\d+)(?:\s*(?:min|mins|minute|minutes))?$/i.exec(
        query,
      );

      if (numericMatch) {
        const digits = numericMatch[1];
        const matchingNumericRows = await prisma.$queryRaw`
          SELECT b."id"
          FROM "BreakTime" AS b
          WHERE b."deletedAt" IS NULL
            AND CAST(b."durationMinutes" AS TEXT) ILIKE ${`%${digits}%`}
        `;

        const numericIds = matchingNumericRows.map((row) => row.id);
        if (numericIds.length > 0) {
          searchConditions.push({ id: { in: numericIds } });
        }
      }

      if (await hasCustomFieldsColumn()) {
        const matchingCustomFieldRows = await prisma.$queryRaw`
          SELECT b."id"
          FROM "BreakTime" AS b
          WHERE b."deletedAt" IS NULL
            AND b."customFields" IS NOT NULL
            AND CAST(b."customFields" AS TEXT) ILIKE ${`%${query}%`}
        `;

        const customFieldIds = matchingCustomFieldRows.map((row) => row.id);
        if (customFieldIds.length > 0) {
          searchConditions.push({ id: { in: customFieldIds } });
        }
      }

      where.OR = searchConditions;
    }

    // Fetch records and count using the same filters.
    const [rawData, total] = await Promise.all([
      prisma.breakTime.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: {
          [orderBy]: dir,
        },
      }),

      prisma.breakTime.count({
        where,
      }),
    ]);

    const withCustomFields = await attachCustomFieldsFallback(rawData);
    const data = await attachUserNames(withCustomFields);

    return NextResponse.json({
      success: true,
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      sorting: {
        sort: orderBy,
        dir,
      },
    });
  } catch (error) {
    console.error("GET /api/hr/BreakTime:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch rest/break times.",
      },
      { status: 500 },
    );
  }
}

/**
 * POST /api/hr/BreakTime
 */
export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("breaktime");
    if (accessError) return accessError;

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return errorResponse("Unauthorized. Please log in again.", 401);
    }

    const body = await request.json();

    const result = validateBreak(body);
    if (result.error) {
      return errorResponse(result.error);
    }

    const customFieldsCheck = validateCustomFields(body.customFields);
    if (customFieldsCheck.error) {
      return errorResponse(customFieldsCheck.error);
    }

    const userId = String(user.id);
    const now = new Date();
    const submittedCustomFields = customFieldsCheck.provided
      ? customFieldsCheck.value
      : {};

    const modelSupportsCustomFields = supportsCustomFieldsOnModel();

    let created = await prisma.breakTime.create({
      data: {
        ...result.data,
        ...(modelSupportsCustomFields
          ? { customFields: submittedCustomFields }
          : {}),
        createby: userId,
        lastSyncAt: now,
      },
    });

    if (!modelSupportsCustomFields && (await hasCustomFieldsColumn())) {
      await prisma.$executeRaw`
        UPDATE "BreakTime"
        SET "customFields" = ${JSON.stringify(submittedCustomFields)}::jsonb
        WHERE "id" = ${created.id}
      `;
      created = {
        ...created,
        customFields: submittedCustomFields,
      };
    }

    await systemLog({
      event: "create",
      userId,
      entityId: String(created.id),
      entityType: ENTITY_TYPE,
      description: `Rest/Break time created: ${created.name}`,
      ipAddress: getClientIp(request),
    });

    const [data] = await attachUserNames([created]);

    return NextResponse.json(
      {
        success: true,
        message: "Rest/Break time created successfully.",
        data,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST /api/hr/BreakTime:", error);

    return errorResponse(
      "Failed to create rest/break time.",
      500,
    );
  }
}

/**
 * PUT /api/hr/BreakTime
 * Expects the record ID in the JSON body.
 */
export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("breaktime");
    if (accessError) return accessError;

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return errorResponse("Unauthorized. Please log in again.", 401);
    }

    const body = await request.json();

    const result = validateBreak(body, true);
    if (result.error) {
      return errorResponse(result.error);
    }

    const customFieldsCheck = validateCustomFields(body.customFields);
    if (customFieldsCheck.error) {
      return errorResponse(customFieldsCheck.error);
    }

    const existing = await prisma.breakTime.findFirst({
      where: {
        id: body.id,
        deletedAt: null,
      },
    });

    if (!existing) {
      return errorResponse("Rest/Break time not found.", 404);
    }

    const userId = String(user.id);
    const modelSupportsCustomFields = supportsCustomFieldsOnModel();

    let updated = await prisma.breakTime.update({
      where: {
        id: body.id,
      },
      data: {
        ...result.data,
        ...(modelSupportsCustomFields && customFieldsCheck.provided
          ? { customFields: customFieldsCheck.value }
          : {}),
        updateby: userId,
        lastSyncAt: new Date(),
      },
    });

    if (
      !modelSupportsCustomFields &&
      customFieldsCheck.provided &&
      (await hasCustomFieldsColumn())
    ) {
      await prisma.$executeRaw`
        UPDATE "BreakTime"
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

    await systemLog({
      event: "update",
      userId,
      entityId: String(updated.id),
      entityType: ENTITY_TYPE,
      description: `Rest/Break time updated: ${updated.name}`,
      ipAddress: getClientIp(request),
    });

    const [data] = await attachUserNames([updated]);

    return NextResponse.json({
      success: true,
      message: "Rest/Break time updated successfully.",
      data,
    });
  } catch (error) {
    console.error("PUT /api/hr/BreakTime:", error);

    return errorResponse(
      "Failed to update rest/break time.",
      500,
    );
  }
}

/**
 * PATCH /api/hr/BreakTime
 * Update status (single or bulk).
 */
export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("breaktime");
    if (accessError) return accessError;

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return errorResponse("Unauthorized. Please log in again.", 401);
    }

    const body = await request.json();

    if (typeof body.status !== "boolean") {
      return errorResponse("A valid status (true or false) is required.");
    }

    const rawIds = Array.isArray(body.ids)
      ? body.ids
      : body.id !== undefined && body.id !== null
        ? [body.id]
        : [];

    const ids = [
      ...new Set(
        rawIds.map((value) => String(value ?? "").trim()).filter(Boolean),
      ),
    ];

    if (!ids.length) {
      return errorResponse("At least one valid rest/break time ID is required.");
    }

    const existingRecords = await prisma.breakTime.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (!existingRecords.length) {
      return errorResponse("No rest/break times were found.", 404);
    }

    const userId = String(user.id);

    const updateResult = await prisma.breakTime.updateMany({
      where: {
        id: { in: existingRecords.map((item) => item.id) },
      },
      data: {
        status: body.status,
        updateby: userId,
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingRecords) {
      await systemLog({
        event: "update",
        userId,
        entityId: String(item.id),
        entityType: ENTITY_TYPE,
        description: `Rest/Break time marked ${
          body.status ? "active" : "inactive"
        }: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Rest/Break time(s) marked ${
        body.status ? "active" : "inactive"
      }.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("PATCH /api/hr/BreakTime:", error);

    return errorResponse(
      "Failed to update rest/break time status.",
      500,
    );
  }
}

/**
 * DELETE /api/hr/BreakTime
 * Supports ?id=..., JSON { id }, or JSON { ids: [] }.
 */
export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("breaktime");
    if (accessError) return accessError;

    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return errorResponse("Unauthorized. Please log in again.", 401);
    }

    const { searchParams } = new URL(request.url);
    const queryId = searchParams.get("id");

    let body = {};
    try {
      const rawBody = await request.text();
      if (rawBody) {
        body = JSON.parse(rawBody);
      }
    } catch {
      return errorResponse("Invalid JSON request body.");
    }

    const rawIds = [
      ...(Array.isArray(body?.ids) ? body.ids : []),
      ...(body?.id !== undefined && body?.id !== null ? [body.id] : []),
      ...(queryId !== null ? [queryId] : []),
    ];

    const ids = [
      ...new Set(
        rawIds.map((value) => String(value ?? "").trim()).filter(Boolean),
      ),
    ];

    if (!ids.length) {
      return errorResponse("Rest/Break time ID is required.");
    }

    const existingRecords = await prisma.breakTime.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (existingRecords.length !== ids.length) {
      return errorResponse(
        ids.length === 1
          ? "Rest/Break time not found."
          : "One or more rest/break times were not found.",
        404,
      );
    }

    const userId = String(user.id);
    const now = new Date();

    const deleteResult = await prisma.breakTime.updateMany({
      where: {
        id: { in: existingRecords.map((item) => item.id) },
      },
      data: {
        deletedAt: now,
        status: false,
        updateby: userId,
        lastSyncAt: now,
      },
    });

    for (const item of existingRecords) {
      await systemLog({
        event: "delete",
        userId,
        entityId: String(item.id),
        entityType: ENTITY_TYPE,
        description: `Rest/Break time deleted: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Rest/Break time deleted successfully."
          : `${deleteResult.count} rest/break time(s) deleted successfully.`,
      count: deleteResult.count,
      deletedCount: deleteResult.count,
      deletedIds: existingRecords.map((item) => item.id),
    });
  } catch (error) {
    console.error("DELETE /api/hr/BreakTime:", error);

    return errorResponse(
      "Failed to delete rest/break time.",
      500,
    );
  }
}
