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
  if (!value) return "-";

  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value));

  if (!match) return String(value);

  const hours = Number(match[1]);
  const minutes = match[2];
  const suffix = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;

  return `${displayHour}:${minutes} ${suffix}`;
}

function parseDate(value, fieldName) {
  if (!value) return null;

  if (typeof value !== "string") {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  const input = value.trim();

  if (!input) return null;

  const date = /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? new Date(`${input}T00:00:00.000Z`)
    : new Date(input);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  if (
    /^\d{4}-\d{2}-\d{2}$/.test(input) &&
    date.toISOString().slice(0, 10) !== input
  ) {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  return date;
}

function endOfDateExclusive(value, fieldName) {
  const date = parseDate(value, fieldName);

  if (!date) return null;

  date.setUTCDate(date.getUTCDate() + 1);

  return date;
}

function normalizeRecipients(input) {
  const list = Array.isArray(input)
    ? input
    : String(input ?? "").split(",");

  return [
    ...new Set(
      list.map((email) => String(email).trim()).filter(Boolean),
    ),
  ];
}

function normalizeSelectedIds(input) {
  if (!Array.isArray(input)) {
    throw new Error("selectedIds must be an array of shift IDs.");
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
    throw new Error("One or more shift IDs are invalid.");
  }

  return [...new Set(input.map((id) => String(id).trim()))];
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

// POST /api/hr/Shift/email-report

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

    // Support both recipients and to.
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

    const invalidEmails = recipientEmails.filter(
      (email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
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
    const query = String(filters?.query ?? "").trim();
    const name = String(filters?.name ?? "").trim();
    const inTime = String(filters?.inTime ?? "").trim();
    const outTime = String(filters?.outTime ?? "").trim();
    const crossesMidnight = String(filters?.crossesMidnight ?? "").trim();
    const graceTime = String(filters?.graceTime ?? "").trim();
    const earlyInMinutes = String(filters?.earlyInMinutes ?? "").trim();
    const lateOutMinutes = String(filters?.lateOutMinutes ?? "").trim();
    const halfDayMinutes = String(filters?.halfDayMinutes ?? "").trim();
    const fullDayMinutes = String(filters?.fullDayMinutes ?? "").trim();
    const isDefault = String(filters?.isDefault ?? "").trim();

    const status = String(filters?.status ?? "all")
      .trim()
      .toLowerCase();

    if (!["all", "active", "inactive"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be all, active, or inactive.",
        },
        { status: 400 },
      );
    }

    const createdBy = String(filters?.createdBy ?? "").trim();
    const updatedBy = String(filters?.updatedBy ?? "").trim();

    const createdFrom = parseDate(filters?.createdFrom, "createdFrom");
    const createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");
    const updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");
    const updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");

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

    if (name) {
      where.name = { contains: name, mode: "insensitive" };
    }

    if (inTime) {
      where.inTime = { contains: inTime, mode: "insensitive" };
    }

    if (outTime) {
      where.outTime = { contains: outTime, mode: "insensitive" };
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

    if (query) {
      const lower = query.toLowerCase();
      const searchConditions = [
        { name: { contains: query, mode: "insensitive" } },
        ...buildTimeSearchConditions(query),
        { description: { contains: query, mode: "insensitive" } },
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
          searchConditions.push({ id: { in: numericIds } });
        }
      }

      const customFieldsRows = await prisma.$queryRaw`
        SELECT s."id"
        FROM "Shift" AS s
        WHERE s."deletedAt" IS NULL
          AND s."customFields" IS NOT NULL
          AND CAST(s."customFields" AS TEXT) ILIKE ${`%${query}%`}
      `;

      const customFieldIds = customFieldsRows.map((row) => row.id);
      if (customFieldIds.length > 0) {
        searchConditions.push({ id: { in: customFieldIds } });
      }

      where.OR = searchConditions;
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

    // Include only selected shifts when IDs are provided.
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

    // 5. Fetch shifts (default sort by name ASC)
    const shifts = await prisma.shift.findMany({
      where,
      orderBy: {
        name: "asc",
      },
      select: {
        id: true,
        name: true,
        inTime: true,
        outTime: true,
        crossesMidnight: true,
        graceTime: true,
        earlyInMinutes: true,
        lateOutMinutes: true,
        halfDayMinutes: true,
        fullDayMinutes: true,
        description: true,
        status: true,
        isDefault: true,
        customFields: true,
        createby: true,
        updateby: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (shifts.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No shifts match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    // Fetch Created By and Updated By user names
    const userIds = [
      ...new Set(
        shifts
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

    // 6. Generate Excel attachment when requested
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const customFieldKeys = [
        ...new Set(
          shifts.flatMap((shift) => {
            const fields =
              shift.customFields &&
              typeof shift.customFields === "object" &&
              !Array.isArray(shift.customFields)
                ? shift.customFields
                : {};

            return Object.keys(fields);
          }),
        ),
      ];

      const rows = shifts.map((shift) => {
        const customFields =
          shift.customFields &&
          typeof shift.customFields === "object" &&
          !Array.isArray(shift.customFields)
            ? shift.customFields
            : {};

        return {
          ID: shift.id,
          "Shift Name": shift.name ?? "",
          "In Time": formatTime(shift.inTime),
          "Out Time": formatTime(shift.outTime),
          "Shift Crosses Midnight?": shift.crossesMidnight ? "Yes" : "No",
          "Grace Time (min)": shift.graceTime ?? 0,
          "Early In (min)": shift.earlyInMinutes ?? 0,
          "Late Out (min)": shift.lateOutMinutes ?? 0,
          "Half Day (min)": shift.halfDayMinutes ?? 240,
          "Full Day (min)": shift.fullDayMinutes ?? 480,
          Description: shift.description ?? "",
          Status: shift.status ? "Active" : "Inactive",
          Default: shift.isDefault ? "Yes" : "No",

          // Custom fields immediately after Default
          ...Object.fromEntries(
            customFieldKeys.map((key) => [
              formatCustomFieldLabel(key),
              formatCustomFieldValue(customFields[key]),
            ]),
          ),

          "Created Date": formatDate(shift.createdAt),
          "Created By": userMap.get(shift.createby) || "-",
          "Updated Date": formatDate(shift.updatedAt),
          "Updated By": userMap.get(shift.updateby) || "-",
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);

      worksheet["!cols"] = Object.keys(rows[0]).map((key) => ({
        wch: Math.max(18, Math.min(35, key.length + 5)),
      }));

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(workbook, worksheet, "Shifts");

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `hr-shifts-${new Date().toISOString().slice(0, 10)}.xlsx`;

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

    const defaultMessage = "Please find the Shift report for your review.";

    const emailMessage = plainMessage || defaultMessage;

    const emailText = [
      emailMessage,
      "",
      `Total shifts: ${shifts.length}`,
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
        <h2 style="margin-bottom:16px">Shift Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total shifts:</strong>
          ${shifts.length}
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

    // 8. Send email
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
        ? "Email report added to the queue."
        : "Email report sent successfully.",
      status: result.status,
      queued: result.queued,
      sent: result.sent,
      queueId: result.queueId,
      recipients: recipientEmails,
      shiftCount: shifts.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      filters: {
        query,
        name,
        inTime,
        outTime,
        crossesMidnight,
        graceTime,
        earlyInMinutes,
        lateOutMinutes,
        halfDayMinutes,
        fullDayMinutes,
        isDefault,
        status,
        createdFrom: filters?.createdFrom || "",
        createdTo: filters?.createdTo || "",
        updatedFrom: filters?.updatedFrom || "",
        updatedTo: filters?.updatedTo || "",
      },
    });
  } catch (error) {
    console.error("[SHIFT_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message || "Failed to generate or send the shift report.",
      },
      { status: 500 },
    );
  }
}
