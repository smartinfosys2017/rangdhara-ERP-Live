"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import {
  CheckCircle,
  Clock3,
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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardFooter,
  CardHeader,
  CardTable,
} from "@/components/ui/card";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import BreakTimeAddDialog from "./break-time-add-dialog";
import BreakTimeEditDialog from "./break-time-edit-dialog";
import BreakTimeDeleteDialog from "./break-time-delete-dialog";
import BreakTimeViewDialog from "./break-time-view-dialog";
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";
import BreakTimesActiveDialog from "./break-times-active-dialog";
import BreakTimesInactiveDialog from "./break-times-inactive-dialog";
import BreakTimesDeleteDialog from "./break-times-delete-dialog";

// ------------------------------------------------------
// HELPERS
// ------------------------------------------------------

const API_URL = "/api/hr/BreakTime";

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const formatDateTime = (value) => {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("en-IN");
};

const formatTime = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  const match = String(value).match(/(\d{2}):(\d{2})/);

  if (!match) return String(value);

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours > 23 || minutes > 59) return String(value);

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const isActive = (status) =>
  status === true || status === "true" || status === 1;

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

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

  return typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
};

const formatCustomFieldLabel = (key) =>
  String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value.map((item) => formatCustomFieldValue(item)).join(", ");
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
};

const createBreakTimeNotification = async ({
  action,
  title,
  message,
  breaktimeId,
  breaktimeName,
}) => {
  try {
    const response = await apiFetch("/api/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        module: "settings",
        action,
        title,
        message,
        entityId: breaktimeId ? String(breaktimeId) : null,
        entityType: "breaktime",
        entityName: breaktimeName || "Rest/Break Time",
        url: "/hr/Masters/BreakTime",
      }),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(result.message || "Notification failed.");
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("notifications-refresh"));
    }

    return result;
  } catch (error) {
    console.error("REST/BREAK TIME NOTIFICATION ERROR:", error);
    return null;
  }
};

function getBreakTimeName(item) {
  return item?.name || "Rest/Break Time";
}

// ------------------------------------------------------
// COMPONENT
// ------------------------------------------------------

