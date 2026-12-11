import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import prisma from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

// HELPERS

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("en-IN");
}

function formatTime(value) {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  const match = String(value).match(/(\d{2}):(\d{2})/);
  if (!match) return String(value);

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours > 23 || minutes > 59) return String(value);

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function parseDate(value, fieldName) {
  if (!value) return null;

  if (typeof value !== "string") {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  const input = value.trim();
  if (!input) return null;

  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(input);

  const date = isDateOnly
    ? new Date(`${input}T00:00:00.000+05:30`)
    : new Date(input);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  if (
    isDateOnly &&
    date.toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    }) !== input
  ) {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  return date;
}

function endOfDateExclusive(value, fieldName) {
  if (!value) return null;

  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())
  ) {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  const input = value.trim();
  const [year, month, day] = input.split("-").map(Number);
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1));

  const nextDateString = [
    nextDay.getUTCFullYear(),
    String(nextDay.getUTCMonth() + 1).padStart(2, "0"),
    String(nextDay.getUTCDate()).padStart(2, "0"),
  ].join("-");

  return parseDate(nextDateString, fieldName);
}

function normalizeRecipients(input) {
  const list = Array.isArray(input)
    ? input
    : String(input ?? "").split(",");

  return [
    ...new Set(
      list
        .map((email) => String(email).trim())
        .filter(Boolean),
    ),
  ];
}

function normalizeSelectedIds(input) {
  if (!Array.isArray(input)) {
    throw new Error("selectedIds must be an array of rest/break time IDs.");
  }

  if (
    input.some(
      (id) =>
        id === null ||
        id === undefined ||
        !["string", "number"].includes(typeof id) ||
        !String(id).trim(),
    )
  ) {
    throw new Error("One or more rest/break time IDs are invalid.");
  }

  return [...new Set(input.map((id) => String(id).trim()))];
}

