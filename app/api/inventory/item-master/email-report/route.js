import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { checkMenuAccess } from "@/lib/module-access";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

const MENU_KEY = "item-master";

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

// Dates arrive as YYYY-MM-DD. Parsing them as UTC midnight matches the
// filtering used by /api/inventory/item-master, so the report matches the table.
function parseDate(value, fieldName) {
  if (!value) return null;

  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime())) {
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

function normalizeMultiValues(input) {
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

const badRequest = (message, extra = {}) =>
  NextResponse.json({ success: false, message, ...extra }, { status: 400 });

// ======================================================
// SEND ITEM EMAIL REPORT
// ======================================================

export async function POST(request) {
  try {
    // 1. Access and authentication
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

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
      filters = {},
      visibleColumns,
      columnLabels = {},
    } = body;

    // Support both recipients and to.
    const recipientEmails = normalizeRecipients(recipients ?? to);

    if (recipientEmails.length === 0) {
      return badRequest("Please provide at least one recipient email address.");
    }

    const invalidEmails = recipientEmails.filter(
      (email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    );

    if (invalidEmails.length > 0) {
      return badRequest(
        "One or more recipient email addresses are invalid.",
        { invalidEmails },
      );
    }

    if (!String(subject ?? "").trim()) {
      return badRequest("Email subject is required.");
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
      return badRequest("selectedIds must be an array of item IDs.");
    }

    if (typeof attachExcel !== "boolean") {
      return badRequest("attachExcel must be true or false.");
    }

    if (visibleColumns !== undefined && !Array.isArray(visibleColumns)) {
      return badRequest("visibleColumns must be an array.");
    }

    // 3. Read filters
    const query = String(filters?.query ?? "").trim();
    const status = String(filters?.status ?? "all")
      .trim()
      .toLowerCase();
    const createdByIds = normalizeMultiValues(filters?.createdBy);
    const updatedByIds = normalizeMultiValues(filters?.updatedBy);
    const groupIds = normalizeMultiValues(filters?.groupIds);
    const restockFilter = String(
      filters?.applicableForRestockLevel ?? filters?.restockFilter ?? "all",
    )
      .trim()
      .toLowerCase();
    const restockLevelMin = filters?.restockLevelMin;
    const restockLevelMax = filters?.restockLevelMax;
    const closingBalanceFrom = filters?.closingBalanceFrom;
    const closingBalanceTo = filters?.closingBalanceTo;

    const createdFrom = parseDate(filters?.createdFrom, "createdFrom");
    const createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");
    const updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");
    const updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");

    if (createdFrom && createdTo && createdFrom >= createdTo) {
      return badRequest("The creation date range is invalid.");
    }

    if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
      return badRequest("The update date range is invalid.");
    }

    if (!["all", "active", "inactive"].includes(status)) {
      return badRequest("Status must be all, active, or inactive.");
    }

    // 4. Build Prisma filters (same rules as the list API).
    const where = {
      deletedAt: null,
    };

    if (query) {
      where.OR = [
        { ItemName: { contains: query, mode: "insensitive" } },
        { Description: { contains: query, mode: "insensitive" } },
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

    if (groupIds.length > 0) {
      where.ItemGroupid = { in: groupIds };
    }

    if (restockFilter === "true") {
      where.ApplicableForRelocateLevel = true;
    } else if (restockFilter === "false") {
      where.ApplicableForRelocateLevel = false;
    }

    if (
      (restockLevelMin !== undefined && restockLevelMin !== "" && restockLevelMin !== null) ||
      (restockLevelMax !== undefined && restockLevelMax !== "" && restockLevelMax !== null)
    ) {
      where.RelocateLevel = {
        ...(restockLevelMin !== undefined && restockLevelMin !== "" && restockLevelMin !== null
          ? { gte: Number(restockLevelMin) }
          : {}),
        ...(restockLevelMax !== undefined && restockLevelMax !== "" && restockLevelMax !== null
          ? { lte: Number(restockLevelMax) }
          : {}),
      };
    }

    if (
      (closingBalanceFrom !== undefined && closingBalanceFrom !== "" && closingBalanceFrom !== null) ||
      (closingBalanceTo !== undefined && closingBalanceTo !== "" && closingBalanceTo !== null)
    ) {
      where.openingBalance = {
        ...(closingBalanceFrom !== undefined && closingBalanceFrom !== "" && closingBalanceFrom !== null
          ? { gte: Number(closingBalanceFrom) }
          : {}),
        ...(closingBalanceTo !== undefined && closingBalanceTo !== "" && closingBalanceTo !== null
          ? { lte: Number(closingBalanceTo) }
          : {}),
      };
    }

    // Selected rows take priority over the filters in the UI, but the filters
    // still apply here, as in the item groups report.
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

    // 5. Fetch items and lookup maps.
    const [rawItems, units, itemGroups, locations, machines, itemConditions] =
      await Promise.all([
        prisma.itemMaster.findMany({
          where,
          orderBy: { createdAt: "desc" },
          include: {
            brands: {
              include: {
                brand: true,
              },
            },
          },
        }),
        prisma.unit.findMany({
          where: { deletedAt: null },
          select: { id: true, unitName: true, abbreviation: true },
        }),
        prisma.itemGroup.findMany({
          where: { deletedAt: null },
          select: { id: true, groupName: true },
        }),
        prisma.location.findMany({
          where: { deletedAt: null },
          select: { id: true, locationName: true },
        }),
        prisma.machineMaster.findMany({
          where: { deletedAt: null },
          select: { id: true, machineName: true },
        }),
        prisma.PtoductType.findMany({
          where: { deletedAt: null },
          select: { id: true, ProductType: true },
        }),
      ]);

    if (rawItems.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No items match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    const userIds = [
      ...new Set(
        rawItems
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
    const unitMap = new Map(
      units.map((u) => [
        String(u.id),
        u.abbreviation ? `${u.unitName} (${u.abbreviation})` : u.unitName || "-",
      ]),
    );
    const groupMap = new Map(
      itemGroups.map((g) => [String(g.id), g.groupName || "-"]),
    );
    const locationMap = new Map(
      locations.map((l) => [String(l.id), l.locationName || "-"]),
    );
    const machineMap = new Map(
      machines.map((m) => [String(m.id), m.machineName || "-"]),
    );
    const itemConditionMap = new Map(
      itemConditions.map((c) => [String(c.id), c.ProductType || "-"]),
    );

    const items = rawItems.map((item) => ({
      ...item,
      UnitName: unitMap.get(String(item.Unitid)) || "-",
      DisplayUnitNames: (Array.isArray(item.DisplayUnitids)
        ? item.DisplayUnitids
        : []
      ).map((unitId) => unitMap.get(String(unitId)) || "-"),
      GroupName: groupMap.get(String(item.ItemGroupid)) || "-",
      WarehouseName: locationMap.get(String(item.Locationid)) || "-",
      MachineName: machineMap.get(String(item.Machineid)) || "-",
      ItemConditionName: itemConditionMap.get(String(item.ItemConditionid)) || "-",
      createdByName: item.createby ? userMap.get(String(item.createby)) || "-" : "-",
      updatedByName: item.updateby ? userMap.get(String(item.updateby)) || "-" : "-",
    }));

    const getBrandNames = (item) =>
      (item.brands || [])
        .map((b) => b.brand?.brandName)
        .filter(Boolean)
        .join(", ") || "-";

    const getBrandRestockLevels = (item) =>
      item.RestockLevelType !== "BRAND"
        ? "-"
        : (item.brands || [])
            .map((b) =>
              b.brand?.brandName
                ? `${b.brand.brandName}: ${b.RestockLevel ?? "-"}`
                : null,
            )
            .filter(Boolean)
            .join(", ") || "-";

    const columnDefs = {
      id: { label: "ID", width: 20, value: (item) => item.id ?? "" },
      ItemName: { label: "Item Name", width: 28, value: (item) => item.ItemName || "-" },
      SKU: { label: "SKU", width: 18, value: (item) => item.SKU || "-" },
      Barcode: { label: "Barcode", width: 18, value: (item) => item.Barcode || "-" },
      UnitName: { label: "Unit", width: 20, value: (item) => item.UnitName || "-" },
      DisplayUnitids: {
        label: "Display Unit",
        width: 28,
        value: (item) =>
          (item.DisplayUnitNames || []).filter((n) => n !== "-").join(", ") || "-",
      },
      GroupName: { label: "Item Group", width: 22, value: (item) => item.GroupName || "-" },
      openingBalance: {
        label: "Opening Balance",
        width: 18,
        value: (item) => item.openingBalance ?? 0,
      },
      WarehouseName: {
        label: "Warehouse",
        width: 22,
        value: (item) => item.WarehouseName || "-",
      },
      MachineName: {
        label: "Machine",
        width: 22,
        value: (item) => item.MachineName || "-",
      },
      ItemConditionName: {
        label: "Item Condition",
        width: 22,
        value: (item) => item.ItemConditionName || "-",
      },
      brands: {
        label: "Brand / Manufacturer",
        width: 28,
        value: (item) => getBrandNames(item),
      },
      brandRestockLevels: {
        label: "Brand Wise Restock Level",
        width: 32,
        value: (item) => getBrandRestockLevels(item),
      },
      RestockLevelType: {
        label: "Restock Level Type",
        width: 20,
        value: (item) => item.RestockLevelType || "-",
      },
      ApplicableForRelocateLevel: {
        label: "Applicable for Restock",
        width: 20,
        value: (item) => (item.ApplicableForRelocateLevel ? "Yes" : "No"),
      },
      RelocateLevel: {
        label: "Item Restock Level",
        width: 18,
        value: (item) =>
          item.ApplicableForRelocateLevel ? item.RelocateLevel ?? "-" : "-",
      },
      rather: { label: "Rate (₹)", width: 14, value: (item) => item.rather ?? "-" },
      Tax1: { label: "Tax 1", width: 12, value: (item) => item.Tax1 ?? "-" },
      Tax2: { label: "Tax 2", width: 12, value: (item) => item.Tax2 ?? "-" },
      Description: {
        label: "Description",
        width: 35,
        value: (item) => item.Description || "-",
      },
      isDefault: {
        label: "Default Item",
        width: 14,
        value: (item) => (item.isDefault ? "Yes" : "No"),
      },
      status: {
        label: "Status",
        width: 14,
        value: (item) => (item.status ? "Active" : "Inactive"),
      },
      createdAt: {
        label: "Created Date",
        width: 22,
        value: (item) => formatDate(item.createdAt),
      },
      createby: {
        label: "Created By",
        width: 22,
        value: (item) => item.createdByName || "-",
      },
      createdByName: {
        label: "Created By",
        width: 22,
        value: (item) => item.createdByName || "-",
      },
      updatedAt: {
        label: "Updated Date",
        width: 22,
        value: (item) => formatDate(item.updatedAt),
      },
      updateby: {
        label: "Updated By",
        width: 22,
        value: (item) => item.updatedByName || "-",
      },
      updatedByName: {
        label: "Updated By",
        width: 22,
        value: (item) => item.updatedByName || "-",
      },
    };

    const defaultColumnIds = [
      "id",
      "ItemName",
      "SKU",
      "Barcode",
      "UnitName",
      "DisplayUnitids",
      "GroupName",
      "openingBalance",
      "WarehouseName",
      "MachineName",
      "ItemConditionName",
      "brands",
      "brandRestockLevels",
      "RestockLevelType",
      "ApplicableForRelocateLevel",
      "RelocateLevel",
      "rather",
      "Tax1",
      "Tax2",
      "Description",
      "isDefault",
      "status",
      "createdAt",
      "createby",
      "updatedAt",
      "updateby",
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
            width: 22,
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
      return badRequest("Please select at least one column to export.");
    }

    // 6. Generate Excel attachment when requested.
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const rows = items.map((item) => {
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
      XLSX.utils.book_append_sheet(workbook, worksheet, "Item");

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `inventory-item-${new Date()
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
    const defaultMessage = "Please find the Item report for your review.";

    const emailText = [
      plainMessage || defaultMessage,
      "",
      `Total items: ${items.length}`,
      attachExcel ? `Attachment: ${fileName}` : "No Excel attachment included.",
      "",
      "Regards,",
      "Inventory Management Team",
    ].join("\n");

    const safeMessage = escapeHtml(plainMessage || defaultMessage).replace(
      /\r\n|\r|\n/g,
      "<br>",
    );

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Item Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total items:</strong>
          ${items.length}
        </p>

        <p>
          ${
            attachExcel
              ? "The Excel report is attached to this email."
              : "No Excel attachment was requested."
          }
        </p>

        <p>Regards,<br>Inventory Management Team</p>
      </div>
    `;

    // 8. Send using your existing SMTP/queue helper.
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
      itemCount: items.length,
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
    console.error("[ITEM_MASTER_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message || "Failed to generate or send the item report.",
      },
      { status: 500 },
    );
  }
}