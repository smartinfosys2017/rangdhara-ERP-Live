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
  ShieldAlert,
  CalendarDays,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { format, parseISO } from "date-fns";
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
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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

const getProductionShift = (item) =>
  getRelationName(item.shift, [
    "shiftName",
    "name",
    "ShiftName",
    "shift",
    "label",
  ]) !== "-"
    ? getRelationName(item.shift, [
      "shiftName",
      "name",
      "ShiftName",
      "shift",
      "label",
    ])
    : item.shiftName || "-";

const getProductionMachine = (item) => {
  const machine = item.machine || {};

  const name =
    item.machineName ||
    machine.machineName ||
    machine.name ||
    "-";

  const number =
    item.machineNumber ||
    machine.machineNumber ||
    machine.number ||
    "";

  const code =
    item.machineCode ||
    machine.machineCode ||
    machine.code ||
    "";

  return {
    name,
    number,
    code,
    heading: `${name}${number ? ` - ${number}` : ""}${code ? ` (${code})` : ""}`,
  };
};

const getProductionPeople = (value) => {
  if (!value) return "-";

  const values = Array.isArray(value) ? value : [value];

  return values
    .map((person) =>
      typeof person === "object"
        ? person.name || person.staffName || person.departmentName || "-"
        : String(person)
    )
    .filter((name) => name !== "-")
    .join(", ") || "-";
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

const getDateKey = (value) => {
  if (!value) return "";

  // Preserve the stored calendar date for date-only database values.
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const formatDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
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
      return {
        from: customFrom || "",
        to: customTo || "",
      };

    case "all":
    default:
      return { from: "", to: "" };
  }

  return {
    from: formatDateKey(start),
    to: formatDateKey(end),
  };
};

