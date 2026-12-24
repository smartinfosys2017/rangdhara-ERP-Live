"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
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
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import RequisitionSlipAddDialog from "./requisition-slip-add-dailog";
import RequisitionSlipDeleteDialog from "./requisition-slip-delete-dailog";
import RequisitionSlipEditDialog from "./requisition-slip-edit-dailog";
import RequisitionSlipViewDialog from "./requisition-slip-view-dialog";
import { RequisitionSlipFiltersSheet } from "./sheet/filters-sheet";

// ======================================================
// CONSTANTS & HELPERS
// ======================================================

const API_URL = "/api/purchases/requisition-slip";
const EMAIL_API_URL = `${API_URL}/email-report`;
const STAFF_API = "/api/staff?limit=10000";

const showSuccessToast = (message) =>
  toast.custom(
    () => (
      <Alert variant="mono" icon="success">
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" }
  );

const showErrorToast = (message) =>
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
    { position: "top-center" }
  );

const formatDate = (value) => {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "-"
    : d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const getRows = (result) => {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.items)) return result.data.items;
  if (Array.isArray(result?.data?.staff)) return result.data.staff;
  if (Array.isArray(result?.items)) return result.items;
  return [];
};

const getApprovalBadgeVariant = (status) => {
  switch (String(status || "").toUpperCase()) {
    case "APPROVED":
      return "success";
    case "REJECTED":
      return "destructive";
    case "CLOSED":
      return "secondary";
    default:
      return "warning";
  }
};

const REPORT_COLUMNS = [
  {
    id: "requisitionNumber",
    label: "Requisition No.",
    width: 22,
    get: (r) => r.requisitionNumber || "-",
  },
  {
    id: "requisitionDate",
    label: "Requisition Date",
    width: 18,
    get: (r) => formatDate(r.requisitionDate),
  },
  {
    id: "departmentName",
    label: "Department",
    width: 22,
    get: (r) => r.departmentName || "-",
  },
  {
    id: "purpose",
    label: "Purpose",
    width: 28,
    get: (r) => r.purpose || "-",
  },
  {
    id: "deliveryWithinDays",
    label: "Delivery (Days)",
    width: 16,
    get: (r) => r.deliveryWithinDays ?? 0,
  },
  {
    id: "itemsCount",
    label: "Items",
    width: 10,
    get: (r) => r.itemsCount ?? 0,
  },
  {
    id: "itemSummary",
    label: "Items Summary",
    width: 36,
    get: (r) => r.itemSummary || "-",
  },
  {
    id: "remarks",
    label: "Remarks",
    width: 28,
    get: (r) => r.remarks || "-",
  },
  {
    id: "approvalStatus",
    label: "Approval Status",
    width: 18,
    get: (r) => r.approvalStatus || "PENDING",
  },
  {
    id: "createdByName",
    label: "Created By",
    width: 20,
    get: (r) => r.createdByName || "-",
  },
  {
    id: "createdAt",
    label: "Created Date",
    width: 18,
    get: (r) => formatDate(r.createdAt),
  },
  {
    id: "updatedByName",
    label: "Updated By",
    width: 20,
    get: (r) => r.updatedByName || "-",
  },
  {
    id: "updatedAt",
    label: "Updated Date",
    width: 18,
    get: (r) => formatDate(r.updatedAt),
  },
];

// ======================================================
// COMPONENT 
// ======================================================

