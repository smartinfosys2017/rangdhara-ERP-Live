"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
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

import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";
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

import QuestionnaireGroupAddDialog from "./questionnaire-group-add-dialog";
import QuestionnaireGroupDeleteDialog from "./questionnaire-group-delete-dialog";
import QuestionnaireGroupEditDialog from "./questionnaire-group-edit-dialog";
import QuestionnaireGroupViewDialog from "./questionnaire-group-view-dialog";
import QuestionnaireGroupsActiveDialog from "./questionnaire-groups-active-dialog";
import QuestionnaireGroupsDeleteDialog from "./questionnaire-groups-delete-dialog";
import QuestionnaireGroupsInactiveDialog from "./questionnaire-groups-inactive-dialog";
import { QuestionnaireGroupFiltersSheet } from "./sheet/filters-sheet";
import {
  QUESTIONNAIRE_GROUP_API,
  QUESTIONNAIRE_GROUP_QUERY_KEY,
  QUESTIONNAIRE_GROUP_ROUTE,
  ROOT_PARENT_LABEL,
  escapeHtml,
  formatDate,
  formatDateTime,
  normalizeMultiValues,
  showErrorToast,
  showSuccessToast,
} from "./questionnaire-group-utils";

// ======================================================
// HELPERS
// ======================================================

const appendMultiParam = (params, key, values) => {
  normalizeMultiValues(values).forEach((value) => {
    params.append(key, value);
  });
};

const createQuestionnaireGroupNotification = async ({
  action,
  title,
  message,
  groupId = null,
  groupName = null,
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
          groupId !== null && groupId !== undefined ? String(groupId) : null,
        entityType: "questionnaire-group",
        entityName: groupName || "Questionnaire Group",
        url: QUESTIONNAIRE_GROUP_ROUTE,
      }),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result?.success) {
      throw new Error(result?.message || "Notification failed");
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("notifications-refresh"));
      window.dispatchEvent(
        new CustomEvent("notifications-received", {
          detail: result.notification ? [result.notification] : [],
        }),
      );
    }

    return result;
  } catch (error) {
    console.error("QUESTIONNAIRE GROUP NOTIFICATION ERROR:", error);
    return null;
  }
};

// ======================================================
// MAIN COMPONENT
// ======================================================

