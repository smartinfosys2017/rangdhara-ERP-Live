import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import prisma from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { checkMenuAccess } from "@/lib/module-access";
import {
  buildEmployeeAttendanceEntryWhere,
  enrichAttendanceEntries,
  entryInclude,
  formatCustomFieldLabel,
  formatCustomFieldValue,
  formatDisplayTime,
  formatEntryDateOnly,
  isValidUUID,
  parseCustomFields,
} from "@/lib/hr/employee-attendance-entry";

export const runtime = "nodejs";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[char]);
}

function formatDateTimeValue(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-IN");
}

function normalizeRecipients(input) {
  const list = Array.isArray(input)
    ? input
    : String(input ?? "").split(",");

  return [
    ...new Set(list.map((email) => String(email).trim()).filter(Boolean)),
  ];
}

function normalizeSelectedIds(input) {
  if (!Array.isArray(input)) {
    throw new Error(
      "selectedIds must be an array of Employee Attendance Entry IDs.",
    );
  }

  const normalized = input.map((id) => String(id ?? "").trim());
  if (normalized.some((id) => !isValidUUID(id))) {
    throw new Error(
      "One or more Employee Attendance Entry IDs are invalid.",
    );
  }

  return [...new Set(normalized)];
}

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("employee-attendance-entry");
    if (accessError) return accessError;

    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please sign in again." },
        { status: 401 },
      );
    }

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
        { success: false, message: "Email subject is required." },
        { status: 400 },
      );
    }

    if (typeof attachExcel !== "boolean") {
      return NextResponse.json(
        { success: false, message: "attachExcel must be true or false." },
        { status: 400 },
      );
    }

    let normalizedIds;
    try {
      normalizedIds = normalizeSelectedIds(selectedIds);
    } catch (idError) {
      return NextResponse.json(
        { success: false, message: idError.message },
        { status: 400 },
      );
    }

    let where;
    let normalizedFilters;
    try {
      const result = await buildEmployeeAttendanceEntryWhere(filters);
      where = result.where;
      normalizedFilters = result.normalizedFilters;
    } catch (filterError) {
      return NextResponse.json(
        { success: false, message: filterError.message },
        { status: 400 },
      );
    }

    if (normalizedIds.length > 0) {
      where.id = { in: normalizedIds };
    }

    const rawItems = await prisma.employeeAttendanceEntry.findMany({
      where,
      include: entryInclude,
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
    });

    if (rawItems.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "No Employee Attendance Entries match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    const entries = await enrichAttendanceEntries(rawItems);

    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const customFieldKeys = new Set();

      entries.forEach((item) => {
        const customFields = parseCustomFields(item.customFields);
        Object.keys(customFields).forEach((key) => {
          customFieldKeys.add(key);
        });
      });

      const rows = entries.map((item) => {
        const customFields = parseCustomFields(item.customFields);

        const row = {
          ID: item.id,
          "Employee Code": item.employeeCode || "-",
          "Employee Name": item.employeeName || "-",
          Department: item.employeeDepartment || "-",
          Designation: item.employeeDesignation || "-",
          "Entry Type": item.entryTypeName || "-",
          Date: formatEntryDateOnly(item.entryDate),
          Time: formatDisplayTime(item.entryTime),
          Comment: item.comment ?? "",
          Status: item.status || "Approved",
        };

        customFieldKeys.forEach((key) => {
          row[formatCustomFieldLabel(key)] = formatCustomFieldValue(
            customFields[key],
          );
        });

        row["Created Date"] = formatDateTimeValue(item.createdAt);
        row["Created By"] = item.createdByName || "-";
        row["Updated Date"] = formatDateTimeValue(item.updatedAt);
        row["Updated By"] = item.updatedByName || "-";

        return row;
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Employee Attendance Entries",
      );

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `employee-attendance-entries-${new Date()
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

    const plainMessage = String(message ?? "").trim();
    const emailMessage =
      plainMessage ||
      "Please find the Employee Attendance Entry report for your review.";

    const emailText = [
      emailMessage,
      "",
      `Total Employee Attendance Entries: ${entries.length}`,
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
        <h2 style="margin-bottom:16px">Employee Attendance Entry Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total Entries:</strong>
          ${entries.length}
        </p>

        <p>
          ${
            attachExcel
              ? "The Excel Employee Attendance Entry report is attached to this email."
              : "No Excel attachment was requested."
          }
        </p>

        <p>Regards,<br>HR Management Team</p>
      </div>
    `;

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
        ? "Employee Attendance Entry email report added to the queue."
        : "Employee Attendance Entry email report sent successfully.",
      status: result.status,
      queued: result.queued,
      sent: result.sent,
      queueId: result.queueId,
      recipients: recipientEmails,
      entryCount: entries.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      filters: {
        ...normalizedFilters,
        selectedIds: normalizedIds,
      },
    });
  } catch (error) {
    console.error("[EMPLOYEE_ATTENDANCE_ENTRY_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message ||
          "Failed to generate or send the Employee Attendance Entry report.",
      },
      { status: 500 },
    );
  }
}
