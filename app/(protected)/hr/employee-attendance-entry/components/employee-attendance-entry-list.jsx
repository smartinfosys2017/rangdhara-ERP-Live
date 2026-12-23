"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import * as XLSX from "xlsx";

import {
  CheckCircle,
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
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/helpers";
import { can } from "@/lib/permissions";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";

import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { DataGridColumnVisibility } from "@/components/ui/data-grid-column-visibility";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";

import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import EmployeeAttendanceEntryEditDialog from "./employee-attendance-entry-edit-dialog";
import EmployeeAttendanceEntryBulkDialog from "./employee-attendance-entry-bulk-dialog";
import EmployeeAttendanceEntryDeleteDialog from "./employee-attendance-entry-delete-dialog";
import EmployeeAttendanceEntryViewDialog from "./employee-attendance-entry-view-dialog";
import EmployeeAttendanceEntriesApproveDialog from "./employee-attendance-entries-approve-dialog";
import EmployeeAttendanceEntriesUnapproveDialog from "./employee-attendance-entries-unapprove-dialog";
import EmployeeAttendanceEntriesDeleteDialog from "./employee-attendance-entries-delete-dialog";
import { EmployeeAttendanceEntryFiltersSheet } from "./sheet/filters-sheet";

// =======================================================
// HELPERS
// =======================================================

const showSuccessToast = (message, options = {}) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success">
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center", ...options },
  );
};

const showErrorToast = (message, options = {}) => {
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
    { position: "top-center", ...options },
  );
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

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const formatEntryDate = (value) => {
  if (!value) return "-";
  const dateStr = String(value).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date(`${dateStr}T00:00:00`);
    return Number.isNaN(d.getTime()) ? dateStr : format(d, "dd MMM yyyy");
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : format(d, "dd MMM yyyy");
};

const formatEntryTime = (value) => {
  if (!value) return "-";
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value).trim());
  if (!match) return String(value);
  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12;
  return `${String(hour12).padStart(2, "0")}:${minutes} ${period}`;
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

// =======================================================
// NOTIFICATION
// =======================================================

const createAttendanceEntryNotification = async ({
  action,
  title,
  message,
  entryId = null,
  entityName = null,
}) => {
  try {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: "employee-attendance-entry",
        action,
        title,
        message,
        entityId:
          entryId !== null && entryId !== undefined ? String(entryId) : null,
        entityType: "employee-attendance-entry",
        entityName: entityName || "Employee Attendance Entry",
        url: "/hr/employee-attendance-entry",
      }),
      cache: "no-store",
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result?.success) {
      throw new Error(result?.message || "Notification failed.");
    }

    window.dispatchEvent(new CustomEvent("notifications-refresh"));
    window.dispatchEvent(
      new CustomEvent("notifications-received", {
        detail: result.notification ? [result.notification] : [],
      }),
    );

    return result;
  } catch (error) {
    console.error("ATTENDANCE ENTRY NOTIFICATION ERROR:", error);
    return null;
  }
};

// =======================================================
// EMPLOYEE ATTENDANCE ENTRY LIST
// =======================================================

