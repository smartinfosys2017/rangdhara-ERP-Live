"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import {
  Bookmark,
  CheckCircle,
  Copy,
  Ellipsis,
  Eye,
  FileSpreadsheet,
  Funnel,
  Info,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";

import HolidayAddDialog from "./holiday-add-dialog";
import HolidayDeleteDialog from "./holiday-delete-dialog";
import HolidayEditDialog from "./holiday-edit-dialog";
import HolidayViewDialog from "./holiday-view-dialog";
import HolidaysActiveDialog from "./holidays-active-dialog";
import HolidaysDeleteDialog from "./holidays-delete-dialog";
import HolidaysInactiveDialog from "./holidays-inactive-dialog";
import ReportTemplateDialog from "./report-template-dialog";
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";

// ======================================================
// CONSTANTS & HELPERS
// ======================================================

const HOLIDAY_QUERY_KEY = "holiday-holidays";
const REPORT_MODULE_NAME = "Holiday";
const HOLIDAY_ROUTE_URL = "/hr/setup/holiday";

const showSuccessToast = (message, id) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success" close={false}>
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { ...(id ? { id } : {}), position: "top-center" },
  );
};

const showErrorToast = (message, id) => {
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
    { ...(id ? { id } : {}), position: "top-center" },
  );
};

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
};

const formatDateTime = (value) => {
  if (!value) return "-";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("en-IN");
};

const getAuditUserName = (holiday, type) =>
  (type === "created" ? holiday?.createdByName : holiday?.updatedByName) || "-";

const isHolidayActive = (status) =>
  status === true ||
  status === 1 ||
  ["true", "1", "active"].includes(
    String(status ?? "")
      .trim()
      .toLowerCase(),
  );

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

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "-";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const getHolidayCustomFieldKeys = (items = []) => {
  const keys = new Set();

  items.forEach((holiday) => {
    Object.keys(parseCustomFields(holiday.customFields)).forEach((key) =>
      keys.add(key),
    );
  });

  return Array.from(keys);
};

const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter((item) => item && item !== "all");
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "all") return [];

    return trimmed
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item && item !== "all");
  }

  return [];
};

const appendMultiParam = (params, key, values) => {
  normalizeMultiValues(values).forEach((value) => {
    params.append(key, value);
  });
};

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

const createHolidayNotification = async ({
  action,
  title,
  message,
  holidayId = null,
  holidayName = null,
}) => {
  try {
    const response = await apiFetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: "hr",
        action,
        title,
        message,
        entityId:
          holidayId !== null && holidayId !== undefined
            ? String(holidayId)
            : null,
        entityType: "holiday",
        entityName: holidayName || "Holiday",
        url: HOLIDAY_ROUTE_URL,
      }),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result?.success) {
      throw new Error(result?.message || "Notification failed");
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("notifications-refresh"));
    }

    return result;
  } catch (error) {
    console.error("HOLIDAY NOTIFICATION ERROR:", error);
    return null;
  }
};

// ======================================================
// MAIN COMPONENT
// ======================================================

