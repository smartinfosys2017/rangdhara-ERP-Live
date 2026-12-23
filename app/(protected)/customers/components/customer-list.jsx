"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table";

import {
  CheckCircle,
  Ellipsis,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  Info,
  Settings2,
  XCircle,
  Funnel,
} from "lucide-react";

import { toast } from "sonner";

import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/helpers";
import { can } from "@/lib/permissions";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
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
import { Input } from "@/components/ui/input";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { DataGridColumnVisibility } from '@/components/ui/data-grid-column-visibility';
import CustomerDeleteDialog from "./customer-delete-dialog";
import CustomerViewDialog from "./customer-view-dialog";
import {
  CustomersActiveDialog,
  CustomersBulkDeleteDialog,
  CustomersInactiveDialog,
} from "./customers-bulk-dialogs";
import { CustomerEmailDialog } from "./customer-email-dialog";
import { CustomerFiltersSheet } from "./sheet/filters-sheet";
import {
  buildEntityReportRows,
  exportRowsToCsv,
  exportRowsToXlsx,
  openPrintWindow,
} from "./export-utils";
import { getEntityConfig } from "../entity-config";

const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All Status" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

// =======================================================
// CUSTOMER NOTIFICATION 
// =======================================================

const createCustomerNotification = async ({
  action,
  title,
  message,
  customerId = null,
  customerName = null,
  entityConfig,
}) => {
  const cfg = entityConfig || getEntityConfig("customer");
  try {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        module: cfg.notificationModule,
        action,
        title,
        message,
        entityId:
          customerId !== null && customerId !== undefined
            ? String(customerId)
            : null,
        entityType: cfg.notificationEntityType,
        entityName: customerName || cfg.singular,
        url:
          customerId !== null && customerId !== undefined
            ? cfg.editPath(customerId)
            : cfg.basePath,
      }),
      cache: "no-store",
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result?.success) {
      throw new Error(result?.message || "Notification failed.");
    }

    if (typeof window !== "undefined" && result.notification) {
      window.dispatchEvent(
        new CustomEvent("notifications-received", {
          detail: [result.notification],
        }),
      );
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("notifications-refresh"));
    }

    return result;
  } catch (error) {
    console.error("[CUSTOMER NOTIFICATION ERROR]", error);
    return null;
  }
};

// =======================================================
// TOOLBAR (extracted to preserve input focus)
// =======================================================

