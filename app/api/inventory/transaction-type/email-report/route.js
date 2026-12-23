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

  // Include the entire selected end date.
  date.setDate(date.getDate() + 1);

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

function formatCustomFieldValue(value) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "-";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

// ======================================================
// POST: EMAIL TRANSACTION TYPE REPORT
// ======================================================

export async function POST(request) {
  try {
    // 1. Check module access.
    const accessError = await checkMenuAccess("transaction-type-master");

    if (accessError) {
      return accessError;
    }

    // 2. Check authentication.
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

    // 3. Read request body.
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

    // 4. Validate recipient email addresses.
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
          message: "selectedIds must be an array of transaction type IDs.",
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

    // 5. Read search and filter values.
    const query = String(filters?.query ?? "").trim();

    const status = String(filters?.status ?? "all")
      .trim()
      .toLowerCase();

    const createdByIds = normalizeUserIds(filters?.createdBy);
    const updatedByIds = normalizeUserIds(filters?.updatedBy);

    const createdFrom = parseDate(filters?.createdFrom, "createdFrom");

    const createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");

    const updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");

    const updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");

    if (createdFrom && createdTo && createdFrom >= createdTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The added date range is invalid.",
        },
        { status: 400 },
      );
    }

    if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
      return NextResponse.json(
        {
          success: false,
          message: "The updated date range is invalid.",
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

    // 6. Build Prisma filters.
    const where = {
      deletedAt: null,
    };

    // Search by Transaction Type or Description.
    if (query) {
      where.OR = [
        {
          TransactionType: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          Description: {
            contains: query,
            mode: "insensitive",
          },
        },
      ];
    }

    // Filter by status.
    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }

    // Filter by Created By / Updated By (multi-select).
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

    // If IDs are provided, email only those matching records.
    // An empty selectedIds array means all records matching filters.
    if (selectedIds.length > 0) {
      where.id = {
        in: selectedIds,
      };
    }

    // Added date range.
    if (createdFrom || createdTo) {
      where.createdAt = {};

      if (createdFrom) {
        where.createdAt.gte = createdFrom;
      }

      if (createdTo) {
        where.createdAt.lt = createdTo;
      }
    }

    // Updated date range.
    if (updatedFrom || updatedTo) {
      where.updatedAt = {};

      if (updatedFrom) {
        where.updatedAt.gte = updatedFrom;
      }

      if (updatedTo) {
        where.updatedAt.lt = updatedTo;
      }
    }

    // 7. Fetch matching transaction types.
    const rawTransactionTypes = await prisma.transactionType.findMany({
      where,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        TransactionType: true,
        Description: true,
        EffectOnTransaction: true,
        status: true,
        isDefault: true,
        customFields: true,
        createby: true,
        updateby: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (rawTransactionTypes.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No transaction types match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    const userIds = [
      ...new Set(
        rawTransactionTypes
          .flatMap((item) => [item.createby, item.updateby])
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

    const transactionTypes = rawTransactionTypes.map((item) => ({
      ...item,
      createdByName: item.createby
        ? userMap.get(String(item.createby)) || "-"
        : "-",
      updatedByName: item.updateby
        ? userMap.get(String(item.updateby)) || "-"
        : "-",
    }));

    const columnDefs = {
      id: { label: "ID", width: 18, value: (item) => item.id ?? "" },
      TransactionType: {
        label: "Transaction Type",
        width: 30,
        value: (item) => item.TransactionType ?? "",
      },
      Description: {
        label: "Description",
        width: 40,
        value: (item) => item.Description ?? "",
      },
      EffectOnTransaction: {
        label: "Effect On Transaction",
        width: 24,
        value: (item) => item.EffectOnTransaction ?? "",
      },
      status: {
        label: "Status",
        width: 14,
        value: (item) => (item.status ? "Active" : "Inactive"),
      },
      isDefault: {
        label: "Default",
        width: 14,
        value: (item) => (item.isDefault ? "Yes" : "No"),
      },
      createdAt: {
        label: "Created Date",
        width: 24,
        value: (item) => formatDate(item.createdAt),
      },
      createdByName: {
        label: "Created By",
        width: 24,
        value: (item) => item.createdByName || "-",
      },
      updatedAt: {
        label: "Updated Date",
        width: 24,
        value: (item) => formatDate(item.updatedAt),
      },
      updatedByName: {
        label: "Updated By",
        width: 24,
        value: (item) => item.updatedByName || "-",
      },
    };

    const defaultColumnIds = [
      "id",
      "TransactionType",
      "Description",
      "EffectOnTransaction",
      "status",
      "isDefault",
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
            label: columnLabels?.[colId] || cfKey,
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

    // 8. Generate Excel attachment if requested.
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const rows = transactionTypes.map((item) => {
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

      XLSX.utils.book_append_sheet(workbook, worksheet, "Transaction Types");

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `transaction-types-${new Date()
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

    // 9. Prepare email content.
    const plainMessage = String(message ?? "").trim();

    const defaultMessage =
      "Please find the Transaction Types report for your review.";

    const emailMessage = plainMessage || defaultMessage;

    const emailText = [
      emailMessage,
      "",
      `Total transaction types: ${transactionTypes.length}`,
      attachExcel ? `Attachment: ${fileName}` : "No Excel attachment included.",
      "",
      "Regards,",
      "Inventory Management Team",
    ].join("\n");

    const safeMessage = escapeHtml(emailMessage).replace(/\r\n|\r|\n/g, "<br>");

    const emailHtml = `
            <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
                <h2 style="margin-bottom:16px">
                    Transaction Types Report
                </h2>

                <p>${safeMessage}</p>

                <p>
                    <strong>Total transaction types:</strong>
                    ${transactionTypes.length}
                </p>

                <p>
                    ${
                      attachExcel
                        ? "The Excel report is attached to this email."
                        : "No Excel attachment was requested."
                    }
                </p>

                <p>
                    Regards,<br>
                    Inventory Management Team
                </p>
            </div>
        `;

    // 10. Send email using the existing helper.
    const result = await sendEmail({
      to: recipientEmails.join(", "),
      subject: String(subject).trim(),
      text: emailText,
      html: emailHtml,
      attachments,
    });

    // 11. Return response.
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
      transactionTypeCount: transactionTypes.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      exportedColumns: exportColumns.map((col) => col.id),
      filters: {
        query,
        status,
        createdFrom: filters?.createdFrom || "",
        createdTo: filters?.createdTo || "",
        updatedFrom: filters?.updatedFrom || "",
        updatedTo: filters?.updatedTo || "",
        createdBy: createdByIds,
        updatedBy: updatedByIds,
      },
    });
  } catch (error) {
    console.error("[TRANSACTION_TYPE_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message ||
          "Failed to generate or send the Transaction Types report.",
      },
      { status: 500 },
    );
  }
}
