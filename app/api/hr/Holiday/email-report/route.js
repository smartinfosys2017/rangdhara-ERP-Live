import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

// ======================================================
// HELPERS
// ======================================================

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDate(value) {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString("en-IN");
}

function formatDateTime(value) {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("en-IN");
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
  const list = Array.isArray(input) ? input : String(input ?? "").split(",");

  return [
    ...new Set(list.map((email) => String(email).trim()).filter(Boolean)),
  ];
}

function normalizeUserIds(input) {
  const list = Array.isArray(input) ? input : String(input ?? "").split(",");

  return [
    ...new Set(
      list
        .map((value) => String(value ?? "").trim())
        .filter((value) => value && value.toLowerCase() !== "all"),
    ),
  ];
}

function normalizeSelectedIds(input) {
  if (!Array.isArray(input)) {
    throw new Error("selectedIds must be an array of holiday IDs.");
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
    throw new Error("One or more holiday IDs are invalid.");
  }

  return [...new Set(input.map((id) => String(id).trim()))];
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

  return typeof value === "object" && !Array.isArray(value) ? value : {};
}

function formatCustomFieldLabel(key) {
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatCustomFieldValue(value) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "-";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

// ======================================================
// POST /api/hr/Holiday/email-report
// Sends holiday report email with Excel respecting active
// filters, selected rows, and visible table columns.
// ======================================================

export async function POST(request) {
  try {
    // 1. Check module access
    const accessError = await checkMenuAccess("holiday");
    if (accessError) return accessError;

    // 2. Authenticate user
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

    // 3. Parse and validate request body
    const body = await request.json();

    const {
      recipients,
      to,
      subject,
      message = "",
      attachExcel = true,
      selectedIds = [],
      filters = {},
      visibleColumns,
      columnLabels = {},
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

    if (visibleColumns !== undefined && !Array.isArray(visibleColumns)) {
      return NextResponse.json(
        {
          success: false,
          message: "visibleColumns must be an array.",
        },
        { status: 400 },
      );
    }

    let normalizedIds;
    try {
      normalizedIds = normalizeSelectedIds(selectedIds);
    } catch (error) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 400 },
      );
    }

    // 4. Read and validate filters
    const query = String(filters?.query ?? "").trim();
    const status = String(filters?.status ?? "all").trim().toLowerCase();

    if (!["all", "active", "inactive"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be all, active, or inactive.",
        },
        { status: 400 },
      );
    }

    const createdByIds = normalizeUserIds(filters?.createdBy);
    const updatedByIds = normalizeUserIds(filters?.updatedBy);

    const fromDateFrom = parseDate(filters?.fromDateFrom, "fromDateFrom");
    const fromDateTo = endOfDateExclusive(filters?.fromDateTo, "fromDateTo");
    const toDateFrom = parseDate(filters?.toDateFrom, "toDateFrom");
    const toDateTo = endOfDateExclusive(filters?.toDateTo, "toDateTo");
    const createdFrom = parseDate(filters?.createdFrom, "createdFrom");
    const createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");
    const updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");
    const updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");

    if (fromDateFrom && fromDateTo && fromDateFrom >= fromDateTo) {
      return NextResponse.json(
        { success: false, message: "The From Date range is invalid." },
        { status: 400 },
      );
    }

    if (toDateFrom && toDateTo && toDateFrom >= toDateTo) {
      return NextResponse.json(
        { success: false, message: "The To Date range is invalid." },
        { status: 400 },
      );
    }

    if (createdFrom && createdTo && createdFrom >= createdTo) {
      return NextResponse.json(
        { success: false, message: "The creation date range is invalid." },
        { status: 400 },
      );
    }

    if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
      return NextResponse.json(
        { success: false, message: "The update date range is invalid." },
        { status: 400 },
      );
    }

    // 5. Build Prisma where clause
    const where = {
      deletedAt: null,
    };

    if (query) {
      const pattern = `%${query}%`;
      const matchingRows = await prisma.$queryRaw`
        SELECT h."id"
        FROM "Holiday" AS h
        WHERE h."deletedAt" IS NULL
          AND (
            TO_CHAR(h."fromDate", 'YYYY-MM-DD') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'DD/MM/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'FMDD/FMMM/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'MM/DD/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'FMMM/FMDD/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'DD-MM-YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'MM-DD-YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'DD Mon YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."fromDate", 'Mon DD, YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'YYYY-MM-DD') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'DD/MM/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'FMDD/FMMM/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'MM/DD/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'FMMM/FMDD/YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'DD-MM-YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'MM-DD-YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'DD Mon YYYY') ILIKE ${pattern}
            OR TO_CHAR(h."toDate", 'Mon DD, YYYY') ILIKE ${pattern}
            OR (
              h."customFields" IS NOT NULL
              AND CAST(h."customFields" AS TEXT) ILIKE ${pattern}
            )
          )
      `;
      const matchingQueryIds = matchingRows.map((row) => row.id);

      where.OR = [
        { name: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
        ...(matchingQueryIds.length > 0
          ? [{ id: { in: matchingQueryIds } }]
          : []),
      ];
    }

    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }

    if (createdByIds.length === 1) {
      where.createby = createdByIds[0];
    } else if (createdByIds.length > 1) {
      where.createby = { in: createdByIds };
    }

    if (updatedByIds.length === 1) {
      where.updateby = updatedByIds[0];
    } else if (updatedByIds.length > 1) {
      where.updateby = { in: updatedByIds };
    }

    if (normalizedIds.length > 0) {
      where.id = { in: normalizedIds };
    }

    if (fromDateFrom || fromDateTo) {
      where.fromDate = {
        ...(fromDateFrom ? { gte: fromDateFrom } : {}),
        ...(fromDateTo ? { lt: fromDateTo } : {}),
      };
    }

    if (toDateFrom || toDateTo) {
      where.toDate = {
        ...(toDateFrom ? { gte: toDateFrom } : {}),
        ...(toDateTo ? { lt: toDateTo } : {}),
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

    // 6. Fetch matching holidays
    const rawHolidays = await prisma.holiday.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        fromDate: true,
        toDate: true,
        description: true,
        customFields: true,
        status: true,
        createdAt: true,
        createby: true,
        updatedAt: true,
        updateby: true,
      },
    });

    if (rawHolidays.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No holidays match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    // Resolve Created By / Updated By user names
    const userIds = [
      ...new Set(
        rawHolidays
          .flatMap((holiday) => [holiday.createby, holiday.updateby])
          .filter(Boolean)
          .map(String),
      ),
    ];

    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, email: true },
        })
      : [];

    const userMap = new Map(
      users.map((u) => [String(u.id), u.name || u.email || "-"]),
    );

    const holidays = rawHolidays.map((holiday) => ({
      ...holiday,
      createdByName: holiday.createby
        ? userMap.get(String(holiday.createby)) || "-"
        : "-",
      updatedByName: holiday.updateby
        ? userMap.get(String(holiday.updateby)) || "-"
        : "-",
    }));

    // 7. Resolve visible columns for Excel export
    const columnDefs = {
      id: { label: "ID", width: 22, value: (item) => item.id ?? "" },
      name: { label: "Holiday Name", width: 28, value: (item) => item.name ?? "" },
      fromDate: {
        label: "From Date",
        width: 18,
        value: (item) => formatDate(item.fromDate),
      },
      toDate: {
        label: "To Date",
        width: 18,
        value: (item) => formatDate(item.toDate),
      },
      description: {
        label: "Description",
        width: 40,
        value: (item) => item.description ?? "",
      },
      status: {
        label: "Status",
        width: 14,
        value: (item) => (item.status ? "Active" : "Inactive"),
      },
      createdAt: {
        label: "Created Date",
        width: 24,
        value: (item) => formatDateTime(item.createdAt),
      },
      createdByName: {
        label: "Created By",
        width: 24,
        value: (item) => item.createdByName || "-",
      },
      updatedAt: {
        label: "Updated Date",
        width: 24,
        value: (item) => formatDateTime(item.updatedAt),
      },
      updatedByName: {
        label: "Updated By",
        width: 24,
        value: (item) => item.updatedByName || "-",
      },
    };

    const customFieldKeys = [
      ...new Set(
        holidays.flatMap((holiday) =>
          Object.keys(parseCustomFields(holiday.customFields)),
        ),
      ),
    ];

    const defaultColumnIds = [
      "id",
      "name",
      "fromDate",
      "toDate",
      "description",
      ...customFieldKeys.map((key) => `customFields.${key}`),
      "status",
      "createdAt",
      "createdByName",
      "updatedAt",
      "updatedByName",
    ];

    const requestedColumnIds = Array.isArray(visibleColumns)
      ? [...new Set(visibleColumns)]
      : defaultColumnIds;

    const exportColumns = requestedColumnIds
      .filter(
        (colId) =>
          typeof colId === "string" && colId !== "select" && colId !== "actions",
      )
      .map((colId) => {
        if (colId.startsWith("customFields.")) {
          const cfKey = colId.slice("customFields.".length);
          return {
            id: colId,
            label: columnLabels?.[colId] || formatCustomFieldLabel(cfKey),
            width: 24,
            value: (item) =>
              formatCustomFieldValue(parseCustomFields(item.customFields)[cfKey]),
          };
        }

        const def = columnDefs[colId];
        if (!def) return null;

        return {
          id: colId,
          label: columnLabels?.[colId] || def.label,
          width: def.width,
          value: def.value,
        };
      })
      .filter(Boolean);

    if (attachExcel && exportColumns.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Please select at least one column to export.",
        },
        { status: 400 },
      );
    }

    // 8. Generate Excel attachment respecting visible columns
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const rows = holidays.map((item) => {
        const row = {};
        exportColumns.forEach((col) => {
          row[col.label] = col.value(item);
        });
        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: exportColumns.map((col) => col.label),
      });

      worksheet["!cols"] = exportColumns.map((col) => ({
        wch: col.width || 20,
      }));

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Holidays");

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `hr-holidays-${new Date().toISOString().slice(0, 10)}.xlsx`;

      attachments = [
        {
          filename: fileName,
          content: excelBuffer,
          contentType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      ];
    }

    // 9. Build email content
    const plainMessage = String(message ?? "").trim();
    const emailMessage =
      plainMessage || "Please find the Holiday report for your review.";

    const emailText = [
      emailMessage,
      "",
      `Total holidays: ${holidays.length}`,
      attachExcel ? `Attachment: ${fileName}` : "No Excel attachment included.",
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
        <h2 style="margin-bottom:16px">Holiday Report</h2>
        <p>${safeMessage}</p>
        <p><strong>Total holidays:</strong> ${holidays.length}</p>
        <p>${
          attachExcel
            ? "The Excel report is attached to this email."
            : "No Excel attachment was requested."
        }</p>
        <p>Regards,<br>HR Management Team</p>
      </div>
    `;

    // 10. Send email
    const result = await sendEmail({
      to: recipientEmails.join(", "),
      subject: String(subject).trim(),
      text: emailText,
      html: emailHtml,
      attachments,
    });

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
      holidayCount: holidays.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      exportedColumns: exportColumns.map((col) => col.id),
      filters: {
        query,
        status,
        fromDateFrom: filters?.fromDateFrom || "",
        fromDateTo: filters?.fromDateTo || "",
        toDateFrom: filters?.toDateFrom || "",
        toDateTo: filters?.toDateTo || "",
        createdFrom: filters?.createdFrom || "",
        createdTo: filters?.createdTo || "",
        updatedFrom: filters?.updatedFrom || "",
        updatedTo: filters?.updatedTo || "",
        createdBy: createdByIds,
        updatedBy: updatedByIds,
      },
    });
  } catch (error) {
    console.error("[HOLIDAY_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message || "Failed to generate or send the holiday report.",
      },
      { status: 500 },
    );
  }
}