export default function RequisitionSlipList() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const userPermissions = session?.user?.permissions || [];

  const canView = can("request_slip.view", userPermissions);
  const canManage = can("request_slip.manage", userPermissions);
  const canEdit = can("request_slip.edit", userPermissions);
  const canDelete = can("request_slip.delete", userPermissions);

  // Table state
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([{ id: "requisitionDate", desc: true }]);
  const [rowSelection, setRowSelection] = useState({});
  const [columnVisibility, setColumnVisibility] = useState({
    requisitionNumber: true,
    requisitionDate: true,
    departmentName: true,
    purpose: true,
    deliveryWithinDays: true,
    itemsCount: true,
    itemSummary: true,
    remarks: true,
    approvalStatus: true,
    status: true,
    createdByName: true,
    createdAt: true,
    updatedByName: true,
    updatedAt: true,
  });

  const visibleColumnIdsRef = useRef([]);
  const columnLabelsRef = useRef({});

  // Search & filter state
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [approvalFilter, setApprovalFilter] = useState([]);
  const [departmentFilter, setDepartmentFilter] = useState([]);
  const [groupFilter, setGroupFilter] = useState([]);
  const [itemFilter, setItemFilter] = useState([]);
  const [createdBy, setCreatedBy] = useState([]);
  const [updatedBy, setUpdatedBy] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [addedFrom, setAddedFrom] = useState("");
  const [addedTo, setAddedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");

  // Dialog state
  const [addOpen, setAddOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);
  const [viewRecord, setViewRecord] = useState(null);
  const [deleteRecord, setDeleteRecord] = useState(null);
  const [bulkDeleteRecords, setBulkDeleteRecords] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  // Right-click row context menu
  const [contextMenu, setContextMenu] = useState(null); // { x, y, item }
  // Email dialog state
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
  const [recipientSearch, setRecipientSearch] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [attachExcel, setAttachExcel] = useState(true);
  const [emailSending, setEmailSending] = useState(false);

  // DB status indicator
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [dbStatus, setDbStatus] = useState({
    env: "local",
    online: false,
    loading: true,
  });
  const [checkingDb, setCheckingDb] = useState(false);

  const checkDbStatus = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
      return;
    }
    try {
      setCheckingDb(true);
      const res = await fetch("/api/settings/toggle", { cache: "no-store" });
      if (!res.ok) throw new Error("DB check failed");
      const json = await res.json();
      setDbStatus({
        env: json?.activeEnv || "local",
        online: true,
        loading: false,
      });
    } catch {
      setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
    } finally {
      setCheckingDb(false);
    }
  }, []);

  useEffect(() => {
    checkDbStatus();
    const interval = setInterval(checkDbStatus, 30000);
    const onOnline = () => {
      setIsOnline(true);
      checkDbStatus();
    };
    const onOffline = () => {
      setIsOnline(false);
      setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [checkDbStatus]);

  // Load lookup options (departments, groups, items, units, brands, users)
  const { data: lookupData = {}, isLoading: optionsLoading } = useQuery({
    queryKey: ["requisition-slip-lookups"],
    queryFn: async () => {
      const safeLoad = async (url) => {
        try {
          const res = await apiFetch(url);
          const json = await res.json();
          if (!res.ok || json?.success === false) return [];
          return getRows(json);
        } catch {
          return [];
        }
      };

      const [departments, groups, items, units, brands, users, masterStatuses] =
        await Promise.all([
          safeLoad("/api/hr/departments?limit=10000&status=active"),
          safeLoad(
            "/api/inventory/item-groups?limit=10000&sort=groupName&dir=asc"
          ),
          safeLoad(
            "/api/inventory/item-master?page=1&limit=10000&status=active&sort=ItemName&dir=asc"
          ),
          safeLoad("/api/inventory/unit?limit=10000&status=all"),
          safeLoad("/api/inventory/brand_manufacturer?limit=10000&status=active"),
          safeLoad("/api/inventory/filter-users"),
          safeLoad(
            "/api/hr/EmployeeCandidate?module=requisition_slip&status=Active&limit=1000&sort=StatusName&dir=asc"
          ),
        ]);

      return {
        departments,
        groups,
        items,
        units,
        brands,
        users,
        masterStatuses,
      };
    },
    staleTime: 5 * 60 * 1000,
  });

  const departments = lookupData.departments || [];
  const groups = lookupData.groups || [];
  const items = lookupData.items || [];
  const units = lookupData.units || [];
  const brands = lookupData.brands || [];
  const users = lookupData.users || [];
  const masterStatuses = lookupData.masterStatuses || [];

  const statusOptions = useMemo(() => {
    if (Array.isArray(masterStatuses) && masterStatuses.length > 0) {
      return masterStatuses
        .filter((s) => s?.StatusName)
        .map((s) => ({
          value: String(s.StatusName).trim(),
          label: String(s.StatusName).trim(),
          isDefault: Boolean(s.isDefault),
        }));
    }

    return [
      { value: "PENDING", label: "Pending", isDefault: true },
      { value: "APPROVED", label: "Approved", isDefault: false },
      { value: "REJECTED", label: "Rejected", isDefault: false },
      { value: "CLOSED", label: "Closed", isDefault: false },
    ];
  }, [masterStatuses]);

  const defaultApprovalStatus = useMemo(() => {
    const def = statusOptions.find((s) => s.isDefault);
    return def?.value || statusOptions[0]?.value || "PENDING";
  }, [statusOptions]);

  const buildListParams = useCallback(
    ({ page, limit }) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sort: sorting?.[0]?.id || "createdAt",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
      });

      if (searchQuery) params.set("query", searchQuery);
      if (statusFilter && statusFilter !== "all") {
        params.set("status", statusFilter);
      }
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (addedFrom) params.set("addedFrom", addedFrom);
      if (addedTo) params.set("addedTo", addedTo);
      if (updatedFrom) params.set("updatedFrom", updatedFrom);
      if (updatedTo) params.set("updatedTo", updatedTo);

      approvalFilter.forEach((v) => params.append("approvalStatus", v));
      departmentFilter.forEach((v) => params.append("departmentId", v));
      groupFilter.forEach((v) => params.append("groupId", v));
      itemFilter.forEach((v) => params.append("itemId", v));
      createdBy.forEach((v) => params.append("createdBy", v));
      updatedBy.forEach((v) => params.append("updatedBy", v));

      return params;
    },
    [
      sorting,
      searchQuery,
      statusFilter,
      dateFrom,
      dateTo,
      addedFrom,
      addedTo,
      updatedFrom,
      updatedTo,
      approvalFilter,
      departmentFilter,
      groupFilter,
      itemFilter,
      createdBy,
      updatedBy,
    ]
  );

  // Main query
  const { data, isLoading, refetch } = useQuery({
    queryKey: [
      "requisition-slips",
      pagination,
      sorting,
      searchQuery,
      statusFilter,
      approvalFilter,
      departmentFilter,
      groupFilter,
      itemFilter,
      createdBy,
      updatedBy,
      dateFrom,
      dateTo,
      addedFrom,
      addedTo,
      updatedFrom,
      updatedTo,
    ],
    queryFn: async () => {
      const params = buildListParams({
        page: pagination.pageIndex + 1,
        limit: pagination.pageSize,
      });
      const res = await apiFetch(`${API_URL}?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || json?.success === false) {
        throw new Error(json?.message || "Failed to load requisition slips.");
      }
      return json;
    },
    placeholderData: keepPreviousData,
    staleTime: 0,
  });

  const rows = useMemo(() => data?.data || [], [data]);
  const totalRecords = Number(data?.pagination?.total || 0);
  const totalPages = Number(data?.pagination?.totalPages || 0);

  const refreshList = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["requisition-slips"] });
  }, [queryClient]);

  // Quick status / approval status update
  const updateStatus = useCallback(
    async (ids, nextStatus) => {
      try {
        setBulkLoading(true);
        const res = await apiFetch(API_URL, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "status",
            ids,
            status: nextStatus,
          }),
        });
        const json = await res.json();
        if (!res.ok || json?.success === false) {
          throw new Error(json?.message || "Failed to update status.");
        }
        showSuccessToast(json?.message || "Status updated.");
        setRowSelection({});
        await refreshList();
      } catch (err) {
        showErrorToast(err?.message || "Failed to update status.");
      } finally {
        setBulkLoading(false);
      }
    },
    [refreshList]
  );

  const updateApprovalStatus = useCallback(
    async (ids, nextApproval) => {
      try {
        setBulkLoading(true);
        const res = await apiFetch(API_URL, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "approvalStatus",
            ids,
            approvalStatus: nextApproval,
          }),
        });
        const json = await res.json();
        if (!res.ok || json?.success === false) {
          throw new Error(json?.message || "Failed to update approval status.");
        }
        showSuccessToast(json?.message || "Approval status updated.");
        setRowSelection({});
        await refreshList();
      } catch (err) {
        showErrorToast(err?.message || "Failed to update approval status.");
      } finally {
        setBulkLoading(false);
      }
    },
    [refreshList]
  );

  const handleSearch = useCallback(
    (event) => {
      event?.preventDefault?.();
      setSearchQuery(searchInput.trim());
      setPagination((prev) => ({ ...prev, pageIndex: 0 }));
      setRowSelection({});
    },
    [searchInput]
  );

  const handleClearAllFilters = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("all");
    setApprovalFilter([]);
    setDepartmentFilter([]);
    setGroupFilter([]);
    setItemFilter([]);
    setCreatedBy([]);
    setUpdatedBy([]);
    setDateFrom("");
    setDateTo("");
    setAddedFrom("");
    setAddedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    setRowSelection({});
  }, []);
  // Shared menu items: used by both the "..." button menu and the right-click menu
  const renderRowActionItems = useCallback(
    (item) => {
      if (!item) return null;
      return (
        <>
          <DropdownMenuItem onClick={() => setViewRecord(item)}>
            <Eye className="mr-2 size-4" />
            View
          </DropdownMenuItem>
          {(canEdit || canManage) && (
            <DropdownMenuItem onClick={() => setEditRecord(item)}>
              <Pencil className="mr-2 size-4" />
              Edit
            </DropdownMenuItem>
          )}
          {(canDelete || canManage) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => setDeleteRecord(item)}
              >
                <Trash2 className="mr-2 size-4" />
                Delete
              </DropdownMenuItem>
            </>
          )}
        </>
      );
    },
    [canEdit, canManage, canDelete, updateStatus],
  );
  // Columns
  const columns = useMemo(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <Checkbox
            checked={
              table.getIsAllPageRowsSelected()
                ? true
                : table.getIsSomePageRowsSelected()
                  ? "indeterminate"
                  : false
            }
            onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
            aria-label="Select all"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(v) => row.toggleSelected(!!v)}
            aria-label="Select row"
          />
        ),
        enableSorting: false,
        enableHiding: false,
        size: 40,
      },
      {
        accessorKey: "requisitionNumber",
        id: "requisitionNumber",
        header: ({ column }) => (
          <DataGridColumnHeader title="Requisition No." column={column} />
        ),
        cell: ({ row }) => (
          <button
            type="button"
            className="font-medium text-primary hover:underline hover:cursor-pointer"
            onClick={() => setViewRecord(row.original)}
          >
            {row.original.requisitionNumber}
          </button>
        ),
        enableSorting: true,
        size: 170,
      },
      {
        accessorKey: "requisitionDate",
        id: "requisitionDate",
        header: ({ column }) => (
          <DataGridColumnHeader title="Requisition Date" column={column} />
        ),
        cell: ({ row }) => (
          <span>{formatDate(row.original.requisitionDate)}</span>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 150,
      },
      {
        accessorKey: "departmentName",
        id: "departmentName",
        header: () => <span>Department</span>,
        cell: ({ row }) => <span>{row.original.departmentName || "-"}</span>,
        enableSorting: true,
        enableHiding: true,
        size: 165,
      },
      {
        accessorKey: "purpose",
        id: "purpose",
        header: () => <span>Purpose</span>,
        cell: ({ row }) => (
          <span className="block max-w-[220px] truncate" title={row.original.purpose}>
            {row.original.purpose || "-"}
          </span>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 200,
      },
      {
        accessorKey: "deliveryWithinDays",
        id: "deliveryWithinDays",
        header: ({ column }) => (
          <DataGridColumnHeader title="Delivery (Days)" column={column} />
        ),
        cell: ({ row }) => (
          <span>{row.original.deliveryWithinDays ?? 0} day(s)</span>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 135,
      },
      {
        accessorKey: "itemsCount",
        id: "itemsCount",
        header: () => <span>Items</span>,
        cell: ({ row }) => (
          <Badge variant="outline" size="sm">
            {row.original.itemsCount ?? 0} item(s)
          </Badge>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 105,
      },
      {
        accessorKey: "itemSummary",
        id: "itemSummary",
        header: () => <span>Items Summary</span>,
        cell: ({ row }) => (
          <span
            className="block max-w-[280px] truncate text-xs text-muted-foreground"
            title={row.original.itemSummary}
          >
            {row.original.itemSummary || "-"}
          </span>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 250,
      },
      {
        accessorKey: "remarks",
        id: "remarks",
        header: () => <span>Remarks</span>,
        cell: ({ row }) => (
          <span
            className="block max-w-[220px] truncate"
            title={row.original.remarks}
          >
            {row.original.remarks || "-"}
          </span>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 200,
      },
      {
        accessorKey: "approvalStatus",
        id: "approvalStatus",
        header: ({ column }) => (
          <DataGridColumnHeader title="Approval Status" column={column} />
        ),
        cell: ({ row }) => {
          const current = row.original.approvalStatus || "PENDING";
          if (!canEdit && !canManage) {
            return (
              <Badge variant={getApprovalBadgeVariant(current)} size="sm">
                {current}
              </Badge>
            );
          }
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="cursor-pointer">
                  <Badge variant={getApprovalBadgeVariant(current)} size="sm">
                    {current}
                  </Badge>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {statusOptions.map((opt) => (
                  <DropdownMenuItem
                    key={opt.value}
                    disabled={
                      opt.value.toLowerCase() === current.toLowerCase() ||
                      bulkLoading
                    }
                    onClick={() =>
                      updateApprovalStatus([row.original.id], opt.value)
                    }
                  >
                    {opt.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
        enableSorting: true,
        enableHiding: true,
        size: 145,
      },
      {
        accessorKey: "createdAt",
        id: "createdAt",
        header: ({ column }) => (
          <DataGridColumnHeader title="Created Date" column={column} />
        ),
        cell: ({ row }) => <span>{formatDate(row.original.createdAt)}</span>,
        meta: {
          headerTitle: "Created Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
        enableSorting: true,
        enableHiding: true,
        size: 140,
      },
      {
        accessorKey: "createdByName",
        id: "createdByName",
        header: ({ column }) => (
          <DataGridColumnHeader title="Created By" column={column} visibility />
        ),
        cell: ({ row }) => <span>{row.original.createdByName || "-"}</span>,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Created By",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
        size: 150,
      },
      {
        accessorKey: "updatedAt",
        id: "updatedAt",
        header: ({ column }) => (
          <DataGridColumnHeader title="Updated Date" column={column} />
        ),
        cell: ({ row }) => <span>{formatDate(row.original.updatedAt)}</span>,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Updated Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
        size: 140,
      },
      {
        accessorKey: "updatedByName",
        id: "updatedByName",
        header: () => <span>Updated By</span>,
        cell: ({ row }) => <span>{row.original.updatedByName || "-"}</span>,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: "Updated By",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
        size: 150,
      },
      {
        id: "actions",
        header: () => <span>Actions</span>,
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" mode="icon" size="sm">
                <Ellipsis className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {renderRowActionItems(row.original)}
            </DropdownMenuContent>
          </DropdownMenu>
        ),
        enableSorting: false,
        enableHiding: false,
        size: 80,
      },
    ],
    [bulkLoading, updateApprovalStatus, updateStatus, renderRowActionItems,]
  );

  const table = useReactTable({
    data: rows,
    columns,
    pageCount: totalPages,
    getRowId: (row) => String(row.id),
    state: { pagination, sorting, rowSelection, columnVisibility },
    onPaginationChange: setPagination,
    onSortingChange: (updater) => {
      setSorting(updater);
      setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    },
    onRowSelectionChange: setRowSelection,
    onColumnVisibilityChange: setColumnVisibility,
    enableRowSelection: true,
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    getCoreRowModel: getCoreRowModel(),
  });

  // Keep refs synced for global Print / Export / Email listeners
  useEffect(() => {
    const visibleIds = REPORT_COLUMNS.map((c) => c.id).filter(
      (id) => columnVisibility[id] !== false
    );
    visibleColumnIdsRef.current = visibleIds;
    columnLabelsRef.current = Object.fromEntries(
      REPORT_COLUMNS.map((c) => [c.id, c.label])
    );
  }, [columnVisibility]);

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const selectedIds = selectedRows.map((r) => String(r.id));

  // Fetch all filtered rows for print / export
  const getReportRows = useCallback(async () => {
    if (selectedRows.length > 0) return selectedRows;
    const params = buildListParams({ page: 1, limit: 10000 });
    const res = await apiFetch(`${API_URL}?${params.toString()}`);
    const json = await res.json();
    if (!res.ok || json?.success === false) {
      throw new Error(json?.message || "Failed to load report records.");
    }
    return json?.data || [];
  }, [selectedRows, buildListParams]);

  const getVisibleReportColumns = () => {
    const visibleSet = new Set(
      visibleColumnIdsRef.current.length
        ? visibleColumnIdsRef.current
        : REPORT_COLUMNS.map((c) => c.id)
    );
    return REPORT_COLUMNS.filter((c) => visibleSet.has(c.id));
  };

  const handlePrint = useCallback(async () => {
    try {
      const itemsToPrint = await getReportRows();
      if (!itemsToPrint.length) {
        showErrorToast("No requisition slips to print.");
        return;
      }
      const cols = getVisibleReportColumns();
      const printWin = window.open("", "_blank", "width=1200,height=800");
      if (!printWin) {
        showErrorToast("Pop-up blocked. Please allow pop-ups to print.");
        return;
      }

      const html = `
        <!doctype html>
        <html>
          <head>
            <title>Requisition Slip Report</title>
            <style>
              body { font-family: Arial, sans-serif; padding: 20px; color: #111827; }
              h2 { margin: 0 0 8px; }
              p { margin: 0 0 14px; color: #4b5563; font-size: 12px; }
              table { width: 100%; border-collapse: collapse; font-size: 11px; }
              th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
              th { background: #f3f4f6; font-weight: 600; }
            </style>
          </head>
          <body>
            <h2>Requisition Slip Report</h2>
            <p>Generated: ${escapeHtml(new Date().toLocaleString())} | Records: ${itemsToPrint.length}</p>
            <table>
              <thead>
                <tr>${cols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("")}</tr>
              </thead>
              <tbody>
                ${itemsToPrint
          .map(
            (row) =>
              `<tr>${cols
                .map((c) => `<td>${escapeHtml(c.get(row))}</td>`)
                .join("")}</tr>`
          )
          .join("")}
              </tbody>
            </table>
          </body>
        </html>
      `;
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      printWin.focus();
      setTimeout(() => printWin.print(), 250);
    } catch (err) {
      showErrorToast(err?.message || "Failed to print report.");
    }
  }, [getReportRows]);

  const handleExport = useCallback(
    async (format = "xlsx") => {
      try {
        const exportRows = await getReportRows();
        if (!exportRows.length) {
          showErrorToast("No requisition slips to export.");
          return;
        }
        const cols = getVisibleReportColumns();
        const normalizedFormat = String(format || "xlsx").toLowerCase();

        if (normalizedFormat === "pdf") {
          const printWin = window.open("", "_blank", "width=1200,height=800");
          if (!printWin) {
            showErrorToast("Pop-up blocked. Please allow pop-ups to export PDF.");
            return;
          }
          const html = `
            <!doctype html>
            <html>
              <head>
                <title>Requisition Slips PDF</title>
                <style>
                  body { font-family: Arial, sans-serif; padding: 18px; }
                  table { width: 100%; border-collapse: collapse; font-size: 11px; }
                  th, td { border: 1px solid #d1d5db; padding: 6px; text-align: left; }
                  th { background: #f3f4f6; }
                </style>
              </head>
              <body>
                <h2>Requisition Slip Report</h2>
                <table>
                  <thead><tr>${cols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("")}</tr></thead>
                  <tbody>${exportRows
              .map(
                (r) =>
                  `<tr>${cols
                    .map((c) => `<td>${escapeHtml(c.get(r))}</td>`)
                    .join("")}</tr>`
              )
              .join("")}</tbody>
                </table>
              </body>
            </html>
          `;
          printWin.document.open();
          printWin.document.write(html);
          printWin.document.close();
          printWin.focus();
          setTimeout(() => printWin.print(), 250);
          return;
        }

        const sheetData = exportRows.map((row) =>
          Object.fromEntries(cols.map((c) => [c.label, c.get(row) ?? ""]))
        );
        const ws = XLSX.utils.json_to_sheet(sheetData);
        ws["!cols"] = cols.map((c) => ({ wch: c.width || 18 }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Requisition Slips");

        const bookType =
          normalizedFormat === "csv"
            ? "csv"
            : normalizedFormat === "xls"
              ? "biff8"
              : "xlsx";
        const ext =
          normalizedFormat === "csv"
            ? "csv"
            : normalizedFormat === "xls"
              ? "xls"
              : "xlsx";

        XLSX.writeFile(wb, `requisition-slips.${ext}`, { bookType });
        showSuccessToast(
          `${exportRows.length} requisition slip(s) exported as ${ext.toUpperCase()}.`
        );
      } catch (err) {
        showErrorToast(err?.message || "Export failed.");
      }
    },
    [getReportRows]
  );

  // Email dialog staff query
  const { data: staffList = [], isLoading: staffLoading } = useQuery({
    queryKey: ["requisition-slip-email-staff"],
    queryFn: async () => {
      const res = await apiFetch(STAFF_API);
      const json = await res.json();
      if (!res.ok || json?.success === false) return [];
      return getRows(json)
        .map((p) => ({
          id: p.id,
          name:
            p.name ||
            p.fullName ||
            [p.firstName, p.lastName].filter(Boolean).join(" ") ||
            p.email ||
            "Staff",
          email: p.email || p.workEmail || "",
        }))
        .filter((p) => p.email);
    },
    enabled: emailDialogOpen,
    staleTime: 5 * 60 * 1000,
  });

  const handleOpenEmailDialog = useCallback(() => {
    setSelectedRecipientEmails([]);
    setRecipientSearch("");
    setAttachExcel(true);
    setEmailSubject("Requisition Slip Report");
    setEmailMessage(
      "Dear Team,\n\nPlease find the Purchase Requisition Slip report for your review.\n"
    );
    setEmailDialogOpen(true);
  }, []);

  // Global Print / Export / Email triggers from layout toolbar
  useEffect(() => {
    const onGlobalExport = (event) => {
      const fmt = event?.detail?.format || event?.detail || "xlsx";
      void handleExport(fmt);
    };
    const onDocClick = (event) => {
      if (!(event.target instanceof Element)) return;
      const btn = event.target.closest(
        "#Print, #Export, #ExportExcel, #ExportCSV, #ExportXLS, #ExportPDF, #Email"
      );
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      if (btn.id === "Print") void handlePrint();
      if (btn.id === "Export" || btn.id === "ExportExcel") void handleExport("xlsx");
      if (btn.id === "ExportCSV") void handleExport("csv");
      if (btn.id === "ExportXLS") void handleExport("xls");
      if (btn.id === "ExportPDF") void handleExport("pdf");
      if (btn.id === "Email") handleOpenEmailDialog();
    };
    window.addEventListener("export", onGlobalExport);
    document.addEventListener("click", onDocClick);
    return () => {
      window.removeEventListener("export", onGlobalExport);
      document.removeEventListener("click", onDocClick);
    };
  }, [handlePrint, handleExport, handleOpenEmailDialog]);

  const handleSendEmail = async (event) => {
    event.preventDefault();
    if (selectedRecipientEmails.length === 0) {
      showErrorToast("Please select at least one recipient.");
      return;
    }
    try {
      setEmailSending(true);
      const res = await apiFetch(EMAIL_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
            approvalStatus: approvalFilter,
            departmentId: departmentFilter,
            groupId: groupFilter,
            itemId: itemFilter,
            createdBy,
            updatedBy,
            dateFrom,
            dateTo,
            addedFrom,
            addedTo,
            updatedFrom,
            updatedTo,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        throw new Error(json?.message || "Failed to send email.");
      }
      showSuccessToast(json?.message || "Email sent successfully.");
      setEmailDialogOpen(false);
    } catch (err) {
      showErrorToast(err?.message || "Failed to send email.");
    } finally {
      setEmailSending(false);
    }
  };

  // Active filter badges
  const activeFilterBadges = useMemo(() => {
    const badges = [];
    const lookupNames = (ids, list, labelFn) =>
      ids
        .map((id) => {
          const found = list.find((item) => String(item.id) === String(id));
          return found ? labelFn(found) : String(id);
        })
        .join(", ");

    if (searchQuery) {
      badges.push({ key: "search", label: `Search: ${searchQuery}` });
    }
    if (statusFilter !== "all") {
      badges.push({
        key: "status",
        label: `Status: ${statusFilter === "active" ? "Active" : "Inactive"}`,
      });
    }
    if (approvalFilter.length > 0) {
      badges.push({
        key: "approval",
        label: `Approval: ${approvalFilter.join(", ")}`,
      });
    }
    if (departmentFilter.length > 0) {
      badges.push({
        key: "department",
        label: `Department: ${lookupNames(
          departmentFilter,
          departments,
          (d) => d.name || d.id
        )}`,
      });
    }
    if (groupFilter.length > 0) {
      badges.push({
        key: "group",
        label: `Item Group: ${lookupNames(
          groupFilter,
          groups,
          (g) => g.groupName || g.name || g.id
        )}`,
      });
    }
    if (itemFilter.length > 0) {
      badges.push({
        key: "item",
        label: `Item: ${lookupNames(
          itemFilter,
          items,
          (i) => i.ItemName || i.name || i.id
        )}`,
      });
    }
    if (dateFrom || dateTo) {
      badges.push({
        key: "reqDate",
        label: `Req Date: ${dateFrom || "..."} to ${dateTo || "..."}`,
      });
    }
    if (createdBy.length > 0) {
      badges.push({
        key: "createdBy",
        label: `Created By: ${lookupNames(
          createdBy,
          users,
          (u) => u.name || u.email || u.id
        )}`,
      });
    }
    if (addedFrom || addedTo) {
      badges.push({
        key: "addedDate",
        label: `Created Date: ${addedFrom || "..."} to ${addedTo || "..."}`,
      });
    }
    if (updatedBy.length > 0) {
      badges.push({
        key: "updatedBy",
        label: `Updated By: ${lookupNames(
          updatedBy,
          users,
          (u) => u.name || u.email || u.id
        )}`,
      });
    }
    if (updatedFrom || updatedTo) {
      badges.push({
        key: "updatedDate",
        label: `Updated Date: ${updatedFrom || "..."} to ${updatedTo || "..."}`,
      });
    }
    return badges;
  }, [
    searchQuery,
    statusFilter,
    approvalFilter,
    departmentFilter,
    groupFilter,
    itemFilter,
    dateFrom,
    dateTo,
    createdBy,
    addedFrom,
    addedTo,
    updatedBy,
    updatedFrom,
    updatedTo,
    departments,
    groups,
    items,
    users,
  ]);

  const removeSingleFilter = (key) => {
    switch (key) {
      case "search":
        setSearchInput("");
        setSearchQuery("");
        break;
      case "status":
        setStatusFilter("all");
        break;
      case "approval":
        setApprovalFilter([]);
        break;
      case "department":
        setDepartmentFilter([]);
        break;
      case "group":
        setGroupFilter([]);
        break;
      case "item":
        setItemFilter([]);
        break;
      case "reqDate":
        setDateFrom("");
        setDateTo("");
        break;
      case "createdBy":
        setCreatedBy([]);
        break;
      case "addedDate":
        setAddedFrom("");
        setAddedTo("");
        break;
      case "updatedBy":
        setUpdatedBy([]);
        break;
      case "updatedDate":
        setUpdatedFrom("");
        setUpdatedTo("");
        break;
      default:
        break;
    }
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    setRowSelection({});
  };

  const filteredStaff = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
    );
  }, [staffList, recipientSearch]);
  // Right-click on a body row -> open the same actions menu at the cursor
  const hasRowActions = canView || canEdit || canManage || canDelete;

  const handleRowContextMenu = useCallback(
    (event) => {
      if (!hasRowActions) return;

      // Only react to body rows. Header right-click keeps the browser default.
      const tr = event.target.closest("tbody tr");
      if (!tr) return;

      const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
      const item = rows[rowIndex];
      if (!item) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, item });
    },
    [hasRowActions, rows],
  );
  const renderToolbar = () => (
    <CardHeader className="flex flex-col items-stretch gap-3 py-4 sm:py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search requisition slips"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearch(e);
              }}
              className="w-full pl-9 pr-9"
              autoComplete="off"
            />
            {searchInput.length > 0 && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput("");
                  setSearchQuery("");
                  setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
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
              <p>Search by requisition number, department, purpose, item name, or remarks.</p>
            </TooltipContent>
          </Tooltip>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* DB status */}
          <div className="flex h-9 items-center gap-2 rounded-md border bg-background px-3">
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
                    .replace(/\b\w/g, (c) => c.toUpperCase())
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
            >
              <RefreshCw
                className={`size-4 ${checkingDb ? "animate-spin" : ""}`}
              />
            </Button>
          </div>

          {canManage && (
            <Button type="button" onClick={() => setAddOpen(true)}>
              <Plus className="mr-2 size-4" />
              Add Requisition Slip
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

          <RequisitionSlipFiltersSheet
            trigger={
              <Button type="button" variant="outline">
                <Funnel className="mr-2 size-4" />
                Filter
              </Button>
            }
            setPagination={setPagination}
            searchInput={searchInput}
            setSearchInput={setSearchInput}
            handleSearch={handleSearch}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            approvalFilter={approvalFilter}
            setApprovalFilter={setApprovalFilter}
            departmentFilter={departmentFilter}
            setDepartmentFilter={setDepartmentFilter}
            groupFilter={groupFilter}
            setGroupFilter={setGroupFilter}
            itemFilter={itemFilter}
            setItemFilter={setItemFilter}
            createdBy={createdBy}
            setCreatedBy={setCreatedBy}
            updatedBy={updatedBy}
            setUpdatedBy={setUpdatedBy}
            dateFrom={dateFrom}
            setDateFrom={setDateFrom}
            dateTo={dateTo}
            setDateTo={setDateTo}
            addedFrom={addedFrom}
            setAddedFrom={setAddedFrom}
            addedTo={addedTo}
            setAddedTo={setAddedTo}
            updatedFrom={updatedFrom}
            setUpdatedFrom={setUpdatedFrom}
            updatedTo={updatedTo}
            setUpdatedTo={setUpdatedTo}
            departments={departments}
            groups={groups}
            items={items}
            users={users}
            statusOptions={statusOptions}
            optionsLoading={optionsLoading}
          />
        </div>
      </div>

      {/* ACTIVE FILTERS */}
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
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive"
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
                  onClick={() => removeSingleFilter(key)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* BULK ACTIONS */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {(canEdit || canManage) && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bulkLoading}
                onClick={() => updateApprovalStatus(selectedIds, "APPROVED")}
              >
                Approve ({selectedIds.length})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bulkLoading}
                onClick={() => updateApprovalStatus(selectedIds, "REJECTED")}
              >
                Reject ({selectedIds.length})
              </Button>
            </>
          )}
          {(canDelete || canManage) && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={bulkLoading}
              onClick={() => setBulkDeleteRecords(selectedRows)}
            >
              <Trash2 className="mr-1.5 size-4" />
              Delete Selected ({selectedIds.length})
            </Button>
          )}
        </div>
      )}
    </CardHeader>
  );

  if (!canView && !canManage) {
    return (
      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold">Access Denied</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            You do not have permission to view Requisition Slips.
          </p>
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
        tableClassNames={{ edgeCell: "px-5" }}
      >
        <Card>
          {renderToolbar()}

          <CardTable>
            <ScrollArea
              className="w-full whitespace-nowrap rounded-md"
              onContextMenu={handleRowContextMenu}
            >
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

          <CardFooter className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-muted-foreground">
              Total Records: {totalRecords}
              {selectedIds.length > 0 && (
                <span className="ml-2">| Selected: {selectedIds.length}</span>
              )}
            </div>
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
      <RequisitionSlipAddDialog
        open={addOpen}
        closeDialog={() => setAddOpen(false)}
        onSuccess={refreshList}
        departments={departments}
        groups={groups}
        items={items}
        units={units}
        brands={brands}
        statusOptions={statusOptions}
        defaultApprovalStatus={defaultApprovalStatus}
        loadingOptions={optionsLoading}
      />

      <RequisitionSlipEditDialog
        open={Boolean(editRecord)}
        closeDialog={() => setEditRecord(null)}
        record={editRecord}
        onSuccess={refreshList}
        departments={departments}
        groups={groups}
        items={items}
        units={units}
        brands={brands}
        statusOptions={statusOptions}
        loadingOptions={optionsLoading}
      />

      <RequisitionSlipViewDialog
        open={Boolean(viewRecord)}
        closeDialog={() => setViewRecord(null)}
        record={viewRecord}
      />

      <RequisitionSlipDeleteDialog
        open={Boolean(deleteRecord)}
        closeDialog={() => setDeleteRecord(null)}
        record={deleteRecord}
        onSuccess={refreshList}
      />

      <RequisitionSlipDeleteDialog
        open={bulkDeleteRecords.length > 0}
        closeDialog={() => setBulkDeleteRecords([])}
        records={bulkDeleteRecords}
        onSuccess={async () => {
          setRowSelection({});
          await refreshList();
        }}
      />

      {/* EMAIL REPORT DIALOG */}
      <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
        <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col gap-0 overflow-hidden sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px] p-0">
          <form
            onSubmit={handleSendEmail}
            className="flex flex-col h-full max-h-[90vh] overflow-hidden"
          >
            <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
              <DialogTitle>Email Requisition Slip Report</DialogTitle>
              <DialogDescription>
                Select recipients to send the Requisition Slip report respecting
                your visible columns and filters.
              </DialogDescription>
            </DialogHeader>

            <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
              <DialogBody className="space-y-6 px-6 min-h-0">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium">Recipients</label>
                    <span className="text-xs text-muted-foreground">
                      {selectedRecipientEmails.length} selected
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-lg border">
                    <div className="border-b p-2">
                      <Input
                        placeholder="Search staff or email..."
                        value={recipientSearch}
                        onChange={(e) => setRecipientSearch(e.target.value)}
                      />
                    </div>
                    <ScrollArea className="grow max-h-50 flex flex-col h-full overflow-hidden">
                      <div className="p-2">
                        {staffLoading ? (
                          <p className="p-2 text-sm text-muted-foreground">
                            Loading staff...
                          </p>
                        ) : filteredStaff.length === 0 ? (
                          <p className="p-2 text-sm text-muted-foreground">
                            No staff emails found.
                          </p>
                        ) : (
                          filteredStaff.map((person) => {
                            const checked = selectedRecipientEmails.includes(
                              person.email
                            );
                            return (
                              <label
                                key={`${person.id}-${person.email}`}
                                className="flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-muted/60"
                              >
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(c) =>
                                    setSelectedRecipientEmails((prev) =>
                                      c === true
                                        ? [...new Set([...prev, person.email])]
                                        : prev.filter((e) => e !== person.email)
                                    )
                                  }
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-sm font-medium">
                                    {person.name}
                                  </div>
                                  <div className="truncate text-xs text-muted-foreground">
                                    {person.email}
                                  </div>
                                </div>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </ScrollArea>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Subject</label>
                  <Input
                    required
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                  />
                </div>

                <div className="rounded-lg border p-3">
                  <label className="flex cursor-pointer items-center gap-3">
                    <Checkbox
                      checked={attachExcel}
                      onCheckedChange={(c) => setAttachExcel(c === true)}
                    />
                    <div className="flex-1">
                      <div className="text-sm font-medium">
                        Attach Excel (.xlsx)
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Includes summary sheet (visible columns) and Line Items sheet.
                      </div>
                    </div>
                    <FileSpreadsheet className="size-5 text-muted-foreground" />
                  </label>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Message</label>
                  <Textarea
                    required
                    rows={4}
                    value={emailMessage}
                    onChange={(e) => setEmailMessage(e.target.value)}
                  />
                </div>
              </DialogBody>
            </ScrollArea>

            <DialogFooter className="shrink-0 gap-2 border-t px-6 py-4">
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
                disabled={emailSending || selectedRecipientEmails.length === 0}
              >
                <Mail className="mr-2 size-4" />
                {emailSending ? "Sending..." : "Send Email"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
