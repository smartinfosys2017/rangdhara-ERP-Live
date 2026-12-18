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
import { SelectSearch } from "@/components/ui/select-search";
import { Skeleton } from "@/components/ui/skeleton";
import { DataGridColumnVisibility } from '@/components/ui/data-grid-column-visibility';
import CustomerDeleteDialog from "./customer-delete-dialog";
import CustomerViewDialog from "./customer-view-dialog";
import {
  CustomersActiveDialog,
  CustomersBulkDeleteDialog,
  CustomersInactiveDialog,
} from "./customers-bulk-dialogs";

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
}) => {
  try {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        module: "customer",
        action,
        title,
        message,
        entityId:
          customerId !== null && customerId !== undefined
            ? String(customerId)
            : null,
        entityType: "customer",
        entityName: customerName || "Customer",
        url:
          customerId !== null && customerId !== undefined
            ? `/customers/${customerId}/edit`
            : "/customers",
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
  searchQuery,
  onSearchSubmit,
  onClearSearch,
  statusFilter,
  onStatusFilterChange,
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
  const [inputValue, setInputValue] = useState(searchQuery);

  useEffect(() => {
    setInputValue(searchQuery);
  }, [searchQuery]);

  const handleSearch = () => {
    onSearchSubmit(inputValue.trim());
  };

  const handleClear = () => {
    setInputValue("");
    onClearSearch();
  };

  return (
    <CardHeader className="flex flex-col gap-4 py-5">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        {/* LEFT SIDE: SEARCH + STATUS FILTER */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search customers"
              value={inputValue}
              onChange={(event) => setInputValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  handleSearch();
                }
              }}
              disabled={isLoading || isFetching}
              className="w-full ps-9 md:w-64"
            />
            {inputValue.length > 0 && (
              <Button
                type="button"
                mode="icon"
                variant="dim"
                className="absolute end-1.5 top-1/2 h-6 w-6 -translate-y-1/2"
                onClick={handleClear}
              >
                <X />
              </Button>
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
                Search by customer name,email, phone, city.
              </p>
            </TooltipContent>
          </Tooltip>
          <div className="w-40">
            <SelectSearch
              value={statusFilter}
              onValueChange={(value) => onStatusFilterChange(value || "all")}
              options={STATUS_FILTER_OPTIONS}
              placeholder="All Status"
              searchPlaceholder="Filter status..."
              disabled={isLoading || isFetching}
            />
          </div>
        </div>

        {/* RIGHT SIDE: DB STATUS + ADD CUSTOMER */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border px-3 py-1">
            <span
              className={`h-2.5 w-2.5 rounded-full ${dbStatus.online && isOnline ? "bg-green-500" : "bg-red-500"
                }`}
            />
            <span className="text-xs font-medium">
              {dbStatus.loading
                ? "Checking..."
                : dbStatus.online && isOnline
                  ? String(
                    dbStatus.env || "Database",
                  )
                    .toLowerCase()
                    .replace(/\b\w/g, (char) =>
                      char.toUpperCase(),
                    )
                  : "Offline"}
            </span>
            <Button
              type="button"
              mode="icon"
              variant="ghost"
              className="h-7 w-7"
              disabled={checkingDb || syncing}
              onClick={onCheckDbStatus}
            >
              <RefreshCw className={checkingDb ? "animate-spin" : ""} />
            </Button>
          </div>

          {canManage && (
            <Button
              disabled={isLoading || isFetching}
              onClick={onAddCustomer}
            >
              <Plus />
              Add Customer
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
        </div>
      </div>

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

const CustomerList = () => {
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

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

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

  // Dialog state (View + Single Delete)
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const getCustomerName = useCallback((customer) => {
    if (!customer) return "Customer";
    return (
      customer.company ||
      customer.name ||
      customer.customerName ||
      customer.fullName ||
      customer.email ||
      `Customer #${customer.id || ""}`
    );
  }, []);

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
    async ({ pageIndex, pageSize, sorting, searchQuery, statusFilter }) => {
      const sortField = sorting?.[0]?.id || "id";
      const sortDirection = sorting?.[0]?.desc ? "desc" : "asc";

      const params = new URLSearchParams({
        page: String(pageIndex + 1),
        limit: String(pageSize),
        sort: sortField,
        dir: sortDirection,
        ...(statusFilter && statusFilter !== "all"
          ? { status: statusFilter }
          : {}),
        ...(searchQuery ? { query: searchQuery } : {}),
      });

      const response = await apiFetch(`/api/customers?${params.toString()}`);
      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result?.success) {
        throw new Error(result?.message || "Failed to fetch customers.");
      }

      return result;
    },
    [],
  );

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["customers", pagination, sorting, searchQuery, statusFilter],
    queryFn: () =>
      fetchCustomers({
        pageIndex: pagination.pageIndex,
        pageSize: pagination.pageSize,
        sorting,
        searchQuery,
        statusFilter,
      }),
    staleTime: 0,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });

  const customers = useMemo(() => data?.data || [], [data?.data]);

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

  // Reset selection when page, page size, search, or status changes
  useEffect(() => {
    setSelectedIds([]);
  }, [pagination.pageIndex, pagination.pageSize, searchQuery, statusFilter]);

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
        toast.error("You do not have permission to change customer status.");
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
          throw new Error(result?.message || "Failed to update customer status.");
        }

        toast.success(
          `${customerName} marked ${nextActive ? "active" : "inactive"}.`,
        );

        await refreshCustomers();

        await createCustomerNotification({
          action: "updated",
          title: `Customer Marked ${nextActive ? "Active" : "Inactive"}`,
          message: `${customerName} has been marked ${nextActive ? "active" : "inactive"}.`,
          customerId: customer.id,
          customerName,
        });

        await syncCustomers();
      } catch (error) {
        console.error("[CUSTOMER STATUS ERROR]", error);
        toast.error(error?.message || "Failed to update customer status.");
      }
    },
    [
      canManage,
      canEdit,
      isCustomerActive,
      getCustomerName,
      refreshCustomers,
      syncCustomers,
    ],
  );

  // Bulk Active / Inactive
  const handleBulkStatus = useCallback(
    async (nextActive) => {
      if (!selectedIds.length || bulkLoading) {
        toast.error("Select at least one customer.");
        return;
      }

      if (!(canManage || canEdit)) {
        toast.error("You do not have permission to change customer status.");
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
            result?.message || "Failed to update selected customers.",
          );
        }

        toast.success(
          result?.message ||
          `${result.count ?? selectedIds.length} customer(s) marked ${nextActive ? "active" : "inactive"}.`,
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshCustomers();

        await createCustomerNotification({
          action: "updated",
          title: `Customers Marked ${nextActive ? "Active" : "Inactive"}`,
          message: `${result.count ?? selectedIds.length} customer(s) marked ${nextActive ? "active" : "inactive"}.`,
          customerId: null,
          customerName: "Customers",
        });

        await syncCustomers();
      } catch (error) {
        console.error("[CUSTOMER BULK STATUS ERROR]", error);
        toast.error(
          error?.message || "Failed to update selected customers.",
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
    ],
  );

  // Bulk Delete
  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) {
      toast.error("Select at least one customer.");
      return;
    }

    if (!canDelete) {
      toast.error("You do not have permission to delete customers.");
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
          result?.message || "Failed to delete selected customers.",
        );
      }

      toast.success(
        result?.message ||
        `${result.count ?? selectedIds.length} customer(s) deleted.`,
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      await refreshCustomers();

      await createCustomerNotification({
        action: "deleted",
        title: "Customers Deleted",
        message: `${result.count ?? selectedIds.length} customer(s) have been deleted.`,
        customerId: null,
        customerName: "Customers",
      });

      await syncCustomers();
    } catch (error) {
      console.error("[CUSTOMER BULK DELETE ERROR]", error);
      toast.error(
        error?.message || "Failed to delete selected customers.",
      );
    } finally {
      setBulkLoading(false);
    }
  }, [selectedIds, bulkLoading, canDelete, refreshCustomers, syncCustomers]);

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
                router.push(`/customers/${item.id}/edit`);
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
    ],
  );
  // Columns
  const columns = useMemo(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            aria-label="Select all customers on this page"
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
          <DataGridColumnHeader title="Customer" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="font-medium">{getCustomerName(row.original)}</span>
        ),
        size: 280,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Customer",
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
          formatDate(row.original?.createdAt),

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
          formatDate(row.original?.updatedAt),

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
              You do not have permission to view customers.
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
            searchQuery={searchQuery}
            onSearchSubmit={(query) => {
              setSearchQuery(query);
              setPagination((previous) => ({ ...previous, pageIndex: 0 }));
            }}
            onClearSearch={() => {
              setSearchQuery("");
              setPagination((previous) => ({ ...previous, pageIndex: 0 }));
            }}
            statusFilter={statusFilter}
            onStatusFilterChange={(nextStatus) => {
              setStatusFilter(nextStatus);
              setPagination((previous) => ({ ...previous, pageIndex: 0 }));
            }}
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
            onAddCustomer={() => router.push("/customers/add")}
            selectedIds={selectedIds}
            bulkLoading={bulkLoading}
            onOpenActiveDialog={() => setActiveDialogOpen(true)}
            onOpenInactiveDialog={() => setInactiveDialogOpen(true)}
            onOpenBulkDeleteDialog={() => setBulkDeleteDialogOpen(true)}
          />

          <CardTable onContextMenu={handleRowContextMenu}>
            <ScrollArea className="w-full whitespace-nowrap rounded-md" onContextMenu={handleRowContextMenu} >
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
      {/* RIGHT-CLICK ROW MENU */}
      {contextMenu && (
        <DropdownMenu
          open={true}
          modal={false}
          onOpenChange={(open) => {
            if (!open) setContextMenu(null);
          }}
        >
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
              className="fixed z-50 h-px w-px opacity-0"
              style={{
                left: contextMenu.x,
                top: contextMenu.y,
              }}
            />
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="start"
            side="bottom"
            sideOffset={2}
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

      {/* SINGLE DELETE CUSTOMER */}
      {selectedCustomer && (
        <CustomerDeleteDialog
          open={deleteDialogOpen}
          customer={selectedCustomer}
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
              title: "Customer Deleted",
              message: `${customerName} has been deleted.`,
              customerId,
              customerName,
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
        onConfirm={() => void handleBulkStatus(true)}
      />

      <CustomersInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(false)}
      />

      <CustomersBulkDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleConfirmBulkDelete()}
      />
    </>
  );
};

export default CustomerList;
