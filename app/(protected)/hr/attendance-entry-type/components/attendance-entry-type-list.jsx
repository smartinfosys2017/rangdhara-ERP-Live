"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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

import AttendanceEntryTypeEditDialog from "./attendance-entry-type-edit-dialog";
import AttendanceEntryTypeDeleteDialog from "./attendance-entry-type-delete-dialog";
import AttendanceEntryTypeViewDialog from "./attendance-entry-type-view-dialog";
import AttendanceEntryTypesActiveDialog from "./attendance-entry-types-active-dialog";
import AttendanceEntryTypesInactiveDialog from "./attendance-entry-types-inactive-dialog";
import AttendanceEntryTypesDeleteDialog from "./attendance-entry-types-delete-dialog";
import { AttendanceEntryTypeFiltersSheet } from "./sheet/filters-sheet";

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

const formatCustomFieldLabel = (key) => {
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const formatEffectLabel = (effect) => {
  if (!effect) return "-";
  return String(effect);
};

const formatNumberCell = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  return String(value);
};

const escapeHtml = (value) => {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
};

// =======================================================
// NOTIFICATION
// =======================================================

const createAttendanceEntryTypeNotification = async ({
  action,
  title,
  message,
  entryTypeId = null,
  entryTypeName = null,
}) => {
  try {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: "attendance-entry-type",
        action,
        title,
        message,
        entityId:
          entryTypeId !== null && entryTypeId !== undefined
            ? String(entryTypeId)
            : null,
        entityType: "attendance-entry-type",
        entityName: entryTypeName || "Attendance Entry Type",
        url: "/hr/attendance-entry-type",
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
    console.error("ATTENDANCE ENTRY TYPE NOTIFICATION ERROR:", error);
    return null;
  }
};

// =======================================================
// ATTENDANCE ENTRY TYPE LIST
// =======================================================

