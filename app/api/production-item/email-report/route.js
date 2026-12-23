import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { checkMenuAccess } from "@/lib/module-access";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

const MENU_KEY = "production-item";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// ======================================================
// ERRORS
// Validation code throws HttpError; the handler turns it into a response.
// ======================================================

class HttpError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// ======================================================
// SMALL HELPERS
// ======================================================

const hasValue = (value) => value !== null && value !== undefined && value !== "";
const text = (value) => String(value ?? "").trim();
const yesNo = (value) => (value ? "Yes" : "No");

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
};

const normalizeList = (input) =>
  [
    ...new Set(
      (Array.isArray(input) ? input : String(input ?? "").split(","))
        .map((value) => String(value ?? "").trim())
        .filter(Boolean),
    ),
  ];

// ======================================================
// CUSTOM FIELD HELPERS
// ======================================================

const parseCustomFields = (value) => {
  let parsed = value;

  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return {};
    }
  }

  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
};

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "boolean") return yesNo(value);

  if (Array.isArray(value)) {
    return value
      .map((item) => (item !== null && typeof item === "object" ? JSON.stringify(item) : String(item)))
      .join(", ");
  }

  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

// Same idea as the old SQL search: any nested string / number / boolean value
const scalarMatches = (value, search) => {
  if (value === null || value === undefined) return false;

  if (typeof value === "object") {
    return Object.values(value).some((inner) => scalarMatches(inner, search));
  }

  return String(value).toLowerCase().includes(search);
};

// ======================================================
// BRAND HELPERS
// ======================================================

const getBrandName = (entry) =>
  entry?.brand?.brandName ||
  entry?.brand?.manufacturerName ||
  (entry?.ItemBrandid ? `Brand #${entry.ItemBrandid}` : "");

const getBrandNames = (item) =>
  item.brands?.map(getBrandName).filter(Boolean).join(", ") || "-";

const getBrandRestockLevels = (item) =>
  item.brands?.length
    ? item.brands
      .map((entry) => `${getBrandName(entry) || "Unknown brand"}: ${entry?.RestockLevel ?? "-"}`)
      .join(" | ")
    : "-";

// Restock levels of an item (per brand, or the single item level)
const getRestockLevels = (item) => {
  if (item.RestockLevelType === "BRAND") {
    return (item.brands || []).map((brand) => Number(brand.RestockLevel)).filter(Number.isFinite);
  }

  return hasValue(item.RelocateLevel) && Number.isFinite(Number(item.RelocateLevel))
    ? [Number(item.RelocateLevel)]
    : [];
};

// ======================================================
// FILTER PARSING AND VALIDATION
// ======================================================

const parseLevel = (value, name) => {
  if (!hasValue(value)) return null;

  const number = Number(value);
  if (!Number.isFinite(number)) throw new HttpError(`${name} must be a valid number.`);
  if (number < 0) throw new HttpError(`${name} cannot be negative.`);

  return number;
};

