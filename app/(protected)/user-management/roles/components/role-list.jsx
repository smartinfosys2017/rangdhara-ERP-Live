'use client';

import { useCallback, useMemo, useState, useRef, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {

  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,


  useReactTable
} from
  '@tanstack/react-table';
import {
  Ellipsis,
  Plus,
  Funnel,
  CheckCircle,
  Search,
  ShieldAlert,
  UserRound,
  Info,
  RefreshCw,
  Settings2,
  Printer,
  FileSpreadsheet,
  Mail,
  X
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardFooter, CardHeader, CardTable } from '@/components/ui/card';
import {
  DataGrid
} from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogBody,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Input } from '@/components/ui/input';
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { DataGridColumnVisibility } from '@/components/ui/data-grid-column-visibility';
import RoleDefaultDialog from './role-default-dialog';
import RoleDeleteDialog from './role-delete-dialog';
import RoleEditDialog from './role-edit-dialog';
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";
import * as XLSX from "xlsx";
const API_URL = "/api/user-management/roles";
const getList = (result, paths = []) => {
  for (const path of paths) {
    const value = path.split('.').reduce(
      (current, key) => current?.[key],
      result
    );

    if (Array.isArray(value)) {
      return value;
    }
  }

  return [];
};
const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleDateString();
};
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
    {
      id,
      position: "top-center",
    },
  );
};