const AttendanceEntryTypeList = () => {
  const queryClient = useQueryClient();
  const { data: session } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session?.user?.permissions],
  );

  const canView = can("attendance-entry-type.view", userPermissions);
  const canManage = can("attendance-entry-type.manage", userPermissions);
  const canEdit = can("attendance-entry-type.edit", userPermissions);
  const canDelete = can("attendance-entry-type.delete", userPermissions);

  // =====================================================
  // TABLE STATE
  // =====================================================

  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [sorting, setSorting] = useState([
    {
      id: "name",
      desc: false,
    },
  ]);

  // Search and filters
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [descriptionFilter, setDescriptionFilter] = useState("");
  const [effectOnSalaryFilter, setEffectOnSalaryFilter] = useState("");
  const [approvedFilter, setApprovedFilter] = useState("");
  const [unapprovedFilter, setUnapprovedFilter] = useState("");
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
  // SELECTION & SYNC
  // =====================================================

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const syncingRef = useRef(false);
  const [syncing, setSyncing] = useState(false);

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
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);

  const [selectedEntryType, setSelectedEntryType] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // =====================================================
  // BULK DIALOGS
  // =====================================================

  const [activeDialogOpen, setActiveDialogOpen] = useState(false);
  const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

  // =====================================================
  // REFRESH & SYNC
  // =====================================================

  const refreshEntryTypes = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["hr-attendance-entry-types"],
    });
  }, [queryClient]);

  const syncHrAttendanceEntryTypes = useCallback(async () => {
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

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result?.success !== true) {
        throw new Error(
          result?.message || result?.error || "HR sync failed.",
        );
      }

      await queryClient.invalidateQueries({
        queryKey: ["hr-attendance-entry-types"],
      });

      window.dispatchEvent(new CustomEvent("notifications-refresh"));

      return result;
    } catch (error) {
      console.error("ATTENDANCE ENTRY TYPE SYNC ERROR:", error);
      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [queryClient]);

  // =====================================================
  // FETCH ATTENDANCE ENTRY TYPES
  // =====================================================

  const buildListParams = useCallback(
    (page, limit) =>
      new URLSearchParams({
        page: String(page),
        limit: String(limit),
        query: searchQuery || "",
        sort: sorting?.[0]?.id || "name",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
        description: descriptionFilter || "",
        effectOnSalary: effectOnSalaryFilter || "",
        approved: approvedFilter || "",
        unapproved: unapprovedFilter || "",
        status: statusFilter || "all",
        createdFrom: createdFrom || "",
        createdTo: createdTo || "",
        updatedFrom: updatedFrom || "",
        updatedTo: updatedTo || "",
        createdBy: Array.isArray(createdByFilter)
          ? createdByFilter.join(",")
          : createdByFilter || "",
        updatedBy: Array.isArray(updatedByFilter)
          ? updatedByFilter.join(",")
          : updatedByFilter || "",
      }),
    [
      searchQuery,
      sorting,
      descriptionFilter,
      effectOnSalaryFilter,
      approvedFilter,
      unapprovedFilter,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
  );

  const fetchEntryTypes = useCallback(async () => {
    const params = buildListParams(
      pagination.pageIndex + 1,
      pagination.pageSize,
    );

    const response = await apiFetch(
      `/api/hr/attendance-entry-types?${params.toString()}`,
    );
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || "Failed to fetch Attendance Entry Types.",
      );
    }

    return result;
  }, [buildListParams, pagination.pageIndex, pagination.pageSize]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      "hr-attendance-entry-types",
      pagination.pageIndex,
      pagination.pageSize,
      sorting,
      searchQuery,
      descriptionFilter,
      effectOnSalaryFilter,
      approvedFilter,
      unapprovedFilter,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
    queryFn: fetchEntryTypes,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const entryTypes = data?.data || [];
  const totalRecords = Number(data?.pagination?.total || 0);

  // =====================================================
  // DYNAMIC CUSTOM FIELD KEYS
  // =====================================================

  const customFieldKeys = useMemo(() => {
    const keys = new Set();

    entryTypes.forEach((item) => {
      const customFields = parseCustomFields(item.customFields);
      Object.keys(customFields).forEach((key) => keys.add(key));
    });

    return Array.from(keys);
  }, [entryTypes]);

  // =====================================================
  // CURRENT PAGE SELECTION
  // =====================================================

  const currentPageIds = useMemo(
    () => entryTypes.map((item) => String(item.id)),
    [entryTypes],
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
    descriptionFilter,
    effectOnSalaryFilter,
    approvedFilter,
    unapprovedFilter,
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
      return entryTypes.filter((item) => selectedSet.has(String(item.id)));
    }

    const firstResponse = await apiFetch(
      `/api/hr/attendance-entry-types?${buildListParams(1, 100).toString()}`,
    );
    const firstResult = await firstResponse.json().catch(() => ({}));

    if (!firstResponse.ok || firstResult.success === false) {
      throw new Error(
        firstResult.message ||
          "Failed to load Attendance Entry Type report.",
      );
    }

    const allItems = [...(firstResult.data || [])];
    const totalPages = Number(firstResult.pagination?.totalPages || 1);

    for (let page = 2; page <= totalPages; page += 1) {
      const response = await apiFetch(
        `/api/hr/attendance-entry-types?${buildListParams(page, 100).toString()}`,
      );
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to load Attendance Entry Type report.",
        );
      }

      allItems.push(...(result.data || []));
    }

    return allItems;
  }, [selectedIds, entryTypes, buildListParams]);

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
        "Entry Type": item.name || "",
        Description: item.description || "",
        "Effect On Salary": formatEffectLabel(item.effectOnSalary),
        Approved: formatNumberCell(item.approved),
        Unapproved: formatNumberCell(item.unapproved),
        Status: item.status !== false ? "Active" : "Inactive",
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
      "Attendance Entry Types",
    );

    return workbook;
  }, []);

  // =====================================================
  // PRINT REPORT
  // =====================================================

  const handlePrintEntryTypes = useCallback(async () => {
    try {
      const items = await getReportRows();

      if (!items.length) {
        showErrorToast("No Attendance Entry Types available to print.");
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
        "Entry Type",
        "Description",
        "Effect On Salary",
        "Approved",
        "Unapproved",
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
            item.name || "-",
            item.description || "-",
            formatEffectLabel(item.effectOnSalary),
            formatNumberCell(item.approved),
            formatNumberCell(item.unapproved),
            item.status !== false ? "Active" : "Inactive",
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

      const printWindow = window.open("", "_blank", "width=1200,height=800");

      if (!printWindow) {
        showErrorToast("Please allow pop-ups to print the report.");
        return;
      }

      printWindow.document.write(`
        <!doctype html>
        <html>
          <head>
            <title>Attendance Entry Types Report</title>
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
            <h1>Attendance Entry Types Report</h1>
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
      console.error("ATTENDANCE ENTRY TYPE PRINT ERROR:", error);
      showErrorToast(error.message || "Print failed.");
    }
  }, [getReportRows]);

  const handleExportFile = useCallback(
    async (format = "xlsx") => {
      const normalizedFormat = String(format || "xlsx").toLowerCase();

      if (normalizedFormat === "pdf") {
        await handlePrintEntryTypes();
        return;
      }

      if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
        showErrorToast("Unsupported export format.");
        return;
      }

      try {
        toast.loading("Preparing export...", {
          id: "attendance-entry-type-export",
        });

        const items = await getReportRows();

        if (!items.length) {
          toast.dismiss("attendance-entry-type-export");
          showErrorToast("No Attendance Entry Types available to export.");
          return;
        }

        const workbook = buildExcelWorkbook(items);
        const filename = `attendance-entry-types-${new Date()
          .toISOString()
          .slice(0, 10)}.${normalizedFormat}`;

        XLSX.writeFile(workbook, filename, {
          bookType: normalizedFormat === "xls" ? "biff8" : normalizedFormat,
        });

        toast.dismiss("attendance-entry-type-export");
        showSuccessToast(`${items.length} Attendance Entry Type(s) exported.`);
      } catch (error) {
        toast.dismiss("attendance-entry-type-export");
        console.error("ATTENDANCE ENTRY TYPE EXPORT ERROR:", error);
        showErrorToast(error.message || "Export failed.");
      }
    },
    [getReportRows, buildExcelWorkbook, handlePrintEntryTypes],
  );

  const handleExportExcel = useCallback(
    () => handleExportFile("xlsx"),
    [handleExportFile],
  );

  const handleOpenEmailDialog = useCallback(() => {
    setSelectedRecipientEmails([]);
    setAttachExcel(true);
    setEmailSubject("Attendance Entry Type Report");
    setEmailMessage(
      [
        "Dear Team,",
        "",
        "Please find the Attendance Entry Type report for your review.",
        "",
        "The report includes Entry Type, description, effect on salary, approved/unapproved values, status, and creation and update dates.",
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

      if (!window.location.pathname.includes("/attendance-entry-type")) return;

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrintEntryTypes();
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
  }, [handlePrintEntryTypes, handleExportExcel, handleOpenEmailDialog]);

  useEffect(() => {
    const handleEntryTypeExport = (event) => {
      if (!window.location.pathname.includes("/attendance-entry-type")) return;
      const format = String(event.detail?.format || "").toLowerCase();
      if (["pdf", "csv", "xls", "xlsx"].includes(format)) {
        void handleExportFile(format);
      }
    };

    window.addEventListener("export", handleEntryTypeExport);
    return () => window.removeEventListener("export", handleEntryTypeExport);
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
        "/api/hr/attendance-entry-types/email-report",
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
              description: descriptionFilter,
              effectOnSalary: effectOnSalaryFilter,
              approved: approvedFilter,
              unapproved: unapprovedFilter,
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
      console.error("ATTENDANCE ENTRY TYPE EMAIL REPORT ERROR", error);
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
    descriptionFilter,
    effectOnSalaryFilter,
    approvedFilter,
    unapprovedFilter,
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
  // DELETE ENTRY TYPE
  // =====================================================

  const handleDelete = useCallback((item) => {
    setSelectedEntryType(item);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!selectedEntryType?.id) return;

    try {
      setDeleteLoading(true);

      const params = new URLSearchParams({
        id: String(selectedEntryType.id),
      });

      const response = await apiFetch(
        `/api/hr/attendance-entry-types?${params.toString()}`,
        {
          method: "DELETE",
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Attendance Entry Type deletion failed.",
        );
      }

      showSuccessToast("Attendance Entry Type deleted successfully.");

      await createAttendanceEntryTypeNotification({
        action: "deleted",
        title: "Entry Type Deleted",
        message: `${selectedEntryType.name} has been deleted.`,
        entryTypeId: selectedEntryType.id,
        entryTypeName: selectedEntryType.name,
      });

      setDeleteDialogOpen(false);
      setSelectedEntryType(null);

      setSelectedIds((previous) =>
        previous.filter((id) => id !== String(selectedEntryType.id)),
      );

      await refreshEntryTypes();
      await syncHrAttendanceEntryTypes();
    } catch (error) {
      console.error("ATTENDANCE ENTRY TYPE DELETE ERROR:", error);
      showErrorToast(
        error.message || "Attendance Entry Type deletion failed.",
      );
    } finally {
      setDeleteLoading(false);
    }
  }, [selectedEntryType, refreshEntryTypes, syncHrAttendanceEntryTypes]);

  // =====================================================
  // SINGLE STATUS TOGGLE
  // =====================================================

  const handleToggleStatus = useCallback(
    async (item) => {
      if (!(canManage || canEdit)) {
        showErrorToast(
          "You do not have permission to change Entry Type status.",
        );
        return;
      }

      const nextStatus = !(item.status !== false);

      try {
        const response = await apiFetch("/api/hr/attendance-entry-types", {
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
          `${item.name} marked ${nextStatus ? "active" : "inactive"}`,
          { id: "attendance-entry-type-status" },
        );

        await refreshEntryTypes();
        await syncHrAttendanceEntryTypes();
      } catch (error) {
        console.error("ATTENDANCE ENTRY TYPE STATUS ERROR:", error);
        showErrorToast(error.message || "Status update failed.");
      }
    },
    [canManage, canEdit, refreshEntryTypes, syncHrAttendanceEntryTypes],
  );

  // =====================================================
  // BULK STATUS
  // =====================================================

  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        showErrorToast("Select at least one Entry Type.");
        return;
      }

      if (!(canManage || canEdit)) {
        showErrorToast(
          "You do not have permission to change Entry Type status.",
        );
        return;
      }

      const idsToUpdate = selectedIds
        .map(String)
        .filter((id) => id.trim() !== "");

      try {
        setBulkLoading(true);

        const response = await apiFetch("/api/hr/attendance-entry-types", {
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
          `${result.count ?? idsToUpdate.length} Entry Type(s) marked ${status ? "active" : "inactive"}`,
          { id: "attendance-entry-type-status-update" },
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshEntryTypes();
        await syncHrAttendanceEntryTypes();
      } catch (error) {
        console.error("BULK ATTENDANCE ENTRY TYPE STATUS ERROR:", error);
        showErrorToast(error.message || "Bulk status update failed.");
      } finally {
        setBulkLoading(false);
      }
    },
    [
      selectedIds,
      canManage,
      canEdit,
      refreshEntryTypes,
      syncHrAttendanceEntryTypes,
    ],
  );

  // =====================================================
  // BULK DELETE
  // =====================================================

  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      showErrorToast("Select at least one Entry Type.");
      return;
    }

    if (!canDelete) {
      showErrorToast("You do not have permission to delete Entry Types.");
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

      const response = await apiFetch("/api/hr/attendance-entry-types", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: idsToDelete }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Bulk delete failed.");
      }

      showSuccessToast(
        `${result.count ?? idsToDelete.length} Entry Type(s) deleted`,
        { id: "attendance-entry-type-delete" },
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      if (
        entryTypes.length === idsToDelete.length &&
        pagination.pageIndex > 0
      ) {
        setPagination((previous) => ({
          ...previous,
          pageIndex: previous.pageIndex - 1,
        }));
      }

      await refreshEntryTypes();
      await syncHrAttendanceEntryTypes();
    } catch (error) {
      console.error("BULK ATTENDANCE ENTRY TYPE DELETE ERROR:", error);
      showErrorToast(error.message || "Bulk delete failed.");
    } finally {
      setBulkLoading(false);
    }
  }, [
    selectedIds,
    bulkLoading,
    entryTypes.length,
    pagination.pageIndex,
    refreshEntryTypes,
    syncHrAttendanceEntryTypes,
  ]);

  // =====================================================
  // ONLINE / OFFLINE & REFRESH EVENTS
  // =====================================================

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await checkDbStatus();
      await refreshEntryTypes();
      await syncHrAttendanceEntryTypes();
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
  }, [checkDbStatus, refreshEntryTypes, syncHrAttendanceEntryTypes]);

  useEffect(() => {
    void checkDbStatus();

    const interval = setInterval(() => void checkDbStatus(), 30000);
    return () => clearInterval(interval);
  }, [checkDbStatus]);

  useEffect(() => {
    const handleRefresh = () => {
      void refreshEntryTypes();
    };

    window.addEventListener("attendance-entry-types-refresh", handleRefresh);
    return () => {
      window.removeEventListener(
        "attendance-entry-types-refresh",
        handleRefresh,
      );
    };
  }, [refreshEntryTypes]);

  // =====================================================
  // TABLE COLUMNS
  // =====================================================

  const columns = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            aria-label="Select all Entry Types on this page"
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={() => toggleCurrentPageSelection()}
            disabled={!entryTypes.length || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const id = String(item.id);

          return (
            <Checkbox
              aria-label={`Select ${item.name}`}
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
        accessorKey: "name",
        id: "name",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Entry Type"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">{row.original.name || "-"}</span>
        ),
        size: 220,
        enableSorting: true,
        meta: {
          headerTitle: "Entry Type",
          skeleton: <Skeleton className="h-7 w-40" />,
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
          const value = row.original.description || "-";
          return (
            <span className="block max-w-[240px] truncate" title={value}>
              {value}
            </span>
          );
        },
        size: 240,
        enableSorting: true,
        meta: {
          headerTitle: "Description",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },
      {
        accessorKey: "effectOnSalary",
        id: "effectOnSalary",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Effect On Salary"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => {
          const effect = row.original.effectOnSalary;
          if (!effect) {
            return <span className="text-muted-foreground">-</span>;
          }
          return (
            <Badge
              size="sm"
              appearance="light"
              variant={effect === "Addition" ? "success" : "destructive"}
            >
              {effect}
            </Badge>
          );
        },
        size: 160,
        enableSorting: true,
        meta: {
          headerTitle: "Effect On Salary",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "approved",
        id: "approved",
        header: ({ column }) => (
          <DataGridColumnHeader title="Approved" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>{formatNumberCell(row.original.approved)}</span>
        ),
        size: 120,
        enableSorting: true,
        meta: {
          headerTitle: "Approved",
          skeleton: <Skeleton className="h-7 w-16" />,
        },
      },
      {
        accessorKey: "unapproved",
        id: "unapproved",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Unapproved"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span>{formatNumberCell(row.original.unapproved)}</span>
        ),
        size: 120,
        enableSorting: true,
        meta: {
          headerTitle: "Unapproved",
          skeleton: <Skeleton className="h-7 w-16" />,
        },
      },
      {
        accessorKey: "status",
        id: "status",
        header: ({ column }) => (
          <DataGridColumnHeader title="Status" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span
            className={
              row.original.status !== false
                ? "font-medium text-green-600"
                : "font-medium text-red-600"
            }
          >
            {row.original.status !== false ? "Active" : "Inactive"}
          </span>
        ),
        size: 110,
        enableSorting: true,
        meta: {
          headerTitle: "Status",
          skeleton: <Skeleton className="h-7 w-16" />,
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

          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  className="h-7 w-7"
                  mode="icon"
                  variant="ghost"
                  aria-label={`Actions for ${item.name}`}
                >
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                {canView && (
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedEntryType(item);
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
                      setSelectedEntryType(item);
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
                    {item.status !== false ? (
                      <XCircle className="mr-2 size-4" />
                    ) : (
                      <CheckCircle className="mr-2 size-4" />
                    )}
                    Mark {item.status !== false ? "Inactive" : "Active"}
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
      entryTypes,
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
    data: entryTypes,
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
              placeholder="Search Entry Types"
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
                Search by Entry Type, description, effect on salary,
                approved/unapproved numbers, or custom fields.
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
              disabled={checkingDb || syncing}
              onClick={() => void checkDbStatus()}
              aria-label="Refresh database status"
            >
              <RefreshCw
                className={`size-4 ${checkingDb || syncing ? "animate-spin" : ""}`}
              />
            </Button>
          </div>

          {/* ADD ENTRY TYPE */}
          {canManage && (
            <Button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setSelectedEntryType(null);
                setEditDialogOpen(true);
              }}
            >
              <Plus className="mr-2 size-4" />
              Add Entry Type
            </Button>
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
          <AttendanceEntryTypeFiltersSheet
            trigger={
              <Button type="button" variant="outline">
                <Funnel className="mr-2 size-4" />
                Filter
              </Button>
            }
            descriptionFilter={descriptionFilter}
            setDescriptionFilter={setDescriptionFilter}
            effectOnSalaryFilter={effectOnSalaryFilter}
            setEffectOnSalaryFilter={setEffectOnSalaryFilter}
            approvedFilter={approvedFilter}
            setApprovedFilter={setApprovedFilter}
            unapprovedFilter={unapprovedFilter}
            setUnapprovedFilter={setUnapprovedFilter}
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
              You do not have permission to view Attendance Entry Types.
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
            <ScrollArea>
              <DataGridTable />
              <ScrollBar orientation="horizontal" />
            </ScrollArea>
          </CardTable>

          <CardFooter>
            <DataGridPagination />
          </CardFooter>
        </Card>
      </DataGrid>

      {/* ADD / EDIT ENTRY TYPE */}
      <AttendanceEntryTypeEditDialog
        open={editDialogOpen}
        closeDialog={() => {
          setEditDialogOpen(false);
          setSelectedEntryType(null);
        }}
        entryType={selectedEntryType}
        onSuccess={async (savedItem) => {
          const isEdit = Boolean(selectedEntryType);

          const itemName =
            savedItem?.name || selectedEntryType?.name || "Entry Type";

          const itemId = savedItem?.id || selectedEntryType?.id || null;

          await createAttendanceEntryTypeNotification({
            action: isEdit ? "updated" : "created",
            title: isEdit ? "Entry Type Updated" : "Entry Type Created",
            message: isEdit
              ? `${itemName} has been updated.`
              : `${itemName} has been created.`,
            entryTypeId: itemId,
            entryTypeName: itemName,
          });

          setEditDialogOpen(false);
          setSelectedEntryType(null);

          await refreshEntryTypes();
          await syncHrAttendanceEntryTypes();
        }}
      />

      {/* VIEW ENTRY TYPE */}
      {selectedEntryType && (
        <AttendanceEntryTypeViewDialog
          open={viewDialogOpen}
          closeDialog={() => {
            setViewDialogOpen(false);
            setSelectedEntryType(null);
          }}
          entryType={selectedEntryType}
        />
      )}

      {/* DELETE ENTRY TYPE */}
      {selectedEntryType && (
        <AttendanceEntryTypeDeleteDialog
          open={deleteDialogOpen}
          closeDialog={() => {
            setDeleteDialogOpen(false);
            setSelectedEntryType(null);
          }}
          entryType={selectedEntryType}
          loading={deleteLoading}
          onConfirm={handleDeleteConfirm}
        />
      )}

      {/* BULK ACTIVE / INACTIVE / DELETE */}
      <AttendanceEntryTypesActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(true)}
      />

      <AttendanceEntryTypesInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(false)}
      />

      <AttendanceEntryTypesDeleteDialog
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
              <DialogTitle>Email Attendance Entry Type Report</DialogTitle>
              <DialogDescription>
                Select recipients and send the Attendance Entry Type report.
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
                    htmlFor="attendance-entry-type-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>
                  <Input
                    id="attendance-entry-type-subject"
                    required
                    value={emailSubject}
                    onChange={(event) => setEmailSubject(event.target.value)}
                    placeholder="Attendance Entry Type Report"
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
                        Attach the Attendance Entry Type report as an Excel file
                        (.xlsx) to the email.
                      </span>
                    </span>
                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="attendance-entry-type-message"
                    className="text-sm font-medium"
                  >
                    Message
                  </label>
                  <ScrollArea className="h-[150px] w-full">
                    <Textarea
                      id="attendance-entry-type-message"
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

export default AttendanceEntryTypeList;
