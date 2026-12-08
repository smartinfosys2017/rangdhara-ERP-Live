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

function parseStatus(value, defaultValue) {
  if (value === undefined) return defaultValue;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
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

  const crossesMidnight = body.crossesMidnight ?? false;

  if (
    typeof crossesMidnight !== "boolean" &&
    !["true", "false"].includes(crossesMidnight)
  ) {
    return {
      error: "Crosses-midnight must be true or false.",
    };
  }

  const status = parseStatus(body.status, true);

  if (status === null) {
    return { error: "Status must be true or false." };
  }

  return {
    data: {
      name,
      inTime: body.inTime,
      outTime: body.outTime,
      ...parsed,
      description: description.trim() || null,
      crossesMidnight:
        crossesMidnight === true || crossesMidnight === "true",
      status,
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
        { status: 401 }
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

    const page = Math.max(
      1,
      Number(searchParams.get("page")) || 1
    );

    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get("limit")) || 10)
    );

    const query = searchParams.get("query")?.trim() || "";

    const status = searchParams.get("status") || "";

    const createdBy = searchParams.get("createdBy") || "";
    const updatedBy = searchParams.get("updatedBy") || "";

    const createdFrom = searchParams.get("createdFrom") || "";
    const createdTo = searchParams.get("createdTo") || "";

    const updatedFrom = searchParams.get("updatedFrom") || "";
    const updatedTo = searchParams.get("updatedTo") || "";

    const sort = searchParams.get("sort") || "createdAt";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";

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
      const searchConditions = [
        {
          name: {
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
      ];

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
      "name",
      "inTime",
      "outTime",
      "graceTime",
      "status",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort)
      ? sort
      : "createdAt";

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
          .flatMap((shift) => [
            shift.createby,
            shift.updateby,
          ])
          .filter(Boolean)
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

    const userMap = new Map(
      users.map((user) => [user.id, user.name])
    );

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
        error:
          error instanceof Error
            ? error.message
            : String(error),
      },
      { status: 500 }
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
    // Validate customFields.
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
    const data = await prisma.shift.create({
      data: {
        ...result.data,
        customFields: submittedCustomFields,
        createby: userId,
        lastSyncAt: now,
      },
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
      { status: 201 }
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
    // Validate customFields.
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

    const data = await prisma.shift.update({
      where: {
        id: body.id,
      },
      data: {
        ...result.data,
        customFields: body.customFields,
        updateby: userId,
        lastSyncAt: new Date(),
      },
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


// DELETE /api/hr/Shift
export async function DELETE(request) {
  try {
    const access = await getAccessAndUser();

    if (access.error) return access.error;

    const body = await request.json();

    if (!body.id) {
      return errorResponse("Shift ID is required.");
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

    const deleted = await prisma.shift.update({
      where: { id: body.id },
      data: {
        deletedAt: new Date(),
        status: false,
      },
    });

    await systemLog({
      event: "delete",
      userId: String(access.user.id),
      entityId: String(deleted.id),
      entityType: ENTITY_TYPE,
      description: `Shift deleted: ${deleted.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: "Shift deleted successfully.",
    });
  } catch (error) {
    console.error("DELETE /api/hr/Shift:", error);
    return errorResponse("Failed to delete shift.", 500);
  }
}