const showErrorToast = (message, id) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="error" close={false}>
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    {
      id,
      position: "top-center",
    },
  );
};
const RoleList = () => {
  const queryClient = useQueryClient();
  // List state management
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10
  });
  const [sorting, setSorting] = useState([
    { id: 'name', asc: true }]
  );

  // Form state management
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [defaultDialogOpen, setDefaultDialogOpen] = useState(false);

  const [editRole, setEditRole] = useState(null);
  const [deleteRole, setDeleteRole] = useState(null);
  const [defaultRole, setDefaultRole] = useState(null);

  // =====================================================
  // NETWORK STATE
  // =====================================================

  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [statusFilter, setStatusFilter] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");

  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");

  const [createdByFilter, setCreatedByFilter] = useState("");
  const [updatedByFilter, setUpdatedByFilter] = useState("");

  const [attachExcel, setAttachExcel] = useState(true);
  const [emailSending, setEmailSending] = useState(false);

  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");

  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);

  const [
    selectedRecipientEmails,
    setSelectedRecipientEmails,
  ] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  // =====================================================
  // DATABASE STATUS
  // =====================================================

  const [dbStatus, setDbStatus] = useState({
    env: "local",
    online: false,
    loading: true,
  });
  // =====================================================
  // SYNC STATE
  // =====================================================

  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  const [checkingDb, setCheckingDb] = useState(false);

  // Role list
  const { data, isLoading } = useQuery({
    queryKey: [
      "user-roles",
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
      fetchRoles({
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
    staleTime: Infinity,
    gcTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });
  // =====================================================
  // DATABASE STATUS CHECK
  // =====================================================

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
        throw new Error("Database status check failed.");
      }

      const result = await response.json();

      setDbStatus({
        env: result?.activeEnv || "local",
        online: true,
        loading: false,
      });
    } catch (error) {
      console.error("[USER DB STATUS ERROR]", error);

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
  // REFRESH USERS
  // =====================================================

  const refreshRoles = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["user-roles"],
    });

    await queryClient.refetchQueries({
      queryKey: ["user-roles"],
      type: "active",
    });
  }, [queryClient]);

  // =====================================================
  // SYNC USERS LOCAL -> LIVE
  // =====================================================

  const syncUsers = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOnline(false);
      toast.error("You are offline. User synchronization cannot start.");
      return null;
    }

    if (syncingRef.current) {
      return null;
    }

    try {
      syncingRef.current = true;
      setSyncing(true);

      toast.loading("Synchronizing users...", {
        id: "user-sync",
      });

      const response = await apiFetch("/api/sync/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result?.success === false) {
        throw new Error(result?.message || "User synchronization failed.");
      }

      console.log("[USER SYNC SUCCESS]", result);

      await refreshRoles();

      await queryClient.invalidateQueries({
        queryKey: ["user-sync"],
      });

      await queryClient.invalidateQueries({
        queryKey: ["sync"],
      });

      await checkDbStatus();

      const stats = result?.stats;

      const statsMessage = stats
        ? ` Created: ${stats.created ?? 0}, updated: ${stats.updated ?? 0
        }, skipped: ${stats.skipped ?? 0}, failed: ${stats.failed ?? 0}.`
        : "";

      if ((stats?.failed ?? 0) > 0) {
        toast.warning(
          `${result?.message || "User sync completed with errors."}${statsMessage}`,
          { id: "user-sync", duration: 6000 },
        );
      } else {
        toast.success(
          `${result?.message || "Users synchronized successfully."}${statsMessage}`,
          { id: "user-sync", duration: 6000 },
        );
      }

      return result;
    } catch (error) {
      console.error("[USER SYNC ERROR]", error);

      toast.error(error?.message || "User synchronization failed.", {
        id: "user-sync",
      });

      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [checkDbStatus, queryClient, refreshRoles]);

  useEffect(() => {
    checkDbStatus();
  }, [checkDbStatus]);
  useEffect(() => {
    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, [statusFilter]);
  // Fetch roles from the server API
  const fetchRoles = async ({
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
    const sortField = sorting?.[0]?.id || "";
    const sortDirection = sorting?.[0]?.desc ? "desc" : "asc";

    const params = new URLSearchParams({
      page: String(pageIndex + 1),
      limit: String(pageSize),
      ...(sortField ? { sort: sortField, dir: sortDirection } : {}),
      ...(searchQuery ? { query: searchQuery } : {}),
      ...(statusFilter !== "all" ? { status: statusFilter } : {}),
      ...(createdFrom ? { createdFrom } : {}),
      ...(createdTo ? { createdTo } : {}),
      ...(updatedFrom ? { updatedFrom } : {}),
      ...(updatedTo ? { updatedTo } : {}),
      ...(createdByFilter ? { createdBy: createdByFilter } : {}),
      ...(updatedByFilter ? { updatedBy: updatedByFilter } : {}),
    });

    const response = await apiFetch(
      `/api/user-management/roles?${params.toString()}`
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result?.message || "Unable to fetch roles."
      );
    }

    return result;
  };
  // Fetch currencies
  const {
    data: currencies = [],
    isLoading: currenciesLoading,
  } = useQuery({
    queryKey: ['role-currencies'],
    queryFn: async () => {
      const response = await apiFetch(
        '/api/finance/currencies?page=1&limit=1000&sort=id&dir=desc'
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || 'Unable to load currencies.');
      }

      return getList(result, ['data', 'currencies']);
    },
  });

  // Fetch tax rates
  const {
    data: taxes = [],
    isLoading: taxesLoading,
  } = useQuery({
    queryKey: ['role-tax-rates'],
    queryFn: async () => {
      const response = await apiFetch(
        '/api/finance/tax_rates?limit=100&sort=name&dir=asc'
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || 'Unable to load tax rates.');
      }

      return getList(result, ['data', 'taxes', 'taxRates']);
    },
  });

  // Fetch all roles for parent role names
  const {
    data: allRoles = [],
    isLoading: rolesLoading,
  } = useQuery({
    queryKey: ['role-parent-options'],
    queryFn: async () => {
      const response = await apiFetch(
        '/api/user-management/roles?limit=1000'
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || 'Unable to load roles.');
      }

      return getList(result, ['data', 'roles']);
    },
  });

  const currencyMap = useMemo(
    () =>
      new Map(
        currencies.map((currency) => [
          String(currency.id),
          currency.currencyName || currency.name || currency.code,
        ])
      ),
    [currencies]
  );

  const taxMap = useMemo(
    () =>
      new Map(
        taxes.map((tax) => [
          String(tax.id),
          `${tax.taxName || tax.name || tax.taxRateName} - ${tax.taxrate ?? 0}${tax.type === 'Percent' ? ' %' : ''}`,
        ])
      ),
    [taxes]
  );

  const roleMap = useMemo(
    () =>
      new Map(
        allRoles.map((role) => [
          String(role.id),
          role.name,
        ])
      ),
    [allRoles]
  );
  const getRoleReportData = useCallback(() => {
    return (data?.data || []).map((role) => {
      const currencyIds = Array.isArray(role.currencyid)
        ? role.currencyid
        : [];

      const taxIds = Array.isArray(role.Taxid)
        ? role.Taxid
        : [];

      const permissions = Array.isArray(role.permissions)
        ? role.permissions
        : [];

      return {
        Role: role.name || "-",
        Slug: role.slug || "-",
        Description: role.description || "-",
        "Parent Role": role.parentId
          ? roleMap.get(String(role.parentId)) || "-"
          : "-",
        Currencies: currencyIds
          .map((id) => currencyMap.get(String(id)))
          .filter(Boolean)
          .join(", ") || "-",
        "Tax Rates": taxIds
          .map((id) => taxMap.get(String(id)))
          .filter(Boolean)
          .join(", ") || "-",
        Permissions: permissions
          .map((permission) => permission.slug)
          .filter(Boolean)
          .join(", ") || "-",
        Status: role.status ? "Active" : "Inactive",
      };
    });
  }, [data?.data, roleMap, currencyMap, taxMap]);

  const handleExportExcel = useCallback(() => {
    const reportData = getRoleReportData();

    if (!reportData.length) {
      toast.error("No role records available to export.");
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(reportData);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, "Roles");

    XLSX.writeFile(
      workbook,
      `roles-report-${new Date().toISOString().slice(0, 10)}.xlsx`
    );

    toast.success("Role report exported successfully.");
  }, [getRoleReportData]);

  const handlePrint = useCallback(() => {
    const reportData = getRoleReportData();

    if (!reportData.length) {
      toast.error("No role records available to print.");
      return;
    }

    const headers = Object.keys(reportData[0]);

    const tableRows = reportData
      .map(
        (role) => `
        <tr>
          ${headers
            .map(
              (header) =>
                `<td>${String(role[header] ?? "-")
                  .replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;")
                  .replace(/'/g, "&#039;")}</td>`
            )
            .join("")}
        </tr>
      `
      )
      .join("");

    const printWindow = window.open("", "_blank", "width=1100,height=750");

    if (!printWindow) {
      toast.error("Please allow pop-ups to print the report.");
      return;
    }

    printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Roles Report</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 24px;
            color: #222;
          }
          h2 {
            margin-bottom: 6px;
          }
          p {
            color: #666;
            font-size: 12px;
            margin-bottom: 20px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
          }
          th, td {
            border: 1px solid #ddd;
            padding: 8px;
            text-align: left;
            vertical-align: top;
          }
          th {
            background: #f3f4f6;
            font-weight: 600;
          }
          tr {
            page-break-inside: avoid;
          }
          @media print {
            body {
              padding: 0;
            }
          }
        </style>
      </head>
      <body>
        <h2>Roles Report</h2>
        <p>Generated on: ${new Date().toLocaleString()}</p>
        <table>
          <thead>
            <tr>
              ${headers.map((header) => `<th>${header}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>
        <script>
          window.onload = function () {
            window.print();
            window.onafterprint = function () {
              window.close();
            };
          };
        </script>
      </body>
    </html>
  `);

    printWindow.document.close();
  }, [getRoleReportData]);

  const handleSendEmail = useCallback(async () => {
    if (selectedRecipientEmails.length === 0) {
      toast.error(
        "Please select at least one recipient.",
      );

      return;
    }

    if (
      !emailSubject.trim() ||
      !emailMessage.trim()
    ) {
      toast.error(
        "Please enter the email subject and message.",
      );

      return;
    }

    try {
      setEmailSending(true);

      const response = await fetch(
        `${API_URL}/email-report`,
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

            filters: {
              query: searchQuery,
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

      const result = await response.json();

      if (
        !response.ok ||
        result.success === false
      ) {
        throw new Error(
          result.error ||
          result.message ||
          "Failed to send email.",
        );
      }

      showSuccessToast(
        attachExcel
          ? "Email sent successfully with the Excel attachment."
          : "Email sent successfully.",
        "brand-manufacturer-email",
      );

      setEmailDialogOpen(false);
    } catch (error) {
      console.error(
        "role EMAIL ERROR",
        error,
      );

      showErrorToast(error.message);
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
  useEffect(() => {
    if (!emailDialogOpen) return;

    let cancelled = false;

    const loadStaff = async () => {
      try {
        setStaffLoading(true);

        const response = await apiFetch(
          "/api/staff?limit=10000",
        );

        const result = await response.json();

        if (
          !response.ok ||
          result.success === false
        ) {
          throw new Error(
            result.message ||
            "Failed to load staff",
          );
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
                  [
                    person.firstName,
                    person.lastName,
                  ]
                    .filter(Boolean)
                    .join(" ") ||
                  person.username ||
                  person.email ||
                  "Staff member",

                email:
                  person.email ||
                  person.workEmail ||
                  "",
              }))
              .filter((person) => person.email),
          );
        }
      } catch (error) {
        console.error(
          "STAFF RECIPIENT LOAD ERROR",
          error,
        );

        if (!cancelled) {
          setStaffList([]);
          showErrorToast(error.message);
        }
      } finally {
        if (!cancelled) {
          setStaffLoading(false);
        }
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

    setEmailSubject("Role Report");

    setEmailMessage(
      [
        "Dear Team,",
        "",
        "Please find the Role report for your review.",
        "",
        "The report includes brand name, manufacturer name, website URL, description, status, and creation and update details.",
        "",
        "Please review the information and let us know if any corrections are required.",
        "",
      ].join("\n"),
    );

    setEmailDialogOpen(true);
  }, []);

  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest(
        "#Print, #Export, #Email",
      );

      if (!button) return;

      if (
        !window.location.pathname.includes(
          "/roles",
        )
      ) {
        return;
      }

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrint();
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

    document.addEventListener(
      "click",
      handleReportButtonClick,
    );

    return () => {
      document.removeEventListener(
        "click",
        handleReportButtonClick,
      );
    };
  }, [
    handlePrint,
    handleExportExcel,
    handleOpenEmailDialog,
  ]);

  // Table settings
  const columns = useMemo(
    () => [
      {
        accessorKey: 'name',
        id: 'name',
        header: ({ column }) =>
          <DataGridColumnHeader title="Role" column={column} visibility />,

        cell: ({ row, getValue }) => {
          const value = getValue();
          const isProtected = row.original.isProtected;
          const isDefault = row.original.isDefault;

          return (
            <div className="flex items-center flex-wrap gap-2">
              {value}
              {isProtected &&
                <Badge variant="outline">
                  <ShieldAlert className="text-destructive" />
                  system
                </Badge>
              }
              {isDefault &&
                <Badge variant="outline">
                  <UserRound className="text-success" />
                  default
                </Badge>
              }
            </div>);

        },
        size: 200,
        enableSorting: true,
        enableHiding: false,
        meta: {
          headerTitle: 'Role',
          skeleton: <Skeleton className="w-28 h-7" />
        }
      },
      {
        accessorKey: 'slug',
        id: 'slug',
        header: ({ column }) =>
          <DataGridColumnHeader title="Slug" column={column} visibility />,

        size: 125,
        cell: (info) => {
          const value = info.getValue();

          return <Badge variant="outline">{value}</Badge>;
        },
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: 'slug',
          skeleton: <Skeleton className="w-14 h-7" />
        }
      },
      {
        accessorKey: 'description',
        id: 'description',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Description"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="text-sm">
            {row.original.description || '-'}
          </span>
        ),
        size: 200,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: 'Description',
          skeleton: <Skeleton className="w-28 h-7" />,
        },
      },
      {
        accessorKey: 'parentId',
        id: 'parentId',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Parent Role"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => {
          const parentId = row.original.parentId;

          return (
            <span className="text-sm">
              {parentId
                ? roleMap.get(String(parentId)) || `ID: ${parentId}`
                : '-'}
            </span>
          );
        },
        size: 160,
        enableSorting: true,
        enableHiding: true,
        meta: {
          headerTitle: 'Parent Role',
          skeleton: <Skeleton className="w-24 h-7" />,
        },
      },
      {
        accessorKey: 'currencyid',
        id: 'currencyid',
        header: 'Currencies',
        cell: ({ row }) => {
          const currencyIds = Array.isArray(row.original.currencyid)
            ? row.original.currencyid
            : [];

          const names = currencyIds
            .map((id) => ({
              id: String(id),
              name: currencyMap.get(String(id)),
            }))
            .filter((item) => item.name);

          const visibleItems = names.slice(0, 5);
          const remainingCount = names.length - visibleItems.length;

          return names.length ? (
            <div className="flex flex-wrap items-center gap-1">
              {visibleItems.map((currency) => (
                <Badge key={currency.id} variant="outline">
                  {currency.name}
                </Badge>
              ))}

              {remainingCount > 0 && (
                <span className="text-xs text-muted-foreground">
                  +{remainingCount} more
                </span>
              )}
            </div>
          ) : '-';
        },
        size: 220,
        enableSorting: false,
        enableHiding: true,
        meta: {
          headerTitle: 'Currencies',
          skeleton: <Skeleton className="w-32 h-7" />,
        },
      },
      {
        accessorKey: 'Taxid',
        id: 'Taxid',
        header: 'Tax Rates',
        cell: ({ row }) => {
          const taxIds = Array.isArray(row.original.Taxid)
            ? row.original.Taxid
            : [];

          const names = taxIds
            .map((id) => ({
              id: String(id),
              name: taxMap.get(String(id)),
            }))
            .filter((item) => item.name);

          const visibleItems = names.slice(0, 5);
          const remainingCount = names.length - visibleItems.length;

          return names.length ? (
            <div className="flex flex-wrap items-center gap-1">
              {visibleItems.map((tax) => (
                <Badge key={tax.id} variant="outline">
                  {tax.name}
                </Badge>
              ))}

              {remainingCount > 0 && (
                <span className="text-xs text-muted-foreground">
                  +{remainingCount} more
                </span>
              )}
            </div>
          ) : '-';
        },
        size: 200,
        enableSorting: false,
        enableHiding: true,
        meta: {
          headerTitle: 'Tax Rates',
          skeleton: <Skeleton className="w-28 h-7" />,
        },
      },
      {
        accessorKey: 'permissions',
        id: 'permissions',
        header: 'Permissions',
        cell: (info) => {
          const permissions = info.getValue();

          if (!permissions || permissions.length === 0) {
            return <span>-</span>;
          }

          const displayedPermissions = permissions.slice(0, 3);
          const extraPermissionsCount =
            permissions.length - displayedPermissions.length;

          return (
            <div className="flex items-center gap-1 flex-wrap">
              {displayedPermissions.map((permission, index) =>
                <Badge key={index} variant="outline">
                  {permission.slug}
                </Badge>
              )}
              {extraPermissionsCount > 0 &&
                <span className="text-muted-foreground text-xs ms-1">{`${extraPermissionsCount} more`}</span>
              }
            </div>);

        },
        minSize: 350,
        enableSorting: false,
        enableHiding: true,
        meta: {
          headerTitle: 'Permissions',
          skeleton: <Skeleton className="w-44 h-7" />
        }
      },
      {
        accessorKey: "status",
        id: "status",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Status"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <span
            className={
              row.original.status
                ? "font-medium text-green-600"
                : "font-medium text-red-600"
            }
          >
            {row.original.status
              ? "Active"
              : "Inactive"}
          </span>
        ),

        size: 110,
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
        enableSorting: false,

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
        enableSorting: false,

        meta: {
          headerTitle: "Updated By",
          skeleton: (
            <Skeleton className="h-7 w-24" />
          ),
        },
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) =>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-7 w-7" mode="icon" variant="ghost">
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="start">
              <DropdownMenuItem
                onClick={() => {
                  setEditRole(row.original);
                  setEditDialogOpen(true);
                }}>

                Edit role
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={row.original.isProtected || row.original.isDefault}
                onClick={() => {
                  setDefaultRole(row.original);
                  setDefaultDialogOpen(true);
                }}>

                Set as default
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={row.original.isProtected}
                onClick={() => {
                  setDeleteRole(row.original);
                  setDeleteDialogOpen(true);
                }}>

                Delete role
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>,

        size: 75,
        enableSorting: false,
        enableResizing: false,
        meta: {
          skeleton: <Skeleton className="size-5" />
        }
      }],

    [currencyMap, taxMap, roleMap]
  );

  const table = useReactTable({
    columns,
    data: data?.data || [],
    pageCount: Math.ceil((data?.pagination.total || 0) / pagination.pageSize),
    getRowId: (row) => row.id,
    state: {
      pagination,
      sorting
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true
  });

  const DataGridToolbar = () => {
    const [inputValue, setInputValue] = useState(searchQuery);

    const handleSearch = () => {
      setSearchQuery(inputValue);
      setPagination({ ...pagination, pageIndex: 0 });
    };

    return (
      <CardHeader className="py-5">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="size-4 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search role"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              disabled={isLoading}
              className="ps-9 w-full md:w-64" />

            {searchQuery.length > 0 &&
              <Button
                mode="icon"
                variant="dim"
                className="absolute end-1.5 top-1/2 -translate-y-1/2 h-6 w-6"
                onClick={() => setSearchQuery('')}>

                <X />
              </Button>
            }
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
                Search by role or description.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>
        <div className="flex items-center gap-3">
          {/* DATABASE STATUS */}

          <div className="flex items-center gap-2 rounded-lg border px-3 py-1">
            <span
              className={`size-2.5 rounded-full ${dbStatus.online && isOnline ? "bg-green-500" : "bg-red-500"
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
              className="size-7"
              disabled={checkingDb || syncing}
              onClick={checkDbStatus}
              title="Refresh database status"
            >
              <RefreshCw className={checkingDb ? "animate-spin" : ""} />
            </Button>
          </div>
          <Button
            disabled={isLoading && true}
            onClick={() => {
              setEditRole(null);
              setEditDialogOpen(true);
            }}>

            <Plus />
            Add Role
          </Button>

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
              <Button
                type="button"
                variant="outline"
              >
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
            handleSearch={handleSearch}
          />
        </div>
      </CardHeader>);

  };

  return (
    <>
      <DataGrid
        table={table}
        recordCount={data?.pagination.total || 0}
        isLoading={isLoading}
        tableLayout={{
          columnsResizable: true,
          columnsPinnable: true,
          columnsMovable: true
        }}
        tableClassNames={{
          edgeCell: 'px-5'
        }}>

        <Card>
          <DataGridToolbar />
          <CardTable>
            <ScrollArea className="w-full whitespace-nowrap rounded-md">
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

      <RoleEditDialog
        open={editDialogOpen}
        closeDialog={() => setEditDialogOpen(false)}
        role={editRole} />


      {deleteRole &&
        <RoleDeleteDialog
          open={deleteDialogOpen}
          closeDialog={() => setDeleteDialogOpen(false)}
          role={deleteRole} />

      }

      {defaultRole &&
        <RoleDefaultDialog
          open={defaultDialogOpen}
          closeDialog={() => setDefaultDialogOpen(false)}
          role={defaultRole} />

      }
      {/* ---------------------------------------------------------------- */}
      {/* Email Report Dialog                                              */}
      {/* ---------------------------------------------------------------- */}

      <Dialog
        open={emailDialogOpen}
        onOpenChange={setEmailDialogOpen}
      >
        <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col gap-0 overflow-hidden p-0 sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px]">
          <form
            className="flex h-full max-h-[90vh] flex-col overflow-hidden"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSendEmail();
            }}
          >
            <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
              <DialogTitle>
                Email Roles
              </DialogTitle>

              <DialogDescription>
                Select recipients and send the
                Role report.
              </DialogDescription>
            </DialogHeader>

            <ScrollArea className="flex h-full max-h-[90vh] min-h-0 grow flex-col overflow-hidden">
              <DialogBody className="min-h-0 space-y-6 px-6">
                {/* Recipient Selection */}

                <div className="flex items-center justify-between gap-3">
                  <label className="text-sm font-medium">
                    Recipient Email
                  </label>

                  <span className="text-xs text-muted-foreground">
                    {selectedRecipientEmails.length} of{" "}
                    {staffList.length} selected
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
                        onClick={() =>
                          setSelectedRecipientEmails(
                            [],
                          )
                        }
                      >
                        Clear all
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {selectedRecipientEmails.map(
                        (email) => {
                          const person =
                            staffList.find(
                              (staff) =>
                                staff.email ===
                                email,
                            );

                          return (
                            <span
                              key={email}
                              className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs"
                            >
                              <span className="max-w-[220px] truncate">
                                {person?.name ||
                                  email}
                              </span>

                              <button
                                type="button"
                                aria-label={`Remove ${email}`}
                                className="rounded-full text-muted-foreground hover:text-destructive"
                                onClick={() =>
                                  setSelectedRecipientEmails(
                                    (previous) =>
                                      previous.filter(
                                        (item) =>
                                          item !==
                                          email,
                                      ),
                                  )
                                }
                              >
                                <X className="size-3.5" />
                              </button>
                            </span>
                          );
                        },
                      )}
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
                          staffList.every(
                            (person) =>
                              selectedRecipientEmails.includes(
                                person.email,
                              ),
                          )
                        }
                        disabled={
                          staffLoading ||
                          staffList.length === 0
                        }
                        onCheckedChange={(checked) => {
                          setSelectedRecipientEmails(
                            (previous) =>
                              checked === true
                                ? [
                                  ...new Set([
                                    ...previous,
                                    ...staffList.map(
                                      (person) =>
                                        person.email,
                                    ),
                                  ]),
                                ]
                                : previous.filter(
                                  (email) =>
                                    !staffList.some(
                                      (person) =>
                                        person.email ===
                                        email,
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

                  <ScrollArea className="flex h-full max-h-50 flex-col overflow-hidden">
                    <div className="p-2">
                      {staffLoading ? (
                        <p className="p-3 text-sm text-muted-foreground">
                          Loading staff...
                        </p>
                      ) : staffList.length === 0 ? (
                        <p className="p-3 text-sm text-muted-foreground">
                          No staff email addresses
                          found.
                        </p>
                      ) : (
                        <div className="space-y-1">
                          {staffList.map(
                            (person) => {
                              const isSelected =
                                selectedRecipientEmails.includes(
                                  person.email,
                                );

                              return (
                                <label
                                  key={`${person.id}-${person.email}`}
                                  className="flex cursor-pointer items-start gap-3 rounded-md p-2.5 transition-colors hover:bg-muted/60"
                                >
                                  <Checkbox
                                    className="mt-0.5"
                                    checked={
                                      isSelected
                                    }
                                    onCheckedChange={(
                                      checked,
                                    ) => {
                                      setSelectedRecipientEmails(
                                        (
                                          previous,
                                        ) =>
                                          checked ===
                                            true
                                            ? [
                                              ...new Set(
                                                [
                                                  ...previous,
                                                  person.email,
                                                ],
                                              ),
                                            ]
                                            : previous.filter(
                                              (
                                                email,
                                              ) =>
                                                email !==
                                                person.email,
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
                            },
                          )}
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </div>

                {!staffLoading &&
                  selectedRecipientEmails.length ===
                  0 && (
                    <p className="text-xs text-muted-foreground">
                      Select at least one recipient
                      to send the report.
                    </p>
                  )}

                {/* Subject */}

                <div className="space-y-2">
                  <label
                    htmlFor="brand-manufacturer-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>

                  <Input
                    id="brand-manufacturer-subject"
                    required
                    value={emailSubject}
                    onChange={(event) =>
                      setEmailSubject(
                        event.target.value,
                      )
                    }
                    placeholder="Roles Report"
                  />
                </div>

                {/* Excel Attachment */}

                <div className="rounded-lg border p-3 transition-colors hover:bg-muted/30">
                  <label className="flex cursor-pointer items-start gap-3">
                    <Checkbox
                      className="mt-0.5"
                      checked={attachExcel}
                      onCheckedChange={(checked) =>
                        setAttachExcel(
                          checked === true,
                        )
                      }
                    />

                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        Add Excel attachment
                      </span>

                      <span className="mt-1 block text-xs text-muted-foreground">
                        Attach the
                        role report
                        as an Excel file (.xlsx)
                        to the email.
                      </span>
                    </span>

                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>

                {/* Message */}

                <div className="space-y-2">
                  <label
                    htmlFor="brand-manufacturer-message"
                    className="text-sm font-medium"
                  >
                    Message
                  </label>

                  <ScrollArea className="h-[150px] w-full">
                    <Textarea
                      id="brand-manufacturer-message"
                      required
                      rows={5}
                      value={emailMessage}
                      onChange={(event) =>
                        setEmailMessage(
                          event.target.value,
                        )
                      }
                      placeholder="Enter your email message..."
                      className="min-h-[150px] resize-none"
                    />
                  </ScrollArea>

                  <p className="text-xs text-muted-foreground">
                    Enter the message to include in the email sent to the selected  staff.
                  </p>
                </div>
              </DialogBody>

              <DialogFooter className="gap-2 px-6 pb-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setEmailDialogOpen(false)
                  }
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

                  {emailSending
                    ? "Sending Email..."
                    : "Send Email"}
                </Button>
              </DialogFooter>
            </ScrollArea>
          </form>
        </DialogContent>
      </Dialog>
    </>);

};

export default RoleList;