export default function QuestionnaireGroupList() {
  const queryClient = useQueryClient();
  const { data: session, status: sessionStatus } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  const canView = can("quecategory.view", userPermissions);
  const canManage = can("quecategory.manage", userPermissions);
  const canEdit = can("quecategory.edit", userPermissions);
  const canDelete = can("quecategory.delete", userPermissions);

  // Table state
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState([{ id: "createdAt", desc: true }]);
  const [columnVisibility, setColumnVisibility] = useState({});
  const visibleColumnIdsRef = useRef([]);
  const columnLabelsRef = useRef({});

  // Search & filter state
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState([]);
  const [updatedByFilter, setUpdatedByFilter] = useState([]);

  // Selection & bulk actions state
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [activeDialogOpen, setActiveDialogOpen] = useState(false);
  const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

  // Right-click context menu state: { x, y, item }
  const [contextMenu, setContextMenu] = useState(null);

  // Connection & sync state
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
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Copy dialog state
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [copySourceItem, setCopySourceItem] = useState(null);
  const [copyGroupName, setCopyGroupName] = useState("");
  const [copyLoading, setCopyLoading] = useState(false);

  // Email report dialog state
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState(
    "Questionnaire Group Report",
  );
  const [emailMessage, setEmailMessage] = useState(
    "Dear Team,\n\nPlease find the Questionnaire Group report attached for your review.\n\n",
  );
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
  const [attachExcel, setAttachExcel] = useState(true);
  const [emailSending, setEmailSending] = useState(false);

  // Reset pagination when filters change
  useEffect(() => {
    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
    );
  }, [
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
    searchQuery,
  ]);

  // Clear selection when page or filters change
  useEffect(() => {
    setSelectedIds([]);
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    statusFilter,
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

  const refreshGroups = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: [QUESTIONNAIRE_GROUP_QUERY_KEY],
    });
  }, [queryClient]);

  const syncHrData = useCallback(async () => {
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

      window.dispatchEvent(new CustomEvent("notifications-refresh"));
      return result;
    } catch (error) {
      console.error("QUESTIONNAIRE GROUP SYNC ERROR:", error);
      showErrorToast(error.message || "HR sync failed.");
      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  const checkDbStatus = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
      return;
    }

    try {
      setCheckingDb(true);

      const response = await fetch("/api/settings/toggle", {
        cache: "no-store",
      });

      if (!response.ok) throw new Error("Database check failed");

      const result = await response.json();

      setDbStatus({
        env: result?.activeEnv || "local",
        online: true,
        loading: false,
      });
    } catch (error) {
      console.error("DATABASE STATUS ERROR:", error);
      setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
    } finally {
      setCheckingDb(false);
    }
  }, []);

  useEffect(() => {
    checkDbStatus();
    const interval = setInterval(checkDbStatus, 30000);
    return () => clearInterval(interval);
  }, [checkDbStatus]);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await checkDbStatus();
      await syncHrData();
      await refreshGroups();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [checkDbStatus, syncHrData, refreshGroups]);

  // ======================================================
  // DATA FETCHING
  // ======================================================

  const buildListParams = useCallback(
    ({ page, limit }) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        query: searchQuery,
        status: statusFilter,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        sort: sorting?.[0]?.id || "createdAt",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
      });

      appendMultiParam(params, "createdBy", createdByFilter);
      appendMultiParam(params, "updatedBy", updatedByFilter);

      return params;
    },
    [
      searchQuery,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
      sorting,
    ],
  );

  const fetchGroups = useCallback(async () => {
    const params = buildListParams({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
    });

    const response = await apiFetch(
      `${QUESTIONNAIRE_GROUP_API}?${params.toString()}`,
    );
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || "Failed to load questionnaire groups.",
      );
    }

    return result;
  }, [buildListParams, pagination.pageIndex, pagination.pageSize]);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: [
      QUESTIONNAIRE_GROUP_QUERY_KEY,
      pagination,
      sorting,
      searchQuery,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
    queryFn: fetchGroups,
    enabled: sessionStatus === "authenticated" && canView,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  useEffect(() => {
    if (error) {
      showErrorToast(error.message || "Failed to load questionnaire groups.");
    }
  }, [error]);

  const groups = useMemo(() => data?.data || [], [data]);
  const totalRecords = Number(data?.pagination?.total || 0);

  // User labels for active filter badges
  const { data: filterUsersData } = useQuery({
    queryKey: ["inventory-filter-users"],
    queryFn: async () => {
      const response = await apiFetch("/api/inventory/filter-users");
      const result = await response.json();
      if (!response.ok || !result.success) return [];
      return result.data || [];
    },
    enabled: Boolean(createdByFilter.length > 0 || updatedByFilter.length > 0),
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
    () => groups.map((item) => String(item.id)),
    [groups],
  );

  const allCurrentPageSelected =
    currentPageIds.length > 0 &&
    currentPageIds.every((id) => selectedIds.includes(id));

  const toggleRowSelection = useCallback((id) => {
    const normalizedId = String(id);
    setSelectedIds((prev) =>
      prev.includes(normalizedId)
        ? prev.filter((item) => item !== normalizedId)
        : [...prev, normalizedId],
    );
  }, []);

  const toggleCurrentPageSelection = useCallback(() => {
    setSelectedIds((prev) =>
      allCurrentPageSelected
        ? prev.filter((id) => !currentPageIds.includes(id))
        : [...new Set([...prev, ...currentPageIds])],
    );
  }, [allCurrentPageSelected, currentPageIds]);

  // ======================================================
  // PRINT, EXPORT & EMAIL (RESPECTING VISIBLE COLUMNS)
  // ======================================================

  const getColumnValue = useCallback((item, columnId) => {
    switch (columnId) {
      case "id":
        return item.id ?? "-";
      case "categoryName":
        return item.categoryName || "-";
      case "parentName":
        return item.parentName || ROOT_PARENT_LABEL;
      case "description":
        return item.description || "-";
      case "status":
        return item.status ? "Active" : "Inactive";
      case "createdAt":
        return formatDateTime(item.createdAt);
      case "createdByName":
        return item.createdByName || "-";
      case "updatedAt":
        return formatDateTime(item.updatedAt);
      case "updatedByName":
        return item.updatedByName || "-";
      default:
        return item?.[columnId] ?? "-";
    }
  }, []);

  const getReportRows = useCallback(async () => {
    if (selectedIds.length > 0) {
      const selectedSet = new Set(selectedIds.map(String));
      const params = new URLSearchParams({
        page: "1",
        limit: "10000",
        status: "all",
        sort: sorting?.[0]?.id || "createdAt",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
      });

      const response = await apiFetch(
        `${QUESTIONNAIRE_GROUP_API}?${params.toString()}`,
      );
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to load questionnaire groups.",
        );
      }

      return (result.data || []).filter((item) =>
        selectedSet.has(String(item.id)),
      );
    }

    const params = buildListParams({ page: 1, limit: 10000 });
    const response = await apiFetch(
      `${QUESTIONNAIRE_GROUP_API}?${params.toString()}`,
    );
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || "Failed to load questionnaire groups.",
      );
    }

    return result.data || [];
  }, [selectedIds, sorting, buildListParams]);

  const handlePrintGroups = useCallback(async () => {
    const printWindow = window.open("", "_blank", "width=1200,height=800");

    if (!printWindow) {
      showErrorToast("Please allow pop-ups to print the report.");
      return;
    }

    printWindow.document.write(
      "<p style='font-family:Arial;padding:24px'>Preparing report...</p>",
    );

    try {
      const items = await getReportRows();

      if (!items.length) {
        printWindow.close();
        showErrorToast("No questionnaire groups to print.");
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
          (item) => `
          <tr>
            ${reportColumns
              .map(
                (col) =>
                  `<td>${escapeHtml(getColumnValue(item, col.id))}</td>`,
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
            <title>Questionnaire Group Report</title>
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
            <h1>Questionnaire Group Report</h1>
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
      showErrorToast(error.message || "Unable to print questionnaire groups.");
    }
  }, [getReportRows, getColumnValue]);

  const handleExportFile = useCallback(
    async (format = "xlsx") => {
      const normalizedFormat = String(format || "xlsx").toLowerCase();

      if (normalizedFormat === "pdf") {
        await handlePrintGroups();
        return;
      }

      if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
        showErrorToast("Unsupported export format.");
        return;
      }

      try {
        toast.loading("Preparing export...", {
          id: "questionnaire-group-export",
        });

        const items = await getReportRows();

        if (!items.length) {
          toast.dismiss("questionnaire-group-export");
          showErrorToast("No questionnaire groups to export.");
          return;
        }

        const reportColumns = visibleColumnIdsRef.current.map((id) => ({
          id,
          label: columnLabelsRef.current[id] || id,
        }));

        if (!reportColumns.length) {
          toast.dismiss("questionnaire-group-export");
          showErrorToast(
            "Please select at least one visible column to export.",
          );
          return;
        }

        const headers = reportColumns.map((col) => col.label);
        const dataRows = items.map((item) =>
          reportColumns.map((col) => getColumnValue(item, col.id)),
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
        XLSX.utils.book_append_sheet(
          workbook,
          worksheet,
          "Questionnaire Groups",
        );

        const dateStamp = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(
          workbook,
          `questionnaire-groups-${dateStamp}.${normalizedFormat}`,
          {
            bookType: normalizedFormat === "xls" ? "biff8" : normalizedFormat,
          },
        );

        toast.dismiss("questionnaire-group-export");
        showSuccessToast(`Exported ${items.length} questionnaire group(s).`);
      } catch (error) {
        toast.dismiss("questionnaire-group-export");
        showErrorToast(error.message || "Export failed.");
      }
    },
    [getReportRows, getColumnValue, handlePrintGroups],
  );

  // ======================================================
  // SEARCH & CRUD HANDLERS
  // ======================================================

  const handleSearch = useCallback((value) => {
    setSearchInput(value);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    setSearchQuery(value.trim());
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!selectedGroup?.id || deleteLoading) return;

    try {
      setDeleteLoading(true);

      const response = await apiFetch(QUESTIONNAIRE_GROUP_API, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedGroup.id }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Delete failed.");
      }

      showSuccessToast("Questionnaire Group deleted successfully.");

      await createQuestionnaireGroupNotification({
        action: "deleted",
        title: "Questionnaire Group Deleted",
        message: `${selectedGroup.categoryName} questionnaire group has been deleted.`,
        groupId: selectedGroup.id,
        groupName: selectedGroup.categoryName,
      });

      setDeleteDialogOpen(false);
      setSelectedIds((prev) =>
        prev.filter((id) => id !== String(selectedGroup.id)),
      );
      setSelectedGroup(null);

      await refreshGroups();
      await syncHrData();
    } catch (error) {
      console.error("QUESTIONNAIRE GROUP DELETE ERROR:", error);
      showErrorToast(error.message || "Delete failed.");
    } finally {
      setDeleteLoading(false);
    }
  }, [selectedGroup, deleteLoading, refreshGroups, syncHrData]);

  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        showErrorToast("Select at least one questionnaire group.");
        return;
      }

      if (!(canManage || canEdit)) {
        showErrorToast(
          "You do not have permission to change questionnaire group status.",
        );
        return;
      }

      try {
        setBulkLoading(true);

        const response = await apiFetch(QUESTIONNAIRE_GROUP_API, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: selectedIds, status }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(result.message || "Bulk status update failed.");
        }

        showSuccessToast(
          `${result.count ?? selectedIds.length} questionnaire group(s) marked ${
            status ? "active" : "inactive"
          }.`,
          "questionnaire-group-status-update",
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshGroups();
        await syncHrData();
      } catch (error) {
        console.error("BULK QUESTIONNAIRE GROUP STATUS ERROR:", error);
        showErrorToast(
          error.message || "Unable to update selected questionnaire groups.",
        );
        await refreshGroups();
      } finally {
        setBulkLoading(false);
      }
    },
    [selectedIds, canManage, canEdit, refreshGroups, syncHrData],
  );

  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      showErrorToast("Select at least one questionnaire group.");
      return;
    }

    if (!canDelete) {
      showErrorToast(
        "You do not have permission to delete questionnaire groups.",
      );
      return;
    }

    setBulkDeleteDialogOpen(true);
  }, [selectedIds, canDelete]);

  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) return;

    const idsToDelete = [...selectedIds];

    try {
      setBulkLoading(true);

      const response = await apiFetch(QUESTIONNAIRE_GROUP_API, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: idsToDelete }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Bulk delete failed.");
      }

      showSuccessToast(
        `${result.count ?? idsToDelete.length} questionnaire group(s) deleted.`,
        "questionnaire-group-delete",
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      if (groups.length === idsToDelete.length && pagination.pageIndex > 0) {
        setPagination((prev) => ({ ...prev, pageIndex: prev.pageIndex - 1 }));
      }

      await refreshGroups();
      await syncHrData();
    } catch (error) {
      console.error("BULK QUESTIONNAIRE GROUP DELETE ERROR:", error);
      showErrorToast(
        error.message || "Unable to delete selected questionnaire groups.",
      );
      await refreshGroups();
    } finally {
      setBulkLoading(false);
    }
  }, [
    selectedIds,
    bulkLoading,
    groups.length,
    pagination.pageIndex,
    refreshGroups,
    syncHrData,
  ]);

  const openCopyDialog = useCallback((item) => {
    setCopySourceItem(item);
    setCopyGroupName(`${item.categoryName || "Questionnaire Group"} Copy`);
    setCopyDialogOpen(true);
  }, []);

  const handleConfirmCopyGroup = useCallback(
    async (event) => {
      event?.preventDefault();

      if (!copySourceItem || !copyGroupName.trim()) {
        showErrorToast("Please enter a group name.");
        return;
      }

      try {
        setCopyLoading(true);

        const response = await apiFetch(QUESTIONNAIRE_GROUP_API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            categoryName: copyGroupName.trim(),
            parentId: copySourceItem.parentId || null,
            description: copySourceItem.description || "",
            status: Boolean(copySourceItem.status),
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || "Failed to copy questionnaire group.",
          );
        }

        await createQuestionnaireGroupNotification({
          action: "created",
          title: "Questionnaire Group Copied",
          message: `${copyGroupName.trim()} has been created from a copy.`,
          groupId: result.data?.id,
          groupName: copyGroupName.trim(),
        });

        setCopyDialogOpen(false);
        setCopySourceItem(null);
        setCopyGroupName("");

        await refreshGroups();
        await syncHrData();
        showSuccessToast("Questionnaire Group copied successfully.");
      } catch (error) {
        showErrorToast(error.message || "Unable to copy questionnaire group.");
      } finally {
        setCopyLoading(false);
      }
    },
    [copySourceItem, copyGroupName, refreshGroups, syncHrData],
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

      const response = await apiFetch(`${QUESTIONNAIRE_GROUP_API}/email-report`, {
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
        throw new Error(
          result.message || "Failed to send questionnaire group report.",
        );
      }

      showSuccessToast(
        attachExcel
          ? "Questionnaire Group report emailed successfully with Excel attachment."
          : "Questionnaire Group report emailed successfully.",
      );
      setEmailDialogOpen(false);
      setSelectedRecipientEmails([]);
    } catch (error) {
      showErrorToast(
        error.message || "Unable to email questionnaire group report.",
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
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // Listen to global Export dropdown events from Demo6Layout toolbar
  useEffect(() => {
    const handleExportEvent = (event) => {
      const format = String(event.detail?.format || "").toLowerCase();
      if (["pdf", "csv", "xls", "xlsx"].includes(format)) {
        void handleExportFile(format);
      }
    };

    window.addEventListener("export", handleExportEvent);
    return () => window.removeEventListener("export", handleExportEvent);
  }, [handleExportFile]);

  // Listen to shared toolbar Print / Export / Email button clicks
  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest(
        "#Print, #Export, #ExportExcel, #ExportCSV, #ExportXLS, #ExportPDF, #Email",
      );
      if (!button) return;

      if (
        !window.location.pathname
          .toLowerCase()
          .includes("/questionnaire-group")
      ) {
        return;
      }

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrintGroups();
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
  }, [handlePrintGroups, handleExportFile, loadStaffForEmail]);

  // ======================================================
  // COLUMNS & SHARED ROW ACTION MENU
  // ======================================================

  const renderRowActionItems = useCallback(
    (item) => (
      <>
        {canView && (
          <DropdownMenuItem
            onClick={() => {
              setSelectedGroup(item);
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
              setSelectedGroup(item);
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
              disabled={bulkLoading}
              onClick={() => {
                setSelectedIds([String(item.id)]);
                setActiveDialogOpen(true);
              }}
            >
              <CheckCircle className="mr-2 size-4" />
              Mark as Active
            </DropdownMenuItem>

            <DropdownMenuItem
              disabled={bulkLoading}
              onClick={() => {
                setSelectedIds([String(item.id)]);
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
                setSelectedGroup(item);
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
            aria-label="Select all questionnaire groups on this page"
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={toggleCurrentPageSelection}
            disabled={groups.length === 0 || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const id = String(item.id);

          return (
            <Checkbox
              aria-label={`Select ${item.categoryName || "questionnaire group"}`}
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
        accessorKey: "categoryName",
        id: "categoryName",
        header: ({ column }) => (
          <DataGridColumnHeader title="Group Name" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.categoryName || "-"}
          </span>
        ),
        size: 220,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Group Name",
          skeleton: <Skeleton className="h-7 w-36" />,
        },
      },
      {
        accessorKey: "parentName",
        id: "parentName",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Parent Category"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.parentName || ROOT_PARENT_LABEL}
          </span>
        ),
        size: 200,
        enableSorting: false,
        enableHiding: true,
        meta: {
          headerTitle: "Parent Category",
          skeleton: <Skeleton className="h-7 w-32" />,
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
        size: 250,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Description",
          skeleton: <Skeleton className="h-7 w-40" />,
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
              row.original.status
                ? "font-medium text-green-600"
                : "font-medium text-red-600"
            }
          >
            {row.original.status ? "Active" : "Inactive"}
          </span>
        ),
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
        cell: ({ row }) => <span>{row.original.createdByName || "-"}</span>,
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
        cell: ({ row }) => <span>{row.original.updatedByName || "-"}</span>,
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
              <Button
                mode="icon"
                variant="ghost"
                aria-label="Questionnaire group actions"
              >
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
      groups.length,
      selectedIds,
      bulkLoading,
      toggleCurrentPageSelection,
      toggleRowSelection,
      renderRowActionItems,
    ],
  );

  // Track visible columns & labels for Print, Export, and Email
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
  // ACTIVE FILTER OPTIONS BAR
  // ======================================================

  const activeFilterBadges = useMemo(() => {
    const badges = [];
    const rangeLabel = (from, to) =>
      `${from ? formatDate(from) : "Any"} - ${to ? formatDate(to) : "Any"}`;

    if (searchQuery) {
      badges.push({ key: "search", label: `Search: ${searchQuery}` });
    }

    if (statusFilter && statusFilter !== "all") {
      const text =
        statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1);
      badges.push({ key: "status", label: `Status: ${text}` });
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
  }, []);

  const handleClearAllFilters = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("all");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setCreatedByFilter([]);
    setUpdatedByFilter([]);
    setColumnVisibility({});
    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
    );
  }, []);

  // ======================================================
  // REACT TABLE & RIGHT-CLICK CONTEXT MENU
  // ======================================================

  const table = useReactTable({
    data: groups,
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

      const tr = event.target.closest("tbody tr");
      if (!tr) return;

      const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
      const item = groups[rowIndex];
      if (!item) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, item });
    },
    [hasRowActions, groups],
  );

  // ======================================================
  // TOOLBAR
  // ======================================================

  const renderToolbar = () => (
    <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
      {/* Search */}
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <div className="relative flex-1 sm:w-[260px] sm:flex-none">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

          <Input
            type="text"
            placeholder="Search questionnaire groups"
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
              aria-label="Search questionnaire groups info"
            >
              <Info className="size-4" />
            </button>
          </TooltipTrigger>

          <TooltipContent>
            <p>Search by group name or description.</p>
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
            Add Questionnaire Group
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
        <QuestionnaireGroupFiltersSheet
          trigger={
            <Button type="button" variant="outline">
              <Funnel className="mr-2 size-4" />
              Filter
            </Button>
          }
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
          setSearchQuery={setSearchQuery}
          handleSearch={handleSearch}
          onFiltersChange={() =>
            setPagination((prev) => ({ ...prev, pageIndex: 0 }))
          }
        />
      </div>

      {/* Filter Options Bar (matching /hr/setup/holiday) */}
      {activeFilterBadges.length > 0 && (
        <div className="w-full space-y-1.5 rounded-md border border-border/80 bg-muted/30 px-3 py-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Funnel className="size-3.5" />
              <span>Filter Options</span>
            </div>

            <button
              type="button"
              onClick={handleClearAllFilters}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive"
            >
              <X className="size-3.5" />
              Clear all
            </button>
          </div>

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
        </div>
      )}

      {/* Bulk Actions */}
      {selectedIds.length > 0 && (
        <div className="flex w-full flex-wrap gap-2">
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
              You do not have permission to view questionnaire groups.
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

      {/* Add Questionnaire Group */}
      <QuestionnaireGroupAddDialog
        open={addDialogOpen}
        closeDialog={() => setAddDialogOpen(false)}
        onSuccess={async (newGroup) => {
          await createQuestionnaireGroupNotification({
            action: "created",
            title: "Questionnaire Group Created",
            message: `${newGroup?.categoryName || "A questionnaire group"} has been created.`,
            groupId: newGroup?.id,
            groupName: newGroup?.categoryName,
          });

          await refreshGroups();
          await syncHrData();
        }}
      />

      {/* View Questionnaire Group */}
      {selectedGroup && viewDialogOpen && (
        <QuestionnaireGroupViewDialog
          open={viewDialogOpen}
          questionnaireGroup={selectedGroup}
          closeDialog={() => {
            setViewDialogOpen(false);
            setSelectedGroup(null);
          }}
        />
      )}

      {/* Edit Questionnaire Group */}
      {selectedGroup && editDialogOpen && (
        <QuestionnaireGroupEditDialog
          open={editDialogOpen}
          questionnaireGroup={selectedGroup}
          closeDialog={() => {
            setEditDialogOpen(false);
            setSelectedGroup(null);
          }}
          onSuccess={async (updatedGroup) => {
            await createQuestionnaireGroupNotification({
              action: "updated",
              title: "Questionnaire Group Updated",
              message: `${updatedGroup?.categoryName || selectedGroup?.categoryName || "Questionnaire Group"} has been updated.`,
              groupId: updatedGroup?.id || selectedGroup?.id,
              groupName:
                updatedGroup?.categoryName || selectedGroup?.categoryName,
            });

            setEditDialogOpen(false);
            setSelectedGroup(null);

            await refreshGroups();
            await syncHrData();
          }}
        />
      )}

      {/* Single Delete */}
      {selectedGroup && deleteDialogOpen && (
        <QuestionnaireGroupDeleteDialog
          open={deleteDialogOpen}
          questionnaireGroup={selectedGroup}
          loading={deleteLoading}
          onConfirm={() => void handleDeleteConfirm()}
          closeDialog={() => {
            if (!deleteLoading) {
              setDeleteDialogOpen(false);
              setSelectedGroup(null);
            }
          }}
        />
      )}

      {/* Copy Questionnaire Group */}
      <Dialog
        open={copyDialogOpen}
        onOpenChange={(open) => {
          if (copyLoading) return;

          setCopyDialogOpen(open);
          if (!open) {
            setCopySourceItem(null);
            setCopyGroupName("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Copy Questionnaire Group</DialogTitle>
            <DialogDescription>
              Enter a new name for the copied questionnaire group.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleConfirmCopyGroup}>
            <div className="space-y-2">
              <label htmlFor="copy-group-name" className="text-sm font-medium">
                Group Name <span className="text-destructive">*</span>
              </label>

              <Input
                id="copy-group-name"
                value={copyGroupName}
                onChange={(event) => setCopyGroupName(event.target.value)}
                placeholder="Enter group name"
                maxLength={255}
                required
                disabled={copyLoading}
              />

              {copySourceItem && (
                <p className="text-xs text-muted-foreground">
                  Copying from: {copySourceItem.categoryName}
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
                disabled={copyLoading || !copyGroupName.trim()}
              >
                <Copy className="mr-2 size-4" />
                {copyLoading ? "Copying..." : "Copy Group"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Action Dialogs */}
      <QuestionnaireGroupsActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(true)}
      />

      <QuestionnaireGroupsInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(false)}
      />

      <QuestionnaireGroupsDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleConfirmBulkDelete()}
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
              <DialogTitle>Email Questionnaire Groups</DialogTitle>
              <DialogDescription>
                Select recipients and send the questionnaire group report.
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
                                setSelectedRecipientEmails((prev) =>
                                  prev.filter((item) => item !== email),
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
                          setSelectedRecipientEmails((prev) =>
                            checked === true
                              ? [
                                  ...new Set([
                                    ...prev,
                                    ...staffList.map((person) => person.email),
                                  ]),
                                ]
                              : prev.filter(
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
                                    setSelectedRecipientEmails((prev) =>
                                      checked === true
                                        ? [
                                            ...new Set([
                                              ...prev,
                                              person.email,
                                            ]),
                                          ]
                                        : prev.filter(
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

                {/* Email Subject */}
                <div className="space-y-2">
                  <label
                    htmlFor="questionnaire-group-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>
                  <Input
                    id="questionnaire-group-subject"
                    required
                    value={emailSubject}
                    onChange={(event) => setEmailSubject(event.target.value)}
                    placeholder="Questionnaire Group Report"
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
                        Attach the questionnaire group report (visible columns
                        only) as an Excel file (.xlsx).
                      </span>
                    </span>
                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>

                {/* Email Message */}
                <div className="space-y-2">
                  <label
                    htmlFor="questionnaire-group-message"
                    className="text-sm font-medium"
                  >
                    Message
                  </label>
                  <Textarea
                    id="questionnaire-group-message"
                    required
                    rows={5}
                    value={emailMessage}
                    onChange={(event) => setEmailMessage(event.target.value)}
                    placeholder="Enter your email message..."
                    className="min-h-[150px] resize-none"
                  />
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