export default function BreakTimeList() {
  const queryClient = useQueryClient();
  const { data: session, status: sessionStatus } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  const canView = can("breaktime.view", userPermissions);
  const canManage = can("breaktime.manage", userPermissions);
  const canEdit = can("breaktime.edit", userPermissions);
  const canDelete = can("breaktime.delete", userPermissions);

  // TABLE
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  // Default sorting: Rest/Break Time Name ascending
  const [sorting, setSorting] = useState([
    { id: "name", desc: false },
  ]);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // FILTERS
  const [fromTimeFilter, setFromTimeFilter] = useState("");
  const [toTimeFilter, setToTimeFilter] = useState("");
  const [breakTypeFilter, setBreakTypeFilter] = useState("");
  const [durationMinutesFilter, setDurationMinutesFilter] = useState("");
  const [isFlexibleFilter, setIsFlexibleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState("");
  const [updatedByFilter, setUpdatedByFilter] = useState("");

  const handleSearch = useCallback((value) => {
    setSearchInput(value);
    setSearchQuery(value.trim());

    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, []);

  // SELECTION AND BULK ACTIONS
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [activeDialogOpen, setActiveDialogOpen] = useState(false);
  const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);

  // DATABASE STATUS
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

  // CRUD DIALOGS
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedBreakTime, setSelectedBreakTime] = useState(null);

  // COPY
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [copySourceBreakTime, setCopySourceBreakTime] = useState(null);
  const [copyBreakTimeName, setCopyBreakTimeName] = useState("");
  const [copyLoading, setCopyLoading] = useState(false);

  // EMAIL
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("Rest/Break Time Report");
  const [emailMessage, setEmailMessage] = useState(
    "Dear Team,\n\nPlease find the Rest/Break Time report attached for your review.\n\n",
  );
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
  const [attachExcel, setAttachExcel] = useState(true);
  const [emailSending, setEmailSending] = useState(false);

  const syncHrBreakTime = useCallback(async () => {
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
        throw new Error(result?.message || "HR sync failed");
      }

      window.dispatchEvent(new CustomEvent("notifications-refresh"));
      return result;
    } catch (error) {
      console.error("Rest/Break Time SYNC ERROR", error);
      toast.error(error.message || "HR sync failed");
      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  // ------------------------------------------------------
  // DATABASE STATUS
  // ------------------------------------------------------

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
        throw new Error("Database status check failed.");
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

  useEffect(() => {
    void checkDbStatus();

    const interval = setInterval(() => void checkDbStatus(), 30000);

    const handleOnline = () => {
      setIsOnline(true);
      void checkDbStatus();
      queryClient.invalidateQueries({
        queryKey: ["break-time-break-times"],
      });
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
      clearInterval(interval);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [checkDbStatus, queryClient]);

  // ------------------------------------------------------
  // BUILD LIST PARAMETERS
  // ------------------------------------------------------

  const buildListParams = useCallback(
    ({ page, limit } = {}) => {
      const sort = sorting?.[0]?.id || "name";
      const dir = sorting?.[0]?.desc ? "desc" : "asc";

      return new URLSearchParams({
        page: String(page ?? pagination.pageIndex + 1),
        limit: String(limit ?? pagination.pageSize),
        query: searchQuery,
        fromTime: fromTimeFilter,
        toTime: toTimeFilter,
        breakType: breakTypeFilter,
        durationMinutes: durationMinutesFilter,
        isFlexible: isFlexibleFilter,
        status: statusFilter,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        createdBy: createdByFilter,
        updatedBy: updatedByFilter,
        sort,
        dir,
      });
    },
    [
      pagination.pageIndex,
      pagination.pageSize,
      sorting,
      searchQuery,
      fromTimeFilter,
      toTimeFilter,
      breakTypeFilter,
      durationMinutesFilter,
      isFlexibleFilter,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
  );

  // ------------------------------------------------------
  // FETCH REST/BREAK TIMES
  // ------------------------------------------------------

  const fetchBreakTimes = useCallback(async () => {
    const params = buildListParams();

    const response = await apiFetch(`${API_URL}?${params.toString()}`);
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || "Failed to load rest/break times.",
      );
    }

    return result;
  }, [buildListParams]);

  const {
    data,
    isLoading,
    isFetching,
    error,
  } = useQuery({
    queryKey: [
      "break-time-break-times",
      pagination,
      sorting,
      searchQuery,
      fromTimeFilter,
      toTimeFilter,
      breakTypeFilter,
      durationMinutesFilter,
      isFlexibleFilter,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
    queryFn: fetchBreakTimes,
    enabled: sessionStatus === "authenticated" && canView,
    staleTime: 0,
  });

  useEffect(() => {
    if (error) {
      toast.error(error.message || "Failed to load rest/break times.");
    }
  }, [error]);

  const breakTimes = useMemo(
    () => (Array.isArray(data?.data) ? data.data : []),
    [data],
  );

  const customFieldKeys = useMemo(() => {
    const keys = new Set();

    breakTimes.forEach((item) => {
      const customFields = parseCustomFields(item.customFields);

      Object.keys(customFields).forEach((key) => {
        keys.add(key);
      });
    });

    return Array.from(keys);
  }, [breakTimes]);

  const refreshBreakTimes = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["break-time-break-times"],
    });
  }, [queryClient]);

  // ------------------------------------------------------
  // SELECTION
  // ------------------------------------------------------

  const currentPageIds = useMemo(
    () => breakTimes.map((item) => String(item.id)),
    [breakTimes],
  );

  const allCurrentPageSelected =
    currentPageIds.length > 0 &&
    currentPageIds.every((id) => selectedIds.includes(id));

  const toggleCurrentPageSelection = useCallback(() => {
    setSelectedIds((previous) => {
      if (allCurrentPageSelected) {
        return previous.filter((id) => !currentPageIds.includes(id));
      }

      return [...new Set([...previous, ...currentPageIds])];
    });
  }, [allCurrentPageSelected, currentPageIds]);

  const toggleRowSelection = useCallback((id) => {
    const normalizedId = String(id);

    setSelectedIds((previous) =>
      previous.includes(normalizedId)
        ? previous.filter((item) => item !== normalizedId)
        : [...previous, normalizedId],
    );
  }, []);

  // Clear selection when the page or filters change.
  useEffect(() => {
    setSelectedIds([]);
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    fromTimeFilter,
    toTimeFilter,
    breakTypeFilter,
    durationMinutesFilter,
    isFlexibleFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // ------------------------------------------------------
  // REPORT DATA
  // ------------------------------------------------------

  const getBreakTimeReportRows = useCallback(async () => {
    if (selectedIds.length > 0) {
      const selectedSet = new Set(selectedIds.map(String));

      return breakTimes.filter((item) =>
        selectedSet.has(String(item.id)),
      );
    }

    const firstParams = buildListParams({ page: 1, limit: 100 });
    const firstResponse = await apiFetch(
      `${API_URL}?${firstParams.toString()}`,
    );
    const firstResult = await firstResponse.json().catch(() => ({}));

    if (!firstResponse.ok || firstResult.success === false) {
      throw new Error(
        firstResult.message ||
          "Failed to load the Rest/Break Time report.",
      );
    }

    const allItems = [...(firstResult.data || [])];
    const totalPages = Number(firstResult.pagination?.totalPages || 1);

    for (let page = 2; page <= totalPages; page += 1) {
      const params = buildListParams({ page, limit: 100 });
      const response = await apiFetch(`${API_URL}?${params.toString()}`);
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message ||
            "Failed to load the Rest/Break Time report.",
        );
      }

      allItems.push(...(result.data || []));
    }

    return allItems;
  }, [buildListParams, selectedIds, breakTimes]);

  // ------------------------------------------------------
  // EXCEL EXPORT
  // ------------------------------------------------------

  const buildBreakTimeExcel = useCallback((items) => {
    const allCustomFieldKeys = new Set();

    items.forEach((item) => {
      const customFields = parseCustomFields(item.customFields);

      Object.keys(customFields).forEach((key) => {
        allCustomFieldKeys.add(key);
      });
    });

    const customFieldColumns = Array.from(allCustomFieldKeys);

    const rows = items.map((item) => {
      const customFields = parseCustomFields(item.customFields);
      const breakType = String(item.breakType || "").toLowerCase();

      const row = {
        ID: item.id,
        "Rest/Break Time Name": item.name || "",
        "From Time": formatTime(item.fromTime),
        "To Time": formatTime(item.toTime),
        "Break Type": breakType
          ? breakType.charAt(0).toUpperCase() + breakType.slice(1)
          : "",
        "Duration (Minutes)": item.durationMinutes ?? "",
        Flexible: item.isFlexible ? "Yes" : "No",
      };

      customFieldColumns.forEach((key) => {
        row[formatCustomFieldLabel(key)] =
          formatCustomFieldValue(customFields[key]);
      });

      row.Status = isActive(item.status) ? "Active" : "Inactive";
      row["Created Date"] = formatDateTime(item.createdAt);
      row["Created By"] = item.createdByName || "-";
      row["Updated Date"] = formatDateTime(item.updatedAt);
      row["Updated By"] = item.updatedByName || "-";

      return row;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);

    worksheet["!cols"] = [
      { wch: 24 },
      { wch: 28 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 20 },
      { wch: 14 },
      ...customFieldColumns.map(() => ({ wch: 22 })),
      { wch: 14 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Rest-Break Times",
    );

    return workbook;
  }, []);

  const handleExportExcel = useCallback(async () => {
    try {
      toast.loading("Preparing Excel export...", {
        id: "breaktime-export",
      });

      const items = await getBreakTimeReportRows();

      if (!items.length) {
        toast.error("No rest/break times available to export.", {
          id: "breaktime-export",
        });
        return;
      }

      XLSX.writeFile(
        buildBreakTimeExcel(items),
        "rest-break-times.xlsx",
      );

      toast.success(`${items.length} rest/break time(s) exported.`, {
        id: "breaktime-export",
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Excel export failed.",
        { id: "breaktime-export" },
      );
    }
  }, [getBreakTimeReportRows, buildBreakTimeExcel]);

  // ------------------------------------------------------
  // PRINT
  // ------------------------------------------------------

  const handlePrintBreakTimes = useCallback(async () => {
    try {
      const items = await getBreakTimeReportRows();

      if (!items.length) {
        toast.error("No rest/break times available to print.");
        return;
      }

      const allCustomFieldKeys = new Set();

      items.forEach((item) => {
        const customFields = parseCustomFields(item.customFields);

        Object.keys(customFields).forEach((key) => {
          allCustomFieldKeys.add(key);
        });
      });

      const customFieldColumns = Array.from(allCustomFieldKeys);

      const headers = [
        "ID",
        "Rest/Break Time Name",
        "From Time",
        "To Time",
        "Break Type",
        "Duration (Minutes)",
        "Flexible",
        ...customFieldColumns.map(formatCustomFieldLabel),
        "Status",
        "Created Date",
        "Created By",
        "Updated Date",
        "Updated By",
      ];

      const rows = items
        .map((item) => {
          const customFields = parseCustomFields(item.customFields);
          const breakType = String(item.breakType || "").toLowerCase();

          const values = [
            item.id,
            item.name || "-",
            formatTime(item.fromTime),
            formatTime(item.toTime),
            breakType
              ? breakType.charAt(0).toUpperCase() + breakType.slice(1)
              : "-",
            item.durationMinutes ?? "-",
            item.isFlexible ? "Yes" : "No",
            ...customFieldColumns.map((key) =>
              formatCustomFieldValue(customFields[key]),
            ),
            isActive(item.status) ? "Active" : "Inactive",
            formatDate(item.createdAt),
            item.createdByName || "-",
            formatDate(item.updatedAt),
            item.updatedByName || "-",
          ];

          return `
            <tr>
              ${values
                .map((value) => `<td>${escapeHtml(value)}</td>`)
                .join("")}
            </tr>
          `;
        })
        .join("");

      const printWindow = window.open(
        "",
        "_blank",
        "width=1200,height=800",
      );

      if (!printWindow) {
        toast.error("Please allow pop-ups to print the report.");
        return;
      }

      printWindow.document.write(`
        <!doctype html>
        <html>
          <head>
            <title>Rest/Break Time Report</title>
            <meta charset="utf-8" />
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
            <h1>Rest/Break Time Report</h1>
            <p>Generated: ${escapeHtml(new Date().toLocaleString())}</p>
            <p>Total records: ${items.length}</p>

            <table>
              <thead>
                <tr>
                  ${headers
                    .map((header) => `<th>${escapeHtml(header)}</th>`)
                    .join("")}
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
      console.error("REST/BREAK TIME PRINT ERROR:", error);

      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to print rest/break times.",
      );
    }
  }, [getBreakTimeReportRows]);

  // ------------------------------------------------------
  // SINGLE STATUS TOGGLE
  // ------------------------------------------------------

  const handleToggleBreakTimeStatus = useCallback(
    async (item) => {
      if (!(canManage || canEdit)) {
        toast.error(
          "You do not have permission to change rest/break time status.",
        );
        return;
      }

      const nextStatus = !isActive(item.status);

      try {
        const response = await apiFetch(API_URL, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id: item.id,
            status: nextStatus,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Status update failed.");
        }

        toast.custom(
          () => (
            <Alert variant="mono" icon="success" close={false}>
              <AlertIcon>
                <RiCheckboxCircleFill />
              </AlertIcon>
              <AlertTitle>
                {`${getBreakTimeName(item)} marked ${
                  nextStatus ? "active" : "inactive"
                }`}
              </AlertTitle>
            </Alert>
          ),
          {
            id: "breaktime-status",
            position: "top-center",
          },
        );

        await refreshBreakTimes();
        await syncHrBreakTime();
      } catch (error) {
        console.error("REST/BREAK TIME STATUS ERROR:", error);
        toast.custom(
          () => (
            <Alert variant="mono" icon="destructive" close={false}>
              <AlertIcon>
                <RiErrorWarningFill />
              </AlertIcon>
              <AlertTitle>{error.message}</AlertTitle>
            </Alert>
          ),
          { position: "top-center" },
        );
      }
    },
    [canManage, canEdit, refreshBreakTimes, syncHrBreakTime],
  );

  // ------------------------------------------------------
  // BULK STATUS
  // ------------------------------------------------------

  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        toast.error("Select at least one rest/break time");
        return;
      }

      if (!(canManage || canEdit)) {
        toast.error(
          "You do not have permission to change rest/break time status",
        );
        return;
      }

      const idsToUpdate = [...selectedIds];

      try {
        setBulkLoading(true);

        const response = await apiFetch(API_URL, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ids: idsToUpdate,
            status,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Bulk status update failed.");
        }

        toast.custom(
          () => (
            <Alert variant="mono" icon="success" close={false}>
              <AlertIcon>
                <RiCheckboxCircleFill />
              </AlertIcon>
              <AlertTitle>
                {`${result.count ?? idsToUpdate.length} rest/break time(s) marked ${
                  status ? "active" : "inactive"
                }`}
              </AlertTitle>
            </Alert>
          ),
          {
            id: "breaktime-status-update",
            position: "top-center",
          },
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshBreakTimes();
        await syncHrBreakTime();
      } catch (error) {
        console.error("BULK REST/BREAK TIME STATUS ERROR:", error);
        toast.custom(
          () => (
            <Alert variant="mono" icon="destructive" close={false}>
              <AlertIcon>
                <RiErrorWarningFill />
              </AlertIcon>
              <AlertTitle>{error.message}</AlertTitle>
            </Alert>
          ),
          { position: "top-center" },
        );
      } finally {
        setBulkLoading(false);
      }
    },
    [selectedIds, canManage, canEdit, refreshBreakTimes, syncHrBreakTime],
  );

  // ------------------------------------------------------
  // BULK DELETE
  // ------------------------------------------------------

  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      toast.error("Select at least one rest/break time");
      return;
    }

    if (!canDelete) {
      toast.error("You do not have permission to delete rest/break times");
      return;
    }

    setBulkDeleteDialogOpen(true);
  }, [selectedIds, canDelete]);

  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) return;

    const idsToDelete = [...selectedIds];

    try {
      setBulkLoading(true);

      const response = await apiFetch(API_URL, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ids: idsToDelete,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Bulk delete failed.");
      }

      toast.custom(
        () => (
          <Alert variant="mono" icon="success" close={false}>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>
              {`${result.count ?? idsToDelete.length} rest/break time(s) deleted`}
            </AlertTitle>
          </Alert>
        ),
        {
          id: "breaktime-delete",
          position: "top-center",
        },
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      if (
        breakTimes.length === idsToDelete.length &&
        pagination.pageIndex > 0
      ) {
        setPagination((previous) => ({
          ...previous,
          pageIndex: previous.pageIndex - 1,
        }));
      }

      await refreshBreakTimes();
      await syncHrBreakTime();
    } catch (error) {
      console.error("BULK REST/BREAK TIME DELETE ERROR:", error);
      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive" close={false}>
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>{error.message}</AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );
    } finally {
      setBulkLoading(false);
    }
  }, [
    selectedIds,
    bulkLoading,
    breakTimes.length,
    pagination.pageIndex,
    refreshBreakTimes,
    syncHrBreakTime,
  ]);

  // ------------------------------------------------------
  // COPY
  // ------------------------------------------------------

  const openCopyDialog = useCallback((item) => {
    setCopySourceBreakTime(item);
    setCopyBreakTimeName(`${item.name || "Rest/Break Time"} Copy`);
    setCopyDialogOpen(true);
  }, []);

  const handleConfirmCopyBreakTime = useCallback(async () => {
    if (!copySourceBreakTime) {
      toast.error("Please select a rest/break time to copy.");
      return;
    }

    const name = copyBreakTimeName.trim();

    if (!name) {
      toast.error("Please enter a rest/break time name.");
      return;
    }

    try {
      setCopyLoading(true);

      const {
        id,
        createdAt,
        updatedAt,
        deletedAt,
        createby,
        updateby,
        createdByName,
        updatedByName,
        lastSyncAt,
        ...sourceData
      } = copySourceBreakTime;

      const response = await apiFetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...sourceData,
          name,
          status: isActive(sourceData.status),
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to copy rest/break time.",
        );
      }

      const newItem = result.data ?? result.breakTime ?? result;

      await createBreakTimeNotification({
        action: "created",
        title: "Rest/Break Time Copied",
        message: `${name} has been created from a copied rest/break time.`,
        breaktimeId: newItem?.id,
        breaktimeName: name,
      });

      setCopyDialogOpen(false);
      setCopySourceBreakTime(null);
      setCopyBreakTimeName("");

      await refreshBreakTimes();
      await syncHrBreakTime();
      toast.success("Rest/Break time copied successfully.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to copy rest/break time.",
      );
    } finally {
      setCopyLoading(false);
    }
  }, [
    copySourceBreakTime,
    copyBreakTimeName,
    refreshBreakTimes,
    syncHrBreakTime,
  ]);

  // ------------------------------------------------------
  // STAFF FOR EMAIL
  // ------------------------------------------------------

  useEffect(() => {
    if (!emailDialogOpen) return;

    let cancelled = false;

    const loadStaff = async () => {
      try {
        setStaffLoading(true);

        const response = await apiFetch("/api/staff?limit=10000");
        const result = await response.json();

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
          toast.error(error.message || "Unable to load staff recipients");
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

  const handleOpenEmailDialog = useCallback(() => {
    setSelectedRecipientEmails([]);
    setAttachExcel(true);
    setEmailSubject("Rest/Break Time Report");
    setEmailMessage(
      "Dear Team,\n\nPlease find the Rest/Break Time report attached for your review.\n\n",
    );
    setEmailDialogOpen(true);
  }, []);

  // ------------------------------------------------------
  // SEND EMAIL REPORT
  // ------------------------------------------------------

  const handleSendEmail = useCallback(async () => {
    if (!selectedRecipientEmails.length) {
      toast.error("Please select at least one recipient.");
      return;
    }

    if (!emailSubject.trim()) {
      toast.error("Please enter an email subject.");
      return;
    }

    try {
      setEmailSending(true);

      const filters = {
        query: searchQuery,
        fromTime: fromTimeFilter,
        toTime: toTimeFilter,
        breakType: breakTypeFilter,
        durationMinutes: durationMinutesFilter,
        isFlexible: isFlexibleFilter,
        status: statusFilter,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        createdBy: createdByFilter,
        updatedBy: updatedByFilter,
      };

      const response = await apiFetch(
        `${API_URL}/email-report`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recipients: selectedRecipientEmails,
            subject: emailSubject.trim(),
            message: emailMessage,
            attachExcel,
            selectedIds,
            filters,
          }),
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to send Rest/Break Time report.",
        );
      }

      toast.success(
        result.message ||
          "Rest/Break Time report email sent successfully.",
      );

      setEmailDialogOpen(false);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to send Rest/Break Time report.",
      );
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
    fromTimeFilter,
    toTimeFilter,
    breakTypeFilter,
    durationMinutesFilter,
    isFlexibleFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // Support shared Print, Export, and Email header buttons.
  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest("#Print, #Export, #Email");

      if (!button) return;

      const pathname = window.location.pathname.toLowerCase();

      const isBreakTimePage =
        pathname.includes("/hr/breaktime") ||
        pathname.includes("/hr/masters/breaktime");

      if (!isBreakTimePage) return;

      event.preventDefault();
      event.stopPropagation();

      switch (button.id) {
        case "Print":
          void handlePrintBreakTimes();
          break;

        case "Export":
          void handleExportExcel();
          break;

        case "Email":
          handleOpenEmailDialog();
          break;

        default:
          break;
      }
    };

    document.addEventListener("click", handleReportButtonClick, true);

    return () => {
      document.removeEventListener(
        "click",
        handleReportButtonClick,
        true,
      );
    };
  }, [
    handlePrintBreakTimes,
    handleExportExcel,
    handleOpenEmailDialog,
  ]);

  // ------------------------------------------------------
  // COLUMNS
  // ------------------------------------------------------

  const columns = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            aria-label="Select all rest/break times on this page"
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={toggleCurrentPageSelection}
            disabled={breakTimes.length === 0 || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const id = String(item.id);

          return (
            <Checkbox
              aria-label={`Select ${item.name || "Rest/Break Time"}`}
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
          <DataGridColumnHeader title="ID" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            #{String(row.original.id).substring(0, 8)}
          </span>
        ),
        size: 120,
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
            title="Rest/Break Time Name"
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
          headerTitle: "Rest/Break Time Name",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },
      {
        accessorKey: "fromTime",
        id: "fromTime",
        header: ({ column }) => (
          <DataGridColumnHeader title="From Time" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-2">
            <Clock3 className="size-4 text-muted-foreground" />
            {formatTime(row.original.fromTime)}
          </span>
        ),
        size: 140,
        enableSorting: true,
        meta: {
          headerTitle: "From Time",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "toTime",
        id: "toTime",
        header: ({ column }) => (
          <DataGridColumnHeader title="To Time" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-2">
            <Clock3 className="size-4 text-muted-foreground" />
            {formatTime(row.original.toTime)}
          </span>
        ),
        size: 140,
        enableSorting: true,
        meta: {
          headerTitle: "To Time",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "breakType",
        id: "breakType",
        header: ({ column }) => (
          <DataGridColumnHeader title="Break Type" column={column} visibility />
        ),
        cell: ({ row }) => {
          const breakType = String(
            row.original.breakType || "",
          ).toLowerCase();

          return (
            <span
              className={
                breakType === "paid"
                  ? "font-medium text-green-600"
                  : breakType === "unpaid"
                    ? "font-medium text-orange-600"
                    : "font-medium"
              }
            >
              {breakType
                ? breakType.charAt(0).toUpperCase() + breakType.slice(1)
                : "-"}
            </span>
          );
        },
        size: 130,
        enableSorting: true,
        meta: {
          headerTitle: "Break Type",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      {
        accessorKey: "durationMinutes",
        id: "durationMinutes",
        header: ({ column }) => (
          <DataGridColumnHeader title="Duration" column={column} visibility />
        ),
        cell: ({ row }) => {
          const duration = row.original.durationMinutes;

          return (
            <span>
              {duration !== null &&
                duration !== undefined &&
                duration !== ""
                ? `${duration} min`
                : "-"}
            </span>
          );
        },
        size: 120,
        enableSorting: true,
        meta: {
          headerTitle: "Duration",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      {
        accessorKey: "isFlexible",
        id: "isFlexible",
        header: ({ column }) => (
          <DataGridColumnHeader title="Flexible" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span
            className={
              row.original.isFlexible
                ? "font-medium text-green-600"
                : "font-medium text-muted-foreground"
            }
          >
            {row.original.isFlexible ? "Yes" : "No"}
          </span>
        ),
        size: 110,
        enableSorting: true,
        meta: {
          headerTitle: "Flexible",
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
            <span
              className="block max-w-[220px] truncate"
              title={value}
            >
              {value}
            </span>
          );
        },
        size: 180,
        enableSorting: true,
        meta: {
          headerTitle: formatCustomFieldLabel(key),
        },
      })),
      {
        accessorKey: "status",
        id: "status",
        header: ({ column }) => (
          <DataGridColumnHeader title="Status" column={column} visibility />
        ),
        cell: ({ row }) => {
          const active = isActive(row.original.status);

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
        meta: {
          headerTitle: "Status",
          skeleton: <Skeleton className="h-7 w-16" />,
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
          <DataGridColumnHeader title="Created By" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>{row.original.createdByName || "-"}</span>
        ),
        size: 180,
        enableSorting: true,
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
          <DataGridColumnHeader title="Updated By" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span>{row.original.updatedByName || "-"}</span>
        ),
        size: 180,
        enableSorting: true,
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
                  aria-label={`Actions for ${item.name || "Rest/Break Time"}`}
                >
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                {canView && (
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedBreakTime(item);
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
                      setSelectedBreakTime(item);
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

                    <DropdownMenuItem onClick={() => openCopyDialog(item)}>
                      <Copy className="mr-2 size-4" />
                      Copy
                    </DropdownMenuItem>

                    <DropdownMenuItem
                      onClick={() => void handleToggleBreakTimeStatus(item)}
                    >
                      {isActive(item.status) ? (
                        <XCircle className="mr-2 size-4" />
                      ) : (
                        <CheckCircle className="mr-2 size-4" />
                      )}
                      Mark {isActive(item.status) ? "Inactive" : "Active"}
                    </DropdownMenuItem>
                  </>
                )}

                {canDelete && (
                  <>
                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => {
                        setSelectedBreakTime(item);
                        setDeleteDialogOpen(true);
                      }}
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
      toggleCurrentPageSelection,
      toggleRowSelection,
      breakTimes.length,
      selectedIds,
      bulkLoading,
      canView,
      canEdit,
      canManage,
      canDelete,
      openCopyDialog,
      handleToggleBreakTimeStatus,
      customFieldKeys,
    ],
  );

  // ------------------------------------------------------
  // TABLE
  // ------------------------------------------------------

  const table = useReactTable({
    data: breakTimes,
    columns,
    pageCount: Math.ceil(
      (data?.pagination?.total || 0) / pagination.pageSize,
    ),
    getRowId: (row) => String(row.id),
    state: {
      pagination,
      sorting,
    },
    onPaginationChange: setPagination,
    onSortingChange: (updater) => {
      setSorting((previous) =>
        typeof updater === "function" ? updater(previous) : updater,
      );
      setPagination((previous) => ({
        ...previous,
        pageIndex: 0,
      }));
    },
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
  });

  // ------------------------------------------------------
  // LOADING AND PERMISSIONS
  // ------------------------------------------------------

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
              You do not have permission to view rest/break times.
            </p>
          </div>
        </CardHeader>
      </Card>
    );
  }

  // ------------------------------------------------------
  // RENDER
  // ------------------------------------------------------

  return (
    <>
      <DataGrid
        table={table}
        recordCount={data?.pagination?.total || 0}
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
          <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
            {/* SEARCH */}
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <div className="relative flex-1 sm:w-[250px] sm:flex-none">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                <Input
                  type="text"
                  placeholder="Search rest/break times"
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
                    Search by rest/break time name, from time, to time, break
                    type, duration, flexible break, or custom fields.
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

              {/* ADD REST/BREAK TIME */}
              {canManage && (
                <Button
                  type="button"
                  disabled={isLoading}
                  onClick={() => setAddDialogOpen(true)}
                >
                  <Plus className="mr-2 size-4" />
                  Add Rest/Break Time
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

              {/* FILTERS */}
              <StoreClientFiltersSheet
                trigger={
                  <Button type="button" variant="outline">
                    <Funnel className="mr-2 size-4" />
                    Filter
                  </Button>
                }
                fromTimeFilter={fromTimeFilter}
                setFromTimeFilter={setFromTimeFilter}
                toTimeFilter={toTimeFilter}
                setToTimeFilter={setToTimeFilter}
                breakTypeFilter={breakTypeFilter}
                setBreakTypeFilter={setBreakTypeFilter}
                durationMinutesFilter={durationMinutesFilter}
                setDurationMinutesFilter={setDurationMinutesFilter}
                isFlexibleFilter={isFlexibleFilter}
                setIsFlexibleFilter={setIsFlexibleFilter}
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

      {/* ADD */}
      <BreakTimeAddDialog
        open={addDialogOpen}
        closeDialog={() => setAddDialogOpen(false)}
        onSuccess={async (newItem) => {
          setAddDialogOpen(false);

          await createBreakTimeNotification({
            action: "created",
            title: "Rest/Break Time Created",
            message: `${newItem?.name || "A rest/break time"} has been created.`,
            breaktimeId: newItem?.id,
            breaktimeName: newItem?.name,
          });

          await refreshBreakTimes();
          await syncHrBreakTime();
        }}
      />

      {/* VIEW */}
      <BreakTimeViewDialog
        open={viewDialogOpen}
        BreakTime={selectedBreakTime}
        closeDialog={() => {
          setViewDialogOpen(false);
          setSelectedBreakTime(null);
        }}
      />

      {/* EDIT */}
      <BreakTimeEditDialog
        open={editDialogOpen}
        BreakTime={selectedBreakTime}
        closeDialog={() => {
          setEditDialogOpen(false);
          setSelectedBreakTime(null);
        }}
        onSuccess={async (updatedItem) => {
          await createBreakTimeNotification({
            action: "updated",
            title: "Rest/Break Time Updated",
            message: `${
              updatedItem?.name ||
              selectedBreakTime?.name ||
              "Rest/Break Time"
            } has been updated.`,
            breaktimeId: updatedItem?.id || selectedBreakTime?.id,
            breaktimeName: updatedItem?.name || selectedBreakTime?.name,
          });

          setEditDialogOpen(false);
          setSelectedBreakTime(null);

          await refreshBreakTimes();
          await syncHrBreakTime();
        }}
      />

      {/* DELETE */}
      <BreakTimeDeleteDialog
        open={deleteDialogOpen}
        BreakTime={selectedBreakTime}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);

          if (!open) {
            setSelectedBreakTime(null);
          }
        }}
        onSuccess={async (deletedItem) => {
          setDeleteDialogOpen(false);
          setSelectedBreakTime(null);

          await createBreakTimeNotification({
            action: "deleted",
            title: "Rest/Break Time Deleted",
            message: `${deletedItem?.name || "Rest/Break Time"} has been deleted.`,
            breaktimeId: deletedItem?.id,
            breaktimeName: deletedItem?.name,
          });

          await refreshBreakTimes();
          await syncHrBreakTime();
        }}
      />

      {/* BULK ACTIVE */}
      <BreakTimesActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(true)}
      />

      {/* BULK INACTIVE */}
      <BreakTimesInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(false)}
      />

      {/* BULK DELETE */}
      <BreakTimesDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleConfirmBulkDelete()}
      />

      {/* COPY */}
      <Dialog
        open={copyDialogOpen}
        onOpenChange={(open) => {
          if (!copyLoading) {
            setCopyDialogOpen(open);

            if (!open) {
              setCopySourceBreakTime(null);
            }
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Copy Rest/Break Time</DialogTitle>
            <DialogDescription>
              Create a new rest/break time using the selected record&apos;s settings.
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <label
              htmlFor="copy-break-time-name"
              className="mb-2 block text-sm font-medium"
            >
              New Rest/Break Time Name
            </label>

            <Input
              id="copy-break-time-name"
              value={copyBreakTimeName}
              onChange={(event) => setCopyBreakTimeName(event.target.value)}
              placeholder="Enter rest/break time name"
              maxLength={255}
            />
          </DialogBody>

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
              type="button"
              disabled={copyLoading}
              onClick={handleConfirmCopyBreakTime}
            >
              {copyLoading ? "Copying..." : "Copy Rest/Break Time"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Email report dialog */}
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
              <DialogTitle>Email Rest/Break Times</DialogTitle>
              <DialogDescription>
                Select recipients and send the rest/break times report.
              </DialogDescription>
            </DialogHeader>
            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
              {/* Recipient Selection */}
              <DialogBody className="space-y-6 px-6 min-h-0">
                <div className="flex items-center justify-between gap-3">
                  <label className="text-sm font-medium">
                    Recipient Email
                  </label>

                  <span className="text-xs text-muted-foreground">
                    {selectedRecipientEmails.length} of {staffList.length} selected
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
                            const isSelected =
                              selectedRecipientEmails.includes(person.email);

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
                    htmlFor="breaktime-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>
                  <Input
                    id="breaktime-subject"
                    required
                    value={emailSubject}
                    onChange={(event) => setEmailSubject(event.target.value)}
                    placeholder="Rest/Break Times Report"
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
                        Attach the rest/break time report as an Excel file (.xlsx)
                        to the email.
                      </span>
                    </span>
                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>
                {/* Email Message */}
                <div className="space-y-2">
                  <label
                    htmlFor="breaktime-message"
                    className="text-sm font-medium"
                  >
                    Message
                  </label>
                  <ScrollArea className="h-[150px] w-full">
                    <Textarea
                      id="breaktime-message"
                      required
                      rows={5}
                      value={emailMessage}
                      onChange={(event) => setEmailMessage(event.target.value)}
                      placeholder="Enter your email message..."
                      className="min-h-[150px] resize-none"
                    />
                  </ScrollArea>
                  <p className="text-xs text-muted-foreground">
                    Enter the message to include in the email sent to the selected staff.
                  </p>
                </div>
              </DialogBody>
              {/* Footer Actions */}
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
