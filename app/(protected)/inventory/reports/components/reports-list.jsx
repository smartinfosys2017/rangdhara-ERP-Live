"use client";

import { useCallback, useMemo, useState } from "react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import {
  Ellipsis,
  Eye,
  FileSpreadsheet,
  FileText,
  Globe,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Settings2,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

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

const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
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
  const unitName =
    item?.UnitName ||
    item?.unitName ||
    "";

  const abbreviation =
    item?.UnitAbbreviation ||
    item?.UnitAbbr ||
    item?.abbreviation ||
    "";

  if (unitName && abbreviation) {
    return `${unitName} (${abbreviation})`;
  }

  return unitName || abbreviation || item?.Unitid || "-";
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

const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return [
      ...new Set(
        value
          .map((item) => String(item ?? "").trim())
          .filter((item) => item && item.toLowerCase() !== "all"),
      ),
    ];
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === "all") return [];

    return [
      ...new Set(
        trimmed
          .split(",")
          .map((item) => item.trim())
          .filter((item) => item && item.toLowerCase() !== "all"),
      ),
    ];
  }

  return [];
};

const appendMultiParam = (params, key, values) => {
  normalizeMultiValues(values).forEach((value) => {
    params.append(key, value);
  });
};

// =======================================================
// MODULE REPORT CONFIG
// =======================================================

const WAREHOUSE_CONFIG = {
  label: "Warehouse",
  endpoint: "/api/inventory/location",
  defaultColumns: [
    "id",
    "locationName",
    "locationCode",
    "status",
    "createdAt",
    "createdByName",
    "updatedAt",
    "updatedByName",
  ],
  columnMap: {
    id: { label: "ID", format: (item) => item.id ?? "-" },
    locationName: { label: "Warehouse Name", format: (item) => item.locationName || "-", },
    locationCode: { label: "Warehouse Code", format: (item) => item.locationCode || "-", },
    status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive"), },
    createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
    createdByName: { label: "Created By", format: (item) => item.createdByName || "-", },
    updatedAt: { label: "Updated Date", format: (item) => formatDate(item.updatedAt), },
    updatedByName: { label: "Updated By", format: (item) => item.updatedByName || "-", },
  },
};

