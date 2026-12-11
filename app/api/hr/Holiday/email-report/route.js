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
      list.map((email) => String(email).trim()).filter(Boolean)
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
        !String(id).trim()
    )
  ) {
    throw new Error("One or more holiday IDs are invalid.");
  }

  return [...new Set(input.map((id) => String(id).trim()))];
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
          : String(item)
      )
      .join(", ");
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

// ---------------------------------------------------
// USER NAMES
// ---------------------------------------------------

const CREATED_BY_FIELD = "createby";
const UPDATED_BY_FIELD = "updateby";

function getUserDisplayName(user) {
  return user?.name || user?.email || "";
}

async function buildUserNameMap(records) {
  const ids = [
    ...new Set(
      records
        .flatMap((record) => [
          record?.[CREATED_BY_FIELD],
          record?.[UPDATED_BY_FIELD],
        ])
        .filter(Boolean)
        .map(String)
    ),
  ];

  if (ids.length === 0) return new Map();

  const userIds = [
    ...new Set(
      holidays
        .flatMap((holiday) => [holiday.createby, holiday.updateby])
        .filter(Boolean)
        .map(String)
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
        email: true,
      },
    })
    : [];

  const userMap = new Map(
    users.map((user) => [
      String(user.id),
      getUserDisplayName(user),
    ])
  );
}

// POST /api/hr/Holiday/email-report\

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
        { status: 401 }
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
        { status: 400 }
      );
    }

    const invalidEmails = recipientEmails.filter(
      (email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    );

    if (invalidEmails.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: "One or more recipient email addresses are invalid.",
          invalidEmails,
        },
        { status: 400 }
      );
    }

    if (!String(subject ?? "").trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Email subject is required.",
        },
        { status: 400 }
      );
    }

    if (typeof attachExcel !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "attachExcel must be true or false.",
        },
        { status: 400 }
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
        { status: 400 }
      );
    }

    // 3. Read filters
    const query = String(filters?.query ?? "").trim();

    const status = String(filters?.status ?? "all")
      .trim()
      .toLowerCase();

    if (!["all", "active", "inactive"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be all, active, or inactive.",
        },
        { status: 400 }
      );
    }

    const fromDateFrom = parseDate(
      filters?.fromDateFrom,
      "fromDateFrom"
    );

    const fromDateTo = endOfDateExclusive(
      filters?.fromDateTo,
      "fromDateTo"
    );

    const toDateFrom = parseDate(
      filters?.toDateFrom,
      "toDateFrom"
    );

    const toDateTo = endOfDateExclusive(
      filters?.toDateTo,
      "toDateTo"
    );

    const createdFrom = parseDate(
      filters?.createdFrom,
      "createdFrom"
    );

    const createdTo = endOfDateExclusive(
      filters?.createdTo,
      "createdTo"
    );

    const updatedFrom = parseDate(
      filters?.updatedFrom,
      "updatedFrom"
    );

    const updatedTo = endOfDateExclusive(
      filters?.updatedTo,
      "updatedTo"
    );

    if (fromDateFrom && fromDateTo && fromDateFrom >= fromDateTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The From Date range is invalid.",
        },
        { status: 400 }
      );
    }

    if (toDateFrom && toDateTo && toDateFrom >= toDateTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The To Date range is invalid.",
        },
        { status: 400 }
      );
    }

    if (createdFrom && createdTo && createdFrom >= createdTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The creation date range is invalid.",
        },
        { status: 400 }
      );
    }

    if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The update date range is invalid.",
        },
        { status: 400 }
      );
    }

    // 4. Build Prisma filters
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
        ...(matchingQueryIds.length > 0
          ? [
            {
              id: {
                in: matchingQueryIds,
              },
            },
          ]
          : []),
      ];
    }

    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }

    // When selected IDs are provided, include only those holidays.
    if (normalizedIds.length > 0) {
      where.id = {
        in: normalizedIds,
      };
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

    // 5. Fetch holidays
    const holidays = await prisma.holiday.findMany({
      where,
      orderBy: {
        createdAt: "desc",
      },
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

    if (holidays.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No holidays match the selected IDs and filters.",
        },
        { status: 404 }
      );
    }

    const userIds = [
      ...new Set(
        holidays
          .flatMap((holiday) => [holiday.createby, holiday.updateby])
          .filter(Boolean)
      ),
    ];

    const users = await prisma.user.findMany({
      where: {
        id: {
          in: userIds,
        },
      },
      select: {
        id: true,
        name: true,
      },
    });

    const userMap = new Map(
      users.map((user) => [
        user.id,
        user.name ||
        [user.firstName, user.lastName].filter(Boolean).join(" "),
      ])
    );

    // 6. Generate Excel attachment when requested
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const rows = holidays.map((holiday) => {
        const customFields =
          holiday.customFields &&
            typeof holiday.customFields === "object" &&
            !Array.isArray(holiday.customFields)
            ? holiday.customFields
            : {};

        return {
          ID: holiday.id,
          "Holiday Name": holiday.name ?? "",
          "From Date": formatDate(holiday.fromDate),
          "To Date": formatDate(holiday.toDate),
          Description: holiday.description ?? "",

          ...Object.fromEntries(
            Object.entries(customFields).map(([key, value]) => [
              key,
              formatCustomFieldValue(value),
            ])
          ),

          Status: holiday.status ? "Active" : "Inactive",
          "Created Date": formatDate(holiday.createdAt),
          "Created By": userMap.get(holiday.createby) || "",
          "Updated Date": formatDate(holiday.updatedAt),
          "Updated By": userMap.get(holiday.updateby) || "",
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);

      worksheet["!cols"] = Object.keys(rows[0]).map((key) => ({
        wch:
          key === "ID" ? 38 :
            key === "Description" ? 45 :
              key.includes("Date") ? 22 :
                key.includes("By") ? 25 :
                  key === "Holiday Name" ? 28 :
                    20,
      }));

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Holidays"
      );

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `hr-holidays-${new Date()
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

    const defaultMessage =
      "Please find the Holiday report for your review.";

    const emailMessage = plainMessage || defaultMessage;

    const emailText = [
      emailMessage,
      "",
      `Total holidays: ${holidays.length}`,
      attachExcel
        ? `Attachment: ${fileName}`
        : "No Excel attachment included.",
      "",
      "Regards,",
      "HR Management Team",
    ].join("\n");

    const safeMessage = escapeHtml(emailMessage).replace(
      /\r\n|\r|\n/g,
      "<br>"
    );

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Holiday Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total holidays:</strong>
          ${holidays.length}
        </p>

        <p>
          ${attachExcel
        ? "The Excel report is attached to this email."
        : "No Excel attachment was requested."
      }
        </p>

        <p>Regards,<br>HR Management Team</p>
      </div>
    `;

    // 8. Send email using your existing helper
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
      holidayCount: holidays.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      filters: {
        query,
        status,
        createdFrom: filters?.createdFrom || "",
        createdTo: filters?.createdTo || "",
        updatedFrom: filters?.updatedFrom || "",
        updatedTo: filters?.updatedTo || "",
      },
    });
  } catch (error) {
    console.error("[HOLIDAY_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message ||
          "Failed to generate or send the holiday report.",
      },
      { status: 500 }
    );
  }
}