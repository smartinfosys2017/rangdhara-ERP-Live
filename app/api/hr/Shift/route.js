import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

const ENTITY_TYPE = "shift";
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function errorResponse(message, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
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

function parseBooleanValue(value, defaultValue) {
  if (value === undefined) return defaultValue;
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

function buildTimeSearchConditions(query) {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  const conditions = [
    { inTime: { contains: trimmed, mode: "insensitive" } },
    { outTime: { contains: trimmed, mode: "insensitive" } },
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
        conditions.push({ inTime: hhmm }, { outTime: hhmm });
      } else if (meridiem === "pm") {
        if (hour >= 1 && hour <= 11) hour += 12;
        const hhmm = `${String(hour).padStart(2, "0")}:${minute}`;
        conditions.push({ inTime: hhmm }, { outTime: hhmm });
      } else {
        const padded = `${String(hour).padStart(2, "0")}:${minute}`;
        conditions.push({ inTime: padded }, { outTime: padded });
        if (hour >= 1 && hour <= 11) {
          const pm = `${String(hour + 12).padStart(2, "0")}:${minute}`;
          conditions.push({ inTime: pm }, { outTime: pm });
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
        { inTime: { startsWith: prefix } },
        { outTime: { startsWith: prefix } },
      );
    }
  } else if (lower === "am") {
    conditions.push(
      { inTime: { lt: "12:00" } },
      { outTime: { lt: "12:00" } },
    );
  } else if (lower === "pm") {
    conditions.push(
      { inTime: { gte: "12:00" } },
      { outTime: { gte: "12:00" } },
    );
  }

  return conditions;
}

function validateShift(body, isUpdate = false) {
  const name = typeof body.name === "string" ? body.name.trim() : "";

  if (isUpdate && !body.id) {
    return { error: "Shift ID is required." };
  }

  if (!name || name.length > 255) {
    return {
      error: "Name is required and must not exceed 255 characters.",
    };
  }

  if (!validTime(body.inTime) || !validTime(body.outTime)) {
    return {
      error: "In time and out time must use HH:mm format.",
    };
  }

  const numericFields = {
    graceTime: body.graceTime ?? 0,
    earlyInMinutes: body.earlyInMinutes ?? 0,
    lateOutMinutes: body.lateOutMinutes ?? 0,
    halfDayMinutes: body.halfDayMinutes ?? 240,
    fullDayMinutes: body.fullDayMinutes ?? 480,
  };

  const parsed = {};

  for (const [field, value] of Object.entries(numericFields)) {
    const number = value === "" ? NaN : Number(value);

    if (!Number.isInteger(number) || number < 0 || number > 1440) {
      return {
        error: `${field} must be a whole number between 0 and 1440 minutes.`,
      };
    }

    parsed[field] = number;
  }

  if (parsed.fullDayMinutes === 0) {
    return {
      error: "Full-day minutes must be greater than zero.",
    };
  }

  if (parsed.halfDayMinutes > parsed.fullDayMinutes) {
    return {
      error: "Half-day minutes cannot exceed full-day minutes.",
    };
  }

  const description = body.description ?? "";

  if (typeof description !== "string" || description.length > 1000) {
    return {
      error: "Description must not exceed 1000 characters.",
    };
  }

  const crossesMidnight = body.outTime <= body.inTime;

  const status = parseBooleanValue(body.status, true);

  if (status === null) {
    return { error: "Status must be true or false." };
  }

  let isDefault;
  if (!isUpdate || body.isDefault !== undefined) {
    isDefault = parseBooleanValue(body.isDefault, false);

    if (isDefault === null) {
      return { error: "Default must be true or false." };
    }
  }

  return {
    data: {
      name,
      inTime: body.inTime,
      outTime: body.outTime,
      ...parsed,
      description: description.trim() || null,
      crossesMidnight,
      status,
      ...(isDefault !== undefined ? { isDefault } : {}),
    },
  };
}

async function getAccessAndUser() {
  const accessError = await checkMenuAccess("shift");

  if (accessError) {
    return { error: accessError };
  }

  const user = await getAuthenticatedUser();

  if (!user) {
    return {
      error: NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please log in again.",
        },
        { status: 401 },
      ),
    };
  }

  return { user };
}

