import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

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

  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-IN");
}

function parseDate(value, fieldName) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  return date;
}

function endOfDateExclusive(value, fieldName) {
  const date = parseDate(value, fieldName);

  if (!date) return null;

  date.setDate(date.getDate() + 1);

  return date;
}

function normalizeRecipients(input) {
  const list = Array.isArray(input) ? input : String(input ?? "").split(",");

  return [...new Set(list.map((email) => String(email).trim()).filter(Boolean))];
}

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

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

    if (
      !Array.isArray(selectedIds) ||
      selectedIds.some(
        (id) =>
          id === null ||
          id === undefined ||
          !["string", "number"].includes(typeof id),
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "selectedIds must be an array of Job Position/Designation IDs.",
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

    // 3. Read filters
    const query = String(filters?.query ?? "").trim();
    const status = String(filters?.status ?? "all")
      .trim()
      .toLowerCase();
    const departmentIdRaw = String(filters?.departmentId ?? "").trim();
    const createdBy = String(filters?.createdBy ?? "").trim();
    const updatedBy = String(filters?.updatedBy ?? "").trim();

    let createdFrom;
    let createdTo;
    let updatedFrom;
    let updatedTo;

    try {
      createdFrom = parseDate(filters?.createdFrom, "createdFrom");
      createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");
      updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");
      updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");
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

    if (!["all", "active", "inactive"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be all, active, or inactive.",
        },
        { status: 400 },
      );
    }

    // 4. Build Prisma filters.
    const where = {
      deletedAt: null,
    };

    if (query) {
      const customFieldMatches = await prisma.$queryRaw`
        SELECT DISTINCT
          p."id"::text AS "id"
        FROM public."position" AS p
        CROSS JOIN LATERAL jsonb_path_query(
          p."customFields"::jsonb,
          '$.**'
        ) AS json_value(value)
        WHERE
          p."deletedAt" IS NULL
          AND p."customFields" IS NOT NULL
          AND jsonb_typeof(json_value.value) IN ('string', 'number', 'boolean')
          AND (json_value.value #>> '{}') ILIKE ${`%${query}%`}
      `;

      const customFieldIds = customFieldMatches.map((item) => item.id);

      where.OR = [
        {
          positionName: {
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
        {
          department: {
            name: {
              contains: query,
              mode: "insensitive",
            },
          },
        },
        ...(customFieldIds.length ? [{ id: { in: customFieldIds } }] : []),
      ];
    }

    if (departmentIdRaw) {
      const parsedDeptId = Number(departmentIdRaw);
      if (Number.isInteger(parsedDeptId) && parsedDeptId > 0) {
        where.departmentId = parsedDeptId;
      }
    }

    if (createdBy) {
      where.createby = createdBy;
    }

    if (updatedBy) {
      where.updateby = updatedBy;
    }

    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }

    if (selectedIds.length > 0) {
      where.id = {
        in: selectedIds.map(String),
      };
    }

    if (createdFrom || createdTo) {
      where.createdAt = {};
      if (createdFrom) where.createdAt.gte = createdFrom;
      if (createdTo) where.createdAt.lt = createdTo;
    }

    if (updatedFrom || updatedTo) {
      where.updatedAt = {};
      if (updatedFrom) where.updatedAt.gte = updatedFrom;
      if (updatedTo) where.updatedAt.lt = updatedTo;
    }

    // 5. Fetch Job Position/Designation records.
    const positions = await prisma.Position.findMany({
      where,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        positionName: true,
        departmentId: true,
        department: {
          select: {
            id: true,
            name: true,
          },
        },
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

    if (positions.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "No Job Position/Designation records match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    const userIds = [
      ...new Set(
        positions
          .flatMap((item) => [item.createby, item.updateby])
          .filter(Boolean),
      ),
    ];

    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      : [];

    const userMap = new Map(users.map((u) => [u.id, u.name]));

    // 6. Generate Excel attachment when requested.
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const customFieldKeys = [];
      const seenKeys = new Set();

      positions.forEach((item) => {
        if (
          item.customFields &&
          typeof item.customFields === "object" &&
          !Array.isArray(item.customFields)
        ) {
          Object.keys(item.customFields).forEach((key) => {
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              customFieldKeys.push(key);
            }
          });
        }
      });

      const rows = positions.map((item) => {
        const cf =
          item.customFields &&
          typeof item.customFields === "object" &&
          !Array.isArray(item.customFields)
            ? item.customFields
            : {};

        const row = {
          ID: item.id,
          "Job Position/Designation": item.positionName ?? "",
          Department: item.department?.name ?? "-",
          Description: item.description ?? "",
          Status: item.status ? "Active" : "Inactive",
          Default: item.isDefault ? "Yes" : "No",
        };

        customFieldKeys.forEach((key) => {
          row[formatCustomFieldLabel(key)] = formatCustomFieldValue(cf[key]);
        });

        row["Created Date"] = formatDate(item.createdAt);
        row["Created By"] = userMap.get(item.createby) || "-";
        row["Updated Date"] = formatDate(item.updatedAt);
        row["Updated By"] = userMap.get(item.updateby) || "-";

        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);

      worksheet["!cols"] = [
        { wch: 38 },
        { wch: 30 },
        { wch: 24 },
        { wch: 45 },
        { wch: 14 },
        { wch: 12 },
        ...customFieldKeys.map(() => ({ wch: 22 })),
        { wch: 24 },
        { wch: 22 },
        { wch: 24 },
        { wch: 22 },
      ];

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Job Position Designation",
      );

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `hr-job-position-designation-${new Date()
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

    // 7. Build email content.
    const plainMessage = String(message || "").trim();

    const emailText = [
      plainMessage ||
        "Please find the Job Position/Designation report for your review.",
      "",
      `Total Job Position/Designation: ${positions.length}`,
      attachExcel
        ? `Attachment: ${fileName}`
        : "No Excel attachment included.",
      "",
      "Regards,",
      "HR Management Team",
    ].join("\n");

    const safeMessage = escapeHtml(
      plainMessage ||
        "Please find the Job Position/Designation report for your review.",
    ).replace(/\r\n|\r|\n/g, "<br>");

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Job Position/Designation Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total Job Position/Designation:</strong>
          ${positions.length}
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

    // 8. Send email.
    const result = await sendEmail({
      to: recipientEmails.join(", "),
      subject: String(subject).trim(),
      text: emailText,
      html: emailHtml,
      attachments,
    });

    // 9. Return result.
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
      positionCount: positions.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      filters: {
        query,
        status,
        departmentId: departmentIdRaw,
        createdBy,
        updatedBy,
        createdFrom: filters?.createdFrom || "",
        createdTo: filters?.createdTo || "",
        updatedFrom: filters?.updatedFrom || "",
        updatedTo: filters?.updatedTo || "",
      },
    });
  } catch (error) {
    console.error("[POSITION_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message ||
          "Failed to generate or send the Job Position/Designation report.",
      },
      { status: 500 },
    );
  }
}
