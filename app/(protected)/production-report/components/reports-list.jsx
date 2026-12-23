"use client";

import { useCallback, useMemo, useState } from "react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import {
  Ellipsis,
  Eye,
  FileSpreadsheet,
  FileText,
  Info,
  Loader2,
  Search,
  Settings2,
  Star,
  Trash2,
  X,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridColumnVisibility } from "@/components/ui/data-grid-column-visibility";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// Stable empty array so memo dependencies don't change while data loads.
const EMPTY_ARRAY = [];

// This page only lists production reports.
const IS_PRODUCTION = true;

const GROUPED_REPORT_NAME = "production data grouped by machine";
const GROUPED_REPORT_URL = "/production-report/production-group";

// =======================================================
// TOAST HELPERS
// =======================================================

const showSuccess = (message, id) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success" close={false}>
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { id, position: "top-center" },
  );
};

const showError = (message, id) => {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={true}
        onClose={() => toast.dismiss(t)}
      >
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { id, position: "top-center" },
  );
};

// =======================================================
// HELPERS
// =======================================================

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
};

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
};

const parseCustomFields = (value) => {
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
};

const formatFieldLabel = (key) =>
  String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatUnitValue = (item) => {
  const unitName = item?.UnitName || item?.unitName || "";

  const abbreviation =
    item?.abbreviation ||
    item?.unitAbbreviation ||
    item?.UnitAbbreviation ||
    item?.UnitAbbr ||
    "";

  if (unitName && abbreviation) {
    return `${unitName} (${abbreviation})`;
  }

  return unitName || abbreviation || item?.Unitid || "-";
};

const getRelationName = (value, keys = []) => {
  if (value === null || value === undefined || value === "") return "-";

  if (typeof value !== "object") return String(value);

  for (const key of keys) {
    if (value[key] !== undefined && value[key] !== null) {
      return String(value[key]);
    }
  }

  return "-";
};

const getProductionShift = (item) => {
  const name = getRelationName(item.shift, [
    "shiftName",
    "name",
    "ShiftName",
    "shift",
    "label",
  ]);

  return name !== "-" ? name : item.shiftName || "-";
};

const getProductionPeople = (value) => {
  if (!value) return "-";

  const values = Array.isArray(value) ? value : [value];

  return (
    values
      .map((person) =>
        typeof person === "object"
          ? person.name || person.staffName || person.departmentName || "-"
          : String(person),
      )
      .filter((name) => name !== "-")
      .join(", ") || "-"
  );
};

const getDepartmentNames = (row) =>
  getProductionPeople(
    row?.departmentNames || row?.departments || row?.department,
  );

const getStaffNames = (row) =>
  getProductionPeople(row?.staffNames || row?.staff || row?.staffs);

const getUnitAbbreviation = (unit) =>
  unit?.abbreviation ||
  unit?.unitAbbreviation ||
  unit?.UnitAbbreviation ||
  unit?.UnitAbbr ||
  "";

const getDisplayQuantity = (row, unit) => {
  const quantities = row?.displayQuantities;

  if (!quantities || typeof quantities !== "object" || Array.isArray(quantities)) {
    return "-";
  }

  const value = quantities[String(unit?.id ?? unit?.unitId ?? "")];

  if (value === undefined || value === null || value === "") {
    return "-";
  }

  const abbreviation = getUnitAbbreviation(unit);

  return `${value}${abbreviation ? ` ${abbreviation}` : ""}`;
};

const getProductionReportCellValue = (row, columnId, units = []) => {
  switch (columnId) {
    case "shiftName":
    case "shift":
      return row?.shift?.name || row?.shift?.shiftName || row?.shiftName || "-";

    case "machineName":
      return row?.machine?.machineName || row?.machineName || "-";

    case "machineNumber":
      return row?.machine?.machineNumber || row?.machineNumber || "-";

    case "itemName":
      return row?.item?.ItemName || row?.itemName || row?.ItemName || "-";

    case "Quantity":
    case "quantity":
    case "productionQuantity":
    case "primaryQuantity": {
      const quantity = row?.productionQuantity ?? row?.quantity;

      const abbreviation =
        getUnitAbbreviation(row?.unit) ||
        getUnitAbbreviation(row?.item?.unit) ||
        row?.unitAbbreviation ||
        row?.UnitAbbreviation ||
        row?.UnitAbbr ||
        "";

      return quantity == null
        ? "-"
        : `${quantity}${abbreviation ? ` ${abbreviation}` : ""}`;
    }

    case "departmentNames":
    case "department":
      return getDepartmentNames(row);

    case "staffNames":
    case "staff":
      return getStaffNames(row);

    default: {
      if (columnId.startsWith("displayQuantities.")) {
        const unitId = columnId.substring("displayQuantities.".length);

        const unit = units.find(
          (entry) => String(entry.id ?? entry.unitId) === unitId,
        );

        return unit
          ? getDisplayQuantity(row, unit)
          : row?.displayQuantities?.[unitId] ?? "-";
      }

      return "-";
    }
  }
};

const formatGenericValue = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "-";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const sanitizeFilename = (name) =>
  String(name || "report")
    .trim()
    .replace(/[<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, "_") || "report";

const isGroupedProductionReport = (item) =>
  item.name?.trim().toLowerCase() === GROUPED_REPORT_NAME;

// =======================================================
// DATE RANGE HELPERS
// =======================================================

const PRODUCTION_DATE_OPTIONS = [
  { label: "Today", value: "today" },
  { label: "Yesterday", value: "yesterday" },
  { label: "Last 7 Days", value: "last7days" },
  { label: "Last 30 Days", value: "last30days" },
  { label: "Last Month", value: "lastmonth" },
  { label: "Previous Month", value: "previousmonth" },
  { label: "Last 12 Months", value: "last12months" },
  { label: "Any Time", value: "all" },
  { label: "Custom Date", value: "custom" },
];

const formatDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const getDateKey = (value) => {
  if (!value) return "";

  // Preserve the stored calendar date for date-only database values.
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : formatDateKey(date);
};

const getProductionDateRange = (preset, customFrom, customTo) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const end = new Date(today);
  let start = null;

  switch (preset) {
    case "today":
      start = new Date(today);
      break;

    case "yesterday":
      start = new Date(today);
      start.setDate(start.getDate() - 1);
      end.setDate(end.getDate() - 1);
      break;

    case "last7days":
      start = new Date(today);
      start.setDate(start.getDate() - 6);
      break;

    case "last30days":
      start = new Date(today);
      start.setDate(start.getDate() - 29);
      break;

    case "lastmonth":
    case "previousmonth":
      start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      end.setDate(0);
      break;

    case "last12months":
      start = new Date(today);
      start.setDate(1);
      start.setMonth(start.getMonth() - 11);
      break;

    case "custom":
      return { from: customFrom || "", to: customTo || "" };

    case "all":
    default:
      return { from: "", to: "" };
  }

  return { from: formatDateKey(start), to: formatDateKey(end) };
};

const hasFilterValue = (v) => v !== undefined && v !== null && v !== "";

