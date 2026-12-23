import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { sendEmail } from "@/lib/sendemail";
import { checkMenuAccess } from "@/lib/module-access";
import { GET as getRequisitionSlips } from "../route";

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
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return [
      ...new Set(
        value
          .flatMap((v) => String(v).split(","))
          .map((v) => v.trim())
          .filter(Boolean)
      ),
    ];
  }
  if (typeof value === "string" && value.trim()) {
    return [...new Set(value.split(",").map((v) => v.trim()).filter(Boolean))];
  }
  return [];
}

const ALL_COLUMNS = [
  {
    id: "requisitionNumber",
    label: "Requisition No.",
    width: 22,
    get: (r) => r.requisitionNumber || "-",
  },
  {
    id: "requisitionDate",
    label: "Requisition Date",
    width: 18,
    get: (r) => formatDate(r.requisitionDate),
  },
  {
    id: "departmentName",
    label: "Department",
    width: 22,
    get: (r) => r.departmentName || "-",
  },
  {
    id: "purpose",
    label: "Purpose",
    width: 28,
    get: (r) => r.purpose || "-",
  },
  {
    id: "deliveryWithinDays",
    label: "Delivery (Days)",
    width: 16,
    get: (r) =>
      r.deliveryWithinDays !== undefined && r.deliveryWithinDays !== null
        ? r.deliveryWithinDays
        : "-",
  },
  {
    id: "itemsCount",
    label: "Items",
    width: 10,
    get: (r) => r.itemsCount ?? 0,
  },
  {
    id: "itemSummary",
    label: "Items Summary",
    width: 36,
    get: (r) => r.itemSummary || "-",
  },
  {
    id: "remarks",
    label: "Remarks",
    width: 28,
    get: (r) => r.remarks || "-",
  },
  {
    id: "approvalStatus",
    label: "Approval Status",
    width: 18,
    get: (r) => r.approvalStatus || "PENDING",
  },
  {
    id: "status",
    label: "Status",
    width: 14,
    get: (r) => (r.status ? "Active" : "Inactive"),
  },
  {
    id: "createdByName",
    label: "Created By",
    width: 20,
    get: (r) => r.createdByName || "-",
  },
  {
    id: "createdAt",
    label: "Created Date",
    width: 18,
    get: (r) => formatDate(r.createdAt),
  },
  {
    id: "updatedByName",
    label: "Updated By",
    width: 20,
    get: (r) => r.updatedByName || "-",
  },
  {
    id: "updatedAt",
    label: "Updated Date",
    width: 18,
    get: (r) => formatDate(r.updatedAt),
  },
];

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("requisition_slip");
    if (accessError) return accessError;

    const body = await request.json();
    const {
      recipients = [],
      subject = "Requisition Slip Report",
      message = "",
      attachExcel = true,
      selectedIds = [],
      visibleColumns = [],
      columnLabels = {},
      filters = {},
    } = body || {};

    const recipientEmails = normalizeList(recipients);
    if (recipientEmails.length === 0) {
      return NextResponse.json(
        { success: false, message: "Please select at least one recipient." },
        { status: 400 }
      );
    }

    if (!String(subject || "").trim() || !String(message || "").trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Subject and message are required.",
        },
        { status: 400 }
      );
    }

    const url = new URL("/api/purchases/requisition-slip", request.url);
    url.searchParams.set("page", "1");
    url.searchParams.set("limit", "10000");

    if (filters.query || filters.search) {
      url.searchParams.set("query", String(filters.query || filters.search));
    }
    if (filters.status && filters.status !== "all") {
      url.searchParams.set("status", String(filters.status));
    }
    if (filters.dateFrom) url.searchParams.set("dateFrom", String(filters.dateFrom));
    if (filters.dateTo) url.searchParams.set("dateTo", String(filters.dateTo));
    if (filters.addedFrom) url.searchParams.set("addedFrom", String(filters.addedFrom));
    if (filters.addedTo) url.searchParams.set("addedTo", String(filters.addedTo));
    if (filters.updatedFrom) url.searchParams.set("updatedFrom", String(filters.updatedFrom));
    if (filters.updatedTo) url.searchParams.set("updatedTo", String(filters.updatedTo));

    normalizeList(filters.departmentId).forEach((v) =>
      url.searchParams.append("departmentId", v)
    );
    normalizeList(filters.approvalStatus).forEach((v) =>
      url.searchParams.append("approvalStatus", v)
    );
    normalizeList(filters.groupId).forEach((v) =>
      url.searchParams.append("groupId", v)
    );
    normalizeList(filters.itemId).forEach((v) =>
      url.searchParams.append("itemId", v)
    );
    normalizeList(filters.createdBy).forEach((v) =>
      url.searchParams.append("createdBy", v)
    );
    normalizeList(filters.updatedBy).forEach((v) =>
      url.searchParams.append("updatedBy", v)
    );

    const internalReq = new Request(url, {
      method: "GET",
      headers: request.headers,
    });
    const listRes = await getRequisitionSlips(internalReq);
    const listJson = await listRes.json();

    if (!listRes.ok || listJson?.success === false) {
      throw new Error(
        listJson?.message || "Unable to fetch requisition slips for email."
      );
    }

    let records = Array.isArray(listJson?.data) ? listJson.data : [];
    const selectedSet = new Set(normalizeList(selectedIds));
    if (selectedSet.size > 0) {
      records = records.filter((r) => selectedSet.has(String(r.id)));
    }

    const colById = new Map(ALL_COLUMNS.map((c) => [c.id, c]));
    const requestedIds = Array.isArray(visibleColumns)
      ? visibleColumns.filter((id) => colById.has(id))
      : [];
    const exportCols = (
      requestedIds.length > 0
        ? requestedIds.map((id) => colById.get(id))
        : ALL_COLUMNS
    ).map((col) => ({
      ...col,
      label: columnLabels?.[col.id] || col.label,
    }));

    const attachments = [];
    let fileName = "";

    if (attachExcel && records.length > 0) {
      const sheetRows = records.map((record) =>
        Object.fromEntries(
          exportCols.map((col) => [col.label, col.get(record) ?? ""])
        )
      );
      const ws = XLSX.utils.json_to_sheet(sheetRows);
      ws["!cols"] = exportCols.map((col) => ({ wch: col.width || 20 }));

      // Detail sheet with line items
      const detailRows = records.flatMap((record) =>
        (record.items || []).map((item) => ({
          "Requisition No.": record.requisitionNumber,
          "Requisition Date": formatDate(record.requisitionDate),
          Department: record.departmentName,
          "Item Group": item.groupName,
          "Item Name": item.itemName,
          "Item Condition": item.itemConditionName,
          "Brand / Manufacturer": item.brandLabel,
          Qty: item.qty,
          "Unit (Abbr.)": item.unitAbbreviation || item.unitName,
          "Display Units": (item.displayUnits || [])
            .filter((d) => d.qty !== "" && d.qty !== null && d.qty !== undefined)
            .map((d) => `${d.qty} ${d.abbreviation || d.unitName}`)
            .join(", "),
          "Item Remarks": item.remarks || "-",
        }))
      );

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Requisition Slips");
      if (detailRows.length > 0) {
        const wsItems = XLSX.utils.json_to_sheet(detailRows);
        wsItems["!cols"] = [
          { wch: 20 },
          { wch: 16 },
          { wch: 20 },
          { wch: 22 },
          { wch: 26 },
          { wch: 18 },
          { wch: 26 },
          { wch: 10 },
          { wch: 14 },
          { wch: 24 },
          { wch: 26 },
        ];
        XLSX.utils.book_append_sheet(wb, wsItems, "Line Items");
      }

      const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
      fileName = `requisition-slips-${new Date().toISOString().slice(0, 10)}.xlsx`;
      attachments.push({
        filename: fileName,
        content: buffer,
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    }

    const previewRows = records.slice(0, 50);
    const tableHeaders = exportCols
      .map(
        (col) =>
          `<th style="border:1px solid #d1d5db;padding:8px;background:#f3f4f6;text-align:left;font-size:12px;">${escapeHtml(
            col.label
          )}</th>`
      )
      .join("");
    const tableBody = previewRows
      .map(
        (record) =>
          `<tr>${exportCols
            .map(
              (col) =>
                `<td style="border:1px solid #d1d5db;padding:6px 8px;font-size:12px;">${escapeHtml(
                  col.get(record)
                )}</td>`
            )
            .join("")}</tr>`
      )
      .join("");

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#111827;line-height:1.5;">
        <p style="white-space:pre-line;">${escapeHtml(message)}</p>
        <p style="font-size:12px;color:#4b5563;">Total Requisition Slips: <strong>${records.length}</strong>${
          records.length > previewRows.length
            ? ` (showing first ${previewRows.length}; see attachment for full report)`
            : ""
        }</p>
        <table style="border-collapse:collapse;width:100%;margin-top:12px;">
          <thead><tr>${tableHeaders}</tr></thead>
          <tbody>${tableBody}</tbody>
        </table>
      </div>
    `;

    await sendEmail({
      to: recipientEmails.join(", "),
      subject: String(subject).trim(),
      text: `${String(message).trim()}\n\nTotal Requisition Slips: ${records.length}`,
      html: emailHtml,
      attachments,
    });

    return NextResponse.json({
      success: true,
      message: "Email report sent successfully.",
      itemCount: records.length,
      fileName,
      attachmentIncluded: attachments.length > 0,
    });
  } catch (error) {
    console.error("REQUISITION SLIP EMAIL REPORT ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to send email report.",
      },
      { status: 500 }
    );
  }
}
