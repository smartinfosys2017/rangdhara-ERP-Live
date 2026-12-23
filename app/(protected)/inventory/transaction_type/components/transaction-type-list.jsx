"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import {
  Bookmark,
  BookmarkPlus,
  Check,
  CheckCircle,
  ChevronDown,
  Copy,
  Ellipsis,
  Eye,
  Funnel,
  Mail,
  Pencil,
  Plus,
  Info,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Settings2,
  X,
  FileSpreadsheet,
  XCircle,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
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
import { DataGridColumnVisibility } from '@/components/ui/data-grid-column-visibility';
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogBody,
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

import TransactionTypeAddDialog from "./transaction-type-add-dialog";
import TransactionTypeEditDialog from "./transaction-type-edit-dialog";
import TransactionTypeViewDialog from "./transaction-type-view-dialog";
import TransactionTypeDeleteDialog from "./transaction-type-delete-dialog";
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";
import TransactionTypesActiveDialog from "./transaction-types-active-dialog";
import TransactionTypesInactiveDialog from "./transaction-types-inactive-dialog";
import TransactionTypesDeleteDialog from "./transaction-types-delete-dialog";
import ReportTemplateDialog from "./report-template-dialog";
const showSuccessToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success">
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

const showErrorToast = (message) => {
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
    { position: "top-center" },
  );
};
const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleDateString();
};
const createTransactionTypeNotification = async ({
  action,
  title,
  message,
  transactionTypeId = null,
  transactionTypeName = null,
}) => {
  try {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: "inventory",
        action,
        title,
        message,
        entityId:
          transactionTypeId !== null && transactionTypeId !== undefined
            ? String(transactionTypeId)
            : null,
        entityType: "transaction_type",
        entityName: transactionTypeName || "Transaction Type",
        url: "/inventory/transaction_type",
      }),
      cache: "no-store",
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
    console.error("TRANSACTION TYPE NOTIFICATION ERROR", error);
    return null;
  }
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

  return typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
};