// Dynamic preset (if user picked one) -> otherwise the date range saved in the template
const getEffectiveProductionRange = (filters = {}) => {
  const dateFilter = filters.productionDateFilter;

  if (dateFilter?.preset && dateFilter.preset !== "all") {
    return getProductionDateRange(
      dateFilter.preset,
      dateFilter.from,
      dateFilter.to,
    );
  }

  return {
    from: filters.productionFrom || filters.productionDateFrom || "",
    to: filters.productionTo || filters.productionDateTo || "",
  };
};

const filterProductionRowsByDate = (rows, filters) => {
  const { from, to } = getEffectiveProductionRange(filters);
  if (!from && !to) return rows;

  return rows.filter((item) => {
    const date = getDateKey(item.productionDate || item.date);
    if (!date) return false;
    if (from && date < from) return false;
    if (to && date > to) return false;
    return true;
  });
};

// =======================================================
// MODULE REPORT CONFIG
// =======================================================

const PRODUCTION_REPORT_CONFIG = {
  label: "Production",
  endpoint: "/api/production",
  defaultColumns: [
    "productionDate",
    "shift",
    "itemName",
    "productionQuantity",
    "unitName",
    "department",
    "staff",
    "remarks",
  ],
  columnMap: {
    productionDate: {
      label: "Date",
      format: (item) => formatDate(item.productionDate || item.date),
    },
    shift: {
      label: "Shift",
      format: getProductionShift,
    },
    itemName: {
      label: "Item",
      format: (item) =>
        item.itemName ||
        item.ItemName ||
        item.item?.ItemName ||
        item.item?.itemName ||
        "-",
    },
    productionQuantity: {
      label: "Qty",
      format: (item) => Number(item.productionQuantity ?? 0),
    },
    unitName: {
      label: "Unit",
      format: (item) =>
        item.unitName ||
        item.UnitName ||
        item.unit?.unitName ||
        item.unit?.UnitName ||
        "-",
    },
    department: {
      label: "Department",
      format: (item) =>
        getProductionPeople(
          item.departmentNames || item.departments || item.department,
        ),
    },
    staff: {
      label: "Staff",
      format: (item) =>
        getProductionPeople(item.staffNames || item.staff || item.staffs),
    },
    remarks: {
      label: "Remark",
      format: (item) => item.remarks || "-",
    },
  },
};

const MODULE_CONFIG_MAP = {
  production: PRODUCTION_REPORT_CONFIG,

  productiondata: { ...PRODUCTION_REPORT_CONFIG, label: "Production Data" },

  productionitem: {
    label: "Production Item",
    endpoint: "/api/inventory/item-master",
    defaultColumns: [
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
      "Address",
      "Pnumber",
      "Innumber",
      "Homephone",
      "status",
      "createdAt",
      "createdByName",
      "updatedAt",
      "updatedByName",
    ],
    columnMap: {
      id: {
        label: "Id",
        format: (item) => item.id || "-",
      },
      ItemName: {
        label: "Item Name",
        format: (item) => item.ItemName || item.itemName || "-",
      },
      SKU: {
        label: "S K U",
        format: (item) => item.SKU || "-",
      },
      Barcode: {
        label: "Barcode",
        format: (item) => item.Barcode || "-",
      },
      UnitName: {
        label: "Unit",
        format: (item) => formatUnitValue(item.unit || item),
      },
      DisplayUnitids: {
        label: "Display Units",
        format: (item) =>
          item.DisplayUnitNames ||
          item.displayUnitNames ||
          (Array.isArray(item.DisplayUnitids)
            ? item.DisplayUnitids.join(", ")
            : item.DisplayUnitids || "-"),
      },
      GroupName: {
        label: "Group Name",
        format: (item) => item.GroupName || "-",
      },
      openingBalance: {
        label: "Opening Balance",
        format: (item) => item.openingBalance ?? 0,
      },
      WarehouseName: {
        label: "Warehouse Name",
        format: (item) => item.WarehouseName || "-",
      },
      MachineName: {
        label: "Machine Name",
        format: (item) => item.MachineName || "-",
      },
      ItemConditionName: {
        label: "Item Condition Name",
        format: (item) => item.ItemConditionName || "-",
      },
      brands: {
        label: "Brands",
        format: (item) =>
          Array.isArray(item.brands)
            ? item.brands
              .map(
                (entry) =>
                  entry.brand?.brandName ||
                  entry.brand?.manufacturerName ||
                  entry.brandName ||
                  entry.manufacturerName ||
                  entry.ItemBrandid ||
                  "-",
              )
              .filter((value) => value !== "-")
              .join(", ") || "-"
            : "-",
      },
      brandRestockLevels: {
        label: "Brand Restock Levels",
        format: (item) =>
          Array.isArray(item.brands) && item.brands.length
            ? item.brands
              .map(
                (e) =>
                  `${e.brand?.brandName || e.brand?.manufacturerName || "Brand"}: ${e.RestockLevel ?? "-"}`,
              )
              .join(" | ")
            : "-",
      },
      RestockLevelType: {
        label: "Restock Level Type",
        format: (item) => item.RestockLevelType || "-",
      },
      ApplicableForRelocateLevel: {
        label: "Applicable For Relocate Level",
        format: (item) => (item.ApplicableForRelocateLevel ? "Yes" : "No"),
      },
      RelocateLevel: {
        label: "Relocate Level",
        format: (item) => item.RelocateLevel ?? "-",
      },
      rather: {
        label: "Rather",
        format: (item) => item.rather ?? "-",
      },
      Tax1: {
        label: "Tax1",
        format: (item) => item.Tax1 ?? "-",
      },
      Tax2: {
        label: "Tax2",
        format: (item) => item.Tax2 ?? "-",
      },
      Description: {
        label: "Description",
        format: (item) => item.Description || "-",
      },
      isDefault: {
        label: "Is Default",
        format: (item) => (item.isDefault ? "Yes" : "No"),
      },
      Address: {
        label: "Address",
        format: (item) => item.Address || "-",
      },
      Pnumber: {
        label: "Pnumber",
        format: (item) => item.Pnumber || "-",
      },
      Innumber: {
        label: "Innumber",
        format: (item) => item.Innumber || "-",
      },
      Homephone: {
        label: "Homephone",
        format: (item) => item.Homephone || "-",
      },
      status: {
        label: "Status",
        format: (item) =>
          typeof item.status === "boolean"
            ? item.status
              ? "Active"
              : "Inactive"
            : item.status || "-",
      },
      createdAt: {
        label: "Created Date",
        format: (item) => formatDate(item.createdAt),
      },
      createdByName: {
        label: "Createby",
        format: (item) => item.createdByName || item.createby || "-",
      },
      updatedAt: {
        label: "Updated Date",
        format: (item) => formatDate(item.updatedAt),
      },
      updatedByName: {
        label: "Updateby",
        format: (item) => item.updatedByName || item.updateby || "-",
      },
    },
  },
};

const PRODUCTION_MODULES = new Set(["production", "productiondata"]);