const filterProductionRowsByDate = (rows, filter) => {
  if (!filter || filter.preset === "all") return rows;

  const { from, to } = getProductionDateRange(
    filter.preset,
    filter.from,
    filter.to,
  );

  if (!from && !to) return rows;

  return rows.filter((item) => {
    const date = getDateKey(item.productionDate || item.date);

    if (!date) return false;
    if (from && date < from) return false;
    if (to && date > to) return false;

    return true;
  });
};
const MODULE_CONFIG_MAP = {
  warehouse: WAREHOUSE_CONFIG,
  location: WAREHOUSE_CONFIG,
  production: {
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
            item.departmentNames ||
            item.departments ||
            item.department
          ),
      },
      staff: {
        label: "Staff",
        format: (item) =>
          getProductionPeople(
            item.staffNames ||
            item.staff ||
            item.staffs
          ),
      },

      remarks: {
        label: "Remark",
        format: (item) => item.remarks || "-",
      },
    },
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
const getProductionReportColumns = (columns = []) => {
  return columns.filter(
    (col) =>
      !["machineName", "machineNumber", "machineCode", "machine"].includes(
        col.id,
      ),
  );
};
const getProductionItemName = (item) =>
  String(
    item.itemName ||
    item.ItemName ||
    item.item?.ItemName ||
    item.item?.itemName ||
    ""
  ).trim();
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

  if (filterOptions.createdBy) {
    badges.push(
      `Created By: ${userLabels[filterOptions.createdBy] || filterOptions.createdBy}`,
    );
  }

  if (filterOptions.updatedFrom || filterOptions.updatedTo) {
    badges.push(
      `Updated: ${filterOptions.updatedFrom || "..."} - ${filterOptions.updatedTo || "..."}`,
    );
  }

  if (filterOptions.updatedBy) {
    badges.push(
      `Updated By: ${userLabels[filterOptions.updatedBy] || filterOptions.updatedBy}`,
    );
  }

  const dateFilter = filterOptions.productionDateFilter;

  if (dateFilter?.preset && dateFilter.preset !== "all") {
    const selectedOption = PRODUCTION_DATE_OPTIONS.find(
      (option) => option.value === dateFilter.preset,
    );

    if (dateFilter.preset === "custom") {
      badges.push(
        `Production Date: ${dateFilter.from || "..."} - ${dateFilter.to || "..."}`,
      );
    } else if (selectedOption) {
      badges.push(`Production Date: ${selectedOption.label}`);
    }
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
const buildProductionGroups = (rows = []) => {
  const groups = new Map();

  rows.forEach((item) => {
    const machine = getProductionMachine(item);

    const machineId =
      item.machineId ||
      item.machine?.id ||
      machine.heading;

    if (!groups.has(String(machineId))) {
      groups.set(String(machineId), {
        machine,
        rows: [],
        totals: new Map(),
      });
    }

    const group = groups.get(String(machineId));

    group.rows.push(item);

    const itemName =
      item.itemName ||
      item.ItemName ||
      item.item?.ItemName ||
      item.item?.itemName ||
      "Unknown Item";

    const unitName =
      item.unit?.UnitAbbreviation ||
      item.unit?.UnitAbbr ||
      item.UnitAbbreviation ||
      item.UnitAbbr ||
      item.unitName ||
      item.UnitName ||
      item.unit?.unitName ||
      item.unit?.UnitName ||
      "-";

    const totalKey = `${itemName}|||${unitName}`;

    const currentTotal = group.totals.get(totalKey) || {
      itemName,
      unitName,
      quantity: 0,
    };

    currentTotal.quantity += Number(item.productionQuantity || 0);

    group.totals.set(totalKey, currentTotal);
  });

  return Array.from(groups.values()).map((group) => ({
    ...group,
    totals: Array.from(group.totals.values()),
  }));
};
const parseCalendarDate = (value) => {
  if (!value) return undefined;

  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const ProductionDateRangePicker = ({ from, to, onChange }) => {
  const dateRange = {
    from: parseCalendarDate(from),
    to: parseCalendarDate(to),
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-8 w-auto justify-start gap-2 px-2 text-left text-xs font-normal"
        >
          <CalendarDays className="size-4 shrink-0" />

          {dateRange.from ? (
            dateRange.to ? (
              <span>
                {format(dateRange.from, "LLL dd, y")} -{" "}
                {format(dateRange.to, "LLL dd, y")}
              </span>
            ) : (
              format(dateRange.from, "LLL dd, y")
            )
          ) : (
            <span>Select date range</span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        className="z-[99999] w-auto p-0"
        align="start"
        side="bottom"
        sideOffset={4}
      >
        <Calendar
          mode="range"
          defaultMonth={dateRange.from}
          selected={dateRange}
          onSelect={(range) =>
            onChange({
              from: range?.from ? format(range.from, "yyyy-MM-dd") : "",
              to: range?.to ? format(range.to, "yyyy-MM-dd") : "",
            })
          }
          numberOfMonths={2}
        />
      </PopoverContent>
    </Popover>
  );
};
const ReportsList = () => {
  const queryClient = useQueryClient();

  // Table & filter state
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState([{ id: "createdAt", desc: false }]);
  const [columnVisibility, setColumnVisibility] = useState({});

  const [searchInput, setSearchInput] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [visibilityFilter, setVisibilityFilter] = useState("all");
  const [productionDateFilters, setProductionDateFilters] = useState({});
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
  const isProduction = true;
  const router = useRouter();
  // ===================================================
  // FETCH SAVED REPORT TEMPLATES
  // ===================================================

  const {
    data: reportsResponse,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["saved-reports", isProduction],
    queryFn: async () => {
      const response = await apiFetch(
        `/api/inventory/report?isProduction=${isProduction}`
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

  const fetchReportDataset = useCallback(async (report) => {
    const moduleConfig = getModuleConfig(report?.moduleName);

    if (!moduleConfig?.endpoint) {
      throw new Error(
        `Export endpoint is not configured for module "${report?.moduleName || "Unknown"}".`,
      );
    }
    const filters = report.filterOptions || {};
    const normalizedModule = normalizeModuleName(report.moduleName);
    if (
      normalizedModule === "production" &&
      filters.productionDateFilter?.preset === "custom"
    ) {
      const { from, to } = filters.productionDateFilter;

      if (!from || !to) {
        throw new Error("Please select both From Date and To Date.");
      }

      if (from > to) {
        throw new Error("From Date cannot be greater than To Date.");
      }
    }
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
      createdBy: String(filters.createdBy || ""),
      updatedBy: String(filters.updatedBy || ""),
      sort: sortField,
      dir: sortDir,
    });

    // Production filters
    if (normalizedModule === "production") {
      const dateRange = getProductionDateRange(
        filters.productionDateFilter?.preset || "all",
        filters.productionDateFilter?.from,
        filters.productionDateFilter?.to,
      );

      params.set("productionDateFrom", dateRange.from);
      params.set("productionDateTo", dateRange.to);

      ["shiftIds", "machineIds", "itemIds", "departmentIds", "staffIds"].forEach(
        (key) => {
          const values = Array.isArray(filters[key]) ? filters[key] : [];
          values.forEach((value) => params.append(key, String(value)));
        },
      );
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

    if (normalizedModule === "production") {
      rows = filterProductionRowsByDate(
        rows,
        filters.productionDateFilter,
      );

      // Sort Item name in ascending order (A-Z)
      rows = [...rows].sort((a, b) =>
        getProductionItemName(a).localeCompare(
          getProductionItemName(b),
          undefined,
          {
            sensitivity: "base",
            numeric: true,
          }
        )
      );
    }
    const resolvedColumns = resolveExportColumns(report, rows, moduleConfig);

    return {
      rows,
      columns: resolvedColumns,
      moduleConfig,
    };
  }, []);
  const getReportWithDynamicFilters = useCallback(
    (report) => ({
      ...report,
      filterOptions: {
        ...(report.filterOptions || {}),
        ...(normalizeModuleName(report.moduleName) === "production"
          ? {
            productionDateFilter: productionDateFilters[report.id] || {
              preset: "all",
              from: "",
              to: "",
            },
          }
          : {}),
      },
    }),
    [productionDateFilters],
  );
  const handleExportExcel = useCallback(
    async (report) => {
      if (!report?.id || exportingState.id) return;

      const toastId = `report-excel-${report.id}`;
      const isProduction =
        normalizeModuleName(report.moduleName) === "production";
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

        let worksheet;

        if (isProduction) {
          // Machine is displayed as a separate heading, not a table column.
          const productionColumns = getProductionReportColumns(columns);

          const groups = buildProductionGroups(rows);
          const sheetRows = [];
          const merges = [];

          const columnCount = productionColumns.length;
          const lastColumn = Math.max(columnCount - 1, 0);

          groups.forEach((group) => {
            // Machine heading
            const headingRowIndex = sheetRows.length;

            sheetRows.push([group.machine.heading]);

            if (lastColumn > 0) {
              merges.push({
                s: { r: headingRowIndex, c: 0 },
                e: { r: headingRowIndex, c: lastColumn },
              });
            }

            // Table header
            sheetRows.push(productionColumns.map((col) => col.label));

            // Production records
            group.rows.forEach((row) => {
              sheetRows.push(
                productionColumns.map((col) => col.getValue(row)),
              );
            });

            // Item-wise totals
            const totalText = group.totals
              .map(
                (total) =>
                  `${Number(total.quantity.toFixed(3))} ${total.itemName} (${total.unitName})`,
              )
              .join(", ");

            const totalRowIndex = sheetRows.length;

            sheetRows.push([`Total: ${totalText}`]);

            if (lastColumn > 0) {
              merges.push({
                s: { r: totalRowIndex, c: 0 },
                e: { r: totalRowIndex, c: lastColumn },
              });
            }

            // Empty row between machines
            sheetRows.push([]);
          });

          worksheet = XLSX.utils.aoa_to_sheet(sheetRows);
          worksheet["!merges"] = merges;

          worksheet["!cols"] = productionColumns.map((col, index) => {
            const maxCellLength = sheetRows.reduce((maxLen, row) => {
              return Math.max(
                maxLen,
                String(row?.[index] ?? "").length,
              );
            }, col.label.length);

            return {
              wch: Math.min(Math.max(maxCellLength + 4, 14), 40),
            };
          });
        } else {
          // Existing flat export for all other modules.
          const excelRows = rows.map((row) => {
            const record = {};

            columns.forEach((col) => {
              record[col.label] = col.getValue(row);
            });

            return record;
          });

          worksheet = XLSX.utils.json_to_sheet(excelRows);

          worksheet["!cols"] = columns.map((col) => {
            const maxCellLength = excelRows.reduce((maxLen, item) => {
              const len = String(item[col.label] ?? "").length;
              return Math.max(maxLen, len);
            }, col.label.length);

            return {
              wch: Math.min(Math.max(maxCellLength + 4, 14), 45),
            };
          });
        }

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
          {
            Property: "Machine Groups",
            Value: isProduction ? buildProductionGroups(rows).length : "-",
          },
          { Property: "Generated At", Value: formatDateTime(new Date()) },
        ];

        const metaSheet = XLSX.utils.json_to_sheet(metaRows);
        metaSheet["!cols"] = [{ wch: 22 }, { wch: 80 }];

        XLSX.utils.book_append_sheet(
          workbook,
          worksheet,
          "Report Data",
        );

        XLSX.utils.book_append_sheet(
          workbook,
          metaSheet,
          "Report Info",
        );

        const dateTag = new Date().toISOString().slice(0, 10);
        const filename = `${sanitizeFilename(report.name)}_${dateTag}.xlsx`;

        XLSX.writeFile(workbook, filename);

        showSuccess(
          `Exported ${rows.length} record(s) to ${filename}.`,
          toastId,
        );
      } catch (error) {
        console.error("REPORT EXCEL EXPORT ERROR:", error);

        showError(
          error?.message || "Failed to export Excel report.",
          toastId,
        );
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
      const isProduction =
        normalizeModuleName(report.moduleName) === "production";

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

        let reportContentHtml = "";

        if (isProduction) {
          const productionColumns = getProductionReportColumns(columns);

          const groups = buildProductionGroups(rows);

          reportContentHtml = groups
            .map((group) => {
              const headerHtml = productionColumns
                .map((col) => `<th>${escapeHtml(col.label)}</th>`)
                .join("");

              const rowsHtml = group.rows
                .map((row) => {
                  const cells = productionColumns
                    .map(
                      (col) =>
                        `<td>${escapeHtml(col.getValue(row))}</td>`,
                    )
                    .join("");

                  return `<tr>${cells}</tr>`;
                })
                .join("");

              const totalText = group.totals
                .map(
                  (total) =>
                    `${Number(total.quantity.toFixed(3))} ${escapeHtml(total.itemName)} (${escapeHtml(total.unitName)})`,
                )
                .join(", ");

              return `
              <section class="machine-section">
                <h2 class="machine-heading">
                  ${escapeHtml(group.machine.heading)}
                </h2>

                <table class="production-table">
                  <thead>
                    <tr>${headerHtml}</tr>
                  </thead>
                  <tbody>
                    ${rowsHtml}
                  </tbody>
                </table>

                <div class="machine-total">
                  <strong>Total:</strong> ${totalText}
                </div>
              </section>
            `;
            })
            .join("");
        } else {
          const headerHtml = columns
            .map((col) => `<th>${escapeHtml(col.label)}</th>`)
            .join("");

          const rowsHtml = rows
            .map((row) => {
              const cells = columns
                .map(
                  (col) =>
                    `<td>${escapeHtml(col.getValue(row))}</td>`,
                )
                .join("");

              return `<tr>${cells}</tr>`;
            })
            .join("");

          reportContentHtml = `
          <table>
            <thead>
              <tr>${headerHtml}</tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        `;
        }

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

              .machine-section {
                margin-bottom: 24px;
                break-inside: auto;
              }

              .machine-heading {
                font-size: 15px;
                font-weight: 700;
                margin: 0;
                padding: 9px 10px;
                background: #f3f4f6;
                border: 1px solid #9ca3af;
                border-bottom: 2px solid #374151;
              }

              .machine-total {
                padding: 10px;
                border: 1px solid #d1d5db;
                border-top: 0;
                background: #f9fafb;
                font-size: 11px;
                line-height: 1.6;
              }

              .machine-total strong {
                font-weight: 700;
              }

              @media print {
                body {
                  padding: 0;
                }

                .machine-section {
                  page-break-inside: auto;
                }

                .machine-heading {
                  break-after: avoid;
                }

                .machine-total {
                  break-inside: avoid;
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
                ${isProduction
            ? `<div><strong>Total Machines:</strong> ${buildProductionGroups(rows).length}</div>`
            : ""
          }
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

            ${reportContentHtml}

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

        showError(
          error?.message || "Failed to generate PDF report.",
          toastId,
        );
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
      setPreviewData({
        rows: [],
        columns: [],
        groups: [],
        isProduction: false,
        loading: true,
        error: "",
      });

      try {
        const { rows, columns } = await fetchReportDataset(report);

        const isProduction =
          normalizeModuleName(report.moduleName) === "production";
        const groups = isProduction
          ? buildProductionGroups(rows)
          : [];
        setPreviewData({
          rows,
          columns,
          groups,
          isProduction,
          loading: false,
          error: "",
        });
      } catch (error) {
        setPreviewData({
          rows: [],
          columns: [],
          groups: [],
          isProduction: false,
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

  const renderRowActionItems = useCallback(
    (item) => (
      <>
        <DropdownMenuItem
          onClick={() => void handleOpenPreview(getReportWithDynamicFilters(item))}
        >
          <Eye className="size-4" />
          <span>Preview Data</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={() => void handleExportExcel(getReportWithDynamicFilters(item))}
        >
          <FileSpreadsheet className="size-4" />
          <span>Download Excel (.xlsx)</span>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => void handleExportPdf(getReportWithDynamicFilters(item))}>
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
    ),
    [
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
        header: ({ column }) => (
          <DataGridColumnHeader title="Report Name" column={column} visibility />
        ),
        meta: {
          headerTitle: "Report Name",
          skeleton: <Skeleton className="h-7 w-50" />,
        },
        cell: ({ row }) => {
          const item = row.original;
          const isProtected = row.original.isProtected;
          return (
            <div className="min-w-[250px] max-w-[500px] whitespace-normal">
              <button
                type="button"
                onClick={() => {
                  if (
                    item.name?.trim().toLowerCase() ===
                    "production data grouped by machine"
                  ) {
                    router.push("/production-report/production-group");
                    return;
                  }

                  void handleOpenPreview(getReportWithDynamicFilters(item));
                }}
                className="flex items-center gap-1.5 text-left font-medium text-foreground hover:text-primary hover:underline"
              >
                <span>{item.name}</span>
                {item.isDefault && (
                  <Star className="size-3.5 shrink-0 fill-amber-500 text-amber-500" />
                )}
              </button>
              {isProtected &&
                <Badge variant="outline">
                  <ShieldAlert className="text-destructive" />
                  predefine
                </Badge>
              }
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

          const isGroupedProductionReport =
            item.name?.trim().toLowerCase() ===
            "production data grouped by machine";

          const isExportingExcel =
            exportingState.id === item.id && exportingState.type === "excel";

          const isExportingPdf =
            exportingState.id === item.id && exportingState.type === "pdf";

          const isRowBusy = exportingState.id === item.id;

          return (
            <div className="flex flex-wrap items-center gap-1.5">
              {isGroupedProductionReport ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() =>
                    router.push("/production-report/production-group")
                  }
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
                          void handleExportExcel(
                            getReportWithDynamicFilters(item)
                          )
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
                          void handleExportPdf(
                            getReportWithDynamicFilters(item)
                          )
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
      productionDateFilters,
      getReportWithDynamicFilters,
      handleOpenPreview,
      handleExportExcel,
      handleExportPdf,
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
        <DialogContent className="max-w-[1200px] max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>
              {previewReport?.name || "Report Preview"}
            </DialogTitle>

            <DialogDescription>
              {previewReport?.description || previewReport?.moduleName}
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="max-h-[70vh] overflow-auto">
            {previewData.loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="size-6 animate-spin" />
                <span className="ml-2">Loading report data...</span>
              </div>
            ) : previewData.error ? (
              <Alert variant="destructive">
                <AlertTitle>{previewData.error}</AlertTitle>
              </Alert>
            ) : !previewData.rows.length ? (
              <div className="py-12 text-center text-muted-foreground">
                No records matched this report's filters.
              </div>
            ) : (
              <>
                {previewData.isProduction ? (
                  <div className="space-y-6">
                    {previewData.groups.map((group, groupIndex) => {
                      const productionColumns =
                        getProductionReportColumns(previewData.columns);

                      return (
                        <section
                          key={`${group.machine.heading}-${groupIndex}`}
                          className="overflow-hidden rounded-md border"
                        >
                          {/* Machine heading */}
                          <div className="border-b-2 bg-muted px-4 py-3">
                            <h3 className="text-base font-semibold">
                              {group.machine.heading}
                            </h3>
                          </div>

                          {/* Production records */}
                          <ScrollArea className="w-full">
                            <table className="w-full min-w-[850px] border-collapse text-sm">
                              <thead>
                                <tr className="bg-muted/50">
                                  {productionColumns.map((col) => (
                                    <th
                                      key={col.id}
                                      className="border-b px-3 py-2 text-left font-semibold"
                                    >
                                      {col.label}
                                    </th>
                                  ))}
                                </tr>
                              </thead>

                              <tbody>
                                {group.rows.map((row, rowIndex) => (
                                  <tr
                                    key={row.id || rowIndex}
                                    className="even:bg-muted/20"
                                  >
                                    {productionColumns.map((col) => (
                                      <td
                                        key={col.id}
                                        className="border-b px-3 py-2 align-top"
                                      >
                                        {formatGenericValue(col.getValue(row))}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            <ScrollBar orientation="horizontal" />
                          </ScrollArea>

                          {/* Machine totals */}
                          <div className="border-t bg-muted/30 px-4 py-3">
                            <div className="text-sm leading-6">
                              <strong>Total: </strong>

                              {group.totals.map((total, index) => (
                                <span key={`${total.itemName}-${total.unitName}`}>
                                  {index > 0 && ", "}
                                  {Number(total.quantity.toFixed(3))}{" "}
                                  {total.itemName} ({total.unitName})
                                </span>
                              ))}
                            </div>
                          </div>
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <ScrollArea className="w-full">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="bg-muted">
                          {previewData.columns.map((col) => (
                            <th
                              key={col.id}
                              className="border px-3 py-2 text-left"
                            >
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {previewData.rows.map((row, rowIndex) => (
                          <tr key={row.id || rowIndex}>
                            {previewData.columns.map((col) => (
                              <td
                                key={col.id}
                                className="border px-3 py-2"
                              >
                                {formatGenericValue(col.getValue(row))}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                )}
              </>
            )}
          </DialogBody>

          <DialogFooter>
            <div className="mr-auto text-sm text-muted-foreground">
              Total Records: {previewData.rows.length}
              {previewData.isProduction &&
                ` | Total Machines: ${previewData.groups.length}`}
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewOpen(false)}
            >
              Close
            </Button>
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