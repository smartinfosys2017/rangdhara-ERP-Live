import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { checkMenuAccess } from "@/lib/module-access";

export const runtime = "nodejs";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-IN");
}

function normalizeRecipients(input) {
  const list = Array.isArray(input)
    ? input
    : String(input ?? "").split(/[,;\n]+/);

  return [
    ...new Set(list.map((email) => String(email).trim()).filter(Boolean)),
  ];
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function buildRowsCsv(rows) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) =>
      headers.map((header) => escapeCsvCell(row[header])).join(","),
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("customers");
    if (accessError) {
      return accessError;
    }

    const authenticatedUser = await getAuthenticatedUser();
    if (!authenticatedUser) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please sign in again." },
        { status: 401 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const {
      recipients,
      to,
      subject,
      message = "",
      attachExcel = true,
      attachCsv = false,
      selectedIds = [],
      filters = {},
      entityType = "customer",
    } = body;

    const isVendor = String(entityType).toLowerCase() === "vendor";
    const singular = isVendor ? "Vendor" : "Customer";
    const plural = isVendor ? "Vendors" : "Customers";
    const filePrefix = isVendor ? "vendors-report" : "customers-report";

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

    const invalidEmails = recipientEmails.filter((e) => !isValidEmail(e));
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

    const finalSubject = String(subject ?? "").trim();
    if (!finalSubject) {
      return NextResponse.json(
        { success: false, message: "Email subject is required." },
        { status: 400 },
      );
    }

    if (
      !Array.isArray(selectedIds) ||
      selectedIds.some((id) => typeof id !== "string" || !id.trim())
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `selectedIds must be an array of valid ${singular.toLowerCase()} IDs.`,
        },
        { status: 400 },
      );
    }

    const query = String(filters?.query ?? filters?.search ?? "").trim();
    const status = String(filters?.status ?? "all").trim().toLowerCase();
    const createdFrom = String(filters?.createdFrom ?? "").trim();
    const createdTo = String(filters?.createdTo ?? "").trim();
    const updatedFrom = String(filters?.updatedFrom ?? "").trim();
    const updatedTo = String(filters?.updatedTo ?? "").trim();
    const createdBy = String(filters?.createdBy ?? "").trim();
    const updatedBy = String(filters?.updatedBy ?? "").trim();

    if (!["all", "active", "inactive"].includes(status)) {
      return NextResponse.json(
        { success: false, message: "Status must be all, active, or inactive." },
        { status: 400 },
      );
    }

    const conditions = [];

    if (selectedIds.length > 0) {
      conditions.push({ id: { in: selectedIds } });
    }

    if (status === "active") {
      conditions.push({ active: true });
    } else if (status === "inactive") {
      conditions.push({ active: false });
    }

    if (query) {
      const searchConditions = [
        { company: { contains: query, mode: "insensitive" } },
        { vatNumber: { contains: query, mode: "insensitive" } },
        { email: { contains: query, mode: "insensitive" } },
        { phone: { contains: query, mode: "insensitive" } },
        { website: { contains: query, mode: "insensitive" } },
        { city: { contains: query, mode: "insensitive" } },
        { state: { contains: query, mode: "insensitive" } },
        { zip: { contains: query, mode: "insensitive" } },
      ];

      const matchingCountries = await prisma.country.findMany({
        where: { name: { contains: query, mode: "insensitive" } },
        select: { id: true },
      });

      if (matchingCountries.length > 0) {
        searchConditions.push({
          country: { in: matchingCountries.map((c) => c.id) },
        });
      }

      conditions.push({ OR: searchConditions });
    }

    if (createdFrom || createdTo) {
      const createdAt = {};
      if (createdFrom) {
        const d = new Date(createdFrom);
        if (!Number.isNaN(d.getTime())) createdAt.gte = d;
      }
      if (createdTo) {
        const d = new Date(createdTo);
        if (!Number.isNaN(d.getTime())) {
          d.setDate(d.getDate() + 1);
          createdAt.lt = d;
        }
      }
      if (Object.keys(createdAt).length > 0) {
        conditions.push({ createdAt });
      }
    }

    if (updatedFrom || updatedTo) {
      const updatedAt = {};
      if (updatedFrom) {
        const d = new Date(updatedFrom);
        if (!Number.isNaN(d.getTime())) updatedAt.gte = d;
      }
      if (updatedTo) {
        const d = new Date(updatedTo);
        if (!Number.isNaN(d.getTime())) {
          d.setDate(d.getDate() + 1);
          updatedAt.lt = d;
        }
      }
      if (Object.keys(updatedAt).length > 0) {
        conditions.push({ updatedAt });
      }
    }

    if (createdBy && createdBy !== "all") {
      conditions.push({ createby: createdBy });
    }

    if (updatedBy && updatedBy !== "all") {
      conditions.push({ updateby: updatedBy });
    }

    if (isVendor) {
      conditions.push({
        customFields: {
          path: ["_customerProfile", "entityType"],
          equals: "vendor",
        },
      });
    } else {
      conditions.push({
        NOT: {
          customFields: {
            path: ["_customerProfile", "entityType"],
            equals: "vendor",
          },
        },
      });
    }

    const where = conditions.length > 0 ? { AND: conditions } : {};

    const records = await prisma.customer.findMany({
      where,
      orderBy: { company: "asc" },
    });

    if (records.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: `No ${singular.toLowerCase()} records match the selected filters.`,
        },
        { status: 404 },
      );
    }

    const countryIds = [
      ...new Set(records.map((r) => r.country).filter(Boolean)),
    ];
    const countries = countryIds.length
      ? await prisma.country.findMany({
          where: { id: { in: countryIds } },
          select: { id: true, name: true },
        })
      : [];
    const countryMap = new Map(countries.map((c) => [String(c.id), c.name]));

    const auditUserIds = [
      ...new Set(
        records.flatMap((r) => [r.createby, r.updateby]).filter(Boolean),
      ),
    ];
    const auditUsers = auditUserIds.length
      ? await prisma.user.findMany({
          where: { id: { in: auditUserIds } },
          select: { id: true, name: true, firstName: true, lastName: true },
        })
      : [];
    const auditUserMap = new Map(
      auditUsers.map((u) => [
        String(u.id),
        u.name || [u.firstName, u.lastName].filter(Boolean).join(" ") || "",
      ]),
    );

    const reportRows = records.map((item) => ({
      ID: item.id,
      [singular]: item.company || "",
      Email: item.email || "",
      Phone: item.phone || "",
      "VAT / Tax Number": item.vatNumber || "",
      Website: item.website || "",
      City: item.city || "",
      State: item.state || "",
      Country: item.country
        ? countryMap.get(String(item.country)) || item.country
        : "",
      Status: item.active ? "Active" : "Inactive",
      "Created Date": formatDate(item.createdAt),
      "Created By": item.createby
        ? auditUserMap.get(String(item.createby)) || ""
        : "",
      "Updated Date": formatDate(item.updatedAt),
      "Updated By": item.updateby
        ? auditUserMap.get(String(item.updateby)) || ""
        : "",
    }));

    const dateStamp = new Date().toISOString().slice(0, 10);
    const attachments = [];
    const attachedNames = [];

    if (attachExcel) {
      const worksheet = XLSX.utils.json_to_sheet(reportRows);
      worksheet["!cols"] = [
        { wch: 38 },
        { wch: 28 },
        { wch: 30 },
        { wch: 18 },
        { wch: 20 },
        { wch: 25 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 12 },
        { wch: 22 },
        { wch: 22 },
        { wch: 22 },
        { wch: 22 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, plural);
      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });
      const xlsxName = `${filePrefix}-${dateStamp}.xlsx`;
      attachments.push({
        filename: xlsxName,
        content: excelBuffer,
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      attachedNames.push(xlsxName);
    }

    if (attachCsv) {
      const csvContent = buildRowsCsv(reportRows);
      const csvName = `${filePrefix}-${dateStamp}.csv`;
      attachments.push({
        filename: csvName,
        content: Buffer.from(csvContent, "utf8"),
        contentType: "text/csv; charset=utf-8",
      });
      attachedNames.push(csvName);
    }

    const plainMessage = String(message || "").trim();
    const defaultMessage = `Please find the ${plural} report for your review.`;

    const emailText = [
      plainMessage || defaultMessage,
      "",
      `Total ${plural.toLowerCase()}: ${records.length}`,
      attachedNames.length > 0
        ? `Attachments: ${attachedNames.join(", ")}`
        : "No file attachment included.",
      "",
      "Regards,",
      "Administration Team",
    ].join("\n");

    const safeMessage = escapeHtml(plainMessage || defaultMessage).replace(
      /\r\n|\r|\n/g,
      "<br>",
    );

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">${escapeHtml(plural)} Report</h2>
        <p>${safeMessage}</p>
        <p><strong>Total ${escapeHtml(plural.toLowerCase())}:</strong> ${records.length}</p>
        <p>${
          attachedNames.length > 0
            ? `Attached file(s): ${escapeHtml(attachedNames.join(", "))}`
            : "No file attachment was requested."
        }</p>
        <p>Regards,<br>Administration Team</p>
      </div>
    `;

    const result = await sendEmail({
      to: recipientEmails.join(", "),
      subject: finalSubject,
      text: emailText,
      html: emailHtml,
      attachments,
    });

    return NextResponse.json({
      success: true,
      message: result.queued
        ? `${plural} report email added to the queue.`
        : `${plural} report sent successfully.`,
      status: result.status,
      queued: result.queued,
      sent: result.sent,
      queueId: result.queueId,
      recipients: recipientEmails,
      count: records.length,
      attachmentIncluded: attachments.length > 0,
      attachments: attachedNames,
    });
  } catch (error) {
    console.error("[CUSTOMER_VENDOR_EMAIL_REPORT]", error);
    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Failed to generate or send the email report.",
      },
      { status: 500 },
    );
  }
}