function normalizeStatus(value) {
  const status = String(value ?? "all")
    .trim()
    .toLowerCase();

  if (["all", ""].includes(status)) return "all";
  if (["active", "true", "1"].includes(status)) return "active";
  if (["inactive", "false", "0"].includes(status)) return "inactive";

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

function parseCustomFields(value) {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function formatCustomFieldLabel(key) {
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatCustomFieldValue(value) {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value
      .map((item) =>
        typeof item === "object" && item !== null
          ? JSON.stringify(item)
          : String(item),
      )
      .join(", ");
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

// POST /api/hr/BreakTime/email-report
export async function POST(request) {
  try {
    // 1. Authentication
    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please sign in again.",
        },
        { status: 401 },
      );
    }

    // 2. Request body
    const body = await request.json();

    const {
      recipients,
      to,
      subject,
      message = "",
      attachExcel = true,
      selectedIds = [],
      filters = {},
    } = body;

    const recipientEmails = normalizeRecipients(recipients ?? to);

    if (recipientEmails.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Please provide at least one recipient email address.",
        },
        { status: 400 },
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    const invalidEmails = recipientEmails.filter(
      (email) => !emailRegex.test(email),
    );

    if (invalidEmails.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: "One or more recipient email addresses are invalid.",
          invalidEmails,
        },
        { status: 400 },
      );
    }

    if (!String(subject ?? "").trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Email subject is required.",
        },
        { status: 400 },
      );
    }

    if (typeof attachExcel !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "attachExcel must be true or false.",
        },
        { status: 400 },
      );
    }

    if (
      !filters ||
      typeof filters !== "object" ||
      Array.isArray(filters)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Filters must be an object.",
        },
        { status: 400 },
      );
    }

    let normalizedIds;

    try {
      normalizedIds = normalizeSelectedIds(selectedIds);
    } catch (error) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: 400 },
      );
    }

    // 3. Read filters
    const query = String(filters.query ?? "").trim();
    const fromTime = String(filters.fromTime ?? "").trim();
    const toTime = String(filters.toTime ?? "").trim();
    const breakType = String(filters.breakType ?? "").trim().toLowerCase();
    const durationMinutes = String(filters.durationMinutes ?? "").trim();
    const isFlexible = String(filters.isFlexible ?? "").trim();
    const status = normalizeStatus(filters.status);
    const createdBy = String(filters.createdBy ?? "").trim();
    const updatedBy = String(filters.updatedBy ?? "").trim();

    if (!status) {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be all, active, or inactive.",
        },
        { status: 400 },
      );
    }

    let createdFrom;
    let createdTo;
    let updatedFrom;
    let updatedTo;

    try {
      createdFrom = parseDate(filters.createdFrom, "createdFrom");
      createdTo = endOfDateExclusive(filters.createdTo, "createdTo");

      updatedFrom = parseDate(filters.updatedFrom, "updatedFrom");
      updatedTo = endOfDateExclusive(filters.updatedTo, "updatedTo");
    } catch (error) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: 400 },
      );
    }

    if (createdFrom && createdTo && createdFrom >= createdTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The creation date range is invalid.",
        },
        { status: 400 },
      );
    }

    if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The update date range is invalid.",
        },
        { status: 400 },
      );
    }

    // 4. Build Prisma filters
    const where = {
      deletedAt: null,
    };

    if (fromTime) {
      where.fromTime = { contains: fromTime, mode: "insensitive" };
    }

    if (toTime) {
      where.toTime = { contains: toTime, mode: "insensitive" };
    }

    if (breakType && breakType !== "all") {
      where.breakType = breakType;
    }

    const parsedDuration = parseIntegerFilter(durationMinutes);
    if (parsedDuration === null) {
      where.durationMinutes = -1;
    } else if (parsedDuration !== undefined) {
      where.durationMinutes = parsedDuration;
    }

    if (isFlexible === "true" || isFlexible === "false") {
      where.isFlexible = isFlexible === "true";
    }

    if (query) {
      const lower = query.toLowerCase();
      const searchConditions = [
        { name: { contains: query, mode: "insensitive" } },
        ...buildTimeSearchConditions(query),
      ];

      if (lower === "paid" || lower === "unpaid") {
        searchConditions.push({ breakType: lower });
      } else {
        searchConditions.push({
          breakType: { contains: query, mode: "insensitive" },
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
        const numericRows = await prisma.$queryRaw`
          SELECT b."id"
          FROM "BreakTime" AS b
          WHERE b."deletedAt" IS NULL
            AND CAST(b."durationMinutes" AS TEXT) ILIKE ${`%${digits}%`}
        `;
        const numericIds = numericRows.map((row) => row.id);
        if (numericIds.length > 0) {
          searchConditions.push({ id: { in: numericIds } });
        }
      }

      const customFieldCol = await prisma.$queryRaw`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'BreakTime'
          AND column_name = 'customFields'
        LIMIT 1
      `;

      if (customFieldCol.length > 0) {
        const customRows = await prisma.$queryRaw`
          SELECT b."id"
          FROM "BreakTime" AS b
          WHERE b."deletedAt" IS NULL
            AND b."customFields" IS NOT NULL
            AND CAST(b."customFields" AS TEXT) ILIKE ${`%${query}%`}
        `;
        const customIds = customRows.map((row) => row.id);
        if (customIds.length > 0) {
          searchConditions.push({ id: { in: customIds } });
        }
      }

      where.OR = searchConditions;
    }

    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }

    if (createdBy && createdBy !== "all") {
      where.createby = createdBy;
    }

    if (updatedBy && updatedBy !== "all") {
      where.updateby = updatedBy;
    }

    // If IDs are provided, report only those selected rest/break times.
    if (normalizedIds.length > 0) {
      where.id = {
        in: normalizedIds,
      };
    }

    if (createdFrom || createdTo) {
      where.createdAt = {
        ...(createdFrom ? { gte: createdFrom } : {}),
        ...(createdTo ? { lt: createdTo } : {}),
      };
    }

    if (updatedFrom || updatedTo) {
      where.updatedAt = {
        ...(updatedFrom ? { gte: updatedFrom } : {}),
        ...(updatedTo ? { lt: updatedTo } : {}),
      };
    }

    // 5. Fetch rest/break times (default sort by name ASC)
    const rawBreakTimes = await prisma.breakTime.findMany({
      where,
      orderBy: {
        name: "asc",
      },
      select: {
        id: true,
        name: true,
        fromTime: true,
        toTime: true,
        durationMinutes: true,
        breakType: true,
        isFlexible: true,
        status: true,
        createby: true,
        updateby: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (rawBreakTimes.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No rest/break times match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    const customFieldCol = await prisma.$queryRaw`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'BreakTime'
        AND column_name = 'customFields'
      LIMIT 1
    `;

    let breakTimes = rawBreakTimes;
    if (customFieldCol.length > 0) {
      const ids = rawBreakTimes.map((item) => item.id);
      const cfRows = await prisma.$queryRaw`
        SELECT "id", "customFields"
        FROM "BreakTime"
        WHERE "id" = ANY(${ids})
      `;
      const cfMap = new Map(cfRows.map((row) => [row.id, row.customFields ?? {}]));
      breakTimes = rawBreakTimes.map((item) => ({
        ...item,
        customFields: cfMap.get(item.id) ?? {},
      }));
    }

    // Fetch creator and updater names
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
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      : [];

    const userMap = new Map(
      users.map((u) => [String(u.id), u.name || "-"]),
    );

    // 6. Generate Excel attachment if requested
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const customFieldKeys = new Set();
      breakTimes.forEach((item) => {
        const cf = parseCustomFields(item.customFields);
        Object.keys(cf).forEach((key) => customFieldKeys.add(key));
      });
      const customFieldColumns = Array.from(customFieldKeys);

      const rows = breakTimes.map((breakTime) => {
        const customFields = parseCustomFields(breakTime.customFields);

        const row = {
          ID: breakTime.id,
          "Rest/Break Time Name": breakTime.name ?? "",
          "From Time": formatTime(breakTime.fromTime),
          "To Time": formatTime(breakTime.toTime),
          "Break Type": breakTime.breakType
            ? breakTime.breakType.charAt(0).toUpperCase() +
              breakTime.breakType.slice(1)
            : "",
          "Duration (Minutes)": breakTime.durationMinutes ?? "",
          Flexible: breakTime.isFlexible ? "Yes" : "No",
        };

        customFieldColumns.forEach((key) => {
          row[formatCustomFieldLabel(key)] = formatCustomFieldValue(
            customFields[key],
          );
        });

        row.Status = breakTime.status ? "Active" : "Inactive";
        row["Created Date"] = formatDate(breakTime.createdAt);
        row["Created By"] = breakTime.createby
          ? userMap.get(String(breakTime.createby)) || "-"
          : "-";
        row["Updated Date"] = formatDate(breakTime.updatedAt);
        row["Updated By"] = breakTime.updateby
          ? userMap.get(String(breakTime.updateby)) || "-"
          : "-";

        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);

      worksheet["!cols"] = Object.keys(rows[0]).map((key) => ({
        wch: Math.max(16, Math.min(36, key.length + 5)),
      }));

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Rest-Break Times",
      );

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `hr-rest-break-times-${new Date()
        .toISOString()
        .slice(0, 10)}.xlsx`;

      attachments = [
        {
          filename: fileName,
          content: excelBuffer,
          contentType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      ];
    }

    // 7. Build email content
    const plainMessage = String(message ?? "").trim();

    const emailMessage =
      plainMessage ||
      "Please find the Rest/Break Time report for your review.";

    const emailText = [
      emailMessage,
      "",
      `Total rest/break times: ${breakTimes.length}`,
      attachExcel
        ? `Attachment: ${fileName}`
        : "No Excel attachment included.",
      "",
      "Regards,",
      "HR Management Team",
    ].join("\n");

    const safeMessage = escapeHtml(emailMessage).replace(
      /\r\n|\r|\n/g,
      "<br>",
    );

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Rest/Break Time Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total rest/break times:</strong>
          ${breakTimes.length}
        </p>

        <p>
          ${
            attachExcel
              ? "The Excel report is attached to this email."
              : "No Excel attachment was requested."
          }
        </p>

        <p>Regards,<br>HR Management Team</p>
      </div>
    `;

    // 8. Send email using existing helper
    const result = await sendEmail({
      to: recipientEmails.join(", "),
      subject: String(subject).trim(),
      text: emailText,
      html: emailHtml,
      attachments,
    });

    // 9. Return result
    return NextResponse.json({
      success: true,
      message: result.queued
        ? "Rest/Break Time report added to the email queue."
        : "Rest/Break Time report sent successfully.",
      status: result.status,
      queued: result.queued,
      sent: result.sent,
      queueId: result.queueId,
      recipients: recipientEmails,
      breakTimeCount: breakTimes.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      filters: {
        query,
        fromTime,
        toTime,
        breakType,
        durationMinutes,
        isFlexible,
        status,
        createdBy,
        updatedBy,
        createdFrom: filters.createdFrom || "",
        createdTo: filters.createdTo || "",
        updatedFrom: filters.updatedFrom || "",
        updatedTo: filters.updatedTo || "",
      },
    });
  } catch (error) {
    console.error("[BREAKTIME_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message ||
          "Failed to generate or send the Rest/Break Time report.",
      },
      { status: 500 },
    );
  }
}