function CustomerListToolbar({
  table,
  entityConfig,
  searchInput,
  setSearchInput,
  setSearchQuery,
  handleSearch,
  statusFilter,
  setStatusFilter,
  createdFrom,
  setCreatedFrom,
  createdTo,
  setCreatedTo,
  updatedFrom,
  setUpdatedFrom,
  updatedTo,
  setUpdatedTo,
  createdByFilter,
  setCreatedByFilter,
  updatedByFilter,
  setUpdatedByFilter,
  activeFilterCount,
  activeFilterBadges,
  onRemoveSingleFilter,
  onClearAllFilters,
  isLoading,
  isFetching,
  dbStatus,
  isOnline,
  checkingDb,
  syncing,
  onCheckDbStatus,
  canManage,
  canEdit,
  canDelete,
  onAddCustomer,
  selectedIds,
  bulkLoading,
  onOpenActiveDialog,
  onOpenInactiveDialog,
  onOpenBulkDeleteDialog,
}) {
  return (
    <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <div className="relative flex-1 sm:w-[250px] sm:flex-none">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder={`Search ${entityConfig.pluralLower}`}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                handleSearch(event);
              }
            }}
            disabled={isLoading || isFetching}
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
              Search by {entityConfig.singularLower} name, email, phone, city.
            </p>
          </TooltipContent>
        </Tooltip>
      </div>

      {/* RIGHT SIDE: DB STATUS + ADD + COLUMNS + FILTER */}
      <div className="flex flex-wrap items-center justify-end gap-2">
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
            onClick={onCheckDbStatus}
            aria-label="Refresh database connection status"
          >
            <RefreshCw className={`size-4 ${checkingDb ? "animate-spin" : ""}`} />
          </Button>
        </div>

        {canManage && (
          <Button
            type="button"
            disabled={isLoading || isFetching}
            onClick={onAddCustomer}
          >
            <Plus className="mr-2 size-4" />
            Add {entityConfig.singular}
          </Button>
        )}

        <DataGridColumnVisibility
          table={table}
          trigger={
            <Button variant="outline">
              <Settings2 />
              Columns
            </Button>
          }
        />

        <CustomerFiltersSheet
          entityConfig={entityConfig}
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
        />
      </div>

      {/* ACTIVE FILTER BADGES */}
      {activeFilterBadges.length > 0 && (
        <div className="w-full space-y-1.5 rounded-md border border-border/80 bg-muted/30 px-3 py-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Funnel className="size-3.5" />
              <span>Filter Options</span>
            </div>

            <button
              type="button"
              onClick={onClearAllFilters}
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
                  onClick={() => onRemoveSingleFilter(key)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* BULK ACTION BAR */}
      {selectedIds.length > 0 && (
        <div className="flex w-full flex-wrap items-center gap-2">
          {(canManage || canEdit) && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={bulkLoading}
                onClick={onOpenActiveDialog}
              >
                <CheckCircle className="mr-2 size-4" />
                {selectedIds.length} Mark Active
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={bulkLoading}
                onClick={onOpenInactiveDialog}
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
              onClick={onOpenBulkDeleteDialog}
            >
              <Trash2 className="mr-2 size-4" />
              {selectedIds.length} Delete Selected
            </Button>
          )}
        </div>
      )}
    </CardHeader>
  );
}

// =======================================================
// CUSTOMER LIST
// =======================================================