const normalizeModuleName = (moduleName) =>
  String(moduleName || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const getModuleConfig = (moduleName) =>
  MODULE_CONFIG_MAP[normalizeModuleName(moduleName)] || null;

const getProductionItemName = (item) =>
  String(
    item.itemName ||
    item.ItemName ||
    item.item?.ItemName ||
    item.item?.itemName ||
    "",
  ).trim();

// =======================================================
// FILTER HELPERS
// =======================================================

const IGNORED_FILTER_VALUES = new Set(["", "all", "undefined", "null", "none"]);

// Accepts array / single value / "all" and returns a clean unique list
const getFilterValues = (filters, keys) => {
  for (const key of keys) {
    const raw = filters?.[key];
    if (raw === undefined || raw === null) continue;

    const list = [
      ...new Set(
        (Array.isArray(raw) ? raw : [raw])
          .map((v) => String(v ?? "").trim())
          .filter((v) => !IGNORED_FILTER_VALUES.has(v.toLowerCase())),
      ),
    ];

    if (list.length) return list;
  }
  return [];
};

const appendList = (params, key, values) =>
  values.forEach((value) => params.append(key, String(value)));

const PRODUCTION_BADGE_FILTERS = [
  { keys: ["shiftIds", "shift"], label: "Shifts" },
  { keys: ["machineIds", "machine"], label: "Machines" },
  { keys: ["itemIds", "item"], label: "Items" },
  { keys: ["departmentIds", "departments"], label: "Departments" },
  { keys: ["staffIds", "staff"], label: "Staff" },
];

const rangeBadge = (label, from, to) =>
  `${label}: ${from || "..."} - ${to || "..."}`;

const extractFilterBadges = (filterOptions, userLabels = {}) => {
  if (!filterOptions || typeof filterOptions !== "object") return [];

  const badges = [];

  const search = String(
    filterOptions.search ?? filterOptions.query ?? "",
  ).trim();

  const status = String(filterOptions.status ?? "all").toLowerCase();

  if (search) badges.push(`Search: "${search}"`);

  if (status && status !== "all") {
    badges.push(`Status: ${status === "active" ? "Active" : "Inactive"}`);
  }

  if (Array.isArray(filterOptions.groupIds) && filterOptions.groupIds.length) {
    badges.push(`Item Groups: ${filterOptions.groupIds.length} selected`);
  }

  if (filterOptions.applicableFromDate || filterOptions.applicableFromDateTo) {
    badges.push(
      rangeBadge(
        "Applicable From",
        filterOptions.applicableFromDate,
        filterOptions.applicableFromDateTo,
      ),
    );
  }

  if (filterOptions.applicableToDate || filterOptions.applicableToDateTo) {
    badges.push(
      rangeBadge(
        "Applicable To",
        filterOptions.applicableToDate,
        filterOptions.applicableToDateTo,
      ),
    );
  }

  if (filterOptions.createdFrom || filterOptions.createdTo) {
    badges.push(
      rangeBadge("Created", filterOptions.createdFrom, filterOptions.createdTo),
    );
  }

  const createdByIds = getFilterValues(filterOptions, ["createdBy"]);
  if (createdByIds.length) {
    badges.push(
      `Created By: ${createdByIds.map((id) => userLabels[id] || id).join(", ")}`,
    );
  }

  if (filterOptions.updatedFrom || filterOptions.updatedTo) {
    badges.push(
      rangeBadge("Updated", filterOptions.updatedFrom, filterOptions.updatedTo),
    );
  }

  const updatedByIds = getFilterValues(filterOptions, ["updatedBy"]);
  if (updatedByIds.length) {
    badges.push(
      `Updated By: ${updatedByIds.map((id) => userLabels[id] || id).join(", ")}`,
    );
  }

  const restock = String(filterOptions.restockFilter ?? "all");
  if (restock === "true" || restock === "false") {
    badges.push(`Applicable for Restock: ${restock === "true" ? "Yes" : "No"}`);
  }

  const rMin = filterOptions.restockLevelMin;
  const rMax = filterOptions.restockLevelMax;
  if (hasFilterValue(rMin) || hasFilterValue(rMax)) {
    badges.push(
      `Restock Level: ${hasFilterValue(rMin) ? rMin : "Any"} - ${hasFilterValue(rMax) ? rMax : "Any"}`,
    );
  }

  const cFrom = filterOptions.closingBalanceFrom;
  const cTo = filterOptions.closingBalanceTo;
  if (hasFilterValue(cFrom) || hasFilterValue(cTo)) {
    badges.push(
      `Closing Balance: ${hasFilterValue(cFrom) ? cFrom : "Any"} - ${hasFilterValue(cTo) ? cTo : "Any"}`,
    );
  }

  if (filterOptions.productionFrom || filterOptions.productionTo) {
    badges.push(
      rangeBadge(
        "Production Date",
        filterOptions.productionFrom,
        filterOptions.productionTo,
      ),
    );
  }

  const dateFilter = filterOptions.productionDateFilter;

  if (dateFilter?.preset && dateFilter.preset !== "all") {
    const selectedOption = PRODUCTION_DATE_OPTIONS.find(
      (option) => option.value === dateFilter.preset,
    );

    if (dateFilter.preset === "custom") {
      badges.push(rangeBadge("Production Date", dateFilter.from, dateFilter.to));
    } else if (selectedOption) {
      badges.push(`Production Date: ${selectedOption.label}`);
    }
  }

  PRODUCTION_BADGE_FILTERS.forEach(({ keys, label }) => {
    const values = getFilterValues(filterOptions, keys);

    if (values.length) {
      badges.push(`${label}: ${values.length} selected`);
    }
  });

  return badges;
};

// =======================================================
// EXPORT COLUMNS
// =======================================================

const PRODUCTION_LABELS = {
  productionDate: "Date",
  date: "Date",
  shiftName: "Shift Name",
  shift: "Shift Name",
  machineName: "Machine Name",
  machineNumber: "Machine Number",
  machineCode: "Machine Code",
  itemName: "Item",
  Quantity: "Quantity",
  quantity: "Quantity",
  productionQuantity: "Quantity",
  primaryQuantity: "Quantity",
  departmentNames: "Department Names",
  department: "Department Names",
  staffNames: "Staff Names",
  staff: "Staff Names",
  remarks: "Remark",
  createdAt: "Created At",
  createdByName: "Created By Name",
  updatedAt: "Updated At",
  updatedByName: "Updated By Name",
};

// Distinct display units found on the production rows
const collectProductionUnits = (rows) => {
  const unitsMap = new Map();

  rows.forEach((row) => {
    const displayUnits = [
      ...(Array.isArray(row?.displayUnits) ? row.displayUnits : []),
      ...(Array.isArray(row?.item?.displayUnits) ? row.item.displayUnits : []),
    ];

    displayUnits.forEach((unit) => {
      const unitId = unit?.id || unit?.unitId || unit?.Unitid;

      if (unitId !== null && unitId !== undefined) {
        unitsMap.set(String(unitId), { ...unit, id: String(unitId) });
      }
    });
  });

  return [...unitsMap.values()];
};

// Created By / Updated By columns of the Production Item module
const resolveAuditColumn = (colId, userLabels) => {
  const isCreated = ["createdByName", "createby"].includes(colId);
  const isUpdated = ["updatedByName", "updateby"].includes(colId);

  if (!isCreated && !isUpdated) return null;

  const [nameKey, idKeys, shortKey, longLabel, shortLabel] = isCreated
    ? ["createdByName", ["createdBy", "createby"], "createby", "Createby", "Created By"]
    : ["updatedByName", ["updatedBy", "updateby"], "updateby", "Updateby", "Updated By"];

  return {
    id: colId,
    label: colId === shortKey ? shortLabel : longLabel,
    getValue: (row) => {
      const userId = row?.[idKeys[0]] ?? row?.[idKeys[1]];

      return (
        row?.[nameKey] ||
        userLabels[String(userId)] ||
        (userId ? String(userId) : "-")
      );
    },
  };
};

const resolveProductionColumn = (colId, columnMap, productionUnits) => {
  if (colId.startsWith("displayQuantities.")) {
    const unitId = colId.substring("displayQuantities.".length);

    const unit = productionUnits.find((entry) => String(entry.id) === unitId);

    return {
      id: colId,
      label: unit
        ? `Display Quantity (${getUnitAbbreviation(unit) || unit.unitName || "Unit"})`
        : `Display Quantity (${unitId})`,
      getValue: (row) =>
        getProductionReportCellValue(row, colId, productionUnits),
    };
  }

  return {
    id: colId,
    label:
      PRODUCTION_LABELS[colId] ||
      columnMap[colId]?.label ||
      formatFieldLabel(colId),

    getValue: (row) => {
      if (colId === "productionDate" || colId === "date") {
        return formatDate(row?.productionDate || row?.date);
      }

      if (colId === "remarks") {
        return row?.remarks || "-";
      }

      if (colId === "createdAt" || colId === "updatedAt") {
        return formatDate(row?.[colId]);
      }

      if (colId === "createdByName" || colId === "updatedByName") {
        return row?.[colId] || "-";
      }

      return getProductionReportCellValue(row, colId, productionUnits);
    },
  };
};

const resolveExportColumns = (report, rows, moduleConfig, userLabels = {}) => {
  const columnMap = moduleConfig?.columnMap || {};
  const normalizedModule = normalizeModuleName(report?.moduleName);
  const isProductionModule = PRODUCTION_MODULES.has(normalizedModule);

  const savedCols = Array.isArray(report?.columns)
    ? report.columns.filter((id) => id && id !== "select" && id !== "actions")
    : [];

  let colIds = savedCols;

  if (!colIds.length && moduleConfig?.defaultColumns?.length) {
    colIds = moduleConfig.defaultColumns;
  }

  if (!colIds.length && rows.length > 0) {
    colIds = Object.keys(rows[0]).filter(
      (key) =>
        key !== "deletedAt" &&
        key !== "customFields" &&
        key !== "createby" &&
        key !== "updateby" &&
        typeof rows[0][key] !== "object",
    );
  }

  const productionUnits = isProductionModule ? collectProductionUnits(rows) : [];

  return colIds.map((colId) => {
    if (colId.startsWith("customFields.")) {
      const cfKey = colId.slice("customFields.".length);

      return {
        id: colId,
        label: formatFieldLabel(cfKey),
        getValue: (row) =>
          formatGenericValue(parseCustomFields(row?.customFields)[cfKey]),
      };
    }

    if (isProductionModule) {
      return resolveProductionColumn(colId, columnMap, productionUnits);
    }

    if (normalizedModule === "productionitem") {
      const auditColumn = resolveAuditColumn(colId, userLabels);
      if (auditColumn) return auditColumn;
    }

    if (columnMap[colId]) {
      return {
        id: colId,
        label: columnMap[colId].label,
        getValue: (row) => columnMap[colId].format(row),
      };
    }

    return {
      id: colId,
      label: formatFieldLabel(colId),
      getValue: (row) => {
        if (colId === "status" && typeof row?.[colId] === "boolean") {
          return row[colId] ? "Active" : "Inactive";
        }

        if ((colId === "createdAt" || colId === "updatedAt") && row?.[colId]) {
          return formatDate(row[colId]);
        }

        return formatGenericValue(row?.[colId]);
      },
    };
  });
};

// =======================================================
// TABLE HELPERS
// =======================================================

const sortHeader =
  (title) =>
    ({ column }) => (
      <DataGridColumnHeader title={title} column={column} visibility />
    );

const textMeta = (headerTitle, skeletonClass = "h-7 w-24") => ({
  headerTitle,
  skeleton: <Skeleton className={skeletonClass} />,
});

const resetPageIndex = (prev) => ({ ...prev, pageIndex: 0 });

const ReportsList = () => {
  const queryClient = useQueryClient();
  const router = useRouter();

  // Table & filter state
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState([{ id: "createdAt", desc: false }]);
  const [columnVisibility, setColumnVisibility] = useState({});

  const [searchInput, setSearchInput] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [visibilityFilter] = useState("all");
  const [productionDateFilters] = useState({});

  // Row action states
  const [exportingState, setExportingState] = useState({
    id: null,
    type: null, // "excel" | "pdf"
  });

  // Preview dialog
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewReport, setPreviewReport] = useState(null);
  const [previewData, setPreviewData] = useState({
    rows: [],
    columns: [],
    loading: false,
    error: "",
  });

  // Delete dialog
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [reportToDelete, setReportToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Right-click row context menu: { x, y, item }
  const [contextMenu, setContextMenu] = useState(null);

  // ===================================================
  // FETCH SAVED REPORT TEMPLATES
  // ===================================================

  const { data: reportsResponse, isLoading } = useQuery({
    queryKey: ["saved-reports", IS_PRODUCTION],
    queryFn: async () => {
      const response = await apiFetch(
        `/api/inventory/report?isProduction=${IS_PRODUCTION}`,
      );
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to load saved reports.");
      }

      return result.data || [];
    },
    staleTime: 15000,
  });

  const { data: filterUsersData } = useQuery({
    queryKey: ["inventory-filter-users"],
    queryFn: async () => {
      const response = await apiFetch("/api/inventory/filter-users");
      const result = await response.json();
      if (!response.ok || !result.success) return [];
      return result.data || [];
    },
    staleTime: 60000,
  });

  const userLabels = useMemo(() => {
    const map = {};
    (filterUsersData || []).forEach((user) => {
      if (user?.id) {
        map[String(user.id)] = user.name || user.email || String(user.id);
      }
    });
    return map;
  }, [filterUsersData]);

  const allReports = useMemo(
    () => reportsResponse || EMPTY_ARRAY,
    [reportsResponse],
  );

  const availableModules = useMemo(() => {
    const modules = new Set();
    allReports.forEach((item) => {
      if (item.moduleName) modules.add(item.moduleName);
    });
    return Array.from(modules).sort((a, b) => a.localeCompare(b));
  }, [allReports]);

  // ===================================================
  // CLIENT-SIDE FILTERING & SORTING
  // ===================================================

  const filteredReports = useMemo(() => {
    const keyword = searchInput.trim().toLowerCase();

    const includesKeyword = (value) =>
      String(value || "")
        .toLowerCase()
        .includes(keyword);

    const filtered = allReports.filter((report) => {
      if (moduleFilter !== "all" && report.moduleName !== moduleFilter) {
        return false;
      }

      if (visibilityFilter === "personal" && report.isPublic) {
        return false;
      }

      if (visibilityFilter === "public" && !report.isPublic) {
        return false;
      }

      if (keyword) {
        return (
          includesKeyword(report.name) ||
          includesKeyword(report.description) ||
          includesKeyword(report.moduleName) ||
          includesKeyword(report.createdByName)
        );
      }

      return true;
    });

    const activeSort = sorting?.[0];
    if (!activeSort?.id) return filtered;

    const dir = activeSort.desc ? -1 : 1;
    const field = activeSort.id;

    return [...filtered].sort((a, b) => {
      if (field === "createdAt" || field === "updatedAt") {
        const aTime = new Date(a[field] || 0).getTime();
        const bTime = new Date(b[field] || 0).getTime();
        return (aTime - bTime) * dir;
      }

      if (field === "isPublic" || field === "isDefault") {
        return (Number(Boolean(a[field])) - Number(Boolean(b[field]))) * dir;
      }

      const aVal = String(a[field] ?? "").toLowerCase();
      const bVal = String(b[field] ?? "").toLowerCase();
      return aVal.localeCompare(bVal) * dir;
    });
  }, [allReports, moduleFilter, visibilityFilter, searchInput, sorting]);

  const paginatedReports = useMemo(() => {
    const start = pagination.pageIndex * pagination.pageSize;
    return filteredReports.slice(start, start + pagination.pageSize);
  }, [filteredReports, pagination.pageIndex, pagination.pageSize]);

  // ===================================================
  // REPORT DATA
  // ===================================================

  const fetchReportDataset = useCallback(
    async (report) => {
      const moduleConfig = getModuleConfig(report?.moduleName);

      if (!moduleConfig?.endpoint) {
        throw new Error(
          `Export endpoint is not configured for module "${report?.moduleName || "Unknown"}".`,
        );
      }

      const filters = report.filterOptions || {};
      const normalizedModule = normalizeModuleName(report.moduleName);
      const isProductionModule = PRODUCTION_MODULES.has(normalizedModule);

      const sortList = Array.isArray(report.sortBy) ? report.sortBy : [];
      const primarySort = sortList[0];

      const sortField =
        primarySort?.id ||
        (report.sortBy && typeof report.sortBy === "object"
          ? report.sortBy.field
          : "") ||
        "createdAt";

      const sortDir =
        primarySort !== undefined
          ? primarySort.desc
            ? "desc"
            : "asc"
          : report.sortBy && typeof report.sortBy === "object"
            ? report.sortBy.order === "asc"
              ? "asc"
              : "desc"
            : "desc";

      const params = new URLSearchParams({
        page: "1",
        limit: "10000",
        query: String(filters.search ?? filters.query ?? "").trim(),
        status: String(filters.status || "all"),
        createdFrom: String(filters.createdFrom || ""),
        createdTo: String(filters.createdTo || ""),
        updatedFrom: String(filters.updatedFrom || ""),
        updatedTo: String(filters.updatedTo || ""),
        sort: sortField,
        dir: sortDir,
      });

      const createdByIds = getFilterValues(filters, ["createdBy"]);
      const updatedByIds = getFilterValues(filters, ["updatedBy"]);

      if (createdByIds.length) params.set("createdBy", createdByIds.join(","));
      if (updatedByIds.length) params.set("updatedBy", updatedByIds.join(","));

      if (normalizedModule === "productionitem") {
        params.set("isProduction", "true");

        // Same names the Production Item list page sends to the API
        const groupIds = getFilterValues(filters, ["groupIds", "itemGroupIds"]);
        if (groupIds.length) params.set("itemGroupIds", groupIds.join(","));

        params.set(
          "applicableForRestockLevel",
          String(filters.restockFilter ?? "all"),
        );

        [
          "restockLevelMin",
          "restockLevelMax",
          "closingBalanceFrom",
          "closingBalanceTo",
        ].forEach((key) => {
          if (hasFilterValue(filters[key])) params.set(key, String(filters[key]));
        });
      }

      // Production filters
      if (isProductionModule) {
        const dateRange = getEffectiveProductionRange(filters);
        params.set("productionDateFrom", dateRange.from);
        params.set("productionDateTo", dateRange.to);

        appendList(params, "shiftIds", getFilterValues(filters, ["shiftIds", "shift"]));
        appendList(params, "machineIds", getFilterValues(filters, ["machineIds", "machine"]));
        appendList(params, "itemIds", getFilterValues(filters, ["itemIds", "item"]));
        appendList(params, "departmentIds", getFilterValues(filters, ["departmentIds", "departments"]));
        appendList(params, "staffIds", getFilterValues(filters, ["staffIds", "staff"]));

        if (hasFilterValue(filters.quantityMin)) params.set("quantityMin", String(filters.quantityMin));
        if (hasFilterValue(filters.quantityMax)) params.set("quantityMax", String(filters.quantityMax));
      }

      const response = await apiFetch(
        `${moduleConfig.endpoint}?${params.toString()}`,
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || `Failed to load ${moduleConfig.label} report data.`,
        );
      }

      let rows = Array.isArray(result.data)
        ? result.data
        : Array.isArray(result.data?.rows)
          ? result.data.rows
          : Array.isArray(result.rows)
            ? result.rows
            : [];

      if (isProductionModule) {
        rows = filterProductionRowsByDate(rows, filters);

        // Sort Item name in ascending order (A-Z)
        rows = [...rows].sort((a, b) =>
          getProductionItemName(a).localeCompare(
            getProductionItemName(b),
            undefined,
            { sensitivity: "base", numeric: true },
          ),
        );
      }

      return {
        rows,
        columns: resolveExportColumns(report, rows, moduleConfig, userLabels),
        moduleConfig,
      };
    },
    [userLabels],
  );

  const getReportWithDynamicFilters = useCallback(
    (report) => {
      const isProductionReport = PRODUCTION_MODULES.has(
        normalizeModuleName(report.moduleName),
      );
      const dynamicDate = productionDateFilters[report.id];

      if (!isProductionReport || !dynamicDate) return report;

      return {
        ...report,
        filterOptions: {
          ...(report.filterOptions || {}),
          productionDateFilter: dynamicDate,
        },
      };
    },
    [productionDateFilters],
  );

  const handleExportExcel = useCallback(
    async (report) => {
      if (!report?.id || exportingState.id) return;

      const toastId = `report-excel-${report.id}`;
      try {
        setExportingState({ id: report.id, type: "excel" });

        toast.loading(`Preparing Excel for "${report.name}"...`, {
          id: toastId,
        });

        const { rows, columns } = await fetchReportDataset(report);

        if (!rows.length) {
          showError("No records matched this report's filters.", toastId);
          return;
        }

        const workbook = XLSX.utils.book_new();
        const filterBadges = extractFilterBadges(
          report.filterOptions,
          userLabels,
        );

        // Same layout as the preview popup: one flat table, saved columns only.
        const excelRows = rows.map((row) => {
          const record = {};

          columns.forEach((col) => {
            record[col.label] = col.getValue(row);
          });

          return record;
        });

        const worksheet = XLSX.utils.json_to_sheet(excelRows);

        worksheet["!cols"] = columns.map((col) => {
          const maxCellLength = excelRows.reduce(
            (maxLen, item) =>
              Math.max(maxLen, String(item[col.label] ?? "").length),
            col.label.length,
          );

          return { wch: Math.min(Math.max(maxCellLength + 4, 14), 45) };
        });

        const metaRows = [
          { Property: "Report Name", Value: report.name },
          { Property: "Module", Value: report.moduleName },
          { Property: "Description", Value: report.description || "-" },
          {
            Property: "Applied Filters",
            Value: filterBadges.length
              ? filterBadges.join(" | ")
              : "All records",
          },
          { Property: "Total Records", Value: rows.length },
          { Property: "Generated At", Value: formatDateTime(new Date()) },
        ];

        const metaSheet = XLSX.utils.json_to_sheet(metaRows);
        metaSheet["!cols"] = [{ wch: 22 }, { wch: 80 }];

        XLSX.utils.book_append_sheet(workbook, worksheet, "Report Data");
        XLSX.utils.book_append_sheet(workbook, metaSheet, "Report Info");

        const dateTag = new Date().toISOString().slice(0, 10);
        const filename = `${sanitizeFilename(report.name)}_${dateTag}.xlsx`;

        XLSX.writeFile(workbook, filename);

        showSuccess(`Exported ${rows.length} record(s) to ${filename}.`, toastId);
      } catch (error) {
        console.error("REPORT EXCEL EXPORT ERROR:", error);

        showError(error?.message || "Failed to export Excel report.", toastId);
      } finally {
        setExportingState({ id: null, type: null });
      }
    },
    [exportingState.id, fetchReportDataset, userLabels],
  );

  const handleExportPdf = useCallback(
    async (report) => {
      if (!report?.id || exportingState.id) return;

      const toastId = `report-pdf-${report.id}`;
      try {
        setExportingState({ id: report.id, type: "pdf" });

        toast.loading(`Preparing PDF for "${report.name}"...`, {
          id: toastId,
        });

        const { rows, columns } = await fetchReportDataset(report);

        if (!rows.length) {
          showError("No records matched this report's filters.", toastId);
          return;
        }

        const printWindow = window.open("", "_blank", "width=1200,height=850");

        if (!printWindow) {
          showError(
            "Please allow pop-ups in your browser to generate the PDF.",
            toastId,
          );
          return;
        }

        const filterBadges = extractFilterBadges(
          report.filterOptions,
          userLabels,
        );

        const filtersHtml = filterBadges.length
          ? filterBadges
            .map(
              (badge) =>
                `<span class="filter-pill">${escapeHtml(badge)}</span>`,
            )
            .join("")
          : `<span class="filter-pill">All records (no filters)</span>`;

        const headerHtml = columns
          .map((col) => `<th>${escapeHtml(col.label)}</th>`)
          .join("");

        const rowsHtml = rows
          .map((row) => {
            const cells = columns
              .map((col) => `<td>${escapeHtml(col.getValue(row))}</td>`)
              .join("");

            return `<tr>${cells}</tr>`;
          })
          .join("");

        printWindow.document.write(`
        <!doctype html>
        <html>
          <head>
            <title>${escapeHtml(report.name)} - PDF Report</title>
            <meta charset="utf-8" />

            <style>
              @page {
                size: landscape;
                margin: 12mm;
              }

              * {
                box-sizing: border-box;
              }

              body {
                font-family: Arial, sans-serif;
                padding: 20px;
                color: #111827;
                margin: 0;
                font-size: 11px;
              }

              .header {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                border-bottom: 2px solid #e5e7eb;
                padding-bottom: 14px;
                margin-bottom: 16px;
                gap: 16px;
              }

              .title {
                font-size: 20px;
                font-weight: 700;
                margin: 0 0 4px;
              }

              .subtitle {
                font-size: 12px;
                color: #4b5563;
                margin: 0;
              }

              .meta {
                text-align: right;
                font-size: 11px;
                color: #4b5563;
                line-height: 1.6;
              }

              .filters {
                margin-bottom: 18px;
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
                align-items: center;
              }

              .filters-label {
                font-size: 11px;
                font-weight: 600;
                color: #374151;
              }

              .filter-pill {
                display: inline-block;
                background: #f3f4f6;
                border: 1px solid #d1d5db;
                border-radius: 9999px;
                padding: 3px 8px;
                font-size: 10px;
              }

              table {
                width: 100%;
                border-collapse: collapse;
                font-size: 10px;
                table-layout: auto;
              }

              thead {
                display: table-header-group;
              }

              th,
              td {
                border: 1px solid #d1d5db;
                padding: 7px 8px;
                text-align: left;
                vertical-align: top;
                word-break: break-word;
              }

              th {
                background: #f3f4f6;
                font-weight: 700;
                color: #111827;
              }

              tbody tr:nth-child(even) {
                background: #f9fafb;
              }

              tr {
                break-inside: avoid;
              }

              @media print {
                body {
                  padding: 0;
                }
              }
            </style>
          </head>

          <body>
            <div class="header">
              <div>
                <h1 class="title">${escapeHtml(report.name)}</h1>

                <p class="subtitle">
                  Module: <strong>${escapeHtml(report.moduleName)}</strong>
                  ${report.description
            ? ` &mdash; ${escapeHtml(report.description)}`
            : ""
          }
                </p>
              </div>

              <div class="meta">
                <div><strong>Total Records:</strong> ${rows.length}</div>
                <div>
                  <strong>Generated:</strong>
                  ${escapeHtml(formatDateTime(new Date()))}
                </div>
              </div>
            </div>

            <div class="filters">
              <span class="filters-label">Filters:</span>
              ${filtersHtml}
            </div>

            <table>
              <thead>
                <tr>${headerHtml}</tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>

            <script>
              window.onload = function () {
                window.focus();
                setTimeout(function () {
                  window.print();
                }, 150);
              };
            </script>
          </body>
        </html>
      `);

        printWindow.document.close();

        showSuccess(
          `PDF print preview ready for ${rows.length} record(s). Choose "Save as PDF" in the print dialog.`,
          toastId,
        );
      } catch (error) {
        console.error("REPORT PDF EXPORT ERROR:", error);

        showError(error?.message || "Failed to generate PDF report.", toastId);
      } finally {
        setExportingState({ id: null, type: null });
      }
    },
    [exportingState.id, fetchReportDataset, userLabels],
  );

  const handleOpenPreview = useCallback(
    async (report) => {
      setPreviewReport(report);
      setPreviewOpen(true);

      setPreviewData({ rows: [], columns: [], loading: true, error: "" });

      try {
        const { rows, columns } = await fetchReportDataset(report);

        setPreviewData({ rows, columns, loading: false, error: "" });
      } catch (error) {
        setPreviewData({
          rows: [],
          columns: [],
          loading: false,
          error: error?.message || "Failed to preview report data.",
        });
      }
    },
    [fetchReportDataset],
  );

  const previewBadges = useMemo(
    () =>
      previewReport
        ? extractFilterBadges(previewReport.filterOptions, userLabels)
        : EMPTY_ARRAY,
    [previewReport, userLabels],
  );

  // ===================================================
  // DELETE
  // ===================================================

  const handleConfirmDelete = useCallback(async () => {
    if (!reportToDelete?.id || deleting) return;

    try {
      setDeleting(true);

      const response = await apiFetch("/api/inventory/report", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: reportToDelete.id }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to delete report template.");
      }

      showSuccess("Report template deleted successfully.", "report-delete");
      setDeleteDialogOpen(false);
      setReportToDelete(null);

      await queryClient.invalidateQueries({ queryKey: ["saved-reports"] });
      await queryClient.invalidateQueries({
        queryKey: ["report-templates", reportToDelete.moduleName],
      });
    } catch (error) {
      console.error("REPORT DELETE ERROR:", error);
      showError(error?.message || "Delete failed.", "report-delete");
    } finally {
      setDeleting(false);
    }
  }, [reportToDelete, deleting, queryClient]);

  // ===================================================
  // ROW ACTIONS
  // ===================================================

  const renderRowActionItems = useCallback(
    (item, { context = false } = {}) => (
      <>
        {context && isGroupedProductionReport(item) ? (
          <DropdownMenuItem onClick={() => router.push(GROUPED_REPORT_URL)}>
            <Eye className="size-4" />
            <span>View Data</span>
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem
              onClick={() =>
                void handleOpenPreview(getReportWithDynamicFilters(item))
              }
            >
              <Eye className="size-4" />
              <span>Preview Data</span>
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() =>
                void handleExportExcel(getReportWithDynamicFilters(item))
              }
            >
              <FileSpreadsheet className="size-4" />
              <span>Download Excel (.xlsx)</span>
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() =>
                void handleExportPdf(getReportWithDynamicFilters(item))
              }
            >
              <FileText className="size-4" />
              <span>Get PDF</span>
            </DropdownMenuItem>

            {item.isOwner && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    setReportToDelete(item);
                    setDeleteDialogOpen(true);
                  }}
                >
                  <Trash2 className="size-4" />
                  <span>Delete</span>
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
      </>
    ),
    [
      router,
      handleExportExcel,
      handleExportPdf,
      handleOpenPreview,
      getReportWithDynamicFilters,
    ],
  );

  const columns = useMemo(
    () => [
      {
        accessorKey: "name",
        id: "name",
        header: sortHeader("Report Name"),
        meta: textMeta("Report Name", "h-7 w-50"),
        cell: ({ row }) => {
          const item = row.original;
          const isProtected = item.isProtected;
          return (
            <div className="min-w-[250px] max-w-[500px] whitespace-normal">
              <button
                type="button"
                onClick={() => {
                  if (isGroupedProductionReport(item)) {
                    router.push(GROUPED_REPORT_URL);
                    return;
                  }

                  void handleOpenPreview(getReportWithDynamicFilters(item));
                }}
                className="flex items-center gap-1.5 text-left font-medium text-foreground hover:text-primary hover:underline hover:cursor-pointer"
              >
                <span>{item.name}</span>
                {item.isDefault && (
                  <Star className="size-3.5 shrink-0 fill-amber-500 text-amber-500" />
                )}
              </button>
              {isProtected && (
                <Badge variant="outline">
                  <ShieldAlert className="text-destructive" />
                  Built-in Report
                </Badge>
              )}
              {item.description && (
                <p
                  className="truncate text-xs text-muted-foreground"
                  title={item.description}
                >
                  {item.description}
                </p>
              )}
            </div>
          );
        },
        size: 250,
        enableHiding: true,
      },
      {
        accessorKey: "moduleName",
        id: "moduleName",
        header: sortHeader("Module"),
        meta: textMeta("Module"),
        cell: ({ row }) => (
          <Badge variant="primary" appearance="light" size="sm">
            {row.original.moduleName}
          </Badge>
        ),
        size: 140,
      },
      {
        id: "filterOptions",
        accessorFn: (row) => JSON.stringify(row.filterOptions || {}),
        header: sortHeader("Saved Filter Options"),
        meta: textMeta("Saved Filter Options", "h-7 w-52"),
        cell: ({ row }) => {
          const badges = extractFilterBadges(
            row.original.filterOptions,
            userLabels,
          );

          if (!badges.length) {
            return (
              <span className="text-xs text-muted-foreground">All records</span>
            );
          }

          return (
            <div className="flex max-w-[340px] flex-wrap gap-1 whitespace-normal">
              {badges.slice(0, 3).map((label) => (
                <Badge
                  key={label}
                  variant="outline"
                  size="xs"
                  className="font-normal"
                >
                  {label}
                </Badge>
              ))}
              {badges.length > 3 && (
                <Badge variant="secondary" size="xs">
                  +{badges.length - 3} more
                </Badge>
              )}
            </div>
          );
        },
        size: 320,
        enableSorting: false,
      },
      {
        accessorKey: "createdAt",
        id: "createdAt",
        header: sortHeader("Created Date"),
        meta: textMeta("Created Date"),
        cell: ({ row }) => formatDate(row.original.createdAt),
        size: 140,
      },
      {
        accessorKey: "createdByName",
        id: "createdByName",
        header: sortHeader("Created By"),
        meta: textMeta("Created By", "h-7 w-28"),
        cell: ({ row }) => (
          <span className="text-sm">{row.original.createdByName || "-"}</span>
        ),
        size: 160,
      },
      {
        accessorKey: "updatedAt",
        id: "updatedAt",
        header: sortHeader("Updated Date"),
        meta: textMeta("Updated Date"),
        cell: ({ row }) => formatDate(row.original.updatedAt),
        size: 140,
      },
      {
        accessorKey: "updatedByName",
        id: "updatedByName",
        header: sortHeader("Updated By"),
        meta: textMeta("Updated By", "h-7 w-28"),
        cell: ({ row }) => (
          <span className="text-sm">{row.original.updatedByName || "-"}</span>
        ),
        size: 160,
      },
      {
        id: "actions",
        header: "Actions",
        enableHiding: false,
        enableSorting: false,
        size: 220,
        cell: ({ row }) => {
          const item = row.original;

          const isExportingExcel =
            exportingState.id === item.id && exportingState.type === "excel";

          const isExportingPdf =
            exportingState.id === item.id && exportingState.type === "pdf";

          const isRowBusy = exportingState.id === item.id;

          return (
            <div className="flex flex-wrap items-center gap-1.5">
              {isGroupedProductionReport(item) ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => router.push(GROUPED_REPORT_URL)}
                >
                  <Eye className="size-3.5" />
                  <span>View Data</span>
                </Button>
              ) : (
                <>
                  {/* Excel */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5 border-emerald-500/30 bg-emerald-500/5 text-emerald-700 hover:bg-emerald-500/15 hover:text-emerald-800 dark:text-emerald-400"
                        disabled={Boolean(exportingState.id)}
                        onClick={() =>
                          void handleExportExcel(getReportWithDynamicFilters(item))
                        }
                      >
                        {isExportingExcel ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <FileSpreadsheet className="size-3.5" />
                        )}
                        <span>Excel</span>
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Download report data as Excel (.xlsx)</p>
                    </TooltipContent>
                  </Tooltip>

                  {/* PDF */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5 border-rose-500/30 bg-rose-500/5 text-rose-700 hover:bg-rose-500/15 hover:text-rose-800 dark:text-rose-400"
                        disabled={Boolean(exportingState.id)}
                        onClick={() =>
                          void handleExportPdf(getReportWithDynamicFilters(item))
                        }
                      >
                        {isExportingPdf ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <FileText className="size-3.5" />
                        )}
                        <span>PDF</span>
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Open print-ready PDF report</p>
                    </TooltipContent>
                  </Tooltip>

                  {/* More actions */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        mode="icon"
                        variant="ghost"
                        size="sm"
                        disabled={isRowBusy}
                        aria-label={`More actions for ${item.name}`}
                      >
                        <Ellipsis className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>

                    <DropdownMenuContent align="end">
                      {renderRowActionItems(item)}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [
      exportingState,
      renderRowActionItems,
      userLabels,
      getReportWithDynamicFilters,
      handleOpenPreview,
      handleExportExcel,
      handleExportPdf,
      router,
    ],
  );

  // ===================================================
  // REACT TABLE
  // ===================================================

  const table = useReactTable({
    columns,
    data: paginatedReports,
    pageCount: Math.max(
      1,
      Math.ceil(filteredReports.length / pagination.pageSize),
    ),
    state: {
      pagination,
      sorting,
      columnVisibility,
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
  });

  // Right-click on a body row -> open the same actions menu at the cursor
  const handleRowContextMenu = useCallback(
    (event) => {
      // Only react to body rows. Header right-click keeps the browser default.
      const tr = event.target.closest("tbody tr");
      if (!tr) return;

      const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
      const item = paginatedReports[rowIndex];
      if (!item) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, item });
    },
    [paginatedReports],
  );

  // ===================================================
  // TOOLBAR
  // ===================================================

  const renderToolbar = () => (
    <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <div className="relative flex-1 sm:w-[250px] sm:flex-none">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search saved reports"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPagination(resetPageIndex);
            }}
            className="w-full pl-9 pr-9"
            autoComplete="off"
          />
          {searchInput.length > 0 && (
            <button
              type="button"
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              onClick={() => {
                setSearchInput("");
                setPagination(resetPageIndex);
              }}
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Info className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <p>
              Search by report name, module, description, or creator. Use Excel
              or PDF actions to export live filtered data.
            </p>
          </TooltipContent>
        </Tooltip>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Select
          value={moduleFilter}
          onValueChange={(value) => {
            setModuleFilter(value);
            setPagination(resetPageIndex);
          }}
        >
          <SelectTrigger className="w-[160px] hover:cursor-pointer">
            <SelectValue placeholder="All Modules" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Modules</SelectItem>
            {availableModules.map((mod) => (
              <SelectItem key={mod} value={mod}>
                {mod}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <DataGridColumnVisibility
          table={table}
          trigger={
            <Button type="button" variant="outline">
              <Settings2 className="size-4" />
              Columns
            </Button>
          }
        />
      </div>
    </CardHeader>
  );

  // ===================================================
  // RENDER
  // ===================================================

  const previewActionsDisabled =
    previewData.loading ||
    Boolean(previewData.error) ||
    previewData.rows.length === 0 ||
    Boolean(exportingState.id);

  return (
    <>
      <DataGrid
        table={table}
        recordCount={filteredReports.length}
        isLoading={isLoading}
        tableLayout={{
          columnsResizable: true,
          columnsPinnable: true,
          columnsVisibility: true,
        }}
        tableClassNames={{
          edgeCell: "px-5",
        }}
      >
        <Card>
          {renderToolbar()}

          <CardTable>
            <ScrollArea
              className="w-full whitespace-nowrap rounded-md"
              onContextMenu={handleRowContextMenu}
            >
              <DataGridTable />
              <ScrollBar
                orientation="horizontal"
                className="h-2.5 bg-muted [&>div]:bg-gray-400"
              />
              <ScrollBar
                orientation="vertical"
                className="w-2.5 [&>div]:bg-gray-400"
              />
            </ScrollArea>
          </CardTable>

          <CardFooter>
            <DataGridPagination />
          </CardFooter>
        </Card>
      </DataGrid>

      {/* Right-click row menu */}
      {contextMenu && (
        <DropdownMenu
          open
          modal={false}
          onOpenChange={(open) => {
            if (!open) setContextMenu(null);
          }}
        >
          <DropdownMenuTrigger asChild>
            <span
              aria-hidden
              className="pointer-events-none fixed size-0"
              style={{ left: contextMenu.x, top: contextMenu.y }}
            />
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="start"
            side="bottom"
            sideOffset={0}
            className="min-w-44"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            {renderRowActionItems(contextMenu.item, { context: true })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* PREVIEW REPORT DATA DIALOG */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="w-[95vw] max-w-[1000px] max-h-[90vh] flex flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b border-border px-6 py-4 mb-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <span>{previewReport?.name || "Report Preview"}</span>
                  {previewReport?.moduleName && (
                    <Badge variant="primary" appearance="light" size="sm">
                      {previewReport.moduleName}
                    </Badge>
                  )}
                </DialogTitle>
                <DialogDescription className="mt-1 text-xs">
                  {previewReport?.description ||
                    "Live dataset generated using this saved report's filter options and columns."}
                </DialogDescription>
              </div>
              {!previewData.loading && !previewData.error && (
                <Badge variant="secondary" size="sm">
                  {previewData.rows.length}{" "}
                  {previewData.rows.length === 1 ? "record" : "records"}
                </Badge>
              )}
            </div>
          </DialogHeader>

          <DialogBody className="grow min-h-0 overflow-hidden p-6 space-y-4">
            {previewReport && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                <span className="font-medium text-muted-foreground mr-1">
                  Filters:
                </span>
                {previewBadges.length > 0 ? (
                  previewBadges.map((badge) => (
                    <Badge
                      key={badge}
                      variant="outline"
                      size="xs"
                      className="bg-background font-normal"
                    >
                      {badge}
                    </Badge>
                  ))
                ) : (
                  <span className="text-muted-foreground">
                    All records (no filters)
                  </span>
                )}
              </div>
            )}

            {previewData.loading ? (
              <div className="flex h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                <span>Loading report data...</span>
              </div>
            ) : previewData.error ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
                {previewData.error}
              </div>
            ) : previewData.rows.length === 0 ? (
              <div className="flex h-48 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
                No records match this report&apos;s saved filter options.
              </div>
            ) : (
              <ScrollArea className="h-[46vh] rounded-md border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-muted">
                    <tr className="border-b border-border">
                      {previewData.columns.map((col) => (
                        <th
                          key={col.id}
                          className="whitespace-nowrap px-3 py-2.5 font-semibold text-foreground"
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewData.rows.map((row, idx) => (
                      <tr
                        key={row.id || idx}
                        className="border-b border-border/60 last:border-0 hover:bg-muted/30"
                      >
                        {previewData.columns.map((col) => (
                          <td
                            key={col.id}
                            className="whitespace-nowrap px-3 py-2 text-foreground"
                          >
                            {col.getValue(row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ScrollBar orientation="horizontal" />
              </ScrollArea>
            )}
          </DialogBody>

          <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 py-3.5 pt-3.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewOpen(false)}
            >
              Close
            </Button>

            {previewReport && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="gap-1.5 border-emerald-500/30 bg-emerald-500/5 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400"
                  disabled={previewActionsDisabled}
                  onClick={() => void handleExportExcel(previewReport)}
                >
                  <FileSpreadsheet className="size-4" />
                  Download Excel
                </Button>

                <Button
                  type="button"
                  disabled={previewActionsDisabled}
                  onClick={() => void handleExportPdf(previewReport)}
                >
                  <FileText className="size-4" />
                  Get PDF
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DELETE REPORT CONFIRMATION */}
      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          if (deleting) return;
          setDeleteDialogOpen(open);
          if (!open) setReportToDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Report Template</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{" "}
              <span className="font-medium text-foreground">
                {reportToDelete?.name}
              </span>
              ? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => {
                setDeleteDialogOpen(false);
                setReportToDelete(null);
              }}
            >
              Cancel
            </Button>

            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting && <Loader2 className="mr-2 size-4 animate-spin" />}
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ReportsList;