const parseDay = (value, name) => {
  if (!hasValue(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new HttpError(`Invalid date provided for ${name}.`);

  return date;
};

// Prisma range for a from/to pair (the "to" day is included)
const dateRange = (from, to, prefix) => {
  const start = parseDay(from, `${prefix}From`);
  const end = parseDay(to, `${prefix}To`);

  if (start && end && start > end) throw new HttpError(`The ${prefix} date range is invalid.`);
  if (!start && !end) return null;

  return {
    ...(start && { gte: start }),
    ...(end && { lt: new Date(end.getTime() + DAY_MS) }),
  };
};

const parseFilters = (filters) => {
  const f = filters ?? {};

  const status = text(f.status || "all").toLowerCase();
  if (!["all", "active", "inactive"].includes(status)) {
    throw new HttpError("Status must be all, active, or inactive.");
  }

  const restock = text(f.restockFilter ?? f.applicableForRestockLevel ?? "all").toLowerCase();
  if (!["all", "true", "false"].includes(restock)) {
    throw new HttpError("Restock filter must be all, true, or false.");
  }

  const min = parseLevel(f.restockLevelMin, "Restock Level Minimum");
  const max = parseLevel(f.restockLevelMax, "Restock Level Maximum");

  if (min !== null && max !== null && min > max) {
    throw new HttpError("Restock Level minimum cannot be greater than maximum.");
  }

  return {
    query: text(f.query),
    status,
    restock,
    min,
    max,
    createdBy: text(f.createdBy),
    updatedBy: text(f.updatedBy),
    groupIds: new Set(normalizeList(f.itemGroupIds ?? f.groupIds)),
    created: dateRange(f.createdFrom, f.createdTo, "created"),
    updated: dateRange(f.updatedFrom, f.updatedTo, "updated"),
  };
};

// ======================================================
// EXCEL
// Uses the visible column IDs and labels sent by the list.
// ======================================================

const REPORT_COLUMN_DEFINITIONS = {
  id: (i) => i.id ?? "",
  ItemName: (i) => i.ItemName ?? "-",
  SKU: (i) => i.SKU ?? "-",
  Barcode: (i) => i.Barcode ?? "-",
  UnitName: (i) => i.UnitName ?? "-",
  DisplayUnitids: (i) => i.DisplayUnitName ?? "-",
  GroupName: (i) => i.GroupName ?? "-",
  openingBalance: (i) => i.openingBalance ?? 0,
  WarehouseName: (i) => i.WarehouseName ?? "-",
  MachineName: (i) => i.MachineName ?? "-",
  ItemConditionName: (i) => i.ItemConditionName ?? "-",
  brands: getBrandNames,
  brandRestockLevels: getBrandRestockLevels,
  RestockLevelType: (i) => i.RestockLevelType ?? "-",
  ApplicableForRelocateLevel: (i) =>
    yesNo(i.ApplicableForRelocateLevel),
  RelocateLevel: (i) =>
    i.ApplicableForRelocateLevel ? (i.RelocateLevel ?? "-") : "-",
  rather: (i) => i.rather ?? "-",
  Tax1: (i) => i.Tax1 ?? "-",
  Tax2: (i) => i.Tax2 ?? "-",
  Description: (i) => i.Description ?? "-",
  isDefault: (i) => yesNo(i.isDefault),
  status: (i) => (i.status ? "Active" : "Inactive"),
  createby: (i) => i.createdByName ?? "-",
  createdAt: (i) => formatDate(i.createdAt),
  updateby: (i) => i.updatedByName ?? "-",
  updatedAt: (i) => formatDate(i.updatedAt),
};

const getReportColumns = (columnIds, columnLabels, items) => {

  return columnIds
    .filter((id) => id !== "select" && id !== "actions")
    .filter((id) => {
      if (id.startsWith("customFields.")) {
        return true;
      }

      return Object.prototype.hasOwnProperty.call(
        REPORT_COLUMN_DEFINITIONS,
        id,
      );
    })
    .map((id) => {
      const customFieldKey = id.startsWith("customFields.")
        ? id.slice("customFields.".length)
        : null;

      // Keep requested custom-field columns even when a row has no value.
      if (customFieldKey) {
        return {
          id,
          header: text(columnLabels[id]) || formatCustomFieldLabel(customFieldKey),
          getter: (item) =>
            formatCustomFieldValue(
              item.customFieldValues?.[customFieldKey],
            ),
          width: 22,
        };
      }

      return {
        id,
        header: text(columnLabels[id]) || id,
        getter: REPORT_COLUMN_DEFINITIONS[id],
        width: id === "Description" ? 45 : 22,
      };
    });
};

const buildExcel = (items, columnIds, columnLabels = {}) => {
  const columns = getReportColumns(
    columnIds,
    columnLabels,
    items,
  );

  if (!columns.length) {
    throw new HttpError(
      "Please select at least one visible column for the Excel attachment.",
    );
  }

  const excelData = [
    columns.map((column) => column.header),

    ...items.map((item) =>
      columns.map((column) => {
        const value = column.getter(item);
        return value ?? "";
      }),
    ),
  ];

  const sheet = XLSX.utils.aoa_to_sheet(excelData);

  sheet["!cols"] = columns.map((column) => ({
    wch: column.width,
  }));

  if (sheet["!ref"]) {
    sheet["!autofilter"] = {
      ref: sheet["!ref"],
    };
  }

  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    sheet,
    "Production Items",
  );

  return XLSX.write(workbook, {
    type: "buffer",
    bookType: "xlsx",
    compression: true,
  });
};

// ======================================================
// EMAIL CONTENT
// ======================================================

const DEFAULT_MESSAGE = "Please find the Production Item report for your review.";

const buildEmail = ({ message, count, fileName }) => {
  const body = message || DEFAULT_MESSAGE;

  const attachmentText = fileName
    ? "The Excel Production Item report is attached to this email."
    : "No Excel attachment was requested.";

  return {
    text: [
      body,
      "",
      `Total Production Items: ${count}`,
      fileName ? `Attachment: ${fileName}` : "No Excel attachment included.",
      "",
      "Regards,",
      "Inventory Management Team",
    ].join("\n"),

    html: `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Production Item Report</h2>
        <p>${escapeHtml(body).replace(/\r\n|\r|\n/g, "<br>")}</p>
        <p><strong>Total Production Items:</strong> ${count}</p>
        <p>${attachmentText}</p>
        <p>Regards,<br>Inventory Management Team</p>
      </div>
    `,
  };
};

// ======================================================
// SEND PRODUCTION ITEM EMAIL REPORT
// ======================================================

export async function POST(request) {
  try {
    // 1. Access and authentication
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

    const user = await getAuthenticatedUser();
    if (!user) throw new HttpError("Unauthorized. Please sign in again.", 401);

    // 2. Validate request (no database work before this is done)
    const body = await request.json().catch(() => {
      throw new HttpError("Invalid request body.");
    });

    const {
      recipients,
      to,
      subject,
      message = "",
      attachExcel = true,
      selectedIds = [],
      columns,
      visibleColumns,
      columnLabels = {},
    } = body;

    const recipientEmails = normalizeList(recipients ?? to);

    if (recipientEmails.length === 0) {
      throw new HttpError("Please provide at least one recipient email address.");
    }

    const invalidEmails = recipientEmails.filter((email) => !EMAIL_PATTERN.test(email));

    if (invalidEmails.length > 0) {
      throw new HttpError("One or more recipient email addresses are invalid.", 400, { invalidEmails });
    }

    if (!text(subject)) throw new HttpError("Email subject is required.");

    if (
      !Array.isArray(selectedIds) ||
      selectedIds.some((id) => !["string", "number"].includes(typeof id))
    ) {
      throw new HttpError("selectedIds must be an array of item IDs.");
    }

    if (typeof attachExcel !== "boolean") {
      throw new HttpError("attachExcel must be true or false.");
    }

    const submittedColumns = visibleColumns ?? columns;

    if (
      submittedColumns !== undefined &&
      (
        !Array.isArray(submittedColumns) ||
        submittedColumns.some((id) => typeof id !== "string")
      )
    ) {
      throw new HttpError("visibleColumns must be an array of column IDs.");
    }

    const requestedColumnIds =
      submittedColumns !== undefined
        ? normalizeList(submittedColumns)
        : null;

    const requestedColumnLabels = columnLabels;

    const ids = normalizeList(selectedIds);

    // Selected rows were picked from the filtered list, so filters add nothing
    const f = parseFilters(body.filters);

    // What the report really needs decides how much is loaded
    const searchInMemory = !ids.length && (f.query !== "" || f.min !== null || f.max !== null);
    const needRows = attachExcel || searchInMemory;
    const needBrands = attachExcel || (!ids.length && (f.min !== null || f.max !== null));

    // 3. Lookups (only the ones that are needed)
    const [units, groups, locations, machines, conditions] = await Promise.all([
      attachExcel || f.query ? prisma.unit.findMany({ where: { deletedAt: null } }) : [],

      prisma.itemGroup.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          parentId: true,
          groupName: true,
          isProduction: true,
        },
      }),

      attachExcel
        ? prisma.location.findMany({
          where: { deletedAt: null },
          select: { id: true, locationName: true },
        })
        : [],

      attachExcel
        ? prisma.machineMaster.findMany({
          where: { deletedAt: null },
          select: { id: true, machineName: true },
        })
        : [],

      attachExcel
        ? prisma.PtoductType.findMany({
          where: { deletedAt: null },
          select: { id: true, ProductType: true },
        })
        : [],
    ]);

    // 4. Production groups: production parents and direct children only.

    const productionRootIds = new Set(
      groups
        .filter((group) => group.isProduction && !group.parentId)
        .map((group) => String(group.id)),
    );

    const productionGroups = groups.filter(
      (group) =>
        productionRootIds.has(String(group.id)) ||
        productionRootIds.has(String(group.parentId)),
    );

    if (productionGroups.length === 0) {
      throw new HttpError("No Production Parent or Child groups found.", 404);
    }

    const allowedGroupIds = productionGroups
      .filter(
        (group) =>
          !f.groupIds.size || f.groupIds.has(String(group.id)),
      )
      .map((group) => group.id);

    if (allowedGroupIds.length === 0) {
      throw new HttpError(
        "No Production Items found in the selected item groups.",
        404,
      );
    }

    // 5. Database filters (everything that does not need an OR across JSON)
    const where = {
      deletedAt: null,
      ItemGroupid: { in: allowedGroupIds },

      ...(ids.length > 0 && {
        id: { in: ids },
      }),

      ...(f.status !== "all" && {
        status: f.status === "active",
      }),

      ...(f.restock !== "all" && {
        ApplicableForRelocateLevel: f.restock === "true",
      }),

      ...(f.createdBy && {
        createby: f.createdBy,
      }),

      ...(f.updatedBy && {
        updateby: f.updatedBy,
      }),

      ...(f.created && {
        createdAt: f.created,
      }),

      ...(f.updated && {
        updatedAt: f.updated,
      }),
    };

    // 6. Load items (count only when the email needs no item data)
    let rows = [];
    let itemCount = 0;

    if (needRows) {
      rows = await prisma.itemMaster.findMany({
        where,
        orderBy: { createdAt: "desc" },
        ...(needBrands && { include: { brands: { include: { brand: true } } } }),
      });

      rows.forEach((item) => {
        item.customFieldValues = parseCustomFields(item.customFields);
      });

      // 7. Search and restock range in memory (no raw SQL, no extra queries)
      if (searchInMemory) {
        const search = f.query.toLowerCase();

        const matchedUnitIds = new Set(
          search
            ? units
              .filter((unit) =>
                text(unit.unitName || unit.name || unit.abbreviation).toLowerCase().includes(search),
              )
              .map((unit) => String(unit.id))
            : [],
        );

        const matchedGroupIds = new Set(
          search
            ? productionGroups
              .filter((group) => text(group.groupName).toLowerCase().includes(search))
              .map((group) => String(group.id))
            : [],
        );

        const matchesSearch = (item) =>
          [item.ItemName, item.SKU, item.Barcode, item.Description].some((value) =>
            String(value ?? "").toLowerCase().includes(search),
          ) ||
          matchedUnitIds.has(String(item.Unitid)) ||
          matchedGroupIds.has(String(item.ItemGroupid)) ||
          scalarMatches(item.customFieldValues, search);

        const matchesRestock = (item) =>
          item.ApplicableForRelocateLevel === true &&
          getRestockLevels(item).some(
            (level) => !(f.min !== null && level < f.min) && !(f.max !== null && level > f.max),
          );

        const hasRange = f.min !== null || f.max !== null;

        rows = rows.filter(
          (item) => (!search || matchesSearch(item)) && (!hasRange || matchesRestock(item)),
        );
      }

      itemCount = rows.length;
    } else {
      itemCount = await prisma.itemMaster.count({ where });
    }

    if (itemCount === 0) {
      throw new HttpError("No Production Items match the selected IDs and filters.", 404);
    }

    // 8. Excel attachment
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const userIds = [
        ...new Set(
          rows.flatMap((item) => [item.createby, item.updateby]).filter(Boolean).map((id) => String(id).trim()),
        ),
      ];

      const users = userIds.length
        ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
        : [];

      const userMap = new Map(users.map((u) => [String(u.id).trim(), u.name || "-"]));

      const unitMap = new Map(
        units.map((unit) => [
          String(unit.id),
          `${unit.unitName || unit.name || "-"}${unit.abbreviation ? ` (${unit.abbreviation})` : ""}`,
        ]),
      );
      const getDisplayUnitNames = (ids) => {
        if (!Array.isArray(ids) || !ids.length) return "-";

        return ids
          .map((id) => unitMap.get(String(id)))
          .filter(Boolean)
          .join(", ") || "-";
      };
      const groupMap = new Map(groups.map((group) => [String(group.id), group.groupName || "-"]));
      const locationMap = new Map(locations.map((l) => [String(l.id), l.locationName || "-"]));
      const machineMap = new Map(machines.map((m) => [String(m.id), m.machineName || "-"]));
      const conditionMap = new Map(conditions.map((c) => [String(c.id), c.ProductType || "-"]));

      // Display values are added in place (no second copy of the rows)
      rows.forEach((item) => {
        item.UnitName = unitMap.get(String(item.Unitid)) || "-";
        item.DisplayUnitName = getDisplayUnitNames(item.DisplayUnitids);
        item.GroupName = groupMap.get(String(item.ItemGroupid)) || "-";
        item.WarehouseName = locationMap.get(String(item.Locationid)) || "-";
        item.MachineName = machineMap.get(String(item.Machineid)) || "-";
        item.ItemConditionName = conditionMap.get(String(item.ItemConditionid)) || "-";
        item.RestockLevelType = item.RestockLevelType || "ITEM";
        item.createdByName = userMap.get(text(item.createby)) || "-";
        item.updatedByName = userMap.get(text(item.updateby)) || "-";
      });

      fileName = `production-item-${new Date().toISOString().slice(0, 10)}.xlsx`;

      const reportColumnIds = requestedColumnIds ?? [];

      if (!reportColumnIds.length) {
        throw new HttpError(
          "No visible columns were provided for the Excel attachment.",
        );
      }

      const reportColumns = getReportColumns(
        reportColumnIds,
        requestedColumnLabels,
        rows,
      );

      if (!reportColumns.length) {
        throw new HttpError(
          "Please select at least one visible column for the Excel attachment.",
        );
      }

      attachments = [
        {
          filename: fileName,
          content: buildExcel(
            rows,
            reportColumnIds,
            requestedColumnLabels,
          ),
          contentType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      ];
    }

    // 9. Send
    const email = buildEmail({ message: text(message), count: itemCount, fileName });

    const result = await sendEmail({
      to: recipientEmails.join(", "),
      subject: text(subject),
      text: email.text,
      html: email.html,
      attachments,
    });

    return NextResponse.json({
      success: true,
      message: result.queued
        ? "Production Item email report added to the queue."
        : "Production Item email report sent successfully.",
      status: result.status,
      queued: result.queued,
      sent: result.sent,
      queueId: result.queueId,
      recipients: recipientEmails,
      itemCount,
      attachmentIncluded: attachments.length > 0,
      fileName,
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json(
        { success: false, message: error.message, ...error.extra },
        { status: error.status },
      );
    }

    console.error("[PRODUCTION_ITEM_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to generate or send the Production Item report.",
      },
      { status: 500 },
    );
  }
}