const EmployeeAttendanceEntryList = () => {
  const queryClient = useQueryClient();
  const { data: session } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session?.user?.permissions],
  );

  const canView = can("employee-attendance-entry.view", userPermissions);
  const canManage = can("employee-attendance-entry.manage", userPermissions);
  const canEdit = can("employee-attendance-entry.edit", userPermissions);
  const canDelete = can("employee-attendance-entry.delete", userPermissions);

  // =====================================================
  // TABLE STATE
  // =====================================================

  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [sorting, setSorting] = useState([
    {
      id: "entryDate",
      desc: true,
    },
  ]);

  // Search and filters
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState([]);
  const [entryTypeFilter, setEntryTypeFilter] = useState([]);
  const [entryDateFrom, setEntryDateFrom] = useState("");
  const [entryDateTo, setEntryDateTo] = useState("");
  const [commentFilter, setCommentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState([]);
  const [updatedByFilter, setUpdatedByFilter] = useState([]);

  // Email report
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
  const [attachExcel, setAttachExcel] = useState(true);
  const [emailSending, setEmailSending] = useState(false);

  const handleSearch = useCallback((value) => {
    setSearchInput(value);
    setSearchQuery(value.trim());

    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, []);

  // =====================================================
  // SELECTION
  // =====================================================

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);

  // =====================================================
  // DATABASE STATUS
  // =====================================================

  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  const [dbStatus, setDbStatus] = useState({
    env: "local",
    online: false,
    loading: true,
  });

  const [checkingDb, setCheckingDb] = useState(false);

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
        throw new Error("Database check failed.");
      }

      const result = await response.json();

      setDbStatus({
        env: result?.activeEnv || "local",
        online: true,
        loading: false,
      });
    } catch (error) {
      console.error("DATABASE STATUS ERROR:", error);

      setDbStatus((previous) => ({
        ...previous,
        online: false,
        loading: false,
      }));
    } finally {
      setCheckingDb(false);
    }
  }, []);

  // =====================================================
  // CRUD DIALOGS
  // =====================================================

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [bulkAddDialogOpen, setBulkAddDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);

  const [selectedEntry, setSelectedEntry] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // =====================================================
  // BULK DIALOGS
  // =====================================================

  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [unapproveDialogOpen, setUnapproveDialogOpen] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

  // =====================================================
  // REFRESH
  // =====================================================

  const refreshEntries = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["hr-employee-attendance-entries"],
    });
  }, [queryClient]);

  // =====================================================
  // BUILD LIST PARAMS & FETCH ENTRIES
  // =====================================================

  const buildListParams = useCallback(
    (page, limit) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        query: searchQuery || "",
        sort: sorting?.[0]?.id || "entryDate",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
        comment: commentFilter || "",
        status: statusFilter || "all",
        entryDateFrom: entryDateFrom || "",
        entryDateTo: entryDateTo || "",
        createdFrom: createdFrom || "",
        createdTo: createdTo || "",
        updatedFrom: updatedFrom || "",
        updatedTo: updatedTo || "",
        employeeId: Array.isArray(employeeFilter)
          ? employeeFilter.join(",")
          : employeeFilter || "",
        entryTypeId: Array.isArray(entryTypeFilter)
          ? entryTypeFilter.join(",")
          : entryTypeFilter || "",
        createdBy: Array.isArray(createdByFilter)
          ? createdByFilter.join(",")
          : createdByFilter || "",
        updatedBy: Array.isArray(updatedByFilter)
          ? updatedByFilter.join(",")
          : updatedByFilter || "",
      });

      return params;
    },
    [
      searchQuery,
      sorting,
      employeeFilter,
      entryTypeFilter,
      entryDateFrom,
      entryDateTo,
      commentFilter,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
  );

  const fetchEntries = useCallback(async () => {
    const params = buildListParams(
      pagination.pageIndex + 1,
      pagination.pageSize,
    );

    const response = await apiFetch(
      `/api/hr/employee-attendance-entry?${params.toString()}`,
    );
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || "Failed to fetch Employee Attendance Entries.",
      );
    }

    return result;
  }, [buildListParams, pagination.pageIndex, pagination.pageSize]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      "hr-employee-attendance-entries",
      pagination.pageIndex,
      pagination.pageSize,
      sorting,
      searchQuery,
      employeeFilter,
      entryTypeFilter,
      entryDateFrom,
      entryDateTo,
      commentFilter,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
    queryFn: fetchEntries,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const entries = data?.data || [];
  const totalRecords = Number(data?.pagination?.total || 0);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (employeeFilter.length) count += 1;
    if (entryTypeFilter.length) count += 1;
    if (entryDateFrom || entryDateTo) count += 1;
    if (commentFilter) count += 1;
    if (statusFilter && statusFilter !== "all") count += 1;
    if (createdFrom || createdTo) count += 1;
    if (updatedFrom || updatedTo) count += 1;
    if (createdByFilter.length) count += 1;
    if (updatedByFilter.length) count += 1;
    return count;
  }, [
    employeeFilter,
    entryTypeFilter,
    entryDateFrom,
    entryDateTo,
    commentFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // =====================================================
  // DYNAMIC CUSTOM FIELD KEYS
  // =====================================================

  const customFieldKeys = useMemo(() => {
    const keys = new Set();

    entries.forEach((item) => {
      const customFields = parseCustomFields(item.customFields);
      Object.keys(customFields).forEach((key) => keys.add(key));
    });

    return Array.from(keys);
  }, [entries]);

  // =====================================================
  // CURRENT PAGE SELECTION
  // =====================================================

  const currentPageIds = useMemo(
    () => entries.map((item) => String(item.id)),
    [entries],
  );

  const allCurrentPageSelected =
    currentPageIds.length > 0 &&
    currentPageIds.every((id) => selectedIds.includes(id));

  const toggleRowSelection = useCallback((id) => {
    const normalizedId = String(id);
    setSelectedIds((previous) =>
      previous.includes(normalizedId)
        ? previous.filter((value) => value !== normalizedId)
        : [...previous, normalizedId],
    );
  }, []);

  const toggleCurrentPageSelection = useCallback(() => {
    setSelectedIds((previous) => {
      if (allCurrentPageSelected) {
        return previous.filter((id) => !currentPageIds.includes(id));
      }
      return [...new Set([...previous, ...currentPageIds])];
    });
  }, [allCurrentPageSelected, currentPageIds]);

  useEffect(() => {
    setSelectedIds([]);
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    employeeFilter,
    entryTypeFilter,
    entryDateFrom,
    entryDateTo,
    commentFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // =====================================================
  // REPORT DATA
  // =====================================================

  const getReportRows = useCallback(async () => {
    if (selectedIds.length > 0) {
      const selectedSet = new Set(selectedIds.map(String));
      return entries.filter((item) => selectedSet.has(String(item.id)));
    }

    const firstResponse = await apiFetch(
      `/api/hr/employee-attendance-entry?${buildListParams(1, 100).toString()}`,
    );
    const firstResult = await firstResponse.json().catch(() => ({}));

    if (!firstResponse.ok || firstResult.success === false) {
      throw new Error(
        firstResult.message ||
          "Failed to load Employee Attendance Entry report.",
      );
    }

    const allItems = [...(firstResult.data || [])];
    const totalPages = Number(firstResult.pagination?.totalPages || 1);

    for (let page = 2; page <= totalPages; page += 1) {
      const response = await apiFetch(
        `/api/hr/employee-attendance-entry?${buildListParams(page, 100).toString()}`,
      );
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to load Employee Attendance Entry report.",
        );
      }

      allItems.push(...(result.data || []));
    }

    return allItems;
  }, [selectedIds, entries, buildListParams]);

  // =====================================================
  // EXCEL / CSV EXPORT
  // =====================================================

  const buildExcelWorkbook = useCallback((items) => {
    const allCustomFieldKeys = new Set();

    items.forEach((item) => {
      const customFields = parseCustomFields(item.customFields);
      Object.keys(customFields).forEach((key) => allCustomFieldKeys.add(key));
    });

    const rows = items.map((item) => {
      const customFields = parseCustomFields(item.customFields);

      const row = {
        ID: item.id,
        "Employee Code": item.employeeCode || "-",
        "Employee Name": item.employeeName || "-",
        Department: item.employeeDepartment || "-",
        Designation: item.employeeDesignation || "-",
        "Entry Type": item.entryTypeName || "-",
        Date: formatEntryDate(item.entryDateStr || item.entryDate),
        Time: formatEntryTime(item.entryTime),
        Comment: item.comment || "",
        Status: item.status || "Approved",
      };

      allCustomFieldKeys.forEach((key) => {
        row[formatCustomFieldLabel(key)] = formatCustomFieldValue(
          customFields[key],
        );
      });

      row["Created Date"] = formatDate(item.createdAt);
      row["Created By"] = item.createdByName || "-";
      row["Updated Date"] = formatDate(item.updatedAt);
      row["Updated By"] = item.updatedByName || "-";

      return row;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Attendance Entries",
    );

    return workbook;
  }, []);

  // =====================================================
  // PRINT REPORT
  // =====================================================

  const handlePrintEntries = useCallback(async () => {
    try {
      const items = await getReportRows();

      if (!items.length) {
        showErrorToast("No Employee Attendance Entries available to print.");
        return;
      }

      const allCustomFieldKeys = new Set();
      items.forEach((item) => {
        const customFields = parseCustomFields(item.customFields);
        Object.keys(customFields).forEach((key) => allCustomFieldKeys.add(key));
      });

      const customFieldColumns = Array.from(allCustomFieldKeys);

      const headers = [
        "ID",
        "Employee Code",
        "Employee Name",
        "Department",
        "Designation",
        "Entry Type",
        "Date",
        "Time",
        "Comment",
        "Status",
        ...customFieldColumns.map(formatCustomFieldLabel),
        "Created Date",
        "Created By",
        "Updated Date",
        "Updated By",
      ];

      const rows = items
        .map((item) => {
          const customFields = parseCustomFields(item.customFields);

          const values = [
            item.id,
            item.employeeCode || "-",
            item.employeeName || "-",
            item.employeeDepartment || "-",
            item.employeeDesignation || "-",
            item.entryTypeName || "-",
            formatEntryDate(item.entryDateStr || item.entryDate),
            formatEntryTime(item.entryTime),
            item.comment || "-",
            item.status || "Approved",
            ...customFieldColumns.map((key) =>
              formatCustomFieldValue(customFields[key]),
            ),
            formatDate(item.createdAt),
            item.createdByName || "-",
            formatDate(item.updatedAt),
            item.updatedByName || "-",
          ];

          return `
            <tr>
              ${values.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}
            </tr>
          `;
        })
        .join("");

      const printWindow = window.open("", "_blank", "width=1300,height=800");

      if (!printWindow) {
        showErrorToast("Please allow pop-ups to print the report.");
        return;
      }

      printWindow.document.write(`
        <!doctype html>
        <html>
          <head>
            <title>Employee Attendance Entries Report</title>
            <meta charset="utf-8">
            <style>
              body {
                font-family: Arial, sans-serif;
                padding: 24px;
                color: #222;
              }
              h1 {
                font-size: 22px;
                margin-bottom: 6px;
              }
              p {
                color: #555;
                font-size: 12px;
              }
              table {
                width: 100%;
                border-collapse: collapse;
                margin-top: 20px;
              }
              th, td {
                border: 1px solid #ccc;
                padding: 8px;
                text-align: left;
                font-size: 11px;
                overflow-wrap: anywhere;
              }
              th {
                background: #f2f2f2;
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
            <h1>Employee Attendance Entries Report</h1>
            <p>Generated: ${escapeHtml(new Date().toLocaleString())}</p>
            <p>Total records: ${items.length}</p>

            <table>
              <thead>
                <tr>
                  ${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}
                </tr>
              </thead>
              <tbody>${rows}</tbody>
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
      console.error("ATTENDANCE ENTRY PRINT ERROR:", error);
      showErrorToast(error.message || "Print failed.");
    }
  }, [getReportRows]);

  const handleExportFile = useCallback(
    async (fileFormat = "xlsx") => {
      const normalizedFormat = String(fileFormat || "xlsx").toLowerCase();

      if (normalizedFormat === "pdf") {
        await handlePrintEntries();
        return;
      }

      if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
        showErrorToast("Unsupported export format.");
        return;
      }

      try {
        toast.loading("Preparing export...", {
          id: "employee-attendance-entry-export",
        });

        const items = await getReportRows();

        if (!items.length) {
          toast.dismiss("employee-attendance-entry-export");
          showErrorToast("No Employee Attendance Entries available to export.");
          return;
        }

        const workbook = buildExcelWorkbook(items);
        const filename = `employee-attendance-entries-${new Date()
          .toISOString()
          .slice(0, 10)}.${normalizedFormat}`;

        XLSX.writeFile(workbook, filename, {
          bookType: normalizedFormat === "xls" ? "biff8" : normalizedFormat,
        });

        toast.dismiss("employee-attendance-entry-export");
        showSuccessToast(`${items.length} Attendance Entry(s) exported.`);
      } catch (error) {
        toast.dismiss("employee-attendance-entry-export");
        console.error("ATTENDANCE ENTRY EXPORT ERROR:", error);
        showErrorToast(error.message || "Export failed.");
      }
    },
    [getReportRows, buildExcelWorkbook, handlePrintEntries],
  );

  const handleExportExcel = useCallback(
    () => handleExportFile("xlsx"),
    [handleExportFile],
  );

  const handleOpenEmailDialog = useCallback(() => {
    setSelectedRecipientEmails([]);
    setAttachExcel(true);
    setEmailSubject("Employee Attendance Entry Report");
    setEmailMessage(
      [
        "Dear Team,",
        "",
        "Please find the Employee Attendance Entry report for your review.",
        "",
        "The report includes Employee Code, Employee Name, Department, Designation, Entry Type, Date, Time, Comment, Status, and creation and update details.",
        "",
        "Please review the information and let us know if any corrections are required.",
        "",
      ].join("\n"),
    );
    setEmailDialogOpen(true);
  }, []);

  // =====================================================
  // SHARED HEADER REPORT BUTTONS
  // =====================================================

  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest("#Print, #Export, #Email");
      if (!button) return;

      if (!window.location.pathname.includes("/employee-attendance-entry")) {
        return;
      }

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrintEntries();
          break;

        case "Export":
          event.preventDefault();
          void handleExportExcel();
          break;

        case "Email":
          event.preventDefault();
          handleOpenEmailDialog();
          break;

        default:
          break;
      }
    };

    document.addEventListener("click", handleReportButtonClick);
    return () => {
      document.removeEventListener("click", handleReportButtonClick);
    };
  }, [handlePrintEntries, handleExportExcel, handleOpenEmailDialog]);

  useEffect(() => {
    const handleEntryExport = (event) => {
      if (!window.location.pathname.includes("/employee-attendance-entry")) {
        return;
      }
      const exportFormat = String(event.detail?.format || "").toLowerCase();
      if (["pdf", "csv", "xls", "xlsx"].includes(exportFormat)) {
        void handleExportFile(exportFormat);
      }
    };

    window.addEventListener("export", handleEntryExport);
    return () => window.removeEventListener("export", handleEntryExport);
  }, [handleExportFile]);

  const handleSendEmail = useCallback(async () => {
    if (selectedRecipientEmails.length === 0) {
      showErrorToast("Please select at least one recipient.");
      return;
    }

    if (!emailSubject.trim() || !emailMessage.trim()) {
      showErrorToast("Please enter the email subject and message.");
      return;
    }

    try {
      setEmailSending(true);

      const response = await fetch(
        "/api/hr/employee-attendance-entry/email-report",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipients: selectedRecipientEmails,
            subject: emailSubject.trim(),
            message: emailMessage.trim(),
            attachExcel,
            selectedIds,
            filters: {
              query: searchQuery,
              employeeId: employeeFilter,
              entryTypeId: entryTypeFilter,
              entryDateFrom,
              entryDateTo,
              comment: commentFilter,
              status: statusFilter,
              createdFrom,
              createdTo,
              updatedFrom,
              updatedTo,
              createdBy: createdByFilter,
              updatedBy: updatedByFilter,
            },
          }),
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.error || result.message || "Failed to send email.",
        );
      }

      showSuccessToast(
        attachExcel
          ? "Email sent successfully with the Excel attachment."
          : "Email sent successfully.",
      );
      setEmailDialogOpen(false);
    } catch (error) {
      console.error("ATTENDANCE ENTRY EMAIL REPORT ERROR", error);
      showErrorToast(error.message || "Failed to send email.");
    } finally {
      setEmailSending(false);
    }
  }, [
    selectedRecipientEmails,
    emailSubject,
    emailMessage,
    attachExcel,
    selectedIds,
    searchQuery,
    employeeFilter,
    entryTypeFilter,
    entryDateFrom,
    entryDateTo,
    commentFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  useEffect(() => {
    if (!emailDialogOpen) return;

    let cancelled = false;

    const loadStaff = async () => {
      try {
        setStaffLoading(true);
        const response = await apiFetch("/api/staff?limit=10000");
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Failed to load staff");
        }

        const staff = Array.isArray(result)
          ? result
          : Array.isArray(result.data)
            ? result.data
            : Array.isArray(result.data?.staff)
              ? result.data.staff
              : [];

        if (!cancelled) {
          setStaffList(
            staff
              .map((person) => ({
                id: person.id,
                name:
                  person.name ||
                  person.fullName ||
                  [person.firstName, person.lastName]
                    .filter(Boolean)
                    .join(" ") ||
                  person.username ||
                  person.email ||
                  "Staff member",
                email: person.email || person.workEmail || "",
              }))
              .filter((person) => person.email),
          );
        }
      } catch (error) {
        console.error("STAFF RECIPIENT LOAD ERROR", error);
        if (!cancelled) {
          setStaffList([]);
          showErrorToast(error.message || "Failed to load staff.");
        }
      } finally {
        if (!cancelled) setStaffLoading(false);
      }
    };

    void loadStaff();

    return () => {
      cancelled = true;
    };
  }, [emailDialogOpen]);

  // =====================================================
  // DELETE ENTRY
  // =====================================================

  const handleDelete = useCallback((item) => {
    setSelectedEntry(item);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!selectedEntry?.id) return;

    try {
      setDeleteLoading(true);

      const params = new URLSearchParams({
        id: String(selectedEntry.id),
      });

      const response = await apiFetch(
        `/api/hr/employee-attendance-entry?${params.toString()}`,
        {
          method: "DELETE",
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Employee Attendance Entry deletion failed.",
        );
      }

      showSuccessToast("Employee Attendance Entry deleted successfully.");

      await createAttendanceEntryNotification({
        action: "deleted",
        title: "Attendance Entry Deleted",
        message: `${selectedEntry.employeeName || "Employee"} (${selectedEntry.entryTypeName || "Entry"}) has been deleted.`,
        entryId: selectedEntry.id,
        entityName: selectedEntry.employeeName || "Attendance Entry",
      });

      setDeleteDialogOpen(false);
      setSelectedEntry(null);

      setSelectedIds((previous) =>
        previous.filter((id) => id !== String(selectedEntry.id)),
      );

      await refreshEntries();
    } catch (error) {
      console.error("ATTENDANCE ENTRY DELETE ERROR:", error);
      showErrorToast(
        error.message || "Employee Attendance Entry deletion failed.",
      );
    } finally {
      setDeleteLoading(false);
    }
  }, [selectedEntry, refreshEntries]);

  // =====================================================
  // SINGLE STATUS TOGGLE (Approved / Unapproved)
  // =====================================================

  const handleToggleStatus = useCallback(
    async (item) => {
      if (!(canManage || canEdit)) {
        showErrorToast(
          "You do not have permission to change Attendance Entry status.",
        );
        return;
      }

      const nextStatus =
        item.status === "Approved" ? "Unapproved" : "Approved";

      try {
        const response = await apiFetch("/api/hr/employee-attendance-entry", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: item.id,
            status: nextStatus,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Status update failed.");
        }

        showSuccessToast(
          `${item.employeeName || "Entry"} marked ${nextStatus}`,
          { id: "employee-attendance-entry-status" },
        );

        await refreshEntries();
      } catch (error) {
        console.error("ATTENDANCE ENTRY STATUS ERROR:", error);
        showErrorToast(error.message || "Status update failed.");
      }
    },
    [canManage, canEdit, refreshEntries],
  );

  // =====================================================
  // BULK STATUS
  // =====================================================

  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        showErrorToast("Select at least one Attendance Entry.");
        return;
      }

      if (!(canManage || canEdit)) {
        showErrorToast(
          "You do not have permission to change Attendance Entry status.",
        );
        return;
      }

      const idsToUpdate = selectedIds
        .map(String)
        .filter((id) => id.trim() !== "");

      try {
        setBulkLoading(true);

        const response = await apiFetch("/api/hr/employee-attendance-entry", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ids: idsToUpdate,
            status,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Bulk status update failed.");
        }

        showSuccessToast(
          `${result.count ?? idsToUpdate.length} Attendance Entry(s) marked ${status}`,
          { id: "employee-attendance-entry-status-update" },
        );

        setApproveDialogOpen(false);
        setUnapproveDialogOpen(false);
        setSelectedIds([]);

        await refreshEntries();
      } catch (error) {
        console.error("BULK ATTENDANCE ENTRY STATUS ERROR:", error);
        showErrorToast(error.message || "Bulk status update failed.");
      } finally {
        setBulkLoading(false);
      }
    },
    [selectedIds, canManage, canEdit, refreshEntries],
  );

  // =====================================================
  // BULK DELETE
  // =====================================================

  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      showErrorToast("Select at least one Attendance Entry.");
      return;
    }

    if (!canDelete) {
      showErrorToast(
        "You do not have permission to delete Attendance Entries.",
      );
      return;
    }

    setBulkDeleteDialogOpen(true);
  }, [selectedIds, canDelete]);

  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) return;

    const idsToDelete = selectedIds
      .map(String)
      .filter((id) => id.trim() !== "");

    try {
      setBulkLoading(true);

      const response = await apiFetch("/api/hr/employee-attendance-entry", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: idsToDelete }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Bulk delete failed.");
      }

      showSuccessToast(
        `${result.count ?? idsToDelete.length} Attendance Entry(s) deleted`,
        { id: "employee-attendance-entry-delete" },
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      if (
        entries.length === idsToDelete.length &&
        pagination.pageIndex > 0
      ) {
        setPagination((previous) => ({
          ...previous,
          pageIndex: previous.pageIndex - 1,
        }));
      }

      await refreshEntries();
    } catch (error) {
      console.error("BULK ATTENDANCE ENTRY DELETE ERROR:", error);
      showErrorToast(error.message || "Bulk delete failed.");
    } finally {
      setBulkLoading(false);
    }
  }, [
    selectedIds,
    bulkLoading,
    entries.length,
    pagination.pageIndex,
    refreshEntries,
  ]);

  // =====================================================
  // ONLINE / OFFLINE & REFRESH EVENTS
  // =====================================================

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await checkDbStatus();
      await refreshEntries();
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
  }, [checkDbStatus, refreshEntries]);

  useEffect(() => {
    void checkDbStatus();

    const interval = setInterval(() => void checkDbStatus(), 30000);
    return () => clearInterval(interval);
  }, [checkDbStatus]);

  useEffect(() => {
    const handleRefresh = () => {
      void refreshEntries();
    };

    window.addEventListener(
      "employee-attendance-entries-refresh",
      handleRefresh,
    );
    return () => {
      window.removeEventListener(
        "employee-attendance-entries-refresh",
        handleRefresh,
      );
    };
  }, [refreshEntries]);

  // =====================================================
  // TABLE COLUMNS
  // =====================================================

  const columns = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            aria-label="Select all Attendance Entries on this page"
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={() => toggleCurrentPageSelection()}
            disabled={!entries.length || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const id = String(item.id);

          return (
            <Checkbox
              aria-label={`Select ${item.employeeName || "entry"}`}
              checked={selectedIds.includes(id)}
              onClick={(event) => event.stopPropagation()}
              onCheckedChange={() => toggleRowSelection(id)}
              disabled={bulkLoading}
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
          <DataGridColumnHeader title="ID" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            #{row.original?.id ? String(row.original.id).slice(0, 8) : "-"}
          </span>
        ),
        size: 110,
        enableSorting: true,
        enableHiding: false,
        meta: {
          headerTitle: "ID",
          skeleton: <Skeleton className="h-7 w-16" />,
        },
      },
      {
        accessorKey: "employeeCode",
        id: "employeeCode",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Emp Code"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.employeeCode || "-"}
          </span>
        ),
        size: 120,
        enableSorting: true,
        meta: {
          headerTitle: "Emp Code",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      {
        accessorKey: "employeeName",
        id: "employeeName",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Employee Name"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.employeeName || "-"}
          </span>
        ),
        size: 210,
        enableSorting: true,
        meta: {
          headerTitle: "Employee Name",
          skeleton: <Skeleton className="h-7 w-36" />,
        },
      },
      {
        accessorKey: "employeeDepartment",
        id: "employeeDepartment",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Department"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span>{row.original.employeeDepartment || "-"}</span>
        ),
        size: 150,
        enableSorting: false,
        meta: {
          headerTitle: "Department",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "employeeDesignation",
        id: "employeeDesignation",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Designation"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span>{row.original.employeeDesignation || "-"}</span>
        ),
        size: 150,
        enableSorting: false,
        meta: {
          headerTitle: "Designation",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "entryTypeName",
        id: "entryTypeName",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Entry Type"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.entryTypeName || "-"}
          </span>
        ),
        size: 180,
        enableSorting: true,
        meta: {
          headerTitle: "Entry Type",
          skeleton: <Skeleton className="h-7 w-28" />,
        },
      },
      {
        accessorKey: "entryDate",
        id: "entryDate",
        header: ({ column }) => (
          <DataGridColumnHeader title="Date" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>
            {formatEntryDate(row.original.entryDateStr || row.original.entryDate)}
          </span>
        ),
        size: 130,
        enableSorting: true,
        meta: {
          headerTitle: "Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "entryTime",
        id: "entryTime",
        header: ({ column }) => (
          <DataGridColumnHeader title="Time" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>{formatEntryTime(row.original.entryTime)}</span>
        ),
        size: 110,
        enableSorting: true,
        meta: {
          headerTitle: "Time",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      {
        accessorKey: "comment",
        id: "comment",
        header: ({ column }) => (
          <DataGridColumnHeader title="Comment" column={column} visibility />
        ),
        cell: ({ row }) => {
          const value = row.original.comment || "-";
          return (
            <span className="block max-w-[240px] truncate" title={value}>
              {value}
            </span>
          );
        },
        size: 220,
        enableSorting: true,
        meta: {
          headerTitle: "Comment",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },
      {
        accessorKey: "status",
        id: "status",
        header: ({ column }) => (
          <DataGridColumnHeader title="Status" column={column} visibility />
        ),
        cell: ({ row }) => {
          const isApproved = row.original.status === "Approved";
          return (
            <Badge
              size="sm"
              appearance="light"
              variant={isApproved ? "success" : "destructive"}
            >
              {row.original.status || "Approved"}
            </Badge>
          );
        },
        size: 120,
        enableSorting: true,
        meta: {
          headerTitle: "Status",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      // DYNAMIC CUSTOM FIELDS
      ...customFieldKeys.map((key) => ({
        id: `customFields.${key}`,
        accessorFn: (row) => {
          const customFields = parseCustomFields(row.customFields);
          return customFields[key];
        },
        header: ({ column }) => (
          <DataGridColumnHeader
            title={formatCustomFieldLabel(key)}
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => {
          const customFields = parseCustomFields(row.original.customFields);
          const value = formatCustomFieldValue(customFields[key]);
          return (
            <span className="block max-w-[220px] truncate" title={value}>
              {value}
            </span>
          );
        },
        size: 180,
        enableSorting: false,
        meta: {
          headerTitle: formatCustomFieldLabel(key),
        },
      })),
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
        cell: ({ row }) => formatDate(row.original?.createdAt),
        size: 150,
        enableSorting: true,
        meta: {
          headerTitle: "Created Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "createdByName",
        id: "createdByName",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Created By"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => <span>{row.original.createdByName || "-"}</span>,
        size: 180,
        enableSorting: false,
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
        cell: ({ row }) => formatDate(row.original?.updatedAt),
        size: 150,
        enableSorting: true,
        meta: {
          headerTitle: "Updated Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "updatedByName",
        id: "updatedByName",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Updated By"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => <span>{row.original.updatedByName || "-"}</span>,
        size: 180,
        enableSorting: false,
        meta: {
          headerTitle: "Updated By",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const item = row.original;
          const isApproved = item.status === "Approved";

          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  className="h-7 w-7"
                  mode="icon"
                  variant="ghost"
                  aria-label={`Actions for ${item.employeeName || "entry"}`}
                >
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                {canView && (
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedEntry(item);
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
                      setSelectedEntry(item);
                      setEditDialogOpen(true);
                    }}
                  >
                    <Pencil className="mr-2 size-4" />
                    Edit
                  </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                  <DropdownMenuItem
                    onClick={() => void handleToggleStatus(item)}
                  >
                    {isApproved ? (
                      <XCircle className="mr-2 size-4" />
                    ) : (
                      <CheckCircle className="mr-2 size-4" />
                    )}
                    Mark {isApproved ? "Unapproved" : "Approved"}
                  </DropdownMenuItem>
                )}

                {canDelete && (
                  <>
                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => handleDelete(item)}
                    >
                      <Trash2 className="mr-2 size-4" />
                      Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
        size: 75,
        enableSorting: false,
        enableResizing: false,
        meta: {
          skeleton: <Skeleton className="size-5" />,
        },
      },
    ],
    [
      allCurrentPageSelected,
      entries,
      selectedIds,
      bulkLoading,
      customFieldKeys,
      toggleCurrentPageSelection,
      toggleRowSelection,
      canView,
      canEdit,
      canManage,
      canDelete,
      handleToggleStatus,
      handleDelete,
    ],
  );

  // =====================================================
  // TABLE INSTANCE
  // =====================================================

  const table = useReactTable({
    columns,
    data: entries,
    pageCount: Math.ceil(totalRecords / pagination.pageSize),
    getRowId: (row) => String(row.id),
    state: {
      pagination,
      sorting,
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
  });

  // =====================================================
  // TOOLBAR
  // =====================================================

  const renderToolbar = () => {
    return (
      <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
        {/* SEARCH */}
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-[250px] sm:flex-none">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              type="text"
              placeholder="Search Attendance Entries"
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
                Search by employee name, code, department, designation, entry
                type, comment, status, or custom fields.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>

        {/* ACTIONS */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* DATABASE STATUS */}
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
                  ? String(dbStatus.env || "Database")
                      .toLowerCase()
                      .replace(/\b\w/g, (char) => char.toUpperCase())
                  : "Offline"}
            </span>

            <Button
              type="button"
              mode="icon"
              variant="ghost"
              size="sm"
              className="size-7"
              disabled={checkingDb}
              onClick={() => void checkDbStatus()}
              aria-label="Refresh database status"
            >
              <RefreshCw
                className={`size-4 ${checkingDb ? "animate-spin" : ""}`}
              />
            </Button>
          </div>

          {/* BULK ENTRY & ADD ENTRY */}
          {canManage && (
            <>
              <Button
                type="button"
                disabled={isLoading}
                onClick={() => setBulkAddDialogOpen(true)}
              >
                <Plus className="mr-2 size-4" />
                Bulk Entry
              </Button>

              <Button
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setSelectedEntry(null);
                  setEditDialogOpen(true);
                }}
              >
                <Plus className="mr-2 size-4" />
                Add Entry
              </Button>
            </>
          )}

          {/* COLUMN VISIBILITY */}
          <DataGridColumnVisibility
            table={table}
            trigger={
              <Button type="button" variant="outline">
                <Settings2 className="mr-2 size-4" />
                Columns
              </Button>
            }
          />

          {/* FILTER */}
          <EmployeeAttendanceEntryFiltersSheet
            trigger={
              <Button type="button" variant="outline" className="gap-1.5">
                <Funnel className="size-4" />
                <span>Filter</span>
                {activeFilterCount > 0 && (
                  <Badge
                    variant="primary"
                    size="xs"
                    shape="circle"
                    className="px-1.5"
                  >
                    {activeFilterCount}
                  </Badge>
                )}
              </Button>
            }
            employeeFilter={employeeFilter}
            setEmployeeFilter={setEmployeeFilter}
            entryTypeFilter={entryTypeFilter}
            setEntryTypeFilter={setEntryTypeFilter}
            entryDateFrom={entryDateFrom}
            setEntryDateFrom={setEntryDateFrom}
            entryDateTo={entryDateTo}
            setEntryDateTo={setEntryDateTo}
            commentFilter={commentFilter}
            setCommentFilter={setCommentFilter}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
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
            handleSearch={handleSearch}
            onFiltersChange={() =>
              setPagination((previous) => ({ ...previous, pageIndex: 0 }))
            }
          />
        </div>

        {/* BULK ACTIONS */}
        <div className="w-full">
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {(canManage || canEdit) && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={bulkLoading}
                    onClick={() => setApproveDialogOpen(true)}
                  >
                    <CheckCircle className="mr-2 size-4" />
                    {selectedIds.length} Mark Approved
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={bulkLoading}
                    onClick={() => setUnapproveDialogOpen(true)}
                  >
                    <XCircle className="mr-2 size-4" />
                    {selectedIds.length} Mark Unapproved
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
  };

  // =====================================================
  // ACCESS DENIED
  // =====================================================

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <div>
            <h3 className="text-lg font-semibold">Access Denied</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              You do not have permission to view Employee Attendance Entries.
            </p>
          </div>
        </CardHeader>
      </Card>
    );
  }

  // =====================================================
  // RENDER
  // =====================================================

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
        tableClassNames={{
          edgeCell: "px-5",
        }}
      >
        <Card>
          {renderToolbar()}

          <CardTable>
            <ScrollArea
              type="always"
              className="w-full whitespace-nowrap rounded-md pb-3"
            >
              <DataGridTable />
              <ScrollBar
                orientation="horizontal"
                className="h-3 rounded-full bg-gray-100 [&>div]:bg-gray-300 hover:[&>div]:bg-gray-400 dark:bg-muted/50 dark:[&>div]:bg-gray-600"
              />
            </ScrollArea>
          </CardTable>

          <CardFooter>
            <DataGridPagination />
          </CardFooter>
        </Card>
      </DataGrid>

      {/* ADD / EDIT ATTENDANCE ENTRY */}
      <EmployeeAttendanceEntryEditDialog
        open={editDialogOpen}
        closeDialog={() => {
          setEditDialogOpen(false);
          setSelectedEntry(null);
        }}
        entry={selectedEntry}
        onSuccess={async (savedItem) => {
          const isEdit = Boolean(selectedEntry);

          const empName =
            savedItem?.employeeName ||
            selectedEntry?.employeeName ||
            "Employee";
          const typeName =
            savedItem?.entryTypeName ||
            selectedEntry?.entryTypeName ||
            "Attendance Entry";
          const itemId = savedItem?.id || selectedEntry?.id || null;

          await createAttendanceEntryNotification({
            action: isEdit ? "updated" : "created",
            title: isEdit
              ? "Attendance Entry Updated"
              : "Attendance Entry Created",
            message: isEdit
              ? `${empName} (${typeName}) has been updated.`
              : `${empName} (${typeName}) has been created.`,
            entryId: itemId,
            entityName: empName,
          });

          setEditDialogOpen(false);
          setSelectedEntry(null);

          await refreshEntries();
        }}
      />

      {/* BULK ADD ATTENDANCE ENTRY */}
      <EmployeeAttendanceEntryBulkDialog
        open={bulkAddDialogOpen}
        closeDialog={() => setBulkAddDialogOpen(false)}
        onSuccess={async (createdItems) => {
          const records = Array.isArray(createdItems) ? createdItems : [];

          for (const record of records) {
            const empName = record?.employeeName || "Employee";
            const typeName = record?.entryTypeName || "Attendance Entry";

            await createAttendanceEntryNotification({
              action: "created",
              title: "Attendance Entry Created",
              message: `${empName} (${typeName}) has been created.`,
              entryId: record?.id,
              entityName: empName,
            });
          }

          await refreshEntries();
        }}
      />

      {/* VIEW ATTENDANCE ENTRY */}
      {selectedEntry && (
        <EmployeeAttendanceEntryViewDialog
          open={viewDialogOpen}
          closeDialog={() => {
            setViewDialogOpen(false);
            setSelectedEntry(null);
          }}
          entry={selectedEntry}
        />
      )}

      {/* DELETE ATTENDANCE ENTRY */}
      {selectedEntry && (
        <EmployeeAttendanceEntryDeleteDialog
          open={deleteDialogOpen}
          closeDialog={() => {
            setDeleteDialogOpen(false);
            setSelectedEntry(null);
          }}
          entry={selectedEntry}
          loading={deleteLoading}
          onConfirm={handleDeleteConfirm}
        />
      )}

      {/* BULK APPROVE / UNAPPROVE / DELETE */}
      <EmployeeAttendanceEntriesApproveDialog
        open={approveDialogOpen}
        onOpenChange={setApproveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus("Approved")}
      />

      <EmployeeAttendanceEntriesUnapproveDialog
        open={unapproveDialogOpen}
        onOpenChange={setUnapproveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus("Unapproved")}
      />

      <EmployeeAttendanceEntriesDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleConfirmBulkDelete()}
      />

      {/* EMAIL REPORT DIALOG */}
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
              <DialogTitle>Email Employee Attendance Entry Report</DialogTitle>
              <DialogDescription>
                Select recipients and send the Employee Attendance Entry report.
              </DialogDescription>
            </DialogHeader>

            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
              <DialogBody className="space-y-6 px-6 min-h-0">
                <div className="flex items-center justify-between gap-3">
                  <label className="text-sm font-medium">
                    Recipient Email
                  </label>

                  <span className="text-xs text-muted-foreground">
                    {selectedRecipientEmails.length} of {staffList.length}{" "}
                    selected
                  </span>
                </div>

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

                <div className="space-y-2">
                  <label
                    htmlFor="employee-attendance-entry-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>
                  <Input
                    id="employee-attendance-entry-subject"
                    required
                    value={emailSubject}
                    onChange={(event) => setEmailSubject(event.target.value)}
                    placeholder="Employee Attendance Entry Report"
                  />
                </div>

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
                        Attach the Employee Attendance Entry report as an Excel
                        file (.xlsx) to the email.
                      </span>
                    </span>
                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="employee-attendance-entry-message"
                    className="text-sm font-medium"
                  >
                    Message
                  </label>
                  <ScrollArea className="h-[150px] w-full">
                    <Textarea
                      id="employee-attendance-entry-message"
                      required
                      rows={5}
                      value={emailMessage}
                      onChange={(event) => setEmailMessage(event.target.value)}
                      placeholder="Enter your email message..."
                      className="min-h-[150px] resize-none"
                    />
                  </ScrollArea>

                  <p className="text-xs text-muted-foreground">
                    Enter the message to include in the email sent to the
                    selected staff.
                  </p>
                </div>
              </DialogBody>

              <DialogFooter className="gap-2 px-6 pb-4 pt-2">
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
};

export default EmployeeAttendanceEntryList;