// GET /api/hr/Shift
export async function GET(request) {
  try {
    const access = await getAccessAndUser();

    if (access.error) {
      return access.error;
    }

    const { searchParams } = new URL(request.url);

    const page = Math.max(1, Number(searchParams.get("page")) || 1);

    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get("limit")) || 10),
    );

    const query = searchParams.get("query")?.trim() || "";
    const name = searchParams.get("name")?.trim() || "";
    const inTime = searchParams.get("inTime")?.trim() || "";
    const outTime = searchParams.get("outTime")?.trim() || "";
    const crossesMidnight = searchParams.get("crossesMidnight")?.trim() || "";
    const graceTime = searchParams.get("graceTime")?.trim() || "";
    const earlyInMinutes = searchParams.get("earlyInMinutes")?.trim() || "";
    const lateOutMinutes = searchParams.get("lateOutMinutes")?.trim() || "";
    const halfDayMinutes = searchParams.get("halfDayMinutes")?.trim() || "";
    const fullDayMinutes = searchParams.get("fullDayMinutes")?.trim() || "";
    const isDefault = searchParams.get("isDefault")?.trim() || "";

    const status = searchParams.get("status") || "";

    const createdBy = searchParams.get("createdBy") || "";
    const updatedBy = searchParams.get("updatedBy") || "";

    const createdFrom = searchParams.get("createdFrom") || "";
    const createdTo = searchParams.get("createdTo") || "";

    const updatedFrom = searchParams.get("updatedFrom") || "";
    const updatedTo = searchParams.get("updatedTo") || "";

    const sort = searchParams.get("sort") || "name";
    const dir = searchParams.get("dir") === "desc" ? "desc" : "asc";

    const skip = (page - 1) * limit;

    const getDateFilter = (from, to) => {
      const filter = {};

      if (from) {
        const date = new Date(`${from}T00:00:00.000Z`);

        if (!Number.isNaN(date.getTime())) {
          filter.gte = date;
        }
      }

      if (to) {
        const date = new Date(`${to}T00:00:00.000Z`);

        if (!Number.isNaN(date.getTime())) {
          date.setUTCDate(date.getUTCDate() + 1);
          filter.lt = date;
        }
      }

      return Object.keys(filter).length ? filter : undefined;
    };

    const where = {
      deletedAt: null,
    };

    if (name) {
      where.name = {
        contains: name,
        mode: "insensitive",
      };
    }

    if (inTime) {
      where.inTime = {
        contains: inTime,
        mode: "insensitive",
      };
    }

    if (outTime) {
      where.outTime = {
        contains: outTime,
        mode: "insensitive",
      };
    }

    if (crossesMidnight === "true" || crossesMidnight === "false") {
      where.crossesMidnight = crossesMidnight === "true";
    }

    if (isDefault === "true" || isDefault === "false") {
      where.isDefault = isDefault === "true";
    }

    const numericFilterParams = {
      graceTime,
      earlyInMinutes,
      lateOutMinutes,
      halfDayMinutes,
      fullDayMinutes,
    };

    for (const [field, rawValue] of Object.entries(numericFilterParams)) {
      const parsed = parseIntegerFilter(rawValue);
      if (parsed === null) {
        where[field] = -1;
      } else if (parsed !== undefined) {
        where[field] = parsed;
      }
    }

    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }

    if (createdBy) {
      where.createby = createdBy;
    }

    if (updatedBy) {
      where.updateby = updatedBy;
    }

    const createdAtFilter = getDateFilter(createdFrom, createdTo);

    if (createdAtFilter) {
      where.createdAt = createdAtFilter;
    }

    const updatedAtFilter = getDateFilter(updatedFrom, updatedTo);

    if (updatedAtFilter) {
      where.updatedAt = updatedAtFilter;
    }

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
        {
          description: {
            contains: query,
            mode: "insensitive",
          },
        },
      ];

      if (lower === "yes" || lower === "true" || lower === "overnight") {
        searchConditions.push({ crossesMidnight: true });
      } else if (lower === "no" || lower === "false") {
        searchConditions.push({ crossesMidnight: false });
      }

      const numericMatch = /^(\d+)(?:\s*(?:min|mins|minute|minutes))?$/i.exec(
        query,
      );

      if (numericMatch) {
        const digits = numericMatch[1];
        const matchingNumericRows = await prisma.$queryRaw`
          SELECT s."id"
          FROM "Shift" AS s
          WHERE s."deletedAt" IS NULL
            AND (
              CAST(s."graceTime" AS TEXT) ILIKE ${`%${digits}%`}
              OR CAST(s."earlyInMinutes" AS TEXT) ILIKE ${`%${digits}%`}
              OR CAST(s."lateOutMinutes" AS TEXT) ILIKE ${`%${digits}%`}
              OR CAST(s."halfDayMinutes" AS TEXT) ILIKE ${`%${digits}%`}
              OR CAST(s."fullDayMinutes" AS TEXT) ILIKE ${`%${digits}%`}
            )
        `;

        const numericIds = matchingNumericRows.map((row) => row.id);

        if (numericIds.length > 0) {
          searchConditions.push({
            id: {
              in: numericIds,
            },
          });
        }
      }

      const customFieldsColumn = await prisma.$queryRaw`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'Shift'
          AND column_name = 'customFields'
        LIMIT 1
      `;

      if (customFieldsColumn.length > 0) {
        const matchingRows = await prisma.$queryRaw`
          SELECT s."id"
          FROM "Shift" AS s
          WHERE s."deletedAt" IS NULL
            AND s."customFields" IS NOT NULL
            AND CAST(s."customFields" AS TEXT) ILIKE ${`%${query}%`}
        `;

        const matchingIds = matchingRows.map((row) => row.id);

        if (matchingIds.length > 0) {
          searchConditions.push({
            id: {
              in: matchingIds,
            },
          });
        }
      }

      where.OR = searchConditions;
    }

    const allowedSortFields = [
      "id",
      "name",
      "inTime",
      "outTime",
      "crossesMidnight",
      "graceTime",
      "earlyInMinutes",
      "lateOutMinutes",
      "halfDayMinutes",
      "fullDayMinutes",
      "description",
      "status",
      "isDefault",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort) ? sort : "name";

    const [data, total] = await Promise.all([
      prisma.shift.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          [sortField]: dir,
        },
      }),

      prisma.shift.count({
        where,
      }),
    ]);

    const userIds = [
      ...new Set(
        data
          .flatMap((shift) => [shift.createby, shift.updateby])
          .filter(Boolean),
      ),
    ];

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

    const userMap = new Map(users.map((user) => [user.id, user.name]));

    const formattedData = data.map((shift) => ({
      ...shift,
      createdByName: userMap.get(shift.createby) || "",
      updatedByName: userMap.get(shift.updateby) || "",
    }));

    return NextResponse.json({
      success: true,
      data: formattedData,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
      sorting: {
        sort: sortField,
        dir,
      },
    });
  } catch (error) {
    console.error("GET /api/hr/Shift ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch shifts.",
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

// POST /api/hr/Shift
export async function POST(request) {
  try {
    const access = await getAccessAndUser();

    if (access.error) return access.error;

    const body = await request.json();
    const result = validateShift(body);

    if (result.error) {
      return errorResponse(result.error);
    }

    const userId = String(access.user.id);
    const now = new Date();

    let submittedCustomFields = {};

    if (body.customFields !== undefined) {
      if (
        body.customFields === null ||
        typeof body.customFields !== "object" ||
        Array.isArray(body.customFields)
      ) {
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

    // Only one default shift allowed at a time
    const data = await prisma.$transaction(async (tx) => {
      if (result.data.isDefault) {
        await tx.shift.updateMany({
          where: { isDefault: true, deletedAt: null },
          data: { isDefault: false },
        });
      }

      return tx.shift.create({
        data: {
          ...result.data,
          customFields: submittedCustomFields,
          createby: userId,
          lastSyncAt: now,
        },
      });
    });

    await systemLog({
      event: "create",
      userId,
      entityId: String(data.id),
      entityType: ENTITY_TYPE,
      description: `Shift created: ${data.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      {
        success: true,
        message: "Shift created successfully.",
        data,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST /api/hr/Shift:", error);
    return errorResponse("Failed to create shift.", 500);
  }
}

// PUT /api/hr/Shift
export async function PUT(request) {
  try {
    const access = await getAccessAndUser();

    if (access.error) return access.error;

    const body = await request.json();
    const result = validateShift(body, true);

    if (result.error) {
      return errorResponse(result.error);
    }

    const existing = await prisma.shift.findFirst({
      where: {
        id: body.id,
        deletedAt: null,
      },
    });

    if (!existing) {
      return errorResponse("Shift not found.", 404);
    }

    if (
      body.customFields !== undefined &&
      (body.customFields === null ||
        typeof body.customFields !== "object" ||
        Array.isArray(body.customFields))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "customFields must be a valid object.",
        },
        { status: 400 },
      );
    }

    const userId = String(access.user.id);

    const data = await prisma.$transaction(async (tx) => {
      if (result.data.isDefault) {
        await tx.shift.updateMany({
          where: {
            isDefault: true,
            deletedAt: null,
            NOT: { id: body.id },
          },
          data: { isDefault: false },
        });
      }

      return tx.shift.update({
        where: {
          id: body.id,
        },
        data: {
          ...result.data,
          ...(body.customFields !== undefined
            ? { customFields: body.customFields }
            : {}),
          updateby: userId,
          lastSyncAt: new Date(),
        },
      });
    });

    await systemLog({
      event: "update",
      userId,
      entityId: String(data.id),
      entityType: ENTITY_TYPE,
      description: `Shift updated: ${data.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: "Shift updated successfully.",
      data,
    });
  } catch (error) {
    console.error("PUT /api/hr/Shift:", error);
    return errorResponse("Failed to update shift.", 500);
  }
}

// PATCH /api/hr/Shift - UPDATE SHIFT STATUS (SINGLE / BULK)
export async function PATCH(request) {
  try {
    const access = await getAccessAndUser();
    if (access.error) return access.error;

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
      return errorResponse("At least one valid shift ID is required.");
    }

    const existingShifts = await prisma.shift.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (!existingShifts.length) {
      return errorResponse("No shifts were found.", 404);
    }

    const userId = String(access.user.id);

    const updateResult = await prisma.shift.updateMany({
      where: {
        id: { in: existingShifts.map((item) => item.id) },
      },
      data: {
        status: body.status,
        updateby: userId,
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingShifts) {
      await systemLog({
        event: "update",
        userId,
        entityId: String(item.id),
        entityType: ENTITY_TYPE,
        description: `Shift marked ${body.status ? "active" : "inactive"}: ${item.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Shift(s) marked ${body.status ? "active" : "inactive"}.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("PATCH /api/hr/Shift:", error);
    return errorResponse("Failed to update shift status.", 500);
  }
}

// DELETE /api/hr/Shift - DELETE SHIFT(S)
export async function DELETE(request) {
  try {
    const access = await getAccessAndUser();

    if (access.error) return access.error;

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
      return errorResponse("Shift ID is required.");
    }

    const existingShifts = await prisma.shift.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (existingShifts.length !== ids.length) {
      return errorResponse(
        ids.length === 1
          ? "Shift not found."
          : "One or more shifts were not found.",
        404,
      );
    }
    const shiftIds = existingShifts.map((shift) => shift.id);

    // Block delete if any selected shift is used in a (non-deleted) production entry
    const usedRows = await prisma.production.findMany({
      where: {
        shiftId: { in: shiftIds },
        deletedAt: null,
      },
      select: { shiftId: true },
      distinct: ["shiftId"],
    });

    if (usedRows.length > 0) {
      const usedIds = new Set(usedRows.map((row) => row.shiftId));

      const usedShifts = existingShifts
        .filter((shift) => usedIds.has(shift.id))
        .map((shift) => shift.name);

      return errorResponse(
        usedShifts.length === 1
          ? `Cannot delete shifts because it is already used in Production. Please remove or update the associated Production first.`
          : `Cannot delete shifts because it is already used in Production. Please remove or update the associated Production first. ${usedShifts
            .map((name) => `"${name}"`)
            .join(", ")}.`,
        409,
      );
    }
    const userId = String(access.user.id);
    const now = new Date();

    const deleteResult = await prisma.shift.updateMany({
      where: {
        id: { in: existingShifts.map((item) => item.id) },
      },
      data: {
        deletedAt: now,
        status: false,
        isDefault: false,
        updateby: userId,
        lastSyncAt: now,
      },
    });

    for (const shift of existingShifts) {
      await systemLog({
        event: "delete",
        userId,
        entityId: String(shift.id),
        entityType: ENTITY_TYPE,
        description: `Shift deleted: ${shift.name}`,
        ipAddress: getClientIp(request),
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Shift deleted successfully."
          : `${deleteResult.count} shift(s) deleted successfully.`,
      count: deleteResult.count,
      deletedCount: deleteResult.count,
      deletedIds: existingShifts.map((item) => item.id),
    });
  } catch (error) {
    console.error("DELETE /api/hr/Shift:", error);
    return errorResponse("Failed to delete shift.", 500);
  }
}
