import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

const ROOT_PARENT_LABEL = "Root (No Parent)";

const DEFAULT_COLUMN_LABELS = {
  id: "ID",
  categoryName: "Group Name",
  parentName: "Parent Category",
  description: "Description",
  status: "Status",
  createdAt: "Created Date",
  createdByName: "Created By",
  updatedAt: "Updated Date",
  updatedByName: "Updated By",
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const formatDate = (value) => {
  if (!value) return "";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-IN");
};

const parseDate = (value, fieldName) => {
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date provided for ${fieldName}.`);
  }

  return date;
};

const endOfDateExclusive = (value, fieldName) => {
  const date = parseDate(value, fieldName);
  if (!date) return null;

  date.setDate(date.getDate() + 1);
  return date;
};

const normalizeRecipients = (input) => {
  const list = Array.isArray(input) ? input : String(input ?? "").split(",");
  return [...new Set(list.map((email) => String(email).trim()).filter(Boolean))];
};

const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter((item) => item && item !== "all");
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item && item !== "all");
  }
  return [];
};

const getColumnValue = (item, columnId) => {
  switch (columnId) {
    case "id":
      return item.id ?? "";
    case "categoryName":
      return item.categoryName ?? "";
    case "parentName":
      return item.parentName ?? ROOT_PARENT_LABEL;
    case "description":
      return item.description ?? "";
    case "status":
      return item.status ? "Active" : "Inactive";
    case "createdAt":
      return formatDate(item.createdAt);
    case "createdByName":
      return item.createdByName ?? "-";
    case "updatedAt":
      return formatDate(item.updatedAt);
    case "updatedByName":
      return item.updatedByName ?? "-";
    default:
      return item?.[columnId] ?? "";
  }
};

export async function POST(request) {
  try {
    // 1. Authentication
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please sign in again." },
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
      visibleColumns = [],
      columnLabels = {},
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
        { success: false, message: "Email subject is required." },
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
            "selectedIds must be an array of Questionnaire Group IDs.",
        },
        { status: 400 },
      );
    }

    if (typeof attachExcel !== "boolean") {
      return NextResponse.json(
        { success: false, message: "attachExcel must be true or false." },
        { status: 400 },
      );
    }

    // 3. Parse filters
    const query = String(filters?.query ?? "").trim();
    const status = String(filters?.status ?? "all").trim().toLowerCase();
    const createdBy = normalizeMultiValues(filters?.createdBy);
    const updatedBy = normalizeMultiValues(filters?.updatedBy);

    const createdFrom = parseDate(filters?.createdFrom, "createdFrom");
    const createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");
    const updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");
    const updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");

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

    if (!["all", "active", "inactive"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be all, active, or inactive.",
        },
        { status: 400 },
      );
    }

    // 4. Build Prisma WHERE clause
    const where = { deletedAt: null };

    if (query) {
      where.OR = [
        { categoryName: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
      ];
    }

    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }

    if (selectedIds.length > 0) {
      where.id = { in: selectedIds.map(String) };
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

    if (createdBy.length > 0) {
      where.createby = { in: createdBy };
    }

    if (updatedBy.length > 0) {
      where.updateby = { in: updatedBy };
    }

    // 5. Fetch & enrich Questionnaire Groups
    const rawGroups = await prisma.QuestionnaireCategory.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        categoryName: true,
        parentId: true,
        description: true,
        status: true,
        createby: true,
        updateby: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (rawGroups.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "No Questionnaire Groups match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    const parentIds = [
      ...new Set(
        rawGroups.map((item) => item.parentId).filter(Boolean).map(String),
      ),
    ];
    const userIds = [
      ...new Set(
        rawGroups
          .flatMap((item) => [item.createby, item.updateby])
          .filter(Boolean)
          .map(String),
      ),
    ];

    const [parentGroups, users] = await Promise.all([
      parentIds.length
        ? prisma.QuestionnaireCategory.findMany({
            where: { id: { in: parentIds } },
            select: { id: true, categoryName: true },
          })
        : Promise.resolve([]),
      userIds.length
        ? prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const parentMap = new Map(
      parentGroups.map((parent) => [
        String(parent.id),
        parent.categoryName || "-",
      ]),
    );
    const userMap = new Map(
      users.map((u) => [String(u.id), u.name || "-"]),
    );

    const groups = rawGroups.map((item) => ({
      ...item,
      parentName: item.parentId
        ? parentMap.get(String(item.parentId)) || "-"
        : ROOT_PARENT_LABEL,
      createdByName: userMap.get(String(item.createby)) || "-",
      updatedByName: userMap.get(String(item.updateby)) || "-",
    }));

    // 6. Generate Excel attachment respecting visible columns
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const reportColumnIds =
        Array.isArray(visibleColumns) && visibleColumns.length > 0
          ? visibleColumns.filter((id) =>
              Object.prototype.hasOwnProperty.call(DEFAULT_COLUMN_LABELS, id),
            )
          : Object.keys(DEFAULT_COLUMN_LABELS);

      const finalColumnIds =
        reportColumnIds.length > 0
          ? reportColumnIds
          : Object.keys(DEFAULT_COLUMN_LABELS);

      const headers = finalColumnIds.map(
        (id) => columnLabels?.[id] || DEFAULT_COLUMN_LABELS[id] || id,
      );
      const dataRows = groups.map((item) =>
        finalColumnIds.map((id) => getColumnValue(item, id)),
      );

      const worksheet = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
      worksheet["!cols"] = finalColumnIds.map((id, idx) => ({
        wch: Math.min(
          45,
          Math.max(
            14,
            String(headers[idx]).length + 4,
            ...dataRows.map((row) => String(row[idx] ?? "").length + 2),
          ),
        ),
      }));

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Questionnaire Groups");

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `hr-questionnaire-groups-${new Date()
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
    const plainMessage = String(message || "").trim();
    const fallbackMessage =
      "Please find the Questionnaire Group report for your review.";

    const emailText = [
      plainMessage || fallbackMessage,
      "",
      `Total Questionnaire Groups: ${groups.length}`,
      attachExcel ? `Attachment: ${fileName}` : "No Excel attachment included.",
      "",
      "Regards,",
      "HR Management Team",
    ].join("\n");

    const safeMessage = escapeHtml(plainMessage || fallbackMessage).replace(
      /\r\n|\r|\n/g,
      "<br>",
    );

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Questionnaire Group Report</h2>
        <p>${safeMessage}</p>
        <p><strong>Total Questionnaire Groups:</strong> ${groups.length}</p>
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
      questionnaireGroupCount: groups.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      filters: {
        query,
        status,
        createdFrom: filters?.createdFrom || "",
        createdTo: filters?.createdTo || "",
        updatedFrom: filters?.updatedFrom || "",
        updatedTo: filters?.updatedTo || "",
        createdBy,
        updatedBy,
      },
    });
  } catch (error) {
    console.error("[QUESTIONNAIRE_GROUP_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message ||
          "Failed to generate or send the Questionnaire Group report.",
      },
      { status: 500 },
    );
  }
}