const MODULE_CONFIG_MAP = {
  warehouse: WAREHOUSE_CONFIG,
  location: WAREHOUSE_CONFIG,
  unit: {
    label: "Unit",
    endpoint: "/api/inventory/unit",
    defaultColumns: [
      "id",
      "unitName",
      "abbreviation",
      "status",
      "createdAt",
      "createdByName",
      "updatedAt",
      "updatedByName",
    ],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-" },
      unitName: { label: "Unit Name", format: (item) => item.unitName || "-" },
      abbreviation: { label: "Abbreviation", format: (item) => item.abbreviation || "-", },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive"), },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
      createdByName: { label: "Created By", format: (item) => item.createdByName || "-", },
      updatedAt: { label: "Updated Date", format: (item) => formatDate(item.updatedAt), },
      updatedByName: { label: "Updated By", format: (item) => item.updatedByName || "-", },
    },
  },
  "item": {
    label: "Item Master",
    endpoint: "/api/inventory/item-master",
    defaultColumns: [
      "id",
      "ItemName",
      "SKU",
      "Barcode",
      "UnitName",
      "GroupName",
      "status",
      "createdAt",
      "createby",
      "updatedAt",
      "updateby",
    ],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-" },
      ItemName: { label: "Item Name", format: (item) => item.ItemName || "-" },
      SKU: { label: "SKU", format: (item) => item.SKU || "-" },
      Barcode: { label: "Barcode", format: (item) => item.Barcode || "-" },
      UnitName: { label: "Unit", format: (item) => item.UnitName || item.unitName || "-" },
      DisplayUnitids: {
        label: "Display Unit",
        format: (item) =>
          Array.isArray(item.DisplayUnitNames)
            ? item.DisplayUnitNames.filter((n) => n && n !== "-").join(", ") || "-"
            : "-",
      },
      GroupName: { label: "Item Group", format: (item) => item.GroupName || "-" },
      openingBalance: { label: "Opening Balance", format: (item) => item.openingBalance ?? 0 },
      WarehouseName: { label: "Warehouse", format: (item) => item.WarehouseName || "-" },
      MachineName: { label: "Machine", format: (item) => item.MachineName || "-" },
      ItemConditionName: { label: "Item Condition", format: (item) => item.ItemConditionName || "-" },
      brands: {
        label: "Brand / Manufacturer",
        format: (item) =>
          (item.brands || [])
            .map((b) => b.brand?.brandName)
            .filter(Boolean)
            .join(", ") || "-",
      },
      brandRestockLevels: {
        label: "Brand Wise Restock Level",
        format: (item) =>
          item.RestockLevelType !== "BRAND"
            ? "-"
            : (item.brands || [])
                .map((b) =>
                  b.brand?.brandName
                    ? `${b.brand.brandName}: ${b.RestockLevel ?? "-"}`
                    : null,
                )
                .filter(Boolean)
                .join(", ") || "-",
      },
      RestockLevelType: { label: "Restock Level Type", format: (item) => item.RestockLevelType || "-" },
      ApplicableForRelocateLevel: {
        label: "Applicable for Restock",
        format: (item) => (item.ApplicableForRelocateLevel ? "Yes" : "No"),
      },
      RelocateLevel: {
        label: "Item Restock Level",
        format: (item) =>
          item.ApplicableForRelocateLevel ? item.RelocateLevel ?? "-" : "-",
      },
      rather: { label: "Rate (₹)", format: (item) => item.rather ?? "-" },
      Tax1: { label: "Tax 1", format: (item) => item.Tax1 ?? "-" },
      Tax2: { label: "Tax 2", format: (item) => item.Tax2 ?? "-" },
      Description: { label: "Description", format: (item) => item.Description || "-" },
      isDefault: { label: "Default Item", format: (item) => (item.isDefault ? "Yes" : "No") },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive") },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt) },
      createby: { label: "Created By", format: (item) => item.createdByName || item.createby || "-" },
      createdByName: { label: "Created By", format: (item) => item.createdByName || item.createby || "-" },
      updatedAt: { label: "Updated Date", format: (item) => formatDate(item.updatedAt) },
      updateby: { label: "Updated By", format: (item) => item.updatedByName || item.updateby || "-" },
      updatedByName: { label: "Updated By", format: (item) => item.updatedByName || item.updateby || "-" },
    },
  },
  "item group": {
    label: "Item Group",
    endpoint: "/api/inventory/item-groups",
    defaultColumns: ["id", "groupName", "status", "createdAt"],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-" },
      groupName: { label: "Group Name", format: (item) => item.groupName || item.name || "-", },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive"), },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
    },
  },
  "item condition": {
    label: "Item Condition",
    endpoint: "/api/inventory/product-type",
    defaultColumns: ["id", "ProductType", "status", "createdAt"],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-" },
      groupName: { label: "Group Name", format: (item) => item.ProductType || item.name || "-", },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive"), },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
    },
  },
  "brand/manufacturer": {
    label: "Brand / Manufacturer",
    endpoint: "/api/inventory/brand_manufacturer",
    defaultColumns: ["id", "brandName", "manufacturerName", "status", "createdAt", "updatedAt",],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-", },
      brandName: { label: "Brand Name", format: (item) => item.brandName || "-", },
      manufacturerName: { label: "Manufacturer Name", format: (item) => item.manufacturerName || "-", },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive"), },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
      updatedAt: { label: "Updated Date", format: (item) => formatDate(item.updatedAt), },
    },
  },
  "product type": {
    label: "Product Type",
    endpoint: "/api/inventory/product-type",
    defaultColumns: ["id", "name", "status", "createdAt"],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-" },
      name: { label: "Product Type", format: (item) => item.name || "-" },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive"), },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
    },
  },
  machine: {
    label: "Machine Master",
    endpoint: "/api/inventory/machine-master",
    defaultColumns: ["id", "machineName", "machineCode", "status", "createdAt"],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-" },
      machineName: { label: "Machine Name", format: (item) => item.machineName || "-", },
      machineCode: { label: "Machine Code", format: (item) => item.machineCode || "-", },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive"), },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
    },
  },
  "transaction type": {
    label: "Transaction Type",
    endpoint: "/api/inventory/transaction-type",
    defaultColumns: [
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
    ],
    columnMap: {
      id: { label: "ID", format: (item) => item.id ?? "-" },
      TransactionType: {
        label: "Transaction Type",
        format: (item) => item.TransactionType || item.name || "-",
      },
      name: {
        label: "Transaction Type",
        format: (item) => item.TransactionType || item.name || "-",
      },
      Description: { label: "Description", format: (item) => item.Description || "-" },
      EffectOnTransaction: {
        label: "Effect",
        format: (item) => item.EffectOnTransaction || "-",
      },
      status: { label: "Status", format: (item) => (item.status ? "Active" : "Inactive") },
      isDefault: { label: "Default", format: (item) => (item.isDefault ? "Yes" : "No") },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt) },
      createdByName: { label: "Created By", format: (item) => item.createdByName || "-" },
      updatedAt: { label: "Updated Date", format: (item) => formatDate(item.updatedAt) },
      updatedByName: { label: "Updated By", format: (item) => item.updatedByName || "-" },
    },
  },
  "item rate": {
    label: "Item Rate",
    endpoint: "/api/inventory/item-rate",
    defaultColumns: [
      "id",
      "ItemMasterid",
      "ItemGroupid",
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
    ],
    columnMap: {
      id: { label: "ID", format: (item) => item.id || "-" },
      ItemMasterid: { label: "Item", format: (item) => item.ItemMasterName || item.ItemName || item.ItemMasterid || "-" },
      ItemGroupid: { label: "Item Group", format: (item) => item.ItemGroupName || item.GroupName || item.ItemGroupid || "-" },
      BrandManufacturerid: { label: "Brand / Manufacturer", format: (item) => item.BrandManufacturerName || item.BrandManufacturerid || "-" },
      ItemConditionid: { label: "Item Condition", format: (item) => item.ItemConditionName || item.ItemConditionid || "-" },
      ApplicableFromDate: { label: "Applicable From", format: (item) => formatDate(item.ApplicableFromDate) },
      ApplicableToDate: { label: "Applicable To", format: (item) => formatDate(item.ApplicableToDate) },
      Rate: { label: "Rate", format: (item) => item.Rate ?? "-" },
      Unitid: { label: "Unit", format: (item) => item.UnitName || item.Unitid || "-" },
      Comments: { label: "Comments", format: (item) => item.Comments || "-" },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt) },
      createby: { label: "Created By", format: (item) => item.createdByName || item.createby || "-" },
      createdByName: { label: "Created By", format: (item) => item.createdByName || item.createby || "-" },
      updatedAt: { label: "Updated Date", format: (item) => formatDate(item.updatedAt) },
      updateby: { label: "Updated By", format: (item) => item.updatedByName || item.updateby || "-" },
      updatedByName: { label: "Updated By", format: (item) => item.updatedByName || item.updateby || "-" },
    },
  },
  "issue receipt": {
    label: "Issue / Receipt",
    endpoint: "/api/inventory/issue-receipt",

    defaultColumns: ["id", "ItemGroupName", "ItemMasterName", "ItemBrandName", "ItemTypeName", "TransactionTypeName", "IssueDate", "Qty", "PreviousBalance", "Price", "Particuler", "Balance", "IssueByName", "RecivedByName", "GetPassNo", "DateOfRecive", "ReciptChallanNo", "ReceiptDate", "RequisitionSupplyNo", "RequisitionSupplyDate", "PurchaseNo", "PurchaseDate", "DestinationType", "DestinationName", "FromType", "FromName", "ToType", "ToName", "UnitName", "Comment", "createdAt", "CreatedByName", "updatedAt", "UpdatedByName",],
    columnMap: {
      id: { label: "ID", format: (item) => item.id || "-", },
      ItemGroupid: { label: "Item Group", format: (item) => item.ItemGroupName || "-", },
      ItemGroupName: { label: "Item Group", format: (item) => item.ItemGroupName || item.ItemGroupid || "-", },
      ItemMasterid: { label: "Item", format: (item) => item.ItemMasterName || "-", },
      ItemMasterName: { label: "Item", format: (item) => item.ItemMasterName || item.ItemMasterid || "-", },
      ItemBrandid: { label: "Brand / Manufacturer", format: (item) => item.ItemBrandName || "-", },
      ItemBrandName: { label: "Brand / Manufacturer", format: (item) => item.ItemBrandName || item.ItemBrandid || "-", },
      ItemTypeid: { label: "Item Type", format: (item) => item.ItemTypeName || "-", },
      ItemTypeName: { label: "Item Type", format: (item) => item.ItemTypeName || item.ItemTypeid || "-", },
      TransactionTypeid: { label: "Transaction Type", format: (item) => item.TransactionTypeName || "-", },
      TransactionTypeName: { label: "Transaction Type", format: (item) => item.TransactionTypeName || item.TransactionTypeid || "-", },
      IssueDate: { label: "Issue Date", format: (item) => formatDate(item.IssueDate), },
      Qty: { label: "Quantity", format: (item) => item.Qty ?? "-", },
      PreviousBalance: { label: "Previous Balance", format: (item) => item.PreviousBalance ?? "-", },
      Price: { label: "Price", format: (item) => item.Price ?? "-", },
      Particuler: { label: "Particulars", format: (item) => item.Particuler || "-", },
      Balance: { label: "Balance", format: (item) => item.Balance ?? "-", },
      Issue_by: { label: "Issue By", format: (item) => item.IssueByName || "-", },
      IssueByName: { label: "Issue By", format: (item) => item.IssueByName || item.Issue_by || "-", },
      RecivedBy: { label: "Received By", format: (item) => item.ReceivedByName || item.RecivedByName || "-", },
      RecivedByName: { label: "Received By", format: (item) => item.ReceivedByName || item.RecivedByName || item.RecivedBy || "-", },
      GetPassNo: { label: "Get Pass No", format: (item) => item.GetPassNo || "-", },
      DateOfRecive: { label: "Date Of Receive", format: (item) => formatDate(item.DateOfRecive), },
      ReciptChallanNo: { label: "Receipt Challan No", format: (item) => item.ReciptChallanNo || "-", },
      ReceiptDate: { label: "Receipt Date", format: (item) => formatDate(item.ReceiptDate), },
      RequisitionSupplyNo: { label: "Requisition / Supply No", format: (item) => item.RequisitionSupplyNo || "-", },
      RequisitionSupplyDate: { label: "Requisition / Supply Date", format: (item) => formatDate(item.RequisitionSupplyDate), },
      PurchaseNo: { label: "Purchase No", format: (item) => item.PurchaseNo || "-", },
      PurchaseDate: { label: "Purchase Date", format: (item) => formatDate(item.PurchaseDate), },
      DestinationType: { label: "Destination Type", format: (item) => item.DestinationType || "-", },
      DestinationId: { label: "Destination", format: (item) => item.DestinationName || "-", },
      DestinationName: { label: "Destination", format: (item) => item.DestinationName || item.DestinationId || "-", },
      FromType: { label: "From Type", format: (item) => item.FromType || "-", },
      FromId: { label: "From", format: (item) => item.FromName || "-", },
      FromName: { label: "From", format: (item) => item.FromName || item.FromId || "-", },
      ToType: { label: "To Type", format: (item) => item.ToType || "-", },
      ToId: { label: "To", format: (item) => item.ToName || "-", },
      ToName: { label: "To", format: (item) => item.ToName || item.ToId || "-", },
      Unitid: { label: "Unit", format: (item) => formatUnitValue(item), },
      UnitName: { label: "Unit", format: (item) => formatUnitValue(item), },
      Comment: { label: "Comment", format: (item) => item.Comment || "-", },
      createdAt: { label: "Created Date", format: (item) => formatDate(item.createdAt), },
      createby: { label: "Created By", format: (item) => item.CreatedByName || item.createbyName || item.createby || "-", },
      createbyName: { label: "Created By", format: (item) => item.CreatedByName || item.createbyName || item.createby || "-", },
      CreatedByName: { label: "Created By", format: (item) => item.CreatedByName || item.createbyName || item.createby || "-", },
      updatedAt: { label: "Updated Date", format: (item) => formatDate(item.updatedAt), },
      updateby: { label: "Updated By", format: (item) => item.UpdatedByName || item.updatebyName || item.updateby || "-", },
      updatebyName: { label: "Updated By", format: (item) => item.UpdatedByName || item.updatebyName || item.updateby || "-", },
      UpdatedByName: { label: "Updated By", format: (item) => item.UpdatedByName || item.updatebyName || item.updateby || "-", },
    },
  },
  StockRegister: {
    label: "Stock Register",
    endpoint: "/api/inventory/invnetory-register",

    defaultColumns: [
      "id",
      "GroupName",
      "ItemName",
      "UnitMeasure",
      "Balance",
      "RestockLevel",
      "LocationQty",
      "MachineQty",
      "VendorQty",
      "AddedDate",
      "AddedBy",
      "LastUpdateDate",
      "LastUpdatedBy",
    ],

    columnMap: {
      id: {
        label: "ID",
        format: (item) => item.id || "-",
      },
      GroupName: {
        label: "Group Name",
        format: (item) => item.GroupName || "-",
      },
      ItemName: {
        label: "Item Name",
        format: (item) => item.ItemName || "-",
      },
      UnitMeasure: {
        label: "Unit Measure",
        format: (item) => item.UnitMeasure || "-",
      },
      Balance: {
        label: "Balance",
        format: (item) => item.Balance ?? 0,
      },
      RestockLevel: {
        label: "Restock Level",
        format: (item) => item.RestockLevel ?? 0,
      },
      LocationQty: {
        label: "Location Quantity",
        format: (item) => item.LocationQty ?? 0,
      },
      MachineQty: {
        label: "Machine Quantity",
        format: (item) => item.MachineQty ?? 0,
      },
      VendorQty: {
        label: "Vendor Quantity",
        format: (item) => item.VendorQty ?? 0,
      },
      AddedDate: {
        label: "Created Date",
        format: (item) => formatDate(item.AddedDate),
      },
      AddedBy: {
        label: "Created By",
        format: (item) => item.AddedBy || "-",
      },
      LastUpdateDate: {
        label: "Updated Date",
        format: (item) => formatDate(item.LastUpdateDate),
      },
      LastUpdatedBy: {
        label: "Updated By",
        format: (item) => item.LastUpdatedBy || "-",
      },
      manageQtyByLocation: {
        label: "Manage Quantity By Location",
        format: (item) =>
          Array.isArray(item.manageQtyByLocation)
            ? JSON.stringify(item.manageQtyByLocation)
            : "-",
      },
      brandWiseQty: {
        label: "Brand Wise Quantity",
        format: (item) =>
          Array.isArray(item.brandWiseQty)
            ? JSON.stringify(item.brandWiseQty)
            : "-",
      },
      latestIssueReceipt: {
        label: "Latest Issue / Receipt",
        format: (item) =>
          item.latestIssueReceipt
            ? JSON.stringify(item.latestIssueReceipt)
            : "-",
      },
    },

    filters: [
      { id: "search", label: "Search", type: "text" },
      { id: "groupId", label: "Item Group", type: "multi-select" },
      { id: "itemId", label: "Item", type: "multi-select" },
      { id: "unitId", label: "Unit", type: "multi-select" },
      { id: "status", label: "Status", type: "select" },
      { id: "createdBy", label: "Created By", type: "multi-select" },
      { id: "createdFrom", label: "Created From", type: "date" },
      { id: "createdTo", label: "Created To", type: "date" },
      { id: "updatedBy", label: "Updated By", type: "multi-select" },
      { id: "updatedFrom", label: "Updated From", type: "date" },
      { id: "updatedTo", label: "Updated To", type: "date" },
      {
        id: "balanceMin",
        label: "Minimum Balance",
        type: "number",
      },
      {
        id: "balanceMax",
        label: "Maximum Balance",
        type: "number",
      },
      {
        id: "restockLevelMin",
        label: "Minimum Restock Level",
        type: "number",
      },
      {
        id: "restockLevelMax",
        label: "Maximum Restock Level",
        type: "number",
      },
    ],
  },
  "inventory change log": {
    label: "Inventory Change Log",
    endpoint: "/api/inventory/inventroy-change-log",
    defaultColumns: [],
    columnMap: {},
  },
};