const CustomerList = ({ entityType = "customer" }) => {
  const entityConfig = useMemo(() => getEntityConfig(entityType), [entityType]);
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: session } = useSession();
  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  const canView = can("customer.view", userPermissions);
  const canManage = can("customer.manage", userPermissions);
  const canEdit = can("customer.edit", userPermissions);
  const canDelete = can("customer.delete", userPermissions);

  // Table state
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [sorting, setSorting] = useState([
    {
      id: "company",
      desc: false,
    },
  ]);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState("");
  const [updatedByFilter, setUpdatedByFilter] = useState("");

  // Selection & bulk state
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  // Right-click row context menu
  const [contextMenu, setContextMenu] = useState(null); // { x, y, item }

  const [activeDialogOpen, setActiveDialogOpen] = useState(false);
  const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

  // Network & DB state
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [dbStatus, setDbStatus] = useState({
    env: "local",
    online: false,
    loading: true,
  });
  const [checkingDb, setCheckingDb] = useState(false);

  // Sync state
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  // Dialog state (View + Single Delete + Email)
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const getCustomerName = useCallback(
    (customer) => {
      if (!customer) return entityConfig.singular;
      return (
        customer.company ||
        customer.name ||
        customer.customerName ||
        customer.fullName ||
        customer.email ||
        `${entityConfig.singular} #${customer.id || ""}`
      );
    },
    [entityConfig.singular],
  );

  const isCustomerActive = useCallback((customer) => {
    return (
      customer?.active === true ||
      customer?.active === 1 ||
      customer?.active === "1" ||
      customer?.active === "true"
    );
  }, []);

  // DB check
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
      setDbStatus((previous) => ({
        ...previous,
        loading: true,
      }));

      const response = await fetch("/api/settings/toggle", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("DB check failed.");
      }

      const result = await response.json();

      setDbStatus({
        env: result?.activeEnv || "local",
        online: true,
        loading: false,
      });
    } catch (error) {
      console.error("[CUSTOMER DB STATUS ERROR]", error);
      setDbStatus((previous) => ({
        ...previous,
        online: false,
        loading: false,
      }));
    } finally {
      setCheckingDb(false);
    }
  }, []);

  // Sync customers
  const syncCustomers = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOnline(false);
      return null;
    }

    if (syncingRef.current) {
      return null;
    }

    try {
      syncingRef.current = true;
      setSyncing(true);

      const response = await apiFetch("/api/sync/customers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result?.message || result?.error || "Customer sync failed.",
        );
      }

      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      await queryClient.invalidateQueries({ queryKey: ["customer-sync"] });
      await queryClient.invalidateQueries({ queryKey: ["sync"] });
      await checkDbStatus();

      return result;
    } catch (error) {
      console.error("[CUSTOMER SYNC ERROR]", error);
      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [checkDbStatus, queryClient]);

  // Fetch customers
  const fetchCustomers = useCallback(
    async ({
      pageIndex,
      pageSize,
      sorting,
      searchQuery,
      statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    }) => {
      const sortField = sorting?.[0]?.id || "id";
      const sortDirection = sorting?.[0]?.desc ? "desc" : "asc";

      const params = new URLSearchParams({
        page: String(pageIndex + 1),
        limit: String(pageSize),
        sort: sortField,
        dir: sortDirection,
        entityType: entityConfig.type,
        ...(statusFilter && statusFilter !== "all"
          ? { status: statusFilter }
          : {}),
        ...(searchQuery ? { query: searchQuery } : {}),
        ...(createdFrom ? { createdFrom } : {}),
        ...(createdTo ? { createdTo } : {}),
        ...(updatedFrom ? { updatedFrom } : {}),
        ...(updatedTo ? { updatedTo } : {}),
        ...(createdByFilter ? { createdBy: createdByFilter } : {}),
        ...(updatedByFilter ? { updatedBy: updatedByFilter } : {}),
      });

      const response = await apiFetch(`/api/customers?${params.toString()}`);
      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || `Failed to fetch ${entityConfig.pluralLower}.`,
        );
      }

      return result;
    },
    [entityConfig.pluralLower],
  );

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      "customers",
      entityConfig.type,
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
    queryFn: () =>
      fetchCustomers({
        pageIndex: pagination.pageIndex,
        pageSize: pagination.pageSize,
        sorting,
        searchQuery,
        statusFilter,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        createdByFilter,
        updatedByFilter,
      }),
    staleTime: 0,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });

  const { data: filterUsersData } = useQuery({
    queryKey: ["inventory-filter-users"],
    queryFn: async () => {
      const response = await apiFetch("/api/inventory/filter-users");
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) return [];
      return result.data || [];
    },
    enabled: Boolean(createdByFilter || updatedByFilter),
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

  const handleSearch = useCallback(
    (event) => {
      event?.preventDefault?.();
      setPagination((prev) => ({ ...prev, pageIndex: 0 }));
      setSearchQuery(searchInput.trim());
    },
    [searchInput],
  );

  const activeFilterBadges = useMemo(() => {
    const badges = [];
    const rangeLabel = (from, to) =>
      `${from ? formatDate(from) : "Any"} - ${to ? formatDate(to) : "Any"}`;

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
    if (createdByFilter) {
      badges.push({
        key: "createdBy",
        label: `Created By: ${filterUserLabels[String(createdByFilter)] || createdByFilter}`,
      });
    }
    if (updatedByFilter) {
      badges.push({
        key: "updatedBy",
        label: `Updated By: ${filterUserLabels[String(updatedByFilter)] || updatedByFilter}`,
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

  const activeFilterCount = activeFilterBadges.length;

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
      case "updated":
        setUpdatedFrom("");
        setUpdatedTo("");
        break;
      case "createdBy":
        setCreatedByFilter("");
        break;
      case "updatedBy":
        setUpdatedByFilter("");
        break;
      default:
        break;
    }
  }, []);

  const handleClearAllFilters = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("all");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setCreatedByFilter("");
    setUpdatedByFilter("");
    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
    );
  }, []);

  const customers = useMemo(() => data?.data || [], [data?.data]);

  const getExportRecords = useCallback(() => {
    if (selectedIds.length > 0) {
      const selectedSet = new Set(selectedIds);
      const selectedRows = customers.filter((item) =>
        selectedSet.has(String(item.id)),
      );
      if (selectedRows.length > 0) return selectedRows;
    }
    return customers;
  }, [customers, selectedIds]);

  const handlePrint = useCallback(() => {
    const rows = buildEntityReportRows(getExportRecords(), entityConfig);
    if (!rows.length) {
      toast.error(`No ${entityConfig.singularLower} records available to print.`);
      return;
    }
    const result = openPrintWindow(rows, entityConfig.reportTitle);
    if (!result.ok && result.reason === "blocked") {
      toast.error("Please allow pop-ups to print the report.");
    }
  }, [getExportRecords, entityConfig]);

  const handleExportPdf = useCallback(() => {
    const rows = buildEntityReportRows(getExportRecords(), entityConfig);
    if (!rows.length) {
      toast.error(`No ${entityConfig.singularLower} records available to export.`);
      return;
    }
    const result = openPrintWindow(rows, entityConfig.reportTitle, {
      showPdfHint: true,
    });
    if (!result.ok && result.reason === "blocked") {
      toast.error("Please allow pop-ups to export PDF.");
    }
  }, [getExportRecords, entityConfig]);

  const handleExportCsv = useCallback(() => {
    const rows = buildEntityReportRows(getExportRecords(), entityConfig);
    if (!rows.length) {
      toast.error(`No ${entityConfig.singularLower} records available to export.`);
      return;
    }
    exportRowsToCsv(rows, entityConfig.filePrefix);
    toast.success(`${entityConfig.plural} CSV exported successfully.`);
  }, [getExportRecords, entityConfig]);

  const handleExportXlsx = useCallback(() => {
    const rows = buildEntityReportRows(getExportRecords(), entityConfig);
    if (!rows.length) {
      toast.error(`No ${entityConfig.singularLower} records available to export.`);
      return;
    }
    exportRowsToXlsx(rows, entityConfig.filePrefix, entityConfig.sheetName);
    toast.success(`${entityConfig.plural} XLSX exported successfully.`);
  }, [getExportRecords, entityConfig]);

  // Global header Print / Export (pdf, csv, xlsx) / Email Report events
  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest("#Print, #Email");
      if (!button) return;

      const pathname = window.location.pathname || "";
      if (!pathname.startsWith(entityConfig.basePath)) return;

      if (button.id === "Print") {
        event.preventDefault();
        handlePrint();
      } else if (button.id === "Email") {
        event.preventDefault();
        setEmailDialogOpen(true);
      }
    };

    const handleGlobalExport = (event) => {
      const pathname = window.location.pathname || "";
      if (!pathname.startsWith(entityConfig.basePath)) return;

      const format = String(event.detail?.format || "").toLowerCase();
      if (format === "pdf") {
        handleExportPdf();
      } else if (format === "csv") {
        handleExportCsv();
      } else if (format === "xlsx" || format === "xls") {
        handleExportXlsx();
      }
    };

    document.addEventListener("click", handleReportButtonClick);
    window.addEventListener("export", handleGlobalExport);

    return () => {
      document.removeEventListener("click", handleReportButtonClick);
      window.removeEventListener("export", handleGlobalExport);
    };
  }, [
    entityConfig.basePath,
    handlePrint,
    handleExportPdf,
    handleExportCsv,
    handleExportXlsx,
  ]);

  const currentPageIds = useMemo(
    () => customers.map((item) => String(item.id)),
    [customers],
  );

  const allCurrentPageSelected =
    currentPageIds.length > 0 &&
    currentPageIds.every((id) => selectedIds.includes(id));

  const refreshCustomers = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["customers"] });
    await queryClient.refetchQueries({
      queryKey: ["customers"],
      type: "active",
    });
  }, [queryClient]);

  // Reset pagination when filters change
  useEffect(() => {
    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
    );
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

  // Reset selection when page, page size, search, or filters change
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

  // Online / Offline listeners
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await checkDbStatus();
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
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
  }, [checkDbStatus, queryClient]);

  // DB auto check
  useEffect(() => {
    checkDbStatus();
    const interval = setInterval(() => {
      checkDbStatus();
    }, 30000);
    return () => clearInterval(interval);
  }, [checkDbStatus]);

  // Selection helpers
  const toggleRowSelection = useCallback((id) => {
    const normalizedId = String(id);
    setSelectedIds((prev) =>
      prev.includes(normalizedId)
        ? prev.filter((item) => item !== normalizedId)
        : [...prev, normalizedId],
    );
  }, []);

  const toggleCurrentPageSelection = useCallback(() => {
    setSelectedIds((prev) => {
      if (allCurrentPageSelected) {
        return prev.filter((id) => !currentPageIds.includes(id));
      }
      return [...new Set([...prev, ...currentPageIds])];
    });
  }, [allCurrentPageSelected, currentPageIds]);

  // Single row status toggle
  const handleToggleStatus = useCallback(
    async (customer) => {
      if (!(canManage || canEdit)) {
        toast.error(
          `You do not have permission to change ${entityConfig.singularLower} status.`,
        );
        return;
      }

      const nextActive = !isCustomerActive(customer);
      const customerName = getCustomerName(customer);

      try {
        const response = await apiFetch("/api/customers", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id: customer.id,
            active: nextActive,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result?.success) {
          throw new Error(
            result?.message ||
              `Failed to update ${entityConfig.singularLower} status.`,
          );
        }

        toast.success(
          `${customerName} marked ${nextActive ? "active" : "inactive"}.`,
        );

        await refreshCustomers();

        await createCustomerNotification({
          action: "updated",
          title: `${entityConfig.singular} Marked ${nextActive ? "Active" : "Inactive"}`,
          message: `${customerName} has been marked ${nextActive ? "active" : "inactive"}.`,
          customerId: customer.id,
          customerName,
          entityConfig,
        });

        await syncCustomers();
      } catch (error) {
        console.error("[CUSTOMER STATUS ERROR]", error);
        toast.error(
          error?.message ||
            `Failed to update ${entityConfig.singularLower} status.`,
        );
      }
    },
    [
      canManage,
      canEdit,
      isCustomerActive,
      getCustomerName,
      refreshCustomers,
      syncCustomers,
      entityConfig,
    ],
  );

  // Bulk Active / Inactive
  const handleBulkStatus = useCallback(
    async (nextActive) => {
      if (!selectedIds.length || bulkLoading) {
        toast.error(`Select at least one ${entityConfig.singularLower}.`);
        return;
      }

      if (!(canManage || canEdit)) {
        toast.error(
          `You do not have permission to change ${entityConfig.singularLower} status.`,
        );
        return;
      }

      try {
        setBulkLoading(true);

        const response = await apiFetch("/api/customers", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ids: selectedIds,
            active: nextActive,
          }),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result?.success) {
          throw new Error(
            result?.message ||
              `Failed to update selected ${entityConfig.pluralLower}.`,
          );
        }

        toast.success(
          result?.message ||
            `${result.count ?? selectedIds.length} ${entityConfig.singularLower}(s) marked ${nextActive ? "active" : "inactive"}.`,
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshCustomers();

        await createCustomerNotification({
          action: "updated",
          title: `${entityConfig.plural} Marked ${nextActive ? "Active" : "Inactive"}`,
          message: `${result.count ?? selectedIds.length} ${entityConfig.singularLower}(s) marked ${nextActive ? "active" : "inactive"}.`,
          customerId: null,
          customerName: entityConfig.plural,
          entityConfig,
        });

        await syncCustomers();
      } catch (error) {
        console.error("[BULK STATUS ERROR]", error);
        toast.error(
          error?.message ||
            `Failed to update selected ${entityConfig.pluralLower}.`,
        );
      } finally {
        setBulkLoading(false);
      }
    },
    [
      selectedIds,
      bulkLoading,
      canManage,
      canEdit,
      refreshCustomers,
      syncCustomers,
      entityConfig,
    ],
  );

  // Bulk Delete
  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) {
      toast.error(`Select at least one ${entityConfig.singularLower}.`);
      return;
    }

    if (!canDelete) {
      toast.error(
        `You do not have permission to delete ${entityConfig.pluralLower}.`,
      );
      return;
    }

    try {
      setBulkLoading(true);

      const response = await apiFetch("/api/customers", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ids: selectedIds,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message ||
            `Failed to delete selected ${entityConfig.pluralLower}.`,
        );
      }

      toast.success(
        result?.message ||
          `${result.count ?? selectedIds.length} ${entityConfig.singularLower}(s) deleted.`,
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      await refreshCustomers();

      await createCustomerNotification({
        action: "deleted",
        title: `${entityConfig.plural} Deleted`,
        message: `${result.count ?? selectedIds.length} ${entityConfig.singularLower}(s) have been deleted.`,
        customerId: null,
        customerName: entityConfig.plural,
        entityConfig,
      });

      await syncCustomers();
    } catch (error) {
      console.error("[BULK DELETE ERROR]", error);
      toast.error(
        error?.message ||
          `Failed to delete selected ${entityConfig.pluralLower}.`,
      );
    } finally {
      setBulkLoading(false);
    }
  }, [
    selectedIds,
    bulkLoading,
    canDelete,
    refreshCustomers,
    syncCustomers,
    entityConfig,
  ]);

  const handleDelete = useCallback((customer) => {
    setSelectedCustomer(customer);
    setDeleteDialogOpen(true);
  }, []);
  // Shared menu items: used by both the "..." button menu and the right-click menu
  const renderRowActionItems = useCallback(
    (item) => {
      const active = isCustomerActive(item);

      return (
        <>
          {canView && (
            <DropdownMenuItem
              onClick={() => {
                setSelectedCustomer(item);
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
                router.push(entityConfig.editPath(item.id));
              }}
            >
              <Pencil className="mr-2 size-4" />
              Edit
            </DropdownMenuItem>
          )}

          {(canManage || canEdit) && (
            <DropdownMenuItem
              onClick={() => {
                void handleToggleStatus(item);
              }}
            >
              {active ? (
                <XCircle className="mr-2 size-4" />
              ) : (
                <CheckCircle className="mr-2 size-4" />
              )}
              Mark {active ? "Inactive" : "Active"}
            </DropdownMenuItem>
          )}

          {(canView || canEdit || canManage) && canDelete && (
            <DropdownMenuSeparator />
          )}

          {canDelete && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                handleDelete(item);
              }}
            >
              <Trash2 className="mr-2 size-4" />
              Delete
            </DropdownMenuItem>
          )}
        </>
      );
    },
    [
      canView,
      canEdit,
      canManage,
      canDelete,
      router,
      handleToggleStatus,
      handleDelete,
      isCustomerActive,
      entityConfig,
    ],
  );
  // Columns
  const columns = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            aria-label={`Select all ${entityConfig.pluralLower} on this page`}
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={toggleCurrentPageSelection}
            disabled={!customers.length || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const id = String(item.id);
          return (
            <Checkbox
              aria-label={`Select ${getCustomerName(item)}`}
              checked={selectedIds.includes(id)}
              onClick={(event) => event.stopPropagation()}
              onCheckedChange={() => toggleRowSelection(id)}
              disabled={bulkLoading}
            />
          );
        },
        size: 48,
        enableSorting: false,
        enableResizing: false,
        enableHiding: false,
        meta: {
          skeleton: <Skeleton className="size-4" />,
        },
      },
      {
        accessorKey: "id",
        id: "id",
        header: ({ column }) => (
          <DataGridColumnHeader title="ID" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="font-medium">#{row.original?.id || "-"}</span>
        ),
        size: 100,
        enableSorting: true,
        enableHiding: false,
        meta: {
          headerTitle: "ID",
          skeleton: <Skeleton className="h-7 w-12" />,
        },
      },
      {
        accessorKey: "company",
        id: "company",
        header: ({ column }) => (
          <DataGridColumnHeader
            title={entityConfig.singular}
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">{getCustomerName(row.original)}</span>
        ),
        size: 280,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: entityConfig.singular,
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },
      {
        accessorKey: "email",
        id: "email",
        header: ({ column }) => (
          <DataGridColumnHeader title="Email" column={column} visibility />
        ),
        cell: ({ getValue }) => (
          <span className="truncate">{getValue() || "-"}</span>
        ),
        size: 230,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Email",
          skeleton: <Skeleton className="h-5 w-40" />,
        },
      },
      {
        accessorKey: "phone",
        id: "phone",
        header: ({ column }) => (
          <DataGridColumnHeader title="Phone" column={column} visibility />
        ),
        cell: ({ row }) => <span>{row.original?.phone || "-"}</span>,
        size: 180,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Phone",
          skeleton: <Skeleton className="h-7 w-28" />,
        },
      },
      {
        accessorKey: "city",
        id: "city",
        header: ({ column }) => (
          <DataGridColumnHeader title="City" column={column} visibility />
        ),
        cell: ({ row }) => <span>{row.original?.city || "-"}</span>,
        size: 160,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "City",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "country",
        id: "country",
        header: ({ column }) => (
          <DataGridColumnHeader title="Country" column={column} visibility />
        ),
        cell: ({ row }) => <span>{row.original?.countryName || "-"}</span>,
        size: 160,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Country",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "active",
        id: "active",
        header: ({ column }) => (
          <DataGridColumnHeader title="Status" column={column} visibility />
        ),
        cell: ({ row }) => {
          const active = isCustomerActive(row.original);
          return (
            <span className={active ? "text-green-600" : "text-red-600"}>
              {active ? "Active" : "Inactive"}
            </span>
          );
        },
        size: 120,
        enableSorting: true,
        enableHiding: true,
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

        cell: ({ row }) =>
          row.original?.createdAt ? formatDate(row.original.createdAt) : "-",

        size: 150,
        enableSorting: true,

        meta: {
          headerTitle: "Created Date",
          skeleton: (
            <Skeleton className="h-7 w-24" />
          ),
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

        cell: ({ row }) => (
          <span>
            {row.original.createdByName || "-"}
          </span>
        ),

        size: 180,
        enableSorting: true,

        meta: {
          headerTitle: "Created By",
          skeleton: (
            <Skeleton className="h-7 w-24" />
          ),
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

        cell: ({ row }) =>
          row.original?.updatedAt ? formatDate(row.original.updatedAt) : "-",

        size: 150,
        enableSorting: true,

        meta: {
          headerTitle: "Updated Date",
          skeleton: (
            <Skeleton className="h-7 w-24" />
          ),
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

        cell: ({ row }) => (
          <span>
            {row.original.updatedByName || "-"}
          </span>
        ),

        size: 180,
        enableSorting: true,

        meta: {
          headerTitle: "Updated By",
          skeleton: (
            <Skeleton className="h-7 w-24" />
          ),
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
                <Button className="h-7 w-7" mode="icon" variant="ghost">
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent side="bottom" align="start">
                {renderRowActionItems(item)}

              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
        size: 75,
        enableSorting: false,
        enableResizing: false,
        enableHiding: false,
        meta: {
          skeleton: <Skeleton className="size-5" />,
        },
      },
    ],
    [
      allCurrentPageSelected,
      customers.length,
      bulkLoading,
      selectedIds,
      toggleCurrentPageSelection,
      toggleRowSelection,
      getCustomerName,
      isCustomerActive,
      renderRowActionItems,
      router,
      entityConfig,
    ],
  );

  const table = useReactTable({
    columns,
    data: customers,
    pageCount: Math.ceil((data?.pagination?.total || 0) / pagination.pageSize),
    getRowId: (row) => String(row.id),
    state: {
      pagination,
      sorting,
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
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

      const rows = Array.from(tr.parentElement.children);
      const rowIndex = rows.indexOf(tr);
      const item = customers[rowIndex];

      if (!item) return;

      event.preventDefault();

      setContextMenu({
        x: event.clientX,
        y: event.clientY,
        item,
      });
    },
    [hasRowActions, customers],
  );
  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <div>
            <h3 className="text-lg font-semibold">Access Denied</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              You do not have permission to view {entityConfig.pluralLower}.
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
        recordCount={data?.pagination?.total || 0}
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
          <CustomerListToolbar
            table={table}
            entityConfig={entityConfig}
            searchInput={searchInput}
            setSearchInput={setSearchInput}
            setSearchQuery={setSearchQuery}
            handleSearch={handleSearch}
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
            activeFilterCount={activeFilterCount}
            activeFilterBadges={activeFilterBadges}
            onRemoveSingleFilter={handleRemoveSingleFilter}
            onClearAllFilters={handleClearAllFilters}
            isLoading={isLoading}
            isFetching={isFetching}
            dbStatus={dbStatus}
            isOnline={isOnline}
            checkingDb={checkingDb}
            syncing={syncing}
            onCheckDbStatus={checkDbStatus}
            canManage={canManage}
            canEdit={canEdit}
            canDelete={canDelete}
            onAddCustomer={() => router.push(entityConfig.addPath)}
            selectedIds={selectedIds}
            bulkLoading={bulkLoading}
            onOpenActiveDialog={() => setActiveDialogOpen(true)}
            onOpenInactiveDialog={() => setInactiveDialogOpen(true)}
            onOpenBulkDeleteDialog={() => setBulkDeleteDialogOpen(true)}
          />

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
      {/* RIGHT-CLICK ROW MENU (one-click open matching inventory/location) */}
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
      {/* VIEW CUSTOMER */}
      {selectedCustomer && (
        <CustomerViewDialog
          open={viewDialogOpen}
          customer={selectedCustomer}
          closeDialog={() => {
            setViewDialogOpen(false);
            setSelectedCustomer(null);
          }}
        />
      )}

      {/* SINGLE DELETE */}
      {selectedCustomer && (
        <CustomerDeleteDialog
          open={deleteDialogOpen}
          customer={selectedCustomer}
          entityType={entityType}
          closeDialog={() => {
            setDeleteDialogOpen(false);
            setSelectedCustomer(null);
          }}
          onSuccess={async () => {
            const customerId = selectedCustomer?.id;
            const customerName = getCustomerName(selectedCustomer);

            setDeleteDialogOpen(false);
            setSelectedIds((prev) =>
              prev.filter((id) => id !== String(customerId)),
            );
            setSelectedCustomer(null);

            await refreshCustomers();

            await createCustomerNotification({
              action: "deleted",
              title: `${entityConfig.singular} Deleted`,
              message: `${customerName} has been deleted.`,
              customerId,
              customerName,
              entityConfig,
            });

            await syncCustomers();
          }}
        />
      )}

      {/* BULK ACTIVE / INACTIVE / DELETE DIALOGS */}
      <CustomersActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        entityType={entityType}
        onConfirm={() => void handleBulkStatus(true)}
      />

      <CustomersInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        entityType={entityType}
        onConfirm={() => void handleBulkStatus(false)}
      />

      <CustomersBulkDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        entityType={entityType}
        onConfirm={() => void handleConfirmBulkDelete()}
      />

      {/* EMAIL REPORT DIALOG */}
      <CustomerEmailDialog
        open={emailDialogOpen}
        onOpenChange={setEmailDialogOpen}
        entityConfig={entityConfig}
        selectedIds={selectedIds}
        filters={{
          query: searchQuery,
          status: statusFilter,
          createdFrom,
          createdTo,
          updatedFrom,
          updatedTo,
          createdBy: createdByFilter,
          updatedBy: updatedByFilter,
        }}
      />
    </>
  );
};

export default CustomerList;