export default function HolidayList() {
  const queryClient = useQueryClient();
  const { data: session, status: sessionStatus } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  const canView = can("holiday.view", userPermissions);
  const canManage = can("holiday.manage", userPermissions);
  const canEdit = can("holiday.edit", userPermissions);
  const canDelete = can("holiday.delete", userPermissions);

  // Table state
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState([{ id: "createdAt", desc: true }]);
  const [columnVisibility, setColumnVisibility] = useState({});
  const visibleColumnIdsRef = useRef([]);
  const columnLabelsRef = useRef({});

  // Search & filter state (createdBy/updatedBy are multi-select arrays)
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fromDateFrom, setFromDateFrom] = useState("");
  const [fromDateTo, setFromDateTo] = useState("");
  const [toDateFrom, setToDateFrom] = useState("");
  const [toDateTo, setToDateTo] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState([]);
  const [updatedByFilter, setUpdatedByFilter] = useState([]);

  // Report templates state
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportDraftFilters, setReportDraftFilters] = useState(null);
  const [activeReportTemplate, setActiveReportTemplate] = useState(null);
  const defaultTemplateAppliedRef = useRef(false);

  // Selection & bulk actions state
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [activeDialogOpen, setActiveDialogOpen] = useState(false);
  const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);

  // Right-click row context menu state: { x, y, item }
  const [contextMenu, setContextMenu] = useState(null);

  // Database status & sync state
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [dbStatus, setDbStatus] = useState({
    env: "local",
    online: false,
    loading: true,
  });
  const [checkingDb, setCheckingDb] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  // CRUD dialog state
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedHoliday, setSelectedHoliday] = useState(null);

  // Copy dialog state
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [copySourceHoliday, setCopySourceHoliday] = useState(null);
  const [copyHolidayName, setCopyHolidayName] = useState("");
  const [copyLoading, setCopyLoading] = useState(false);

  // Email report dialog state
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("Holiday Report");
  const [emailMessage, setEmailMessage] = useState(
    "Dear Team,\n\nPlease find the Holiday report attached for your review.\n\n",
  );
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
  const [attachExcel, setAttachExcel] = useState(true);
  const [emailSending, setEmailSending] = useState(false);

  // Reset pagination when filters change
  useEffect(() => {
    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, [
    statusFilter,
    fromDateFrom,
    fromDateTo,
    toDateFrom,
    toDateTo,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // Clear row selection when page or filters change
  useEffect(() => {
    setSelectedIds([]);
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    statusFilter,
    fromDateFrom,
    fromDateTo,
    toDateFrom,
    toDateTo,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // ======================================================
  // SYNC & DATABASE HEALTH
  // ======================================================

  const syncHrHoliday = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOnline(false);
      return null;
    }

    if (syncingRef.current) return null;

    try {
      syncingRef.current = true;
      setSyncing(true);

      const response = await fetch("/api/sync/hr-local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result?.message || "HR sync failed.");
      }

      if (Number(result?.totalFailed || 0) > 0) {
        showErrorToast(
          result.message ||
            `HR sync completed with ${result.totalFailed} failed record(s).`,
        );
      }

      window.dispatchEvent(new CustomEvent("notifications-refresh"));
      return result;
    } catch (error) {
      console.error("HOLIDAY SYNC ERROR:", error);
      showErrorToast(error.message || "HR sync failed.");
      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  const checkDbStatus = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDbStatus((previous) => ({
        ...previous,
        online: false,
        loading: false,
      }));
      return;
    }

    try {
      setCheckingDb(true);

      const response = await fetch("/api/settings/toggle", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Database check failed");
      }

      const result = await response.json();

      setDbStatus({
        env: result?.activeEnv || "local",
        online: true,
        loading: false,
      });
    } catch (error) {
      console.error("HOLIDAY DATABASE CHECK ERROR:", error);

      setDbStatus((previous) => ({
        ...previous,
        online: false,
        loading: false,
      }));
    } finally {
      setCheckingDb(false);
    }
  }, []);

  const refreshHolidays = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: [HOLIDAY_QUERY_KEY],
    });
  }, [queryClient]);

  useEffect(() => {
    checkDbStatus();
    const interval = setInterval(checkDbStatus, 30000);
    return () => clearInterval(interval);
  }, [checkDbStatus]);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await checkDbStatus();
      await syncHrHoliday();
      await refreshHolidays();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setDbStatus((previous) => ({
        ...previous,
        online: false,
        loading: false,
      }));
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [checkDbStatus, syncHrHoliday, refreshHolidays]);

  // ======================================================
  // DATA FETCHING
  // ======================================================

  const buildListParams = useCallback(
    ({ page, limit, isExport = false }) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        query: searchQuery,
        status: statusFilter,
        fromDateFrom,
        fromDateTo,
        toDateFrom,
        toDateTo,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        sort: sorting?.[0]?.id || "createdAt",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
      });

      appendMultiParam(params, "createdBy", createdByFilter);
      appendMultiParam(params, "updatedBy", updatedByFilter);

      if (isExport) {
        params.set("export", "1");
      }

      return params;
    },
    [
      searchQuery,
      statusFilter,
      fromDateFrom,
      fromDateTo,
      toDateFrom,
      toDateTo,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
      sorting,
    ],
  );

  const fetchHolidays = useCallback(async () => {
    const params = buildListParams({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
    });

    const response = await apiFetch(`/api/hr/Holiday?${params.toString()}`);
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(result.message || "Failed to load holidays.");
    }

    return result;
  }, [buildListParams, pagination]);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: [
      HOLIDAY_QUERY_KEY,
      pagination,
      sorting,
      searchQuery,
      statusFilter,
      fromDateFrom,
      fromDateTo,
      toDateFrom,
      toDateTo,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
    queryFn: fetchHolidays,
    enabled: sessionStatus === "authenticated" && canView,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  useEffect(() => {
    if (error) {
      showErrorToast(error.message || "Failed to load holidays.");
    }
  }, [error]);

  const holidays = useMemo(() => data?.data || [], [data]);
  const customFieldKeys = useMemo(
    () => getHolidayCustomFieldKeys(holidays),
    [holidays],
  );
  const totalRecords = Number(data?.pagination?.total || 0);

  // Saved report templates for Holiday
  const { data: reportTemplatesData } = useQuery({
    queryKey: ["report-templates", REPORT_MODULE_NAME],
    queryFn: async () => {
      const response = await apiFetch(
        `/api/inventory/report?moduleName=${encodeURIComponent(REPORT_MODULE_NAME)}`,
      );
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to load report templates.");
      }

      return result.data || [];
    },
    enabled: sessionStatus === "authenticated" && canView,
    staleTime: 30000,
  });

  const reportTemplates = useMemo(
    () => reportTemplatesData || [],
    [reportTemplatesData],
  );

  // User labels for Filter Options badges and ReportTemplateDialog preview
  const { data: filterUsersData } = useQuery({
    queryKey: ["inventory-filter-users"],
    queryFn: async () => {
      const response = await apiFetch("/api/inventory/filter-users");
      const result = await response.json();
      if (!response.ok || !result.success) return [];
      return result.data || [];
    },
    enabled: Boolean(
      reportDialogOpen ||
        createdByFilter.length > 0 ||
        updatedByFilter.length > 0,
    ),
    staleTime: 60000,
  });

  const filterUserLabels = useMemo(() => {
    const labels = {};
    (filterUsersData || []).forEach((user) => {
      if (user?.id) {
        labels[String(user.id)] = user.name || user.email || String(user.id);
      }
    });
    return labels;
  }, [filterUsersData]);

  // ======================================================
  // SELECTION HELPERS
  // ======================================================

  const currentPageIds = useMemo(
    () => holidays.map((holiday) => String(holiday.id)),
    [holidays],
  );

  const allCurrentPageSelected =
    currentPageIds.length > 0 &&
    currentPageIds.every((id) => selectedIds.includes(id));

  const toggleRowSelection = useCallback((id) => {
    const normalizedId = String(id);

    setSelectedIds((previous) =>
      previous.includes(normalizedId)
        ? previous.filter((item) => item !== normalizedId)
        : [...previous, normalizedId],
    );
  }, []);

  const toggleCurrentPageSelection = useCallback(() => {
    setSelectedIds((previous) =>
      allCurrentPageSelected
        ? previous.filter((id) => !currentPageIds.includes(id))
        : [...new Set([...previous, ...currentPageIds])],
    );
  }, [allCurrentPageSelected, currentPageIds]);

  // ======================================================
  // PRINT, EXPORT & EMAIL (RESPECTING VISIBLE COLUMNS)
  // ======================================================

  const getHolidayColumnValue = useCallback((holiday, columnId) => {
    if (columnId.startsWith("customFields.")) {
      const key = columnId.slice("customFields.".length);
      return formatCustomFieldValue(
        parseCustomFields(holiday.customFields)[key],
      );
    }

    switch (columnId) {
      case "id":
        return holiday.id ?? "-";
      case "name":
        return holiday.name || "-";
      case "fromDate":
        return formatDate(holiday.fromDate);
      case "toDate":
        return formatDate(holiday.toDate);
      case "description":
        return holiday.description || "-";
      case "status":
        return isHolidayActive(holiday.status) ? "Active" : "Inactive";
      case "createdAt":
        return formatDateTime(holiday.createdAt);
      case "createdByName":
        return getAuditUserName(holiday, "created");
      case "updatedAt":
        return formatDateTime(holiday.updatedAt);
      case "updatedByName":
        return getAuditUserName(holiday, "updated");
      default:
        return holiday?.[columnId] ?? "-";
    }
  }, []);

  const getHolidayReportRows = useCallback(async () => {
    if (selectedIds.length > 0) {
      const selectedSet = new Set(selectedIds.map(String));

      const params = new URLSearchParams({
        page: "1",
        limit: "10000",
        status: "all",
        sort: sorting?.[0]?.id || "createdAt",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
        export: "1",
      });

      const response = await apiFetch(`/api/hr/Holiday?${params.toString()}`);
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Failed to load holidays.");
      }

      return (result.data || []).filter((holiday) =>
        selectedSet.has(String(holiday.id)),
      );
    }

    const params = buildListParams({ page: 1, limit: 10000, isExport: true });
    const response = await apiFetch(`/api/hr/Holiday?${params.toString()}`);
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(result.message || "Failed to load holidays.");
    }

    return result.data || [];
  }, [selectedIds, sorting, buildListParams]);

  const handlePrintHolidays = useCallback(async () => {
    const printWindow = window.open("", "_blank", "width=1200,height=800");

    if (!printWindow) {
      showErrorToast("Please allow pop-ups to print the report.");
      return;
    }

    printWindow.document.write(
      "<p style='font-family:Arial;padding:24px'>Preparing report...</p>",
    );

    try {
      const items = await getHolidayReportRows();

      if (!items.length) {
        printWindow.close();
        showErrorToast("No holidays to print.");
        return;
      }

      const reportColumns = visibleColumnIdsRef.current.map((id) => ({
        id,
        label: columnLabelsRef.current[id] || id,
      }));

      if (!reportColumns.length) {
        printWindow.close();
        showErrorToast("Please select at least one visible column to print.");
        return;
      }

      const tableHeaders = reportColumns
        .map((col) => `<th>${escapeHtml(col.label)}</th>`)
        .join("");

      const tableRows = items
        .map(
          (holiday) => `
          <tr>
            ${reportColumns
              .map(
                (col) =>
                  `<td>${escapeHtml(getHolidayColumnValue(holiday, col.id))}</td>`,
              )
              .join("")}
          </tr>
        `,
        )
        .join("");

      printWindow.document.open();
      printWindow.document.write(`
        <!doctype html>
        <html>
          <head>
            <title>Holiday Report</title>
            <meta charset="utf-8" />
            <style>
              * { box-sizing: border-box; }
              body { font-family: Arial, sans-serif; padding: 24px; color: #222; }
              h1 { font-size: 22px; margin-bottom: 8px; }
              .report-info { color: #555; font-size: 12px; margin-bottom: 5px; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; }
              th, td { border: 1px solid #ccc; padding: 9px; text-align: left; font-size: 11px; vertical-align: top; overflow-wrap: anywhere; }
              th { background: #f2f2f2; font-weight: 600; }
              tr { break-inside: avoid; }
              @media print {
                @page { size: landscape; margin: 12mm; }
                body { padding: 0; }
                th, td { font-size: 10px; }
              }
            </style>
          </head>
          <body>
            <h1>Holiday Report</h1>
            <p class="report-info">Generated: ${escapeHtml(new Date().toLocaleString("en-IN"))}</p>
            <p class="report-info">Total Records: ${items.length}</p>
            <table>
              <thead><tr>${tableHeaders}</tr></thead>
              <tbody>${tableRows}</tbody>
            </table>
            <script>
              window.onload = function () {
                window.focus();
                window.print();
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    } catch (error) {
      printWindow.close();
      showErrorToast(error.message || "Unable to print holidays.");
    }
  }, [getHolidayReportRows, getHolidayColumnValue]);

  const handleExportFile = useCallback(
    async (format = "xlsx") => {
      const normalizedFormat = String(format || "xlsx").toLowerCase();

      if (normalizedFormat === "pdf") {
        await handlePrintHolidays();
        return;
      }

      if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
        showErrorToast("Unsupported export format.");
        return;
      }

      try {
        toast.loading("Preparing export...", { id: "holiday-export" });

        const items = await getHolidayReportRows();

        if (!items.length) {
          toast.dismiss("holiday-export");
          showErrorToast("No holidays to export.");
          return;
        }

        const reportColumns = visibleColumnIdsRef.current.map((id) => ({
          id,
          label: columnLabelsRef.current[id] || id,
        }));

        if (!reportColumns.length) {
          toast.dismiss("holiday-export");
          showErrorToast("Please select at least one visible column to export.");
          return;
        }

        const headers = reportColumns.map((col) => col.label);
        const dataRows = items.map((holiday) =>
          reportColumns.map((col) => getHolidayColumnValue(holiday, col.id)),
        );

        const worksheet = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
        worksheet["!cols"] = reportColumns.map((col, colIndex) => ({
          wch: Math.min(
            45,
            Math.max(
              14,
              String(col.label).length + 4,
              ...dataRows.map((row) => String(row[colIndex] ?? "").length + 2),
            ),
          ),
        }));

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Holidays");

        const dateStamp = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `holidays-${dateStamp}.${normalizedFormat}`, {
          bookType: normalizedFormat === "xls" ? "biff8" : normalizedFormat,
        });

        toast.dismiss("holiday-export");
        showSuccessToast(`Exported ${items.length} holiday(s).`);
      } catch (error) {
        toast.dismiss("holiday-export");
        showErrorToast(error.message || "Export failed.");
      }
    },
    [getHolidayReportRows, getHolidayColumnValue, handlePrintHolidays],
  );

  // ======================================================
  // SEARCH & CRUD HANDLERS
  // ======================================================

  const handleSearch = useCallback((value) => {
    setSearchInput(value);
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));
    setSearchQuery(value.trim());
  }, []);

  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        showErrorToast("Select at least one holiday.");
        return;
      }

      if (!(canManage || canEdit)) {
        showErrorToast("You do not have permission to change holiday status.");
        return;
      }

      try {
        setBulkLoading(true);

        const response = await apiFetch("/api/hr/Holiday", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ids: selectedIds,
            status,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Bulk status update failed.");
        }

        showSuccessToast(
          `${result.count ?? selectedIds.length} holiday(s) marked ${
            status ? "active" : "inactive"
          }.`,
          "holiday-status-update",
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshHolidays();
        await syncHrHoliday();
      } catch (error) {
        console.error("BULK HOLIDAY STATUS ERROR:", error);
        showErrorToast(
          error.message || "Unable to update selected holidays.",
        );
        await refreshHolidays();
      } finally {
        setBulkLoading(false);
      }
    },
    [selectedIds, canManage, canEdit, refreshHolidays, syncHrHoliday],
  );

  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      showErrorToast("Select at least one holiday.");
      return;
    }

    if (!canDelete) {
      showErrorToast("You do not have permission to delete holidays.");
      return;
    }

    setBulkDeleteDialogOpen(true);
  }, [selectedIds, canDelete]);

  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) return;

    const idsToDelete = [...selectedIds];

    try {
      setBulkLoading(true);

      const response = await apiFetch("/api/hr/Holiday", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: idsToDelete }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Bulk delete failed.");
      }

      showSuccessToast(
        `${result.count ?? idsToDelete.length} holiday(s) deleted.`,
        "holiday-delete",
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      if (holidays.length === idsToDelete.length && pagination.pageIndex > 0) {
        setPagination((previous) => ({
          ...previous,
          pageIndex: previous.pageIndex - 1,
        }));
      }

      await refreshHolidays();
      await syncHrHoliday();
    } catch (error) {
      console.error("BULK HOLIDAY DELETE ERROR:", error);
      showErrorToast(error.message || "Unable to delete selected holidays.");
      await refreshHolidays();
    } finally {
      setBulkLoading(false);
    }
  }, [
    selectedIds,
    bulkLoading,
    holidays.length,
    pagination.pageIndex,
    refreshHolidays,
    syncHrHoliday,
  ]);

  const openCopyDialog = useCallback((holiday) => {
    setCopySourceHoliday(holiday);
    setCopyHolidayName(`${holiday.name || "Holiday"} Copy`);
    setCopyDialogOpen(true);
  }, []);

  const handleConfirmCopyHoliday = useCallback(
    async (event) => {
      event?.preventDefault();

      if (!copySourceHoliday || !copyHolidayName.trim()) {
        showErrorToast("Please enter a holiday name.");
        return;
      }

      try {
        setCopyLoading(true);

        const response = await apiFetch("/api/hr/Holiday", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: copyHolidayName.trim(),
            fromDate: String(copySourceHoliday.fromDate).slice(0, 10),
            toDate: String(copySourceHoliday.toDate).slice(0, 10),
            description: copySourceHoliday.description || "",
            customFields: parseCustomFields(copySourceHoliday.customFields),
            status: copySourceHoliday.status,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Failed to copy holiday.");
        }

        await createHolidayNotification({
          action: "created",
          title: "Holiday Copied",
          message: `${copyHolidayName.trim()} has been created from a copy.`,
          holidayId: result.data?.id,
          holidayName: copyHolidayName.trim(),
        });

        setCopyDialogOpen(false);
        setCopySourceHoliday(null);
        setCopyHolidayName("");

        await refreshHolidays();
        await syncHrHoliday();
        showSuccessToast("Holiday copied successfully.");
      } catch (error) {
        showErrorToast(error.message || "Unable to copy holiday.");
      } finally {
        setCopyLoading(false);
      }
    },
    [copySourceHoliday, copyHolidayName, refreshHolidays, syncHrHoliday],
  );

  // ======================================================
  // EMAIL REPORT
  // ======================================================

  const loadStaffForEmail = useCallback(async () => {
    setEmailDialogOpen(true);

    try {
      setStaffLoading(true);

      const response = await apiFetch("/api/staff?limit=10000");
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Failed to load staff emails.");
      }

      const staff = Array.isArray(result)
        ? result
        : Array.isArray(result.data)
          ? result.data
          : Array.isArray(result.data?.staff)
            ? result.data.staff
            : Array.isArray(result.staff)
              ? result.staff
              : [];

      // Sort recipients alphabetically (ASC) by display name
      const recipients = staff
        .map((person) => ({
          id: person.id,
          name:
            person.name ||
            person.fullName ||
            [person.firstName, person.lastName].filter(Boolean).join(" ") ||
            person.username ||
            person.email ||
            "Staff member",
          email: String(person.email || person.workEmail || "").trim(),
        }))
        .filter((person) => person.email)
        .sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
        );

      setStaffList(recipients);

      if (recipients.length === 0) {
        showErrorToast("No staff email addresses found.");
      }
    } catch (error) {
      console.error("STAFF RECIPIENT LOAD ERROR:", error);
      setStaffList([]);
      showErrorToast(error.message || "Unable to load staff emails.");
    } finally {
      setStaffLoading(false);
    }
  }, []);

  const handleSendEmail = useCallback(async () => {
    if (!selectedRecipientEmails.length) {
      showErrorToast("Please select at least one recipient.");
      return;
    }

    if (!emailSubject.trim()) {
      showErrorToast("Please enter an email subject.");
      return;
    }

    try {
      setEmailSending(true);

      const response = await apiFetch("/api/hr/Holiday/email-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients: selectedRecipientEmails,
          subject: emailSubject.trim(),
          message: emailMessage,
          attachExcel,
          selectedIds,
          visibleColumns: visibleColumnIdsRef.current,
          columnLabels: columnLabelsRef.current,
          filters: {
            query: searchQuery,
            status: statusFilter,
            fromDateFrom,
            fromDateTo,
            toDateFrom,
            toDateTo,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            createdBy: normalizeMultiValues(createdByFilter),
            updatedBy: normalizeMultiValues(updatedByFilter),
          },
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Failed to send holiday report.");
      }

      showSuccessToast(
        attachExcel
          ? "Holiday report emailed successfully with Excel attachment."
          : "Holiday report emailed successfully.",
      );
      setEmailDialogOpen(false);
      setSelectedRecipientEmails([]);
    } catch (error) {
      showErrorToast(error.message || "Unable to email holiday report.");
    } finally {
      setEmailSending(false);
    }
  }, [
    selectedRecipientEmails,
    emailSubject,
    emailMessage,
    attachExcel,
    searchQuery,
    statusFilter,
    fromDateFrom,
    fromDateTo,
    toDateFrom,
    toDateTo,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    selectedIds,
    createdByFilter,
    updatedByFilter,
  ]);

  // Listen to global Export dropdown events from Demo6Layout toolbar
  useEffect(() => {
    const handleHolidayExportEvent = (event) => {
      const format = String(event.detail?.format || "").toLowerCase();
      if (["pdf", "csv", "xls", "xlsx"].includes(format)) {
        void handleExportFile(format);
      }
    };

    window.addEventListener("export", handleHolidayExportEvent);
    return () => {
      window.removeEventListener("export", handleHolidayExportEvent);
    };
  }, [handleExportFile]);

  // Listen to shared toolbar Print / Export / Email button clicks
  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest(
        "#Print, #Export, #ExportExcel, #ExportCSV, #ExportXLS, #ExportPDF, #Email",
      );
      if (!button) return;

      if (!window.location.pathname.toLowerCase().includes("/holiday")) return;

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrintHolidays();
          break;
        case "Export":
        case "ExportExcel":
          event.preventDefault();
          void handleExportFile("xlsx");
          break;
        case "ExportCSV":
          event.preventDefault();
          void handleExportFile("csv");
          break;
        case "ExportXLS":
          event.preventDefault();
          void handleExportFile("xls");
          break;
        case "ExportPDF":
          event.preventDefault();
          void handleExportFile("pdf");
          break;
        case "Email":
          event.preventDefault();
          void loadStaffForEmail();
          break;
        default:
          break;
      }
    };

    document.addEventListener("click", handleReportButtonClick);
    return () => {
      document.removeEventListener("click", handleReportButtonClick);
    };
  }, [handlePrintHolidays, handleExportFile, loadStaffForEmail]);

  // ======================================================
  // TABLE COLUMNS & SHARED ROW ACTION MENU
  // ======================================================

  const renderRowActionItems = useCallback(
    (holiday) => (
      <>
        {canView && (
          <DropdownMenuItem
            onClick={() => {
              setSelectedHoliday(holiday);
              setViewDialogOpen(true);
            }}
          >
            <Eye className="mr-2 size-4" />
            View
          </DropdownMenuItem>
        )}

        {canEdit && (
          <DropdownMenuItem
            onClick={() => {
              setSelectedHoliday(holiday);
              setEditDialogOpen(true);
            }}
          >
            <Pencil className="mr-2 size-4" />
            Edit
          </DropdownMenuItem>
        )}

        {(canManage || canEdit) && (
          <>
            <DropdownMenuSeparator />

            <DropdownMenuItem onClick={() => openCopyDialog(holiday)}>
              <Copy className="mr-2 size-4" />
              Copy
            </DropdownMenuItem>

            <DropdownMenuItem
              disabled={bulkLoading}
              onClick={() => {
                setSelectedIds([String(holiday.id)]);
                setActiveDialogOpen(true);
              }}
            >
              <CheckCircle className="mr-2 size-4" />
              Mark as Active
            </DropdownMenuItem>

            <DropdownMenuItem
              disabled={bulkLoading}
              onClick={() => {
                setSelectedIds([String(holiday.id)]);
                setInactiveDialogOpen(true);
              }}
            >
              <XCircle className="mr-2 size-4" />
              Mark as Inactive
            </DropdownMenuItem>
          </>
        )}

        {canDelete && (
          <>
            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="text-destructive"
              onClick={() => {
                setSelectedHoliday(holiday);
                setDeleteDialogOpen(true);
              }}
            >
              <Trash2 className="mr-2 size-4" />
              Delete
            </DropdownMenuItem>
          </>
        )}
      </>
    ),
    [canView, canEdit, canManage, canDelete, bulkLoading, openCopyDialog],
  );

  const columns = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            aria-label="Select all holidays on this page"
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={toggleCurrentPageSelection}
            disabled={holidays.length === 0 || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const holiday = row.original;
          const id = String(holiday.id);

          return (
            <Checkbox
              aria-label={`Select ${holiday.name || "holiday"}`}
              checked={selectedIds.includes(id)}
              onClick={(event) => event.stopPropagation()}
              disabled={bulkLoading}
              onCheckedChange={() => toggleRowSelection(id)}
            />
          );
        },
        size: 48,
        enableSorting: false,
        enableHiding: false,
      },
      {
        accessorKey: "id",
        id: "id",
        header: ({ column }) => (
          <DataGridColumnHeader title="#" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>#{String(row.original.id).substring(0, 8)}</span>
        ),
        size: 110,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "ID",
          skeleton: <Skeleton className="h-7 w-12" />,
        },
      },
      {
        accessorKey: "name",
        id: "name",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Holiday Name"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">{row.original.name || "-"}</span>
        ),
        size: 200,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Holiday Name",
          skeleton: <Skeleton className="h-7 w-32" />,
        },
      },
      {
        accessorKey: "fromDate",
        id: "fromDate",
        header: ({ column }) => (
          <DataGridColumnHeader title="From Date" column={column} visibility />
        ),
        cell: ({ row }) => formatDate(row.original.fromDate),
        size: 140,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "From Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "toDate",
        id: "toDate",
        header: ({ column }) => (
          <DataGridColumnHeader title="To Date" column={column} visibility />
        ),
        cell: ({ row }) => formatDate(row.original.toDate),
        size: 140,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "To Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "description",
        id: "description",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Description"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => {
          const description = row.original.description || "-";

          return (
            <span title={description}>
              {description.length > 60
                ? `${description.slice(0, 60)}...`
                : description}
            </span>
          );
        },
        enableSorting: true,
        enableHiding: true,
        size: 250,
        meta: {
          headerTitle: "Description",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },
      ...customFieldKeys.map((key) => ({
        id: `customFields.${key}`,
        accessorFn: (row) => parseCustomFields(row.customFields)[key],
        header: ({ column }) => (
          <DataGridColumnHeader
            title={formatCustomFieldLabel(key)}
            column={column}
            visibility
          />
        ),
        meta: { headerTitle: formatCustomFieldLabel(key) },
        cell: ({ row }) => {
          const customFields = parseCustomFields(row.original.customFields);

          return (
            <span
              className="block max-w-[220px] truncate"
              title={formatCustomFieldValue(customFields[key])}
            >
              {formatCustomFieldValue(customFields[key])}
            </span>
          );
        },
        size: 180,
        enableSorting: false,
        enableHiding: true,
      })),
      {
        accessorKey: "status",
        id: "status",
        header: ({ column }) => (
          <DataGridColumnHeader title="Status" column={column} visibility />
        ),
        cell: ({ row }) => {
          const active = isHolidayActive(row.original.status);

          return (
            <span
              className={
                active
                  ? "font-medium text-green-600"
                  : "font-medium text-red-600"
              }
            >
              {active ? "Active" : "Inactive"}
            </span>
          );
        },
        size: 110,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Status",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      {
        accessorKey: "createdAt",
        id: "createdAt",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Created Date"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => formatDate(row.original.createdAt),
        size: 140,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Created Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "createdByName",
        id: "createdByName",
        header: ({ column }) => (
          <DataGridColumnHeader title="Created By" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>{getAuditUserName(row.original, "created")}</span>
        ),
        size: 160,
        enableSorting: false,
        enableHiding: true,
        meta: {
          headerTitle: "Created By",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "updatedAt",
        id: "updatedAt",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Updated Date"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => formatDate(row.original.updatedAt),
        size: 140,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Updated Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "updatedByName",
        id: "updatedByName",
        header: ({ column }) => (
          <DataGridColumnHeader title="Updated By" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>{getAuditUserName(row.original, "updated")}</span>
        ),
        size: 160,
        enableSorting: false,
        enableHiding: true,
        meta: {
          headerTitle: "Updated By",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button mode="icon" variant="ghost" aria-label="Holiday actions">
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end">
              {renderRowActionItems(row.original)}
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [
      allCurrentPageSelected,
      holidays.length,
      selectedIds,
      bulkLoading,
      customFieldKeys,
      toggleCurrentPageSelection,
      toggleRowSelection,
      renderRowActionItems,
    ],
  );

  // Track visible columns & labels for Print, Export, Email, and Report Templates
  const columnLabels = useMemo(() => {
    const labels = {};
    columns.forEach((col) => {
      const id = col.id || col.accessorKey;
      if (!id || id === "select" || id === "actions") return;
      labels[id] = col.meta?.headerTitle || id;
    });
    return labels;
  }, [columns]);

  const visibleColumnIds = useMemo(
    () =>
      columns
        .map((col) => col.id || col.accessorKey)
        .filter(
          (id) =>
            id &&
            id !== "select" &&
            id !== "actions" &&
            columnVisibility[id] !== false,
        ),
    [columns, columnVisibility],
  );

  useEffect(() => {
    visibleColumnIdsRef.current = visibleColumnIds;
    columnLabelsRef.current = columnLabels;
  }, [visibleColumnIds, columnLabels]);

  // ======================================================
  // REPORT TEMPLATES & FILTER OPTIONS BAR
  // ======================================================

  const applyReportTemplate = useCallback(
    (template, { silent = false } = {}) => {
      if (!template) return;

      const filters = template.filterOptions || {};
      const nextSearch = String(filters.search ?? filters.query ?? "").trim();

      setSearchInput(nextSearch);
      setSearchQuery(nextSearch);
      setStatusFilter(filters.status || "all");
      setFromDateFrom(filters.fromDateFrom || "");
      setFromDateTo(filters.fromDateTo || "");
      setToDateFrom(filters.toDateFrom || "");
      setToDateTo(filters.toDateTo || "");
      setCreatedFrom(filters.createdFrom || "");
      setCreatedTo(filters.createdTo || "");
      setUpdatedFrom(filters.updatedFrom || "");
      setUpdatedTo(filters.updatedTo || "");
      setCreatedByFilter(normalizeMultiValues(filters.createdBy));
      setUpdatedByFilter(normalizeMultiValues(filters.updatedBy));

      if (Array.isArray(template.columns) && template.columns.length > 0) {
        const visibleSet = new Set(template.columns);
        const nextVisibility = {};

        columns.forEach((col) => {
          const colId = col.id || col.accessorKey;
          if (
            !colId ||
            colId === "select" ||
            colId === "actions" ||
            col.enableHiding === false
          ) {
            return;
          }
          nextVisibility[colId] = visibleSet.has(colId);
        });

        setColumnVisibility(nextVisibility);
      } else {
        setColumnVisibility({});
      }

      if (Array.isArray(template.sortBy) && template.sortBy.length > 0) {
        setSorting(
          template.sortBy
            .filter((item) => item?.id)
            .map((item) => ({
              id: item.id,
              desc: Boolean(item.desc),
            })),
        );
      } else if (
        template.sortBy &&
        typeof template.sortBy === "object" &&
        template.sortBy.field
      ) {
        setSorting([
          {
            id: template.sortBy.field,
            desc: template.sortBy.order === "desc",
          },
        ]);
      }

      setPagination((prev) =>
        prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
      );
      setActiveReportTemplate(template);

      if (!silent) {
        showSuccessToast(
          `Applied template "${template.name}".`,
          "holiday-report-template",
        );
      }
    },
    [columns],
  );

  // Auto-apply default report template once when loaded
  useEffect(() => {
    if (defaultTemplateAppliedRef.current || !reportTemplates.length) return;

    const defaultTemplate = reportTemplates.find((tpl) => tpl.isDefault);
    defaultTemplateAppliedRef.current = true;

    if (defaultTemplate) {
      applyReportTemplate(defaultTemplate, { silent: true });
    }
  }, [reportTemplates, applyReportTemplate]);

  const activeFilterBadges = useMemo(() => {
    const badges = [];
    const rangeLabel = (from, to) =>
      `${from ? formatDate(from) : "Any"} - ${to ? formatDate(to) : "Any"}`;

    if (searchQuery) {
      badges.push({ key: "search", label: `Search: ${searchQuery}` });
    }

    if (statusFilter && statusFilter !== "all") {
      const text =
        String(statusFilter).charAt(0).toUpperCase() +
        String(statusFilter).slice(1);
      badges.push({ key: "status", label: `Status: ${text}` });
    }

    if (fromDateFrom || fromDateTo) {
      badges.push({
        key: "fromDate",
        label: `From Date: ${rangeLabel(fromDateFrom, fromDateTo)}`,
      });
    }

    if (toDateFrom || toDateTo) {
      badges.push({
        key: "toDate",
        label: `To Date: ${rangeLabel(toDateFrom, toDateTo)}`,
      });
    }

    if (createdFrom || createdTo) {
      badges.push({
        key: "created",
        label: `Created: ${rangeLabel(createdFrom, createdTo)}`,
      });
    }

    if (createdByFilter.length > 0) {
      const names = createdByFilter.map(
        (id) => filterUserLabels[String(id)] || id,
      );
      badges.push({
        key: "createdBy",
        label: `Created By: ${names.join(", ")}`,
      });
    }

    if (updatedFrom || updatedTo) {
      badges.push({
        key: "updated",
        label: `Updated: ${rangeLabel(updatedFrom, updatedTo)}`,
      });
    }

    if (updatedByFilter.length > 0) {
      const names = updatedByFilter.map(
        (id) => filterUserLabels[String(id)] || id,
      );
      badges.push({
        key: "updatedBy",
        label: `Updated By: ${names.join(", ")}`,
      });
    }

    return badges;
  }, [
    searchQuery,
    statusFilter,
    fromDateFrom,
    fromDateTo,
    toDateFrom,
    toDateTo,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
    filterUserLabels,
  ]);

  const handleRemoveSingleFilter = useCallback((key) => {
    switch (key) {
      case "search":
        setSearchInput("");
        setSearchQuery("");
        break;
      case "status":
        setStatusFilter("all");
        break;
      case "fromDate":
        setFromDateFrom("");
        setFromDateTo("");
        break;
      case "toDate":
        setToDateFrom("");
        setToDateTo("");
        break;
      case "created":
        setCreatedFrom("");
        setCreatedTo("");
        break;
      case "createdBy":
        setCreatedByFilter([]);
        break;
      case "updated":
        setUpdatedFrom("");
        setUpdatedTo("");
        break;
      case "updatedBy":
        setUpdatedByFilter([]);
        break;
      default:
        break;
    }

    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
    );
    setActiveReportTemplate(null);
  }, []);

  const handleClearAllFilters = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("all");
    setFromDateFrom("");
    setFromDateTo("");
    setToDateFrom("");
    setToDateTo("");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setCreatedByFilter([]);
    setUpdatedByFilter([]);
    setColumnVisibility({});
    setActiveReportTemplate(null);
    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
    );
  }, []);

  const currentFilterOptions = useMemo(
    () => ({
      search: searchQuery || searchInput.trim() || "",
      query: searchQuery || searchInput.trim() || "",
      status: statusFilter || "all",
      fromDateFrom,
      fromDateTo,
      toDateFrom,
      toDateTo,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdBy: normalizeMultiValues(createdByFilter),
      updatedBy: normalizeMultiValues(updatedByFilter),
    }),
    [
      searchQuery,
      searchInput,
      statusFilter,
      fromDateFrom,
      fromDateTo,
      toDateFrom,
      toDateTo,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
  );

  // ======================================================
  // REACT TABLE & RIGHT-CLICK CONTEXT MENU
  // ======================================================

  const table = useReactTable({
    data: holidays,
    columns,
    pageCount: Math.ceil(totalRecords / pagination.pageSize),
    getRowId: (row) => String(row.id),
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

  const hasRowActions = canView || canEdit || canManage || canDelete;

  const handleRowContextMenu = useCallback(
    (event) => {
      if (!hasRowActions) return;

      // Only trigger context menu on table body rows
      const tr = event.target.closest("tbody tr");
      if (!tr) return;

      const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
      const item = holidays[rowIndex];
      if (!item) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, item });
    },
    [hasRowActions, holidays],
  );

  // ======================================================
  // TOOLBAR
  // ======================================================

  const renderToolbar = () => (
    <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
      {/* Search */}
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <div className="relative flex-1 sm:w-[250px] sm:flex-none">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

          <Input
            type="text"
            placeholder="Search holidays"
            value={searchInput}
            onChange={(event) => handleSearch(event.target.value)}
            className="w-full pl-9 pr-9"
            autoComplete="off"
          />

          {searchInput.length > 0 && (
            <button
              type="button"
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              onClick={() => handleSearch("")}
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
              Search by holiday name, from date, to date, description, or custom
              fields.
            </p>
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {/* DB Connection Status */}
        <div
          className="flex h-9 items-center gap-2 rounded-md border bg-background px-3"
          role="status"
          aria-live="polite"
        >
          <span
            className={`size-2.5 shrink-0 rounded-full ${
              dbStatus.loading
                ? "animate-pulse bg-yellow-500"
                : dbStatus.online && isOnline
                  ? "bg-green-500"
                  : "bg-red-500"
            }`}
          />

          <span className="text-xs font-medium">
            {dbStatus.loading
              ? "Checking..."
              : dbStatus.online && isOnline
                ? String(dbStatus.env || "Database").toUpperCase()
                : "Offline"}
          </span>

          <Button
            type="button"
            mode="icon"
            variant="ghost"
            size="sm"
            className="size-7"
            disabled={checkingDb || syncing}
            onClick={() => void checkDbStatus()}
            aria-label="Refresh database status"
          >
            <RefreshCw
              className={`size-4 ${checkingDb || syncing ? "animate-spin" : ""}`}
            />
          </Button>
        </div>

        {canManage && (
          <Button type="button" onClick={() => setAddDialogOpen(true)}>
            <Plus className="mr-2 size-4" />
            Add Holiday
          </Button>
        )}

        {/* Column Visibility */}
        <DataGridColumnVisibility
          table={table}
          trigger={
            <Button variant="outline">
              <Settings2 />
              Columns
            </Button>
          }
        />

        {/* Filter Sheet */}
        <StoreClientFiltersSheet
          trigger={
            <Button type="button" variant="outline">
              <Funnel className="mr-2 size-4" />
              Filter
            </Button>
          }
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          fromDateFrom={fromDateFrom}
          setFromDateFrom={setFromDateFrom}
          fromDateTo={fromDateTo}
          setFromDateTo={setFromDateTo}
          toDateFrom={toDateFrom}
          setToDateFrom={setToDateFrom}
          toDateTo={toDateTo}
          setToDateTo={setToDateTo}
          createdFrom={createdFrom}
          setCreatedFrom={setCreatedFrom}
          createdTo={createdTo}
          setCreatedTo={setCreatedTo}
          updatedFrom={updatedFrom}
          setUpdatedFrom={setUpdatedFrom}
          updatedTo={updatedTo}
          setUpdatedTo={setUpdatedTo}
          createdByFilter={createdByFilter}
          setCreatedByFilter={setCreatedByFilter}
          updatedByFilter={updatedByFilter}
          setUpdatedByFilter={setUpdatedByFilter}
          searchInput={searchInput}
          setSearchInput={setSearchInput}
          setSearchQuery={setSearchQuery}
          handleSearch={handleSearch}
          onFiltersChange={() =>
            setPagination((previous) => ({ ...previous, pageIndex: 0 }))
          }
          onSaveReportTemplate={(draftFilters) => {
            setReportDraftFilters(draftFilters);
            setReportDialogOpen(true);
          }}
        />
      </div>

      {/* Filter Options Bar (matching /inventory/item_master) */}
      {(activeReportTemplate || activeFilterBadges.length > 0) && (
        <div className="w-full space-y-1.5 rounded-md border border-border/80 bg-muted/30 px-3 py-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Funnel className="size-3.5" />
              <span>Filter Options</span>

              {activeReportTemplate && (
                <span className="ml-2 inline-flex items-center gap-1 text-foreground">
                  <Bookmark className="size-3.5 text-primary" />
                  Template: {activeReportTemplate.name}
                </span>
              )}
            </div>

            {activeFilterBadges.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive"
              >
                <X className="size-3.5" />
                Clear all
              </button>
            )}
          </div>

          {activeFilterBadges.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {activeFilterBadges.map(({ key, label }) => (
                <Badge
                  key={key}
                  variant="outline"
                  size="sm"
                  className="gap-1.5 bg-background font-normal"
                >
                  {label}
                  <button
                    type="button"
                    aria-label={`Remove filter: ${label}`}
                    title="Remove filter"
                    onClick={() => handleRemoveSingleFilter(key)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              All records (no active filters applied)
            </p>
          )}
        </div>
      )}

      {/* Bulk Actions */}
      <div className="w-full">
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {(canManage || canEdit) && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={bulkLoading}
                  onClick={() => setActiveDialogOpen(true)}
                >
                  <CheckCircle className="mr-2 size-4" />
                  {selectedIds.length} Mark Active
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={bulkLoading}
                  onClick={() => setInactiveDialogOpen(true)}
                >
                  <XCircle className="mr-2 size-4" />
                  {selectedIds.length} Mark Inactive
                </Button>
              </>
            )}

            {canDelete && (
              <Button
                type="button"
                variant="destructive"
                disabled={bulkLoading}
                onClick={handleBulkDelete}
              >
                <Trash2 className="mr-2 size-4" />
                {selectedIds.length} Delete Selected
              </Button>
            )}
          </div>
        )}
      </div>
    </CardHeader>
  );

  // ======================================================
  // ACCESS / LOADING STATES
  // ======================================================

  if (sessionStatus === "loading") {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-8 w-48" />
        </CardHeader>
        <CardTable>
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </CardTable>
      </Card>
    );
  }

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <div>
            <h3 className="text-lg font-semibold">Access Denied</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              You do not have permission to view holidays.
            </p>
          </div>
        </CardHeader>
      </Card>
    );
  }

  // ======================================================
  // RENDER
  // ======================================================

  return (
    <>
      <DataGrid
        table={table}
        recordCount={totalRecords}
        isLoading={isLoading || isFetching}
        tableLayout={{
          columnsResizable: true,
          columnsPinnable: true,
          columnsMovable: true,
          columnsVisibility: true,
        }}
        tableClassNames={{ edgeCell: "px-5" }}
      >
        <Card>
          {/* Direct invocation keeps the search input mounted */}
          {renderToolbar()}

          <CardTable>
            <ScrollArea
              type="always"
              className="w-full whitespace-nowrap rounded-md pb-3"
              onContextMenu={handleRowContextMenu}
            >
              <DataGridTable />
              <ScrollBar
                orientation="horizontal"
                className="h-3 rounded-full bg-gray-100 [&>div]:bg-gray-300 hover:[&>div]:bg-gray-400 dark:bg-muted/50 dark:[&>div]:bg-gray-600"
              />
              <ScrollBar
                orientation="vertical"
                className="w-3 rounded-full bg-gray-100 [&>div]:bg-gray-300 hover:[&>div]:bg-gray-400 dark:bg-muted/50 dark:[&>div]:bg-gray-600"
              />
            </ScrollArea>
          </CardTable>

          <CardFooter>
            <DataGridPagination />
          </CardFooter>
        </Card>
      </DataGrid>

      {/* Right-click row context menu */}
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

      {/* Add Holiday (stays open and resets after successful save) */}
      <HolidayAddDialog
        open={addDialogOpen}
        closeDialog={() => setAddDialogOpen(false)}
        onSuccess={async (newHoliday) => {
          await createHolidayNotification({
            action: "created",
            title: "Holiday Created",
            message: `${newHoliday?.name || "A holiday"} has been created.`,
            holidayId: newHoliday?.id,
            holidayName: newHoliday?.name,
          });

          await refreshHolidays();
          await syncHrHoliday();
        }}
      />

      {/* View Holiday */}
      {selectedHoliday && viewDialogOpen && (
        <HolidayViewDialog
          open={viewDialogOpen}
          Holiday={selectedHoliday}
          closeDialog={() => {
            setViewDialogOpen(false);
            setSelectedHoliday(null);
          }}
        />
      )}

      {/* Edit Holiday */}
      {selectedHoliday && editDialogOpen && (
        <HolidayEditDialog
          open={editDialogOpen}
          Holiday={selectedHoliday}
          closeDialog={() => {
            setEditDialogOpen(false);
            setSelectedHoliday(null);
          }}
          onSuccess={async (updatedHoliday) => {
            await createHolidayNotification({
              action: "updated",
              title: "Holiday Updated",
              message: `${
                updatedHoliday?.name || selectedHoliday?.name || "Holiday"
              } has been updated.`,
              holidayId: updatedHoliday?.id || selectedHoliday?.id,
              holidayName: updatedHoliday?.name || selectedHoliday?.name,
            });

            setEditDialogOpen(false);
            setSelectedHoliday(null);

            await refreshHolidays();
            await syncHrHoliday();
          }}
        />
      )}

      {/* Single Delete */}
      {selectedHoliday && deleteDialogOpen && (
        <HolidayDeleteDialog
          open={deleteDialogOpen}
          Holiday={selectedHoliday}
          closeDialog={() => {
            setDeleteDialogOpen(false);
            setSelectedHoliday(null);
          }}
          onSuccess={async () => {
            await createHolidayNotification({
              action: "deleted",
              title: "Holiday Deleted",
              message: `${selectedHoliday?.name || "Holiday"} has been deleted.`,
              holidayId: selectedHoliday?.id,
              holidayName: selectedHoliday?.name,
            });

            setDeleteDialogOpen(false);
            setSelectedHoliday(null);

            await refreshHolidays();
            await syncHrHoliday();
          }}
        />
      )}

      {/* Copy Holiday */}
      <Dialog
        open={copyDialogOpen}
        onOpenChange={(open) => {
          if (copyLoading) return;

          setCopyDialogOpen(open);
          if (!open) {
            setCopySourceHoliday(null);
            setCopyHolidayName("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Copy Holiday</DialogTitle>
            <DialogDescription>
              Enter a new name for the copied holiday.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleConfirmCopyHoliday}>
            <div className="space-y-2">
              <label
                htmlFor="copy-holiday-name"
                className="text-sm font-medium"
              >
                Holiday Name <span className="text-destructive">*</span>
              </label>

              <Input
                id="copy-holiday-name"
                value={copyHolidayName}
                onChange={(event) => setCopyHolidayName(event.target.value)}
                placeholder="Enter holiday name"
                maxLength={255}
                required
                disabled={copyLoading}
              />

              {copySourceHoliday && (
                <p className="text-xs text-muted-foreground">
                  Copying from: {copySourceHoliday.name}
                </p>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={copyLoading}
                onClick={() => setCopyDialogOpen(false)}
              >
                Cancel
              </Button>

              <Button
                type="submit"
                disabled={copyLoading || !copyHolidayName.trim()}
              >
                <Copy className="mr-2 size-4" />
                {copyLoading ? "Copying..." : "Copy Holiday"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Action Dialogs */}
      <HolidaysActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(true)}
      />

      <HolidaysInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(false)}
      />

      <HolidaysDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleConfirmBulkDelete()}
      />

      {/* Save Report Template */}
      <ReportTemplateDialog
        open={reportDialogOpen}
        onOpenChange={(open) => {
          setReportDialogOpen(open);
          if (!open) {
            setReportDraftFilters(null);
          }
        }}
        moduleName={REPORT_MODULE_NAME}
        filterOptions={reportDraftFilters || currentFilterOptions}
        columns={visibleColumnIds}
        columnLabels={columnLabels}
        sortBy={sorting}
        activeTemplate={activeReportTemplate}
        userLabels={filterUserLabels}
        onSaved={async (savedTemplate) => {
          if (reportDraftFilters) {
            applyReportTemplate(savedTemplate, { silent: true });
          } else if (savedTemplate) {
            setActiveReportTemplate(savedTemplate);
          }

          await queryClient.invalidateQueries({
            queryKey: ["report-templates", REPORT_MODULE_NAME],
          });
        }}
      />

      {/* Email Report Dialog */}
      <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
        <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col gap-0 overflow-hidden sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px] p-0">
          <form
            className="flex flex-col h-full max-h-[90vh] overflow-hidden"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSendEmail();
            }}
          >
            <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
              <DialogTitle>Email Holidays</DialogTitle>
              <DialogDescription>
                Select recipients and send the holidays report.
              </DialogDescription>
            </DialogHeader>

            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
              <DialogBody className="space-y-6 px-6 min-h-0">
                <div className="flex items-center justify-between gap-3">
                  <label className="text-sm font-medium">Recipient Email</label>
                  <span className="text-xs text-muted-foreground">
                    {selectedRecipientEmails.length} of {staffList.length}{" "}
                    selected
                  </span>
                </div>

                {/* Selected Recipients */}
                {selectedRecipientEmails.length > 0 && (
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-medium text-muted-foreground">
                        Selected recipients
                      </p>
                      <button
                        type="button"
                        className="text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setSelectedRecipientEmails([])}
                      >
                        Clear all
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {selectedRecipientEmails.map((email) => {
                        const person = staffList.find(
                          (staff) => staff.email === email,
                        );

                        return (
                          <span
                            key={email}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs"
                          >
                            <span className="max-w-[220px] truncate">
                              {person?.name || email}
                            </span>

                            <button
                              type="button"
                              aria-label={`Remove ${email}`}
                              className="rounded-full text-muted-foreground hover:text-destructive"
                              onClick={() =>
                                setSelectedRecipientEmails((previous) =>
                                  previous.filter((item) => item !== email),
                                )
                              }
                            >
                              <X className="size-3.5" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Staff Selection */}
                <div className="overflow-hidden rounded-lg border">
                  <div className="border-b bg-muted/30 p-2">
                    <label className="flex cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={
                          staffList.length > 0 &&
                          staffList.every((person) =>
                            selectedRecipientEmails.includes(person.email),
                          )
                        }
                        disabled={staffLoading || staffList.length === 0}
                        onCheckedChange={(checked) => {
                          setSelectedRecipientEmails((previous) =>
                            checked === true
                              ? [
                                  ...new Set([
                                    ...previous,
                                    ...staffList.map((person) => person.email),
                                  ]),
                                ]
                              : previous.filter(
                                  (email) =>
                                    !staffList.some(
                                      (person) => person.email === email,
                                    ),
                                ),
                          );
                        }}
                      />
                      <span className="text-sm font-medium">
                        Select all staff
                      </span>
                    </label>
                  </div>

                  <ScrollArea className="grow max-h-50 flex flex-col h-full overflow-hidden">
                    <div className="p-2">
                      {staffLoading ? (
                        <p className="p-3 text-sm text-muted-foreground">
                          Loading staff...
                        </p>
                      ) : staffList.length === 0 ? (
                        <p className="p-3 text-sm text-muted-foreground">
                          No staff email addresses found.
                        </p>
                      ) : (
                        <div className="space-y-1">
                          {staffList.map((person) => {
                            const isSelected = selectedRecipientEmails.includes(
                              person.email,
                            );

                            return (
                              <label
                                key={`${person.id}-${person.email}`}
                                className="flex cursor-pointer items-start gap-3 rounded-md p-2.5 transition-colors hover:bg-muted/60"
                              >
                                <Checkbox
                                  className="mt-0.5"
                                  checked={isSelected}
                                  onCheckedChange={(checked) => {
                                    setSelectedRecipientEmails((previous) =>
                                      checked === true
                                        ? [
                                            ...new Set([
                                              ...previous,
                                              person.email,
                                            ]),
                                          ]
                                        : previous.filter(
                                            (email) => email !== person.email,
                                          ),
                                    );
                                  }}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium">
                                    {person.name}
                                  </span>
                                  <span className="block break-all text-xs text-muted-foreground">
                                    {person.email}
                                  </span>
                                </span>
                                {isSelected && (
                                  <CheckCircle className="mt-0.5 size-4 shrink-0 text-primary" />
                                )}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </div>

                {!staffLoading && selectedRecipientEmails.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Select at least one recipient to send the report.
                  </p>
                )}

                {/* Email Subject */}
                <div className="space-y-2">
                  <label
                    htmlFor="holiday-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>
                  <Input
                    id="holiday-subject"
                    required
                    value={emailSubject}
                    onChange={(event) => setEmailSubject(event.target.value)}
                    placeholder="Holidays Report"
                  />
                </div>

                {/* Excel Attachment */}
                <div className="rounded-lg border p-3 transition-colors hover:bg-muted/30">
                  <label className="flex cursor-pointer items-start gap-3">
                    <Checkbox
                      className="mt-0.5"
                      checked={attachExcel}
                      onCheckedChange={(checked) =>
                        setAttachExcel(checked === true)
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        Add Excel attachment
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Attach the holiday report (visible columns only) as an
                        Excel file (.xlsx).
                      </span>
                    </span>
                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>

                {/* Email Message */}
                <div className="space-y-2">
                  <label
                    htmlFor="holiday-message"
                    className="text-sm font-medium"
                  >
                    Message
                  </label>
                  <Textarea
                    id="holiday-message"
                    required
                    rows={5}
                    value={emailMessage}
                    onChange={(event) => setEmailMessage(event.target.value)}
                    placeholder="Enter your email message..."
                    className="min-h-[150px] resize-none"
                  />
                  <p className="text-xs text-muted-foreground">
                    Enter the message to include in the email sent to the
                    selected staff.
                  </p>
                </div>
              </DialogBody>

              <DialogFooter className="gap-2 px-6 pb-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEmailDialogOpen(false)}
                  disabled={emailSending}
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  disabled={
                    emailSending ||
                    staffLoading ||
                    selectedRecipientEmails.length === 0
                  }
                >
                  <Mail className="mr-2 size-4" />
                  {emailSending ? "Sending Email..." : "Send Email"}
                </Button>
              </DialogFooter>
            </ScrollArea>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