const normalizeModuleName = (moduleName) =>
  String(moduleName || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const getModuleConfig = (moduleName) => {
  const normalizedName = normalizeModuleName(moduleName);

  const matchedEntry = Object.entries(MODULE_CONFIG_MAP).find(
    ([key]) => normalizeModuleName(key) === normalizedName,
  );

  return matchedEntry?.[1] || null;
};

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

  const rateMin = filterOptions.rateMin;
  const rateMax = filterOptions.rateMax;

  if (rateMin !== "" && rateMin != null || rateMax !== "" && rateMax != null) {
    badges.push(
      `Rate: ${rateMin ?? "Any"} - ${rateMax ?? "Any"}`,
    );
  }

  if (filterOptions.applicableFromDate || filterOptions.applicableFromDateTo) {
    badges.push(
      `Applicable From: ${filterOptions.applicableFromDate || "..."} - ${filterOptions.applicableFromDateTo || "..."}`,
    );
  }

  if (filterOptions.applicableToDate || filterOptions.applicableToDateTo) {
    badges.push(
      `Applicable To: ${filterOptions.applicableToDate || "..."} - ${filterOptions.applicableToDateTo || "..."}`,
    );
  }

  if (filterOptions.createdFrom || filterOptions.createdTo) {
    badges.push(
      `Created: ${filterOptions.createdFrom || "..."} - ${filterOptions.createdTo || "..."}`,
    );
  }

  const createdByIds = normalizeMultiValues(filterOptions.createdBy);
  if (createdByIds.length > 0) {
    const names = createdByIds.map((id) => userLabels[id] || id);
    badges.push(`Created By: ${names.join(", ")}`);
  }

  if (filterOptions.updatedFrom || filterOptions.updatedTo) {
    badges.push(
      `Updated: ${filterOptions.updatedFrom || "..."} - ${filterOptions.updatedTo || "..."}`,
    );
  }

  const updatedByIds = normalizeMultiValues(filterOptions.updatedBy);
  if (updatedByIds.length > 0) {
    const names = updatedByIds.map((id) => userLabels[id] || id);
    badges.push(`Updated By: ${names.join(", ")}`);
  }
  // Issue Receipt filters
  if (
    normalizeModuleName(filterOptions.moduleName) === "issuereceipt" ||
    filterOptions.quantityMin !== undefined ||
    filterOptions.quantityMax !== undefined
  ) {
    const quantityMin = filterOptions.quantityMin;
    const quantityMax = filterOptions.quantityMax;

    if (
      (quantityMin !== "" && quantityMin != null) ||
      (quantityMax !== "" && quantityMax != null)
    ) {
      badges.push(
        `Quantity: ${quantityMin || "Any"} - ${quantityMax || "Any"}`
      );
    }

    const priceMin = filterOptions.priceMin;
    const priceMax = filterOptions.priceMax;

    if (
      (priceMin !== "" && priceMin != null) ||
      (priceMax !== "" && priceMax != null)
    ) {
      badges.push(
        `Price: ${priceMin || "Any"} - ${priceMax || "Any"}`
      );
    }

    const issueReceiptFilters = [
      ["issueById", "Issue By"],
      ["receivedById", "Received By"],
      ["transactionTypeId", "Transaction Type"],
      ["groupId", "Item Group"],
      ["itemTypeId", "Item Type"],
      ["itemId", "Item"],
    ];

    issueReceiptFilters.forEach(([key, label]) => {
      const values = filterOptions[key];

      if (Array.isArray(values) && values.length) {
        badges.push(`${label}: ${values.length} selected`);
      }
    });

    if (filterOptions.issueFrom || filterOptions.issueTo) {
      badges.push(
        `Issue Date: ${filterOptions.issueFrom || "..."} - ${filterOptions.issueTo || "..."}`
      );
    }
  }
  // Stock Register filters
  const balanceMin = filterOptions.balanceMin;
  const balanceMax = filterOptions.balanceMax;

  if (
    (balanceMin !== "" && balanceMin != null) ||
    (balanceMax !== "" && balanceMax != null)
  ) {
    badges.push(
      `Balance: ${balanceMin ?? "Any"} - ${balanceMax ?? "Any"}`
    );
  }

  const restockLevelMin = filterOptions.restockLevelMin;
  const restockLevelMax = filterOptions.restockLevelMax;

  if (
    (restockLevelMin !== "" && restockLevelMin != null) ||
    (restockLevelMax !== "" && restockLevelMax != null)
  ) {
    badges.push(
      `Restock Level: ${restockLevelMin ?? "Any"} - ${restockLevelMax ?? "Any"}`
    );
  }
  return badges;
};

