
import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { checkMenuAccess } from "@/lib/module-access";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

const MENU_KEY = "item-rate";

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

  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("en-IN");
}

function formatDateOnly(value) {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-IN");
}

// Dates arrive as YYYY-MM-DD and are parsed as UTC midnight.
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
  const list = Array.isArray(input)
    ? input
    : String(input ?? "").split(",");

  return [
    ...new Set(
      list
        .map((email) => String(email).trim())
        .filter(Boolean),
    ),
  ];
}

function normalizeMultiValues(input) {
  const list = Array.isArray(input)
    ? input
    : String(input ?? "").split(",");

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

function getUnitName(unit) {
  if (!unit) return "";

  const name = unit.unitName ?? unit.name ?? "";
  const abbreviation = unit.abbreviation ?? "";

  return abbreviation
    ? `${name} (${abbreviation})`
    : name;
}

const badRequest = (message, extra = {}) =>
  NextResponse.json(
    { success: false, message, ...extra },
    { status: 400 },
  );

// ======================================================
// SEND ITEM RATE EMAIL REPORT
// ======================================================

export async function POST(request) {
  try {
    // 1. Access and authentication
    const accessError = await checkMenuAccess(MENU_KEY);

    if (accessError) return accessError;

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
      visibleColumns,
      columnLabels = {},
    } = body;

    const recipientEmails = normalizeRecipients(
      recipients ?? to,
    );

    if (recipientEmails.length === 0) {
      return badRequest(
        "Please provide at least one recipient email address.",
      );
    }

    const invalidEmails = recipientEmails.filter(
      (email) =>
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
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
      return badRequest(
        "selectedIds must be an array of item rate IDs.",
      );
    }

    if (typeof attachExcel !== "boolean") {
      return badRequest("attachExcel must be true or false.");
    }

    if (visibleColumns !== undefined && !Array.isArray(visibleColumns)) {
      return badRequest("visibleColumns must be an array.");
    }

    // 3. Read filters
    const query = String(filters?.query ?? "").trim();
    const createdByIds = normalizeMultiValues(filters?.createdBy);
    const updatedByIds = normalizeMultiValues(filters?.updatedBy);
    const groupIds = normalizeMultiValues(filters?.groupIds);
    const rateMin = filters?.rateMin;
    const rateMax = filters?.rateMax;

    const createdFrom = parseDate(
      filters?.createdFrom,
      "createdFrom",
    );

    const createdTo = endOfDateExclusive(
      filters?.createdTo,
      "createdTo",
    );

    const updatedFrom = parseDate(
      filters?.updatedFrom,
      "updatedFrom",
    );

    const updatedTo = endOfDateExclusive(
      filters?.updatedTo,
      "updatedTo",
    );

    const applicableFromDateFrom = parseDate(
      filters?.applicableFromDateFrom || filters?.applicableFromDate,
      "applicableFromDateFrom",
    );

    const applicableFromDateTo = endOfDateExclusive(
      filters?.applicableFromDateTo,
      "applicableFromDateTo",
    );

    const applicableToDateFrom = parseDate(
      filters?.applicableToDateFrom || filters?.applicableToDate,
      "applicableToDateFrom",
    );

    const applicableToDateTo = endOfDateExclusive(
      filters?.applicableToDateTo,
      "applicableToDateTo",
    );

    if (createdFrom && createdTo && createdFrom >= createdTo) {
      return badRequest("The creation date range is invalid.");
    }

    if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
      return badRequest("The update date range is invalid.");
    }

    if (
      applicableFromDateFrom &&
      applicableFromDateTo &&
      applicableFromDateFrom >= applicableFromDateTo
    ) {
      return badRequest(
        "The applicable from date range is invalid.",
      );
    }

    if (
      applicableToDateFrom &&
      applicableToDateTo &&
      applicableToDateFrom >= applicableToDateTo
    ) {
      return badRequest(
        "The applicable to date range is invalid.",
      );
    }

    // 4. Build Prisma filters
    const where = {
      deletedAt: null,
    };

    if (query) {
      const matchingItems = await prisma.itemMaster.findMany({
        where: {
          deletedAt: null,
          ItemName: {
            contains: query,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
        },
      });

      const matchingGroups = await prisma.itemGroup.findMany({
        where: {
          deletedAt: null,
          groupName: {
            contains: query,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
        },
      });

      const matchingBrands =
        await prisma.brandManufacturer.findMany({
          where: {
            deletedAt: null,
            OR: [
              {
                BrandName: {
                  contains: query,
                  mode: "insensitive",
                },
              },
              {
                name: {
                  contains: query,
                  mode: "insensitive",
                },
              },
            ],
          },
          select: {
            id: true,
          },
        });

      where.OR = [
        {
          ItemGroupid: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          ItemMasterid: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          BrandManufacturerid: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          ItemConditionid: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          Unitid: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          Comments: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          ...(matchingItems.length > 0
            ? {
                ItemMasterid: {
                  in: matchingItems.map((item) => item.id),
                },
              }
            : {}),
        },
        {
          ...(matchingGroups.length > 0
            ? {
                ItemGroupid: {
                  in: matchingGroups.map((group) => group.id),
                },
              }
            : {}),
        },
        {
          ...(matchingBrands.length > 0
            ? {
                BrandManufacturerid: {
                  in: matchingBrands.map((brand) => brand.id),
                },
              }
            : {}),
        },
        ...(Number.isFinite(Number(query))
          ? [
              {
                Rate: Number(query),
              },
            ]
          : []),
      ];
    }

    // Selected rows take priority over UI filters.
    if (selectedIds.length > 0) {
      where.id = {
        in: selectedIds.map(String),
      };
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

    if (
      (rateMin !== undefined && rateMin !== "" && rateMin !== null) ||
      (rateMax !== undefined && rateMax !== "" && rateMax !== null)
    ) {
      where.Rate = {
        ...(rateMin !== undefined && rateMin !== "" && rateMin !== null
          ? { gte: Number(rateMin) }
          : {}),
        ...(rateMax !== undefined && rateMax !== "" && rateMax !== null
          ? { lte: Number(rateMax) }
          : {}),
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

    if (applicableFromDateFrom || applicableFromDateTo) {
      where.ApplicableFromDate = {
        ...(applicableFromDateFrom
          ? { gte: applicableFromDateFrom }
          : {}),
        ...(applicableFromDateTo
          ? { lt: applicableFromDateTo }
          : {}),
      };
    }

    if (applicableToDateFrom || applicableToDateTo) {
      where.ApplicableToDate = {
        ...(applicableToDateFrom
          ? { gte: applicableToDateFrom }
          : {}),
        ...(applicableToDateTo
          ? { lt: applicableToDateTo }
          : {}),
      };
    }

    // 5. Fetch Item Rates
    const itemRates = await prisma.itemRates.findMany({
      where,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        ItemGroupid: true,
        ItemMasterid: true,
        BrandManufacturerid: true,
        ItemConditionid: true,
        ApplicableFromDate: true,
        ApplicableToDate: true,
        Rate: true,
        Unitid: true,
        Comments: true,
        customFields: true,
        createby: true,
        updateby: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (itemRates.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "No item rates match the selected IDs and filters.",
        },
        { status: 404 },
      );
    }

    // 6. Fetch display names
    const [
      groups,
      items,
      brands,
      conditions,
      units,
      users,
    ] = await Promise.all([
      prisma.itemGroup.findMany({
        where: {
          id: {
            in: [...new Set(itemRates.map((row) => row.ItemGroupid).filter(Boolean))],
          },
        },
        select: {
          id: true,
          groupName: true,
        },
      }),

      prisma.itemMaster.findMany({
        where: {
          id: {
            in: [...new Set(itemRates.map((row) => row.ItemMasterid).filter(Boolean))],
          },
        },
        select: {
          id: true,
          ItemName: true,
        },
      }),

      prisma.brandManufacturer.findMany({
        where: {
          id: {
            in: [
              ...new Set(
                itemRates.map((row) => row.BrandManufacturerid).filter(Boolean),
              ),
            ],
          },
        },
        select: {
          id: true,
          BrandName: true,
          name: true,
        },
      }),

      prisma.ptoductType.findMany({
        where: {
          id: {
            in: [...new Set(itemRates.map((row) => row.ItemConditionid).filter(Boolean))],
          },
        },
        select: {
          id: true,
          ProductType: true,
        },
      }),

      prisma.unit.findMany({
        where: {
          id: {
            in: [...new Set(itemRates.map((row) => row.Unitid).filter(Boolean))],
          },
        },
        select: {
          id: true,
          unitName: true,
          abbreviation: true,
        },
      }),

      prisma.user.findMany({
        where: {
          id: {
            in: [
              ...new Set(
                itemRates
                  .flatMap((row) => [row.createby, row.updateby])
                  .filter(Boolean),
              ),
            ],
          },
        },
        select: {
          id: true,
          name: true,
        },
      }),
    ]);

    const conditionMap = new Map(
      conditions.map((c) => [c.id, c.ProductType ?? ""]),
    );

    const groupMap = new Map(
      groups.map((group) => [
        group.id,
        group.groupName ?? "",
      ]),
    );

    const itemMap = new Map(
      items.map((item) => [
        item.id,
        item.ItemName ?? "",
      ]),
    );

    const brandMap = new Map(
      brands.map((brand) => [
        brand.id,
        brand.BrandName ?? brand.name ?? "",
      ]),
    );

    const unitMap = new Map(
      units.map((unit) => [
        unit.id,
        getUnitName(unit),
      ]),
    );

    const userMap = new Map(
      users.map((user) => [
        user.id,
        user.name ?? "",
      ]),
    );

    const reportRows = itemRates.map((row) => ({
      ...row,
      GroupName: groupMap.get(row.ItemGroupid) || "",
      ItemName: itemMap.get(row.ItemMasterid) || "",
      BrandManufacturerName:
        brandMap.get(row.BrandManufacturerid) || "",
      ItemConditionName:
        conditionMap.get(row.ItemConditionid) || row.ItemConditionid || "",
      UnitName: unitMap.get(row.Unitid) || "",
      CreatedByName: userMap.get(row.createby) || "",
      UpdatedByName: userMap.get(row.updateby) || "",
    }));

    const columnDefs = {
      id: { label: "ID", width: 22, value: (row) => row.id ?? "" },
      ItemGroupid: { label: "Item Group", width: 25, value: (row) => row.GroupName || "-" },
      ItemMasterid: { label: "Item Name", width: 28, value: (row) => row.ItemName || "-" },
      BrandManufacturerid: {
        label: "Brand / Manufacturer",
        width: 28,
        value: (row) => row.BrandManufacturerName || "-",
      },
      ItemConditionid: {
        label: "Item Condition",
        width: 22,
        value: (row) => row.ItemConditionName || "-",
      },
      ApplicableFromDate: {
        label: "Applicable From",
        width: 18,
        value: (row) => formatDateOnly(row.ApplicableFromDate),
      },
      ApplicableToDate: {
        label: "Applicable To",
        width: 18,
        value: (row) => formatDateOnly(row.ApplicableToDate),
      },
      Rate: { label: "Rate", width: 14, value: (row) => row.Rate ?? "" },
      Unitid: { label: "Unit", width: 22, value: (row) => row.UnitName || "-" },
      Comments: { label: "Comments", width: 35, value: (row) => row.Comments ?? "" },
      createdAt: { label: "Created Date", width: 22, value: (row) => formatDate(row.createdAt) },
      createby: { label: "Created By", width: 22, value: (row) => row.CreatedByName || "-" },
      createdByName: { label: "Created By", width: 22, value: (row) => row.CreatedByName || "-" },
      updatedAt: { label: "Updated Date", width: 22, value: (row) => formatDate(row.updatedAt) },
      updateby: { label: "Updated By", width: 22, value: (row) => row.UpdatedByName || "-" },
      updatedByName: { label: "Updated By", width: 22, value: (row) => row.UpdatedByName || "-" },
    };

    const defaultColumnIds = [
      "id",
      "ItemGroupid",
      "ItemMasterid",
      "BrandManufacturerid",
      "ItemConditionid",
      "ApplicableFromDate",
      "ApplicableToDate",
      "Rate",
      "Unitid",
      "Comments",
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
            value: (row) =>
              formatCustomFieldValue(parseCustomFields(row.customFields)[cfKey]),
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

    // 7. Generate Excel attachment
    let attachments = [];
    let fileName = null;

    if (attachExcel) {
      const rows = reportRows.map((row) => {
        const record = {};
        exportColumns.forEach((col) => {
          record[col.label] = col.value(row);
        });
        return record;
      });

      const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: exportColumns.map((col) => col.label),
      });

      worksheet["!cols"] = exportColumns.map((col) => ({
        wch: col.width || 20,
      }));

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Item Rates",
      );

      const excelBuffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      });

      fileName = `inventory-item-rates-${new Date()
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

    // 8. Build email content
    const plainMessage = String(message || "").trim();

    const defaultMessage =
      "Please find the Item Rate report for your review.";

    const emailText = [
      plainMessage || defaultMessage,
      "",
      `Total item rates: ${reportRows.length}`,
      attachExcel
        ? `Attachment: ${fileName}`
        : "No Excel attachment included.",
      "",
      "Regards,",
      "Inventory Management Team",
    ].join("\n");

    const safeMessage = escapeHtml(
      plainMessage || defaultMessage,
    ).replace(/\r\n|\r|\n/g, "<br>");

    const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Item Rate Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total item rates:</strong>
          ${reportRows.length}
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

    // 9. Send email
    const result = await sendEmail({
      to: recipientEmails.join(", "),
      subject: String(subject).trim(),
      text: emailText,
      html: emailHtml,
      attachments,
    });

    // 10. Return result
    return NextResponse.json({
      success: true,
      message: result.queued
        ? "Item Rate email report added to the queue."
        : "Item Rate email report sent successfully.",
      status: result.status,
      queued: result.queued,
      sent: result.sent,
      queueId: result.queueId,
      recipients: recipientEmails,
      itemRateCount: reportRows.length,
      attachmentIncluded: attachments.length > 0,
      fileName,
      filters: {
        query,
        createdFrom: filters?.createdFrom || "",
        createdTo: filters?.createdTo || "",
        updatedFrom: filters?.updatedFrom || "",
        updatedTo: filters?.updatedTo || "",
        applicableFromDateFrom:
          filters?.applicableFromDateFrom || "",
        applicableFromDateTo:
          filters?.applicableFromDateTo || "",
        applicableToDateFrom:
          filters?.applicableToDateFrom || "",
        applicableToDateTo:
          filters?.applicableToDateTo || "",
      },
    });
  } catch (error) {
    console.error("[ITEM_RATE_EMAIL_REPORT]", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.message ||
          "Failed to generate or send the Item Rate report.",
      },
      { status: 500 },
    );
  }
}