const formatCustomFieldLabel = (key) => {
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatCustomFieldValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value.join(", ");
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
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

const escapeHtmlValue = (value) =>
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

const TransactionTypeList = () => {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  const canView = can("transaction_type.view", userPermissions);
  const canManage = can("transaction_type.manage", userPermissions);
  const canEdit = can("transaction_type.edit", userPermissions);
  const canDelete = can("transaction_type.delete", userPermissions);

  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [sorting, setSorting] = useState([{ id: "TransactionType", asc: true }]);
  const [columnVisibility, setColumnVisibility] = useState({});
  const visibleColumnIdsRef = useRef([]);
  const columnLabelsRef = useRef({});
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState([]);
  const [updatedByFilter, setUpdatedByFilter] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  // Right-click row context menu
  const [contextMenu, setContextMenu] = useState(null); // { x, y, item }
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailRecipient, setEmailRecipient] = useState("");
  const [emailSubject, setEmailSubject] = useState("Transaction Types");
  const [emailMessage, setEmailMessage] = useState(
    "Please find the transaction type details below.",
  );
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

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

  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const [selectedTransactionType, setSelectedTransactionType] = useState(null);

  const [deleteLoading, setDeleteLoading] = useState(false);
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
  const [attachExcel, setAttachExcel] = useState(true);
  const [emailSending, setEmailSending] = useState(false);
  // Bulk confirmation dialogs
  const [activeDialogOpen, setActiveDialogOpen] = useState(false);
  const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [copySourceItem, setCopySourceItem] = useState(null);
  const [copyProductType, setCopyProductType] = useState("");
  const [copyDescription, setCopyDescription] = useState("");
  const [copyLoading, setCopyLoading] = useState(false);
  const [recipientSearch, setRecipientSearch] = useState("");
  // ===================================================
  // REPORT TEMPLATES
  // ===================================================

  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportDraftFilters, setReportDraftFilters] = useState(null);
  const [activeReportTemplate, setActiveReportTemplate] = useState(null);
  const [deletingReportId, setDeletingReportId] = useState(null);
  const defaultTemplateAppliedRef = useRef(false);
  const refreshTransactionTypes = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["transaction-type"],
    });
  }, [queryClient]);

  const syncInventoryTransactionType = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOnline(false);
      return null;
    }

    if (syncingRef.current) return null;

    try {
      syncingRef.current = true;
      setSyncing(true);

      const response = await fetch("/api/sync/inventory-local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result?.message || "Transaction Type sync failed");
      }

      window.dispatchEvent(new CustomEvent("notifications-refresh"));

      return result;
    } catch (error) {
      console.error("TRANSACTION TYPE SYNC ERROR", error);

      showErrorToast(error.message || "Transaction Type sync failed");

      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  const checkDbStatus = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDbStatus((prev) => ({
        ...prev,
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
      console.error("DATABASE STATUS ERROR", error);

      setDbStatus((prev) => ({
        ...prev,
        online: false,
        loading: false,
      }));
    } finally {
      setCheckingDb(false);
    }
  }, []);

  const fetchTransactionTypes = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(pagination.pageIndex + 1),
      limit: String(pagination.pageSize),
      query: searchQuery || "",
      status: statusFilter || "all",
      createdFrom: createdFrom || "",
      createdTo: createdTo || "",
      updatedFrom: updatedFrom || "",
      updatedTo: updatedTo || "",
      sort: sorting?.[0]?.id || "createdAt",
      dir: sorting?.[0]?.desc ? "desc" : "asc",
    });

    appendMultiParam(params, "createdBy", createdByFilter);
    appendMultiParam(params, "updatedBy", updatedByFilter);

    const response = await apiFetch(
      `/api/inventory/transaction-type?${params.toString()}`,
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Failed loading Transaction Types");
    }

    return result;
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    sorting,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      "transaction-type",
      pagination.pageIndex,
      pagination.pageSize,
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
    queryFn: fetchTransactionTypes,
    staleTime: 0,
  });

  const transactionTypes = data?.data || [];
  const totalRecords = Number(data?.pagination?.total || 0);
  // ===================================================
  // SAVED REPORT TEMPLATES
  // ===================================================

  const { data: reportTemplatesData, isLoading: reportTemplatesLoading } =
    useQuery({
      queryKey: ["report-templates", "Transaction Type"],
      queryFn: async () => {
        const response = await apiFetch(
          "/api/inventory/report?moduleName=Transaction Type",
        );
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Failed to load report templates.",
          );
        }

        return result.data || [];
      },
      staleTime: 30000,
    });

  const reportTemplates = useMemo(
    () => reportTemplatesData || [],
    [reportTemplatesData],
  );

  const { data: filterUsersData } = useQuery({
    queryKey: ["inventory-filter-users"],
    queryFn: async () => {
      const response = await apiFetch("/api/inventory/filter-users");
      const result = await response.json();

      if (!response.ok || !result.success) {
        return [];
      }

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
  // ===================================================
  // DYNAMIC CUSTOM FIELD KEYS FROM LOCATION API
  // ===================================================

  const customFieldKeys = useMemo(() => {
    const keys = new Set();

    transactionTypes.forEach((location) => {
      const customFields = parseCustomFields(location.customFields);

      Object.keys(customFields).forEach((key) => {
        keys.add(key);
      });
    });

    return Array.from(keys);
  }, [transactionTypes]);
  const currentPageIds = useMemo(
    () => transactionTypes.map((item) => String(item.id)),
    [transactionTypes],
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
          showErrorToast(error.message || "Unable to load staff recipients");
        }
      } finally {
        if (!cancelled) setStaffLoading(false);
      }
    };

    loadStaff();

    return () => {
      cancelled = true;
    };
  }, [emailDialogOpen]);

  const handleSearch = useCallback(
    (event) => {
      event?.preventDefault();

      setPagination((prev) => ({
        ...prev,
        pageIndex: 0,
      }));

      setSearchQuery(searchInput.trim());
    },
    [searchInput],
  );

  const clearSearch = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");

    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));
  }, []);

  const resetFilters = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("all");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setCreatedByFilter("");
    setUpdatedByFilter("");

    setSelectedIds([]);

    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, []);

  const toggleSelected = useCallback((id, checked) => {
    setSelectedIds((current) =>
      checked
        ? current.includes(String(id))
          ? current
          : [...current, String(id)]
        : current.filter((value) => value !== String(id)),
    );
  }, []);

  const togglePageSelection = useCallback(
    (checked) => {
      const pageIds = transactionTypes.map((item) => String(item.id));
      setSelectedIds((current) =>
        checked
          ? [...new Set([...current, ...pageIds])]
          : current.filter((id) => !pageIds.includes(id)),
      );
    },
    [transactionTypes],
  );

  const updateSelectedStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) return;
      try {
        setBulkLoading(true);
        const response = await apiFetch("/api/inventory/transaction-type", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: selectedIds, status }),
        });
        const result = await response.json();
        if (!response.ok || !result.success)
          throw new Error(result.message || "Status update failed");
        showSuccessToast(result.message || "Status updated successfully");
        setSelectedIds([]);
        await refreshTransactionTypes();
        await syncInventoryTransactionType();
      } catch (error) {
        showErrorToast(error.message || "Status update failed");
      } finally {
        setBulkLoading(false);
      }
    },
    [selectedIds, refreshTransactionTypes, syncInventoryTransactionType],
  );

  const deleteSelected = useCallback(async () => {
    if (
      !selectedIds.length ||
      !window.confirm(
        `Delete ${selectedIds.length} selected transaction type(s)?`,
      )
    )
      return;
    try {
      setBulkLoading(true);
      const response = await apiFetch("/api/inventory/transaction-type", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.message || "Bulk delete failed");
      showSuccessToast(result.message || "Selected transaction types deleted");
      setSelectedIds([]);
      await refreshTransactionTypes();
      await syncInventoryTransactionType();
    } catch (error) {
      showErrorToast(error.message || "Bulk delete failed");
    } finally {
      setBulkLoading(false);
    }
  }, [selectedIds, refreshTransactionTypes, syncInventoryTransactionType]);

  const openCopyDialog = useCallback((item) => {
    setCopySourceItem(item);
    setCopyProductType(`${item.TransactionType || "Transaction Type"} (Copy)`);
    setCopyDescription(item.Description || "");
    setCopyDialogOpen(true);
  }, []);

  const handleConfirmCopy = useCallback(async () => {
    if (!copySourceItem || !copyProductType.trim()) {
      showErrorToast("Please enter a transaction type name.");
      return;
    }

    try {
      setCopyLoading(true);

      const response = await apiFetch("/api/inventory/transaction-type", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          TransactionType: copyProductType.trim(),
          Description: copyDescription.trim(),
          EffectOnTransaction: copySourceItem.EffectOnTransaction || "addition",
          status: copySourceItem.status ?? true,
          isDefault: false,
          customFields: copySourceItem.customFields || {},
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to copy transaction type");
      }

      showSuccessToast("Transaction Type copied successfully");
      setCopyDialogOpen(false);
      setCopySourceItem(null);

      await refreshTransactionTypes();
      await syncInventoryTransactionType();
    } catch (error) {
      console.error("COPY TRANSACTION TYPE ERROR", error);
      showErrorToast(error.message || "Copy failed");
    } finally {
      setCopyLoading(false);
    }
  }, [
    copySourceItem,
    copyProductType,
    copyDescription,
    refreshTransactionTypes,
    syncInventoryTransactionType,
  ]);

  const getTransactionTypeColumnValue = useCallback((item, columnId) => {
    if (columnId.startsWith("customFields.")) {
      const key = columnId.slice("customFields.".length);
      const customFields = parseCustomFields(item.customFields);
      return formatCustomFieldValue(customFields[key]);
    }

    const isActive =
      item?.status === true ||
      item?.status === 1 ||
      item?.status === "1" ||
      item?.status === "true";

    const isDefaultVal =
      item?.isDefault === true ||
      item?.isDefault === 1 ||
      item?.isDefault === "1" ||
      item?.isDefault === "true";

    const formatReportDate = (value) => {
      if (!value) return "-";
      const date = new Date(value);
      return Number.isNaN(date.getTime())
        ? "-"
        : date.toLocaleDateString("en-IN");
    };

    switch (columnId) {
      case "id":
        return item.id || "-";
      case "TransactionType":
        return item.TransactionType || "-";
      case "Description":
        return item.Description || "-";
      case "EffectOnTransaction":
        return item.EffectOnTransaction || "-";
      case "status":
        return isActive ? "Active" : "Inactive";
      case "isDefault":
        return isDefaultVal ? "Yes" : "No";
      case "createdAt":
        return formatReportDate(item.createdAt);
      case "createdByName":
        return item.createdByName || "-";
      case "updatedAt":
        return formatReportDate(item.updatedAt);
      case "updatedByName":
        return item.updatedByName || "-";
      default:
        return item?.[columnId] ?? "-";
    }
  }, []);

  const fetchTransactionTypeReportRows = useCallback(async () => {
    const params = new URLSearchParams({
      query: searchQuery || "",
      status: statusFilter || "all",
      createdFrom: createdFrom || "",
      createdTo: createdTo || "",
      updatedFrom: updatedFrom || "",
      updatedTo: updatedTo || "",
      sort: sorting?.[0]?.id || "createdAt",
      dir: sorting?.[0]?.desc ? "desc" : "asc",
      export: "1",
    });

    appendMultiParam(params, "createdBy", createdByFilter);
    appendMultiParam(params, "updatedBy", updatedByFilter);

    const response = await apiFetch(
      `/api/inventory/transaction-type?${params.toString()}`,
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Export failed");
    }

    return result.data || [];
  }, [
    searchQuery,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
    sorting,
  ]);

  const printToReport = useCallback(async () => {
    const printWindow = window.open("", "_blank", "width=1200,height=800");

    if (!printWindow) {
      showErrorToast("Please allow pop-ups to print the report");
      return;
    }

    printWindow.document.write(
      "<p style='font-family:Arial;padding:24px'>Preparing report...</p>",
    );

    try {
      const rows = await fetchTransactionTypeReportRows();

      if (!rows.length) {
        printWindow.close();
        showErrorToast("No transaction types to print");
        return;
      }

      const reportColumns = visibleColumnIdsRef.current.map((id) => ({
        id,
        label: columnLabelsRef.current[id] || id,
      }));

      if (!reportColumns.length) {
        printWindow.close();
        showErrorToast("Please select at least one visible column to print");
        return;
      }

      const tableHeaders = reportColumns
        .map((col) => `<th>${escapeHtmlValue(col.label)}</th>`)
        .join("");

      const tableRows = rows
        .map(
          (item) => `
          <tr>
            ${reportColumns
              .map(
                (col) =>
                  `<td>${escapeHtmlValue(getTransactionTypeColumnValue(item, col.id))}</td>`,
              )
              .join("")}
          </tr>
        `,
        )
        .join("");

      printWindow.document.open();

      printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Transaction Types Report</title>
          <meta charset="UTF-8">

          <style>
            * {
              box-sizing: border-box;
            }

            body {
              font-family: Arial, sans-serif;
              padding: 24px;
              color: #222;
            }

            h1 {
              font-size: 22px;
              margin-bottom: 8px;
            }

            .report-info {
              color: #555;
              font-size: 12px;
              margin-bottom: 5px;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 20px;
            }

            th,
            td {
              border: 1px solid #ccc;
              padding: 9px;
              text-align: left;
              font-size: 11px;
              vertical-align: top;
              overflow-wrap: anywhere;
            }

            th {
              background: #f2f2f2;
              font-weight: 600;
            }

            tr {
              break-inside: avoid;
            }

            @media print {
              @page {
                size: landscape;
                margin: 12mm;
              }

              body {
                padding: 0;
              }

              th,
              td {
                font-size: 10px;
              }
            }
          </style>
        </head>

        <body>
          <h1>Transaction Types Report</h1>

          <p class="report-info">
            Generated: ${escapeHtmlValue(new Date().toLocaleString("en-IN"))}
          </p>

          <p class="report-info">
            Total Records: ${rows.length}
          </p>

          <table>
            <thead>
              <tr>${tableHeaders}</tr>
            </thead>

            <tbody>
              ${tableRows}
            </tbody>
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
      console.error("TRANSACTION TYPE PRINT ERROR:", error);

      printWindow.close();

      showErrorToast(error.message || "Unable to prepare print report");
    }
  }, [
    fetchTransactionTypeReportRows,
    getTransactionTypeColumnValue,
  ]);

  const handleExportFile = useCallback(
    async (format = "xlsx") => {
      const normalizedFormat = String(format || "xlsx").toLowerCase();

      if (normalizedFormat === "pdf") {
        await printToReport();
        return;
      }

      if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
        showErrorToast("Unsupported export format");
        return;
      }

      try {
        toast.loading("Preparing export...", { id: "transaction-type-export" });

        const rows = await fetchTransactionTypeReportRows();

        if (!rows.length) {
          toast.dismiss("transaction-type-export");
          showErrorToast("No transaction types to export");
          return;
        }

        const reportColumns = visibleColumnIdsRef.current.map((id) => ({
          id,
          label: columnLabelsRef.current[id] || id,
        }));

        if (!reportColumns.length) {
          toast.dismiss("transaction-type-export");
          showErrorToast("Please select at least one visible column to export");
          return;
        }

        const headers = reportColumns.map((col) => col.label);
        const dataRows = rows.map((item) =>
          reportColumns.map((col) =>
            getTransactionTypeColumnValue(item, col.id),
          ),
        );

        const worksheet = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
        worksheet["!cols"] = reportColumns.map((col) => ({
          wch: Math.min(Math.max(String(col.label).length + 4, 16), 45),
        }));

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Transaction Types");

        const date = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `transaction-types-${date}.${normalizedFormat}`, {
          bookType: normalizedFormat === "xls" ? "biff8" : normalizedFormat,
        });

        toast.dismiss("transaction-type-export");
        showSuccessToast(`Exported ${rows.length} transaction type(s)`);
      } catch (error) {
        toast.dismiss("transaction-type-export");
        showErrorToast(error.message || "Export failed");
      }
    },
    [
      fetchTransactionTypeReportRows,
      getTransactionTypeColumnValue,
      printToReport,
    ],
  );

  const exportToExcel = useCallback(
    () => handleExportFile("xlsx"),
    [handleExportFile],
  );

  const clearFilters = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("all");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setCreatedByFilter([]);
    setUpdatedByFilter([]);
    setSelectedIds([]);

    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));
  }, []);

  const handleDelete = useCallback((item) => {
    if (item.isProtected) {
      showErrorToast("Protected Transaction type cannot be deleted.");
      return;
    }
    setSelectedTransactionType(item);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!selectedTransactionType?.id) {
      return;
    }
    if (selectedTransactionType.isProtected) {
      showErrorToast("Protected Transaction type cannot be deleted.");
      return;
    }
    try {
      setDeleteLoading(true);

      const response = await apiFetch("/api/inventory/transaction-type", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: selectedTransactionType.id,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Delete failed");
      }

      showSuccessToast("Transaction Type deleted successfully");

      await createTransactionTypeNotification({
        action: "deleted",
        title: "Transaction Type Deleted",
        message: `${selectedTransactionType.TransactionType} has been deleted.`,
        transactionTypeId: selectedTransactionType.id,
        transactionTypeName: selectedTransactionType.TransactionType,
      });

      setDeleteDialogOpen(false);
      setSelectedTransactionType(null);

      await refreshTransactionTypes();
      await syncInventoryTransactionType();
    } catch (error) {
      console.error("TRANSACTION TYPE DELETE ERROR", error);

      showErrorToast(error.message || "Delete failed");
    } finally {
      setDeleteLoading(false);
    }
  }, [
    selectedTransactionType,
    refreshTransactionTypes,
    syncInventoryTransactionType,
  ]);
  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        showErrorToast("Select at least one transaction type");
        return;
      }

      if (!(canManage || canEdit)) {
        showErrorToast(
          "You do not have permission to change transaction type status",
        );
        return;
      }

      const idsToUpdate = [...selectedIds];

      try {
        setBulkLoading(true);

        const response = await apiFetch("/api/inventory/transaction-type", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ids: idsToUpdate,
            status,
          }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message ||
            "Bulk status update failed. Your API route must support ids.",
          );
        }

        showSuccessToast(
          `${result.count ?? idsToUpdate.length} transaction type(s) marked ${status ? "active" : "inactive"
          }`,
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);
        await refreshTransactionTypes();
        await syncInventoryTransactionType();
      } catch (error) {
        console.error("BULK STATUS ERROR", error);
        showErrorToast(error.message || "Bulk status update failed");
      } finally {
        setBulkLoading(false);
      }
    },
    [
      selectedIds,
      canManage,
      canEdit,
      refreshTransactionTypes,
      syncInventoryTransactionType,
    ],
  );
  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      showErrorToast("Select at least one transaction types");
      return;
    }

    if (!canDelete) {
      showErrorToast("You do not have permission to delete transaction types");
      return;
    }

    setShowDeleteDialog(true);
  }, [selectedIds, canDelete]);
  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) {
      return;
    }

    // Check protected records on the current page
    const selectedItems = transactionTypes.filter((item) =>
      selectedIds.includes(String(item.id))
    );

    const protectedItems = selectedItems.filter(
      (item) => item.isProtected
    );

    if (protectedItems.length > 0) {
      showErrorToast(
        `${protectedItems.length} protected transaction type(s) cannot be deleted.`
      );
      return;
    }

    const idsToDelete = [...selectedIds];

    try {
      setBulkLoading(true);

      const response = await apiFetch("/api/inventory/transaction-type", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ids: idsToDelete }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Bulk delete failed.");
      }

      showSuccessToast(
        `${result.count ?? idsToDelete.length} transaction type(s) deleted`
      );

      setShowDeleteDialog(false);
      setSelectedIds([]);

      await refreshTransactionTypes();
      await syncInventoryTransactionType();
    } catch (error) {
      console.error("BULK DELETE ERROR", error);
      showErrorToast(error.message || "Bulk delete failed");
    } finally {
      setBulkLoading(false);
    }
  }, [
    selectedIds,
    bulkLoading,
    transactionTypes,
    refreshTransactionTypes,
    syncInventoryTransactionType,
  ]);

  const handleOpenEmailDialog = useCallback(() => {
    setSelectedRecipientEmails([]);
    setAttachExcel(true);
    setEmailSubject("Transaction Types Report");

    setEmailMessage(
      [
        "Dear Team,",
        "",
        "Please find the Transaction Types report for your review.",
        "",
        "The report includes the Transaction Types name, description, status, default setting, and creation and update dates.",
        "",
        "Please review the information and let us know if any corrections are required.",
        "",
      ].join("\n"),
    );

    setEmailDialogOpen(true);
  }, []);
  // Handle global export event from toolbar dropdown
  useEffect(() => {
    const handleTransactionTypeExport = (event) => {
      const format = String(event.detail?.format || "").toLowerCase();
      if (["pdf", "csv", "xls", "xlsx"].includes(format)) {
        void handleExportFile(format);
      }
    };

    window.addEventListener("export", handleTransactionTypeExport);

    return () => {
      window.removeEventListener("export", handleTransactionTypeExport);
    };
  }, [handleExportFile]);

  // Handle shared header buttons by ID
  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest(
        "#Print, #Export, #ExportExcel, #ExportCSV, #ExportXLS, #ExportPDF, #Email",
      );
      if (!button) return;

      if (!window.location.pathname.includes("/transaction_type")) return;

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void printToReport();
          break;
        case "Export":
        case "ExportExcel":
          event.preventDefault();
          void exportToExcel();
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
  }, [printToReport, exportToExcel, handleExportFile, handleOpenEmailDialog]);
  const handleSendEmail = async () => {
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
        "/api/inventory/transaction-type/email-report",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recipients: selectedRecipientEmails,
            subject: emailSubject.trim(),
            message: emailMessage.trim(),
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
        },
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || result.error || "Failed to send email.",
        );
      }

      showSuccessToast(
        attachExcel
          ? "Email sent successfully with the Excel attachment."
          : "Email sent successfully.",
      );

      setEmailDialogOpen(false);
    } catch (error) {
      console.error("Email report error:", error);

      showErrorToast(
        error instanceof Error ? error.message : "Unable to send email.",
      );
    } finally {
      setEmailSending(false);
    }
  };

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);

      await checkDbStatus();
      await syncInventoryTransactionType();
      await refreshTransactionTypes();
    };

    const handleOffline = () => {
      setIsOnline(false);

      setDbStatus((prev) => ({
        ...prev,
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
  }, [checkDbStatus, syncInventoryTransactionType, refreshTransactionTypes]);

  useEffect(() => {
    checkDbStatus();

    const interval = setInterval(checkDbStatus, 30000);

    return () => clearInterval(interval);
  }, [checkDbStatus]);

  const updateSingleStatus = useCallback(
    async (item, status) => {
      try {
        const response = await apiFetch("/api/inventory/transaction-type", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, status }),
        });
        const result = await response.json();
        if (!response.ok || !result.success)
          throw new Error(result.message || "Status update failed");
        showSuccessToast(result.message || "Status updated successfully");
        await refreshTransactionTypes();
        await syncInventoryTransactionType();
      } catch (error) {
        showErrorToast(error.message || "Status update failed");
      }
    },
    [refreshTransactionTypes, syncInventoryTransactionType],
  );
  // Shared menu items: used by both the "..." button menu and the right-click menu
  const renderRowActionItems = useCallback(
    (item) => (
      <>
        {canView && (
          <DropdownMenuItem
            onClick={() => {
              setSelectedTransactionType(item);
              setViewDialogOpen(true);
            }}
          >
            <Eye className="mr-2 size-4" />
            View
          </DropdownMenuItem>
        )}

        {canEdit && (
          <DropdownMenuItem
            disabled={item.isProtected}
            onClick={() => {
              setSelectedTransactionType(item);
              setEditDialogOpen(true);
            }}
          >
            <Pencil className="mr-2 size-4" />
            Edit
          </DropdownMenuItem>
        )}

        {canManage && (
          <>
            <DropdownMenuItem onClick={() => openCopyDialog(item)}>
              <Copy className="mr-2 size-4" />
              Copy
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={item.isProtected}
              onClick={() =>
                updateSingleStatus(
                  item,
                  !(
                    item.status === true ||
                    item.status === 1 ||
                    item.status === "1" ||
                    item.status === "true"
                  ),
                )
              }
            >
              <CheckCircle className="mr-2 size-4" /> Mark{" "}
              {item.status === true ||
                item.status === 1 ||
                item.status === "1" ||
                item.status === "true"
                ? "Inactive"
                : "Active"}
            </DropdownMenuItem>
          </>
        )}
        {canDelete && (
          <>
            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="text-destructive"
              disabled={item.isProtected}
              onClick={() => handleDelete(item)}
            >
              <Trash2 className="mr-2 size-4" />
              Delete
            </DropdownMenuItem>
          </>
        )}
      </>
    ),
    [
      canView,
      canEdit,
      canManage,
      canDelete,
      handleDelete,
      handleConfirmCopy,
      openCopyDialog,
      updateSingleStatus,

    ],
  );
  const columns = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            aria-label="Select all rows on this page"
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={(checked) => {
              if (checked === true) {
                toggleCurrentPageSelection();
              } else {
                toggleCurrentPageSelection();
              }
            }}
            disabled={!transactionTypes.length || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const id = String(item.id);

          return (
            <Checkbox
              aria-label={`Select ${item.TransactionType}`}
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
          <span>#{String(row.original.id).substring(0, 8)}</span>
        ),
        size: 120,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "ID",
          skeleton: <Skeleton className="h-7 w-12" />,
        },
      },
      {
        accessorKey: "TransactionType",
        id: "TransactionType",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Transaction Type"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => {
          const isProtected = row.original.isProtected;

          return (
            <div className="flex items-center flex-wrap gap-2">
              <span className="font-medium">
                {row.original.TransactionType || "-"}
              </span>

              {isProtected && (
                <Badge variant="outline">
                  <ShieldAlert className="text-destructive" />
                  system
                </Badge>
              )}
            </div>
          );
        },
        size: 220,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Transaction Type",
          skeleton: <Skeleton className="h-7 w-36" />,
        },
      },
      {
        accessorKey: "Description",
        id: "Description",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Description"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="max-w-[280px] truncate block">
            {row.original.Description || "-"}
          </span>
        ),
        size: 260,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Description",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },
      {
        accessorKey: "EffectOnTransaction",
        id: "EffectOnTransaction",
        header: ({ column }) => (
          <DataGridColumnHeader title="Effect" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="capitalize">
            {row.original.EffectOnTransaction || "-"}
          </span>
        ),
        size: 180,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Effect",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "status",
        id: "status",
        header: ({ column }) => (
          <DataGridColumnHeader title="Status" column={column} visibility />
        ),
        cell: ({ row }) => {
          const status =
            row.original?.status === true ||
            row.original?.status === 1 ||
            row.original?.status === "1" ||
            row.original?.status === "true";

          return (
            <span
              className={
                status
                  ? "font-medium text-green-600"
                  : "font-medium text-red-600"
              }
            >
              {status ? "Active" : "Inactive"}
            </span>
          );
        },
        size: 130,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Status",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      {
        accessorKey: "isDefault",
        id: "isDefault",
        header: ({ column }) => (
          <DataGridColumnHeader title="Default" column={column} visibility />
        ),
        cell: ({ row }) => <span>{row.original.isDefault ? "Yes" : "No"}</span>,
        size: 120,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Default",
          skeleton: <Skeleton className="h-7 w-16" />,
        },
      },
      // ===================================================
      // DYNAMIC CUSTOM FIELDS COLUMNS
      // ===================================================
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
        meta: {
          headerTitle: formatCustomFieldLabel(key),
        },
        cell: ({ row }) => {
          const customFields = parseCustomFields(
            row.original.customFields
          );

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
      })),
      {
        accessorKey: "createdAt",
        id: "createdAt",
        header: ({ column }) => (
          <DataGridColumnHeader title="Created Date" column={column} visibility />
        ),
        cell: ({ row }) => {
          const value = row.original?.createdAt;

          if (!value) return "-";

          const date = new Date(value);

          return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
        },
        size: 150,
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
          <DataGridColumnHeader title="Updated Date" column={column} visibility />
        ),
        cell: ({ row }) => {
          const value = row.original?.updatedAt;

          if (!value) return "-";

          const date = new Date(value);

          return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
        },
        size: 150,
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
                  mode="icon"
                  variant="ghost"
                  aria-label={`Actions for ${item.TransactionType}`}
                >
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                {renderRowActionItems(item)}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [
      allCurrentPageSelected,
      selectedIds,
      toggleCurrentPageSelection,
      toggleRowSelection,
      customFieldKeys,
      transactionTypes,
      bulkLoading,
      setSelectedTransactionType,
      setViewDialogOpen,
      setEditDialogOpen,
      renderRowActionItems,
    ],
  );
  const columnLabels = useMemo(() => {
    const labels = {};
    columns.forEach((col) => {
      const id = col.id || col.accessorKey;
      if (!id || id === "select" || id === "actions") return;
      labels[id] = col.meta?.headerTitle || id;
    });
    return labels;
  }, [columns]);

  const visibleColumnIds = useMemo(() => {
    return columns
      .map((col) => col.id || col.accessorKey)
      .filter(
        (id) =>
          id &&
          id !== "select" &&
          id !== "actions" &&
          columnVisibility[id] !== false,
      );
  }, [columns, columnVisibility]);

  useEffect(() => {
    visibleColumnIdsRef.current = visibleColumnIds;
    columnLabelsRef.current = columnLabels;
  }, [visibleColumnIds, columnLabels]);

  const applyReportTemplate = useCallback(
    (template, { silent = false } = {}) => {
      if (!template) return;

      const filters = template.filterOptions || {};
      const nextSearch = String(
        filters.search ?? filters.query ?? "",
      ).trim();

      setSearchInput(nextSearch);
      setSearchQuery(nextSearch);
      setStatusFilter(filters.status || "all");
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
        showSuccess(
          `Applied template "${template.name}".`,
          "transaction-type-report-template",
        );
      }
    },
    [columns],
  );

  const activeFilterBadges = useMemo(() => {
    const badges = [];

    const rangeLabel = (from, to) => {
      const f = from ? formatDate(from) : "Any";
      const t = to ? formatDate(to) : "Any";
      return `${f} - ${t}`;
    };

    if (searchQuery) {
      badges.push({ key: "search", label: `Search: ${searchQuery}` });
    }

    if (statusFilter && statusFilter !== "all") {
      const statusText =
        String(statusFilter).charAt(0).toUpperCase() +
        String(statusFilter).slice(1);
      badges.push({ key: "status", label: `Status: ${statusText}` });
    }

    if (createdFrom || createdTo) {
      badges.push({
        key: "created",
        label: `Created: ${rangeLabel(createdFrom, createdTo)}`,
      });
    }

    if (updatedFrom || updatedTo) {
      badges.push({
        key: "updated",
        label: `Updated: ${rangeLabel(updatedFrom, updatedTo)}`,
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
  const handleRemoveSingleFilter = (key) => {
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
      case "updated":
        setUpdatedFrom("");
        setUpdatedTo("");
        break;
      case "createdBy":
        setCreatedByFilter([]);
        break;
      case "updatedBy":
        setUpdatedByFilter([]);
        break;
      default:
        break;
    }

    setActiveReportTemplate(null);
  };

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
    setActiveReportTemplate(null);
    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
    );
  }, []);

  const handleDeleteReportTemplate = useCallback(
    async (event, template) => {
      event.preventDefault();
      event.stopPropagation();

      if (!template?.id || deletingReportId) return;

      try {
        setDeletingReportId(template.id);

        const response = await apiFetch("/api/inventory/report", {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ id: template.id }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Failed to delete report template.",
          );
        }

        if (activeReportTemplate?.id === template.id) {
          setActiveReportTemplate(null);
        }

        await queryClient.invalidateQueries({
          queryKey: ["report-templates", "Transaction Type"],
        });

        showSuccess(
          "Report template deleted successfully.",
          "transaction-type-report-template",
        );
      } catch (error) {
        console.error("DELETE REPORT TEMPLATE ERROR:", error);
        showError(
          error.message || "Failed to delete report template.",
          "transaction-type-report-template",
        );
      } finally {
        setDeletingReportId(null);
      }
    },
    [activeReportTemplate?.id, deletingReportId, queryClient],
  );

  useEffect(() => {
    if (defaultTemplateAppliedRef.current || !reportTemplates.length) {
      return;
    }

    const defaultTemplate = reportTemplates.find((tpl) => tpl.isDefault);
    defaultTemplateAppliedRef.current = true;

    if (defaultTemplate) {
      applyReportTemplate(defaultTemplate, { silent: true });
    }
  }, [reportTemplates, applyReportTemplate]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (searchQuery) count++;
    if (statusFilter && statusFilter !== "all") count++;
    if (createdFrom || createdTo) count++;
    if (updatedFrom || updatedTo) count++;
    if (createdByFilter.length > 0) count++;
    if (updatedByFilter.length > 0) count++;
    return count;
  }, [
    searchQuery,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const currentFilterOptions = useMemo(
    () => ({
      search: searchQuery || searchInput.trim() || "",
      query: searchQuery || searchInput.trim() || "",
      status: statusFilter || "all",
      createdFrom: createdFrom || "",
      createdTo: createdTo || "",
      updatedFrom: updatedFrom || "",
      updatedTo: updatedTo || "",
      createdBy: normalizeMultiValues(createdByFilter),
      updatedBy: normalizeMultiValues(updatedByFilter),
    }),
    [
      searchQuery,
      searchInput,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
  );
  const table = useReactTable({
    columns,
    data: transactionTypes,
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
  // Right-click on a body row -> open the same actions menu at the cursor
  const hasRowActions = canView || canEdit || canManage || canDelete;

  const handleRowContextMenu = useCallback(
    (event) => {
      if (!hasRowActions) return;

      // Only react to body rows. Header right-click keeps the browser default.
      const tr = event.target.closest("tbody tr");
      if (!tr) return;

      const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
      const item = transactionTypes[rowIndex];
      if (!item) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, item });
    },
    [hasRowActions, transactionTypes],
  );
  const renderToolbar = () => {
    const hasActiveFilters =
      !!searchInput ||
      !!searchQuery ||
      statusFilter !== "all" ||
      !!createdFrom ||
      !!createdTo ||
      !!updatedFrom ||
      !!updatedTo ||
      createdByFilter.length > 0 ||
      updatedByFilter.length > 0;

    const resetPage = () => {
      setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    };

    return (
      <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <form onSubmit={handleSearch} className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

              <Input
                type="text"
                placeholder="Search transaction type"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="w-full pl-9 pr-9"
                autoComplete="off"
              />
              {searchInput.length > 0 && (
                <button
                  type="button"
                  aria-label="Clear search input"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setSearchInput("");
                    setSearchQuery("");
                    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                  }}
                >
                  <X className="size-4" />
                </button>
              )}
            </form>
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
                <p>Search by transaction type, description.</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">

          <div
            className="flex h-9 items-center gap-2 rounded-md border bg-background px-3"
            role="status"
            aria-live="polite"
          >
            <span
              className={`size-2.5 shrink-0 rounded-full ${dbStatus.loading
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
              aria-label="Refresh database connection status"
            >
              <RefreshCw
                className={`size-4 ${checkingDb ? "animate-spin" : ""}`}
              />
            </Button>
          </div>

          {canManage && (
            <Button
              type="button"
              onClick={() => setAddDialogOpen(true)}
              className="w-full shrink-0 sm:w-auto"
            >
              <Plus className="mr-2 size-4" />
              Add Transaction Type
            </Button>
          )}
          <DataGridColumnVisibility
            table={table}
            trigger={
              <Button variant="outline">
                <Settings2 />
                Columns
              </Button>
            } />
          <StoreClientFiltersSheet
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
            onSaveReportTemplate={(draftFilters) => {
              setReportDraftFilters(draftFilters);
              setReportDialogOpen(true);
            }}
          />
        </div>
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
        <div className="w-full">
          {selectedIds.length > 0 && (
            <div className="">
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
            </div>
          )}
        </div>
      </CardHeader>
    );
  };

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <div>
            <h3 className="text-lg font-semibold">Access Denied</h3>

            <p className="mt-1 text-sm text-muted-foreground">
              You do not have permission to view Transaction Type.
            </p>
          </div>
        </CardHeader>
      </Card>
    );
  }

  return (
    <>
      <DataGrid
        table={table}
        recordCount={totalRecords}
        isLoading={isLoading}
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
          {/* Direct invocation keeps the search input mounted. */}
          {renderToolbar()}

          <CardTable>
            <ScrollArea className="w-full whitespace-nowrap rounded-md" onContextMenu={handleRowContextMenu}>
              <DataGridTable />
              <ScrollBar orientation="horizontal" className="h-2.5 bg-muted [&>div]:bg-gray-400" />
              <ScrollBar orientation="vertical" className="w-2.5 [&>div]:bg-gray-400" />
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
      {/* ADD TRANSACTION TYPE */}

      <TransactionTypeAddDialog
        open={addDialogOpen}
        closeDialog={() => setAddDialogOpen(false)}
        onSuccess={async (newData) => {
          //setAddDialogOpen(false);

          await createTransactionTypeNotification({
            action: "created",
            title: "New Transaction Type Created",
            message: `${newData?.TransactionType} has been created.`,
            transactionTypeId: newData?.id,
            transactionTypeName: newData?.TransactionType,
          });

          await refreshTransactionTypes();
          await syncInventoryTransactionType();
        }}
      />

      {/* VIEW TRANSACTION TYPE */}

      <TransactionTypeViewDialog
        open={viewDialogOpen}
        TransactionType={selectedTransactionType}
        closeDialog={() => {
          setViewDialogOpen(false);
          setSelectedTransactionType(null);
        }}
      />

      {/* EDIT TRANSACTION TYPE */}

      <TransactionTypeEditDialog
        open={editDialogOpen}
        TransactionType={selectedTransactionType}
        closeDialog={() => {
          setEditDialogOpen(false);
          setSelectedTransactionType(null);
        }}
        onSuccess={async (updatedData) => {
          await createTransactionTypeNotification({
            action: "updated",
            title: "Transaction Type Updated",
            message: `${updatedData?.TransactionType ||
              selectedTransactionType?.TransactionType
              } has been updated.`,
            transactionTypeId: updatedData?.id || selectedTransactionType?.id,
            transactionTypeName:
              updatedData?.TransactionType ||
              selectedTransactionType?.TransactionType,
          });

          await refreshTransactionTypes();
          await syncInventoryTransactionType();
        }}
      />

      {/* DELETE TRANSACTION TYPE */}

      <TransactionTypeDeleteDialog
        open={deleteDialogOpen}
        TransactionType={selectedTransactionType}
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        closeDialog={() => {
          if (deleteLoading) return;
          setDeleteDialogOpen(false);
          setSelectedTransactionType(null);
        }}
      />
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
              <DialogTitle>Email Transaction Type</DialogTitle>
              <DialogDescription>
                Select recipients and send the Transaction Type report.
              </DialogDescription>
            </DialogHeader>

            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
              {/* Recipient Selection */}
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
                    htmlFor="item-group-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>
                  <Input
                    id="item-group-subject"
                    required
                    value={emailSubject}
                    onChange={(event) => setEmailSubject(event.target.value)}
                    placeholder="Transaction Type Report"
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
                        Attach the item group report as an Excel file (.xlsx) to
                        the email.
                      </span>
                    </span>
                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>
                {/* Email Message */}
                <div className="space-y-2">
                  <label
                    htmlFor="item-group-message"
                    className="text-sm font-medium"
                  >
                    Message
                  </label>
                  <Textarea
                    id="item-group-message"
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

      {/* BULK DELETE CONFIRMATION DIALOG */}

      <Dialog
        open={showDeleteDialog}
        onOpenChange={(open) => {
          if (isDeleting) return;
          setShowDeleteDialog(open);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-destructive/10">
                <Trash2 className="size-5 text-destructive" />
              </span>
              Confirm Delete
            </DialogTitle>

            <DialogDescription>
              Are you sure you want to delete{" "}
              <span className="font-semibold text-foreground">
                {selectedIds.length} selected tramsaction type
                {selectedIds.length !== 1 ? "s" : ""}
              </span>
              ? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => setShowDeleteDialog(false)}
            >
              Cancel
            </Button>

            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting || selectedIds.length === 0}
              onClick={handleConfirmBulkDelete}
            >
              <Trash2 className="mr-2 size-4" />
              {isDeleting ? "Deleting..." : "Delete Selected"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* COPY TRANSACTION TYPE DIALOG */}
      <Dialog
        open={copyDialogOpen}
        onOpenChange={(open) => {
          if (copyLoading) return;
          setCopyDialogOpen(open);

          if (!open) {
            setCopySourceItem(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Copy Transaction Type</DialogTitle>
            <DialogDescription>
              Create a new transaction type using the selected item as a
              starting point.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Transaction Type Name
              </label>
              <Input
                value={copyProductType}
                onChange={(event) => setCopyProductType(event.target.value)}
                placeholder="Enter transaction type name"
                disabled={copyLoading}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <Textarea
                value={copyDescription}
                onChange={(event) => setCopyDescription(event.target.value)}
                placeholder="Enter description"
                disabled={copyLoading}
              />
            </div>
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
              type="button"
              disabled={copyLoading || !copyProductType.trim()}
              onClick={handleConfirmCopy}
            >
              <Copy className="mr-2 size-4" />
              {copyLoading ? "Copying..." : "Create Copy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TransactionTypesActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => handleBulkStatus(true)}
      />

      <TransactionTypesInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => handleBulkStatus(false)}
      />

      <TransactionTypesDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={handleConfirmBulkDelete}
      />
      {/* SAVE REPORT TEMPLATE */}
      <ReportTemplateDialog
        open={reportDialogOpen}
        onOpenChange={(open) => {
          setReportDialogOpen(open);
          if (!open) {
            setReportDraftFilters(null);
          }
        }}
        moduleName="Transaction Type"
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
            queryKey: ["report-templates", "Transaction Type"],
          });
        }}
      />
    </>
  );
};

export default TransactionTypeList;