const resolveExportColumns = (report, rows, moduleConfig) => {
  const columnMap = moduleConfig?.columnMap || {};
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

  return colIds.map((colId) => {
    if (colId.startsWith("customFields.")) {
      const cfKey = colId.slice("customFields.".length);
      return {
        id: colId,
        label: formatFieldLabel(cfKey),
        getValue: (row) => {
          const cf = parseCustomFields(row?.customFields);
          return formatGenericValue(cf[cfKey]);
        },
      };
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
        if (
          (colId === "createdAt" || colId === "updatedAt") &&
          row?.[colId]
        ) {
          return formatDate(row[colId]);
        }
        return formatGenericValue(row?.[colId]);
      },
    };
  });
};

// =======================================================
// COMPONENT
// =======================================================

const ReportsList = () => {
  const queryClient = useQueryClient();

  // Table & filter state
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState([{ id: "updatedAt", desc: true }]);
  const [columnVisibility, setColumnVisibility] = useState({});

  const [searchInput, setSearchInput] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [visibilityFilter, setVisibilityFilter] = useState("all");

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
  // Right-click row context menu
  const [contextMenu, setContextMenu] = useState(null); // { x, y, item }

  // ===================================================
  // FETCH SAVED REPORT TEMPLATES
  // ===================================================

  const {
    data: reportsResponse,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["saved-reports"],
    queryFn: async () => {
      const response = await apiFetch("/api/inventory/report");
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

  const allReports = useMemo(() => reportsResponse || [], [reportsResponse]);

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
        const matchesName = String(report.name || "")
          .toLowerCase()
          .includes(keyword);
        const matchesDesc = String(report.description || "")
          .toLowerCase()
          .includes(keyword);
        const matchesModule = String(report.moduleName || "")
          .toLowerCase()
          .includes(keyword);
        const matchesCreator = String(report.createdByName || "")
          .toLowerCase()
          .includes(keyword);

        if (!matchesName && !matchesDesc && !matchesModule && !matchesCreator) {
          return false;
        }
      }

      return true;
    });

    const activeSort = sorting?.[0];
    if (!activeSort?.id) return filtered;

    const dir = activeSort.desc ? -1 : 1;

    return [...filtered].sort((a, b) => {
      const field = activeSort.id;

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
  // FETCH MODULE DATA FOR A REPORT TEMPLATE
  // ===================================================

  const fetchReportDataset = useCallback(async (report) => {
    const moduleConfig = getModuleConfig(report?.moduleName);

    if (!moduleConfig?.endpoint) {
      throw new Error(
        `Export endpoint is not configured for module "${report?.moduleName || "Unknown"}".`,
      );
    }

    const filters = report.filterOptions || {};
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

    appendMultiParam(params, "createdBy", filters.createdBy);
    appendMultiParam(params, "updatedBy", filters.updatedBy);

    // Item Master filters
    if (normalizeModuleName(report.moduleName) === "item") {
      const groupIds = normalizeMultiValues(filters.groupIds);
      if (groupIds.length) params.set("groupIds", groupIds.join(","));
      if (filters.restockFilter && filters.restockFilter !== "all") {
        params.set("applicableForRestockLevel", String(filters.restockFilter));
      }
      if (filters.restockLevelMin !== undefined && filters.restockLevelMin !== "") {
        params.set("restockLevelMin", String(filters.restockLevelMin));
      }
      if (filters.restockLevelMax !== undefined && filters.restockLevelMax !== "") {
        params.set("restockLevelMax", String(filters.restockLevelMax));
      }
      if (filters.closingBalanceFrom !== undefined && filters.closingBalanceFrom !== "") {
        params.set("closingBalanceFrom", String(filters.closingBalanceFrom));
      }
      if (filters.closingBalanceTo !== undefined && filters.closingBalanceTo !== "") {
        params.set("closingBalanceTo", String(filters.closingBalanceTo));
      }
    }

    // Item Rate filters
    if (String(report.moduleName || "").trim().toLowerCase() === "item rate") {
      params.set("rateMin", String(filters.rateMin ?? ""));
      params.set("rateMax", String(filters.rateMax ?? ""));

      params.set("applicableFromDate", String(filters.applicableFromDate || ""));
      params.set("applicableFromDateTo", String(filters.applicableFromDateTo || ""));

      params.set("applicableToDate", String(filters.applicableToDate || ""));
      params.set("applicableToDateTo", String(filters.applicableToDateTo || ""));

      const groupIds = Array.isArray(filters.groupIds) ? filters.groupIds : [];

      groupIds.forEach((id) => {
        params.append("groupIds", String(id));
      });
    }
    // Issue Receipt filters
    if (normalizeModuleName(report.moduleName) === "issuereceipt") {
      params.set("quantityMin", String(filters.quantityMin ?? ""));
      params.set("quantityMax", String(filters.quantityMax ?? ""));

      params.set("priceMin", String(filters.priceMin ?? ""));
      params.set("priceMax", String(filters.priceMax ?? ""));

      params.set("issueFrom", String(filters.issueFrom ?? ""));
      params.set("issueTo", String(filters.issueTo ?? ""));

      const multiSelectFilters = [
        "issueById",
        "receivedById",
        "transactionTypeId",
        "groupId",
        "itemTypeId",
        "itemId",
      ];

      multiSelectFilters.forEach((key) => {
        const values = Array.isArray(filters[key]) ? filters[key] : [];

        values.forEach((value) => {
          params.append(key, String(value));
        });
      });
    }
    // Stock Register filters 
    if (normalizeModuleName(report.moduleName) === "stockregister") {
      params.set("addedFrom", String(filters.addedFrom || filters.createdFrom || ""));
      params.set("addedTo", String(filters.addedTo || filters.createdTo || ""));
      params.set("balanceMin", String(filters.balanceMin ?? ""));
      params.set("balanceMax", String(filters.balanceMax ?? ""));

      params.set("restockLevelMin", String(filters.restockLevelMin ?? ""));
      params.set("restockLevelMax", String(filters.restockLevelMax ?? ""));

      appendMultiParam(params, "groupId", filters.groupId);
      appendMultiParam(params, "itemId", filters.itemId);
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

    const rows = Array.isArray(result.data) ? result.data : [];
    const resolvedColumns = resolveExportColumns(report, rows, moduleConfig);

    return {
      rows,
      columns: resolvedColumns,
      moduleConfig,
    };
  }, []);

  // ===================================================
  // EXCEL EXPORT ACTION
  // ===================================================

  const handleExportExcel = useCallback(
    async (report, format = "xlsx") => {
      if (!report?.id || exportingState.id) return;

      const normalizedFormat = String(format || "xlsx").toLowerCase();
      const toastId = `report-${normalizedFormat}-${report.id}`;

      try {
        setExportingState({ id: report.id, type: normalizedFormat });
        toast.loading(
          `Preparing ${normalizedFormat.toUpperCase()} for "${report.name}"...`,
          {
            id: toastId,
          },
        );

        const { rows, columns } = await fetchReportDataset(report);

        if (!rows.length) {
          showError("No records matched this report's filters.", toastId);
          return;
        }

        const excelRows = rows.map((row) => {
          const record = {};
          columns.forEach((col) => {
            record[col.label] = col.getValue(row);
          });
          return record;
        });

        const worksheet = XLSX.utils.json_to_sheet(excelRows);

        worksheet["!cols"] = columns.map((col) => {
          const maxCellLength = excelRows.reduce((maxLen, item) => {
            const len = String(item[col.label] ?? "").length;
            return Math.max(maxLen, len);
          }, col.label.length);

          return { wch: Math.min(Math.max(maxCellLength + 4, 14), 45) };
        });

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Report Data");

        if (normalizedFormat !== "csv") {
          const filterBadges = extractFilterBadges(
            report.filterOptions,
            userLabels,
          );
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
          metaSheet["!cols"] = [{ wch: 22 }, { wch: 60 }];
          XLSX.utils.book_append_sheet(workbook, metaSheet, "Report Info");
        }

        const dateTag = new Date().toISOString().slice(0, 10);
        const filename = `${sanitizeFilename(report.name)}_${dateTag}.${normalizedFormat}`;

        XLSX.writeFile(workbook, filename, {
          bookType: normalizedFormat === "xls" ? "biff8" : normalizedFormat,
        });

        showSuccess(
          `Exported ${rows.length} record(s) to ${filename}.`,
          toastId,
        );
      } catch (error) {
        console.error("REPORT EXPORT ERROR:", error);
        showError(
          error?.message || `Failed to export ${normalizedFormat.toUpperCase()} report.`,
          toastId,
        );
      } finally {
        setExportingState({ id: null, type: null });
      }
    },
    [exportingState.id, fetchReportDataset, userLabels],
  );

  // ===================================================
  // PDF EXPORT ACTION (PRINT-TO-PDF WINDOW)
  // ===================================================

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

        const filtersHtml = filterBadges.length
          ? filterBadges
            .map(
              (badge) =>
                `<span class="filter-pill">${escapeHtml(badge)}</span>`,
            )
            .join("")
          : `<span class="filter-pill">All records (no filters)</span>`;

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
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
                  padding: 20px;
                  color: #111827;
                  margin: 0;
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
                  margin: 0 0 4px 0;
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
                  margin-bottom: 14px;
                  display: flex;
                  flex-wrap: wrap;
                  gap: 6px;
                  align-items: center;
                }
                .filters-label {
                  font-size: 11px;
                  font-weight: 600;
                  color: #374151;
                  margin-right: 4px;
                }
                .filter-pill {
                  display: inline-block;
                  background: #f3f4f6;
                  border: 1px solid #d1d5db;
                  border-radius: 9999px;
                  padding: 2px 8px;
                  font-size: 10px;
                  color: #1f2937;
                }
                table {
                  width: 100%;
                  border-collapse: collapse;
                  font-size: 11px;
                }
                thead {
                  display: table-header-group;
                }
                th, td {
                  border: 1px solid #d1d5db;
                  padding: 7px 8px;
                  text-align: left;
                  vertical-align: top;
                  word-break: break-word;
                }
                th {
                  background-color: #f3f4f6;
                  font-weight: 600;
                  color: #111827;
                }
                tbody tr:nth-child(even) {
                  background-color: #f9fafb;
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
                    ${report.description ? ` &mdash; ${escapeHtml(report.description)}` : ""}
                  </p>
                </div>
                <div class="meta">
                  <div><strong>Total Records:</strong> ${rows.length}</div>
                  <div><strong>Generated:</strong> ${escapeHtml(formatDateTime(new Date()))}</div>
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

  // ===================================================
  // PREVIEW REPORT DATA
  // ===================================================

  const handleOpenPreview = useCallback(
    async (report) => {
      setPreviewReport(report);
      setPreviewOpen(true);
      setPreviewData({
        rows: [],
        columns: [],
        loading: true,
        error: "",
      });

      try {
        const { rows, columns } = await fetchReportDataset(report);
        setPreviewData({
          rows,
          columns,
          loading: false,
          error: "",
        });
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

  // ===================================================
  // UPDATE DEFAULT / PUBLIC FLAGS & DELETE
  // ===================================================

  const handleToggleTemplateFlag = useCallback(
    async (report, field) => {
      if (!report?.id || !report?.isOwner) return;

      try {
        const response = await apiFetch("/api/inventory/report", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: report.id,
            [field]: !report[field],
          }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to update report template.");
        }

        await queryClient.invalidateQueries({ queryKey: ["saved-reports"] });
        await queryClient.invalidateQueries({
          queryKey: ["report-templates", report.moduleName],
        });

        showSuccess(
          result.message || "Report template updated.",
          "report-update",
        );
      } catch (error) {
        console.error("REPORT TOGGLE ERROR:", error);
        showError(error?.message || "Update failed.", "report-update");
      }
    },
    [queryClient],
  );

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
  // TABLE COLUMNS
  // ===================================================
  // Shared menu items: used by both the "..." button menu and the right-click menu
  const renderRowActionItems = useCallback(
    (item) => (
      <>
        <DropdownMenuItem
          onClick={() => void handleOpenPreview(item)}
        >
          <Eye className="size-4" />
          <span>Preview Data</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={() => void handleExportExcel(item, "csv")}
        >
          <FileSpreadsheet className="size-4" />
          <span>Download CSV (.csv)</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={() => void handleExportExcel(item, "xls")}
        >
          <FileSpreadsheet className="size-4" />
          <span>Download XLS (.xls)</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={() => void handleExportExcel(item, "xlsx")}
        >
          <FileSpreadsheet className="size-4" />
          <span>Download Excel (.xlsx)</span>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => void handleExportPdf(item)}>
          <FileText className="size-4" />
          <span>Get PDF</span>
        </DropdownMenuItem>

        {item.isOwner && (
          <>
            {/* <DropdownMenuSeparator />

                      <DropdownMenuItem
                        onClick={() =>
                          void handleToggleTemplateFlag(item, "isDefault")
                        }
                      >
                        <Star className="size-4" />
                        <span>
                          {item.isDefault
                            ? "Remove Default"
                            : "Set as Default"}
                        </span>
                      </DropdownMenuItem>

                      <DropdownMenuItem
                        onClick={() =>
                          void handleToggleTemplateFlag(item, "isPublic")
                        }
                      >
                        {item.isPublic ? (
                          <Lock className="size-4" />
                        ) : (
                          <Globe className="size-4" />
                        )}
                        <span>
                          {item.isPublic ? "Make Personal" : "Make Public"}
                        </span>
                      </DropdownMenuItem> */}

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
    ),
    [
      handleExportExcel,
      handleExportPdf,
      handleOpenPreview,
      handleToggleTemplateFlag,
    ],
  );
  const columns = useMemo(
    () => [
      {
        accessorKey: "name",
        id: "name",
        header: ({ column }) => (
          <DataGridColumnHeader title="Report Name" column={column} visibility />
        ),
        meta: {
          headerTitle: "Report Name",
          skeleton: <Skeleton className="h-7 w-44" />,
        },
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-[180px] max-w-[260px]">
              <button
                type="button"
                onClick={() => void handleOpenPreview(item)}
                className="flex items-center gap-1.5 text-left font-medium text-foreground hover:text-primary hover:underline"
              >
                <span className="truncate">{item.name}</span>
                {item.isDefault && (
                  <Star className="size-3.5 shrink-0 fill-amber-500 text-amber-500" />
                )}
              </button>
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
        header: ({ column }) => (
          <DataGridColumnHeader title="Module" column={column} visibility />
        ),
        meta: {
          headerTitle: "Module",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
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
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Saved Filter Options"
            column={column}
            visibility
          />
        ),
        meta: {
          headerTitle: "Saved Filter Options",
          skeleton: <Skeleton className="h-7 w-52" />,
        },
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
      //   {
      //     accessorKey: "isPublic",
      //     id: "isPublic",
      //     header: ({ column }) => (
      //       <DataGridColumnHeader title="Visibility" column={column} visibility />
      //     ),
      //     meta: {
      //       headerTitle: "Visibility",
      //       skeleton: <Skeleton className="h-7 w-24" />,
      //     },
      //     cell: ({ row }) =>
      //       row.original.isPublic ? (
      //         <Badge variant="secondary" size="sm" className="gap-1">
      //           <Globe className="size-3" />
      //           Public
      //         </Badge>
      //       ) : (
      //         <Badge variant="outline" size="sm" className="gap-1">
      //           <Lock className="size-3" />
      //           Personal
      //         </Badge>
      //       ),
      //     size: 120,
      //   },
      {
        accessorKey: "createdAt",
        id: "createdAt",
        header: ({ column }) => (
          <DataGridColumnHeader title="Created Date" column={column} visibility />
        ),
        meta: {
          headerTitle: "Created Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
        cell: ({ row }) => formatDate(row.original.createdAt),
        size: 140,
      },
      {
        accessorKey: "createdByName",
        id: "createdByName",
        header: ({ column }) => (
          <DataGridColumnHeader title="Created By" column={column} visibility />
        ),
        meta: {
          headerTitle: "Created By",
          skeleton: <Skeleton className="h-7 w-28" />,
        },
        cell: ({ row }) => (
          <span className="text-sm">{row.original.createdByName || "-"}</span>
        ),
        size: 160,
      },
      {
        accessorKey: "updatedAt",
        id: "updatedAt",
        header: ({ column }) => (
          <DataGridColumnHeader title="Updated Date" column={column} visibility />
        ),
        meta: {
          headerTitle: "Updated Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
        cell: ({ row }) => formatDate(row.original.updatedAt),
        size: 140,
      },
      {
        accessorKey: "updatedByName",
        id: "updatedByName",
        header: ({ column }) => (
          <DataGridColumnHeader title="updated By" column={column} visibility />
        ),
        meta: {
          headerTitle: "updated By",
          skeleton: <Skeleton className="h-7 w-28" />,
        },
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
            exportingState.id === item.id &&
            ["excel", "xlsx", "xls", "csv"].includes(exportingState.type);
          const isExportingPdf =
            exportingState.id === item.id && exportingState.type === "pdf";
          const isRowBusy = exportingState.id === item.id;

          return (
            <div className="flex items-center gap-1.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5 border-emerald-500/30 bg-emerald-500/5 text-emerald-700 hover:bg-emerald-500/15 hover:text-emerald-800 dark:text-emerald-400"
                    disabled={Boolean(exportingState.id)}
                    onClick={() => void handleExportExcel(item)}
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

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5 border-rose-500/30 bg-rose-500/5 text-rose-700 hover:bg-rose-500/15 hover:text-rose-800 dark:text-rose-400"
                    disabled={Boolean(exportingState.id)}
                    onClick={() => void handleExportPdf(item)}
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
            </div>
          );
        },
      },
    ],
    [
      exportingState,
      renderRowActionItems,
      userLabels,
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

  // ===================================================
  // TOOLBAR
  // ===================================================
  // Right-click on a body row -> open the same actions menu at the cursor
  const hasRowActions = handleExportExcel || handleExportPdf || handleOpenPreview || handleToggleTemplateFlag;

  const handleRowContextMenu = useCallback(
    (event) => {
      if (!hasRowActions) return;

      // Only react to body rows. Header right-click keeps the browser default.
      const tr = event.target.closest("tbody tr");
      if (!tr) return;

      const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
      const item = paginatedReports[rowIndex];
      if (!item) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, item });
    },
    [hasRowActions, paginatedReports],
  );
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
              setPagination((prev) => ({ ...prev, pageIndex: 0 }));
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
                setPagination((prev) => ({ ...prev, pageIndex: 0 }));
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
            setPagination((prev) => ({ ...prev, pageIndex: 0 }));
          }}
        >
          <SelectTrigger className="w-[160px]">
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

        {/* <Button
          type="button"
          variant="outline"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          <RefreshCw
            className={`size-4 ${isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button> */}
      </div>
    </CardHeader>
  );

  // ===================================================
  // RENDER
  // ===================================================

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
            <ScrollArea className="w-full whitespace-nowrap rounded-md" onContextMenu={handleRowContextMenu}>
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
            {renderRowActionItems(contextMenu.item)}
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
                {extractFilterBadges(previewReport.filterOptions, userLabels)
                  .length > 0 ? (
                  extractFilterBadges(
                    previewReport.filterOptions,
                    userLabels,
                  ).map((badge) => (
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
                  disabled={
                    previewData.loading ||
                    Boolean(previewData.error) ||
                    previewData.rows.length === 0 ||
                    Boolean(exportingState.id)
                  }
                  onClick={() => void handleExportExcel(previewReport)}
                >
                  <FileSpreadsheet className="size-4" />
                  Download Excel
                </Button>

                <Button
                  type="button"
                  disabled={
                    previewData.loading ||
                    Boolean(previewData.error) ||
                    previewData.rows.length === 0 ||
                    Boolean(exportingState.id)
                  }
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

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              <Trash2 className="size-4" />
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ReportsList;