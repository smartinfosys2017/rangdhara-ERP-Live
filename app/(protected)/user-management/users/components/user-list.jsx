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
  ChevronRight,
  FileSpreadsheet,
  Mail,
  X,
} from "lucide-react";

import { toast } from "sonner";

import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, getInitials } from "@/lib/helpers";

import { can } from "@/lib/permissions";

import { getUserStatusProps, UserStatusProps } from "../constants/status";

import { useRoleSelectQuery } from "../../roles/hooks/use-role-select-query";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge, BadgeDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";

import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";

import { Input } from "@/components/ui/input";
import { DataGridColumnVisibility } from '@/components/ui/data-grid-column-visibility';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import UserInviteDialog from "./user-add-dialog";
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";
import * as XLSX from "xlsx";
const API_URL = "/api/user-management/users";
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
// =======================================================
// USER  LIST
// =======================================================

const UserList = () => {
  const router = useRouter();
  const queryClient = useQueryClient();

  // =====================================================
  // SESSION / PERMISSIONS 
  // =====================================================

  const { data: session, status: sessionStatus } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  const canViewUsers = can("user.view", userPermissions);
  const canManageUsers = can("user.manage", userPermissions);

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
      desc: true,
    },
  ]);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRole, setSelectedRole] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");

  const [searchInput, setSearchInput] = useState("");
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
  // NETWORK STATE
  // =====================================================

  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  // =====================================================
  // DATABASE STATUS
  // =====================================================

  const [dbStatus, setDbStatus] = useState({
    env: "local",
    online: false,
    loading: true,
  });

  const [checkingDb, setCheckingDb] = useState(false);

  // =====================================================
  // SYNC STATE
  // =====================================================

  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  // =====================================================
  // ADD USER DIALOG
  // =====================================================

  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);

  // =====================================================
  // ROLE OPTIONS
  // =====================================================

  const { data: roleList } = useRoleSelectQuery();
  // =====================================================
  // COUNTRY OPTIONS
  // =====================================================

  const { data: countries = [] } = useQuery({
    queryKey: ["countries"],
    queryFn: async () => {
      const response = await apiFetch(
        "/api/countries?limit=100&sort=name&dir=asc"
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || "Unable to load countries.");
      }

      if (Array.isArray(result)) return result;
      if (Array.isArray(result.data)) return result.data;
      if (Array.isArray(result.countries)) return result.countries;

      return [];
    },
  });

  // Country ID to name mapping
  const countryMap = useMemo(
    () =>
      new Map(
        countries.map((country) => [
          String(country.id),
          country.name,
        ])
      ),
    [countries]
  );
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

  const refreshUsers = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["user-users"],
    });

    await queryClient.refetchQueries({
      queryKey: ["user-users"],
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

      await refreshUsers();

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
  }, [checkDbStatus, queryClient, refreshUsers]);

  // =====================================================
  // FETCH USERS
  // =====================================================

  const fetchUsers = useCallback(
    async ({
      pageIndex,
      pageSize,
      sorting,
      searchQuery,
      selectedRole,
      selectedStatus,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    }) => {
      const sortField = "name";
      const sortDirection = sorting?.[0]?.desc ? "asc" : "desc";

      const params = new URLSearchParams({
        page: String(pageIndex + 1),
        limit: String(pageSize),
        sort: sortField,
        dir: sortDirection,

        ...(searchQuery.trim()
          ? { query: searchQuery.trim() }
          : {}),

        ...(selectedRole !== "all"
          ? { roleId: selectedRole }
          : {}),

        ...(selectedStatus !== "all"
          ? { status: selectedStatus }
          : {}),

        ...(createdFrom ? { createdFrom } : {}),
        ...(createdTo ? { createdTo } : {}),
        ...(updatedFrom ? { updatedFrom } : {}),
        ...(updatedTo ? { updatedTo } : {}),

        ...(createdByFilter
          ? { createdBy: createdByFilter }
          : {}),

        ...(updatedByFilter
          ? { updatedBy: updatedByFilter }
          : {}),
      });

      const response = await apiFetch(
        `/api/user-management/users?${params.toString()}`
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result?.message || "Failed to fetch users."
        );
      }

      return result;
    },
    []
  );

  // =====================================================
  // USERS QUERY
  // =====================================================

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: [
      "user-users",
      pagination,
      sorting,
      searchQuery,
      selectedRole,
      selectedStatus,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],

    queryFn: () =>
      fetchUsers({
        pageIndex: pagination.pageIndex,
        pageSize: pagination.pageSize,
        sorting,
        searchQuery,
        selectedRole,
        selectedStatus,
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

  // =====================================================
  // FILTER HANDLERS
  // =====================================================

  const handleRoleSelection = useCallback((roleId) => {
    setSelectedRole(roleId);

    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, []);

  const handleStatusSelection = useCallback((status) => {
    setSelectedStatus(status);

    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, []);

  useEffect(() => {
    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, [
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);
  // =====================================================
  // ROW CLICK
  // =====================================================

  const handleRowClick = useCallback(
    (row) => {
      if (!row?.id) {
        return;
      }

      router.push(`/user-management/users/${encodeURIComponent(row.id)}`);
    },
    [router],
  );

  // =====================================================
  // ONLINE / OFFLINE LISTENERS
  // =====================================================

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);

      await checkDbStatus();

      await queryClient.invalidateQueries({
        queryKey: ["user-users"],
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
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [checkDbStatus, queryClient]);

  // =====================================================
  // AUTOMATIC DATABASE STATUS CHECK
  // =====================================================

  useEffect(() => {
    checkDbStatus();

    const interval = setInterval(() => {
      checkDbStatus();
    }, 30000);

    return () => clearInterval(interval);
  }, [checkDbStatus]);
  // =======================================================
  // USER REPORT DATA
  // =======================================================

  const getUserReportData = useCallback(() => {
    return (data?.data || []).map((user) => ({
      "User Name": user.name || "-",
      "First Name": user.firstName || "-",
      "Last Name": user.lastName || "-",
      Email: user.email || "-",
      Country: countryMap.get(String(user.country)) || "-",
      Role: user.role?.name || "-",
      Status:
        user.status?.toUpperCase() === "ACTIVE"
          ? "Active"
          : "Inactive",
      "Created Date": user.createdAt
        ? formatDate(user.createdAt)
        : "-",
      "Created By": user.createdByName || "-",
      "Updated Date": user.updatedAt
        ? formatDate(user.updatedAt)
        : "-",
      "Updated By": user.updatedByName || "-",
      "Last Sign In": user.lastSignInAt
        ? formatDateTime(new Date(user.lastSignInAt))
        : "-",
    }));
  }, [data?.data, countryMap]);

  const handleExportExcel = useCallback(() => {
    const reportData = getUserReportData();

    if (!reportData.length) {
      toast.error("No user records available to export.");
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(reportData);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, "Users");

    XLSX.writeFile(
      workbook,
      `users-report-${new Date().toISOString().slice(0, 10)}.xlsx`
    );

    toast.success("Role report exported successfully.");
  }, [getUserReportData]);

  const handlePrint = useCallback(() => {
    const reportData = getUserReportData();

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
          <title>Users Report</title>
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
          <h2>Users Report</h2>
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
  }, [getUserReportData]);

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
        "User EMAIL ERROR",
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

    setEmailSubject("User Report");

    setEmailMessage(
      [
        "Dear Team,",
        "",
        "Please find the User report for your review.",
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
          "/users",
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
  // =====================================================
  // TABLE COLUMNS
  // =====================================================

  const columns = useMemo(
    () => [
      // USER

      {
        accessorKey: "name",
        id: "name",

        header: ({ column }) => (
          <DataGridColumnHeader title="User" visibility column={column} />
        ),

        cell: ({ row }) => {
          const user = row.original;
          const avatarUrl =
            user.avatar ||
            user.UserDetails?.profilePhoto ||
            user.userDetails?.profilePhoto ||
            null;

          const initials = getInitials(user.name || user.email || "User");

          return (
            <div className="flex items-center gap-3">
              <Avatar className="size-8 shrink-0">
                {avatarUrl && (
                  <AvatarImage src={avatarUrl} alt={user.name || "User"} />
                )}

                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>

              <div className="min-w-0 space-y-px">
                <div className="truncate text-sm font-medium">
                  {user.name || "-"}
                </div>

                <div className="truncate text-xs text-muted-foreground">
                  {user.email || "-"}
                </div>
              </div>
            </div>
          );
        },

        size: 300,
        enableSorting: true,
        enableHiding: false,

        meta: {
          headerTitle: "Name",

          skeleton: (
            <div className="flex items-center gap-3">
              <Skeleton className="size-8 rounded-full" />

              <div className="space-y-1">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-24" />
              </div>
            </div>
          ),
        },
      },
      // COUNTRY

      {
        accessorKey: "companyName",
        id: "companyName",

        header: ({ column }) => (
          <DataGridColumnHeader title="Company Name" visibility column={column} />
        ),

        cell: ({ row }) => (
          <span className="truncate">{row.original.companyName || "-"}</span>
        ),

        size: 180,
        enableSorting: false,

        meta: {
          headerTitle: "Company Name",
          skeleton: <Skeleton className="h-7 w-28" />,
        },
      },
      {
        accessorKey: "country",
        id: "country",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Country"
            visibility
            column={column}
          />
        ),

        cell: ({ row }) => {
          const countryId = row.original.country;

          const countryName = countryId
            ? countryMap.get(String(countryId))
            : null;

          return countryName ? (
            <Badge variant="secondary">
              {countryName}
            </Badge>
          ) : (
            "-"
          );
        },

        size: 150,
        enableSorting: true,
        enableHiding: true,

        meta: {
          headerTitle: "Country",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      // ROLE

      {
        accessorKey: "role",
        id: "role",

        header: ({ column }) => (
          <DataGridColumnHeader title="Role" visibility column={column} />
        ),

        cell: ({ row }) => {
          const role = row.original.role;

          return role?.name ? (
            <Badge variant="secondary">{role.name}</Badge>
          ) : (
            "-"
          );
        },

        size: 150,
        enableSorting: true,
        enableHiding: true,

        meta: {
          headerTitle: "Role",
          skeleton: <Skeleton className="h-7 w-28" />,
        },
      },

      // STATUS

      {
        accessorKey: "status",
        id: "status",

        header: ({ column }) => (
          <DataGridColumnHeader title="Status" visibility column={column} />
        ),

        cell: ({ row }) => {
          const statusProps = getUserStatusProps(row.original.status);

          return (
            <div className="inline-flex gap-2.5">
              <Badge variant={statusProps.variant} appearance="ghost">
                <BadgeDot />
                {statusProps.label}
              </Badge>

              {row.original.isTrashed && (
                <Badge variant="destructive" appearance="light">
                  Trashed
                </Badge>
              )}
            </div>
          );
        },

        size: 125,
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

      // LAST SIGN IN

      {
        accessorKey: "lastSignInAt",
        id: "lastSignInAt",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Last Sign In"
            visibility
            column={column}
          />
        ),

        cell: ({ row }) =>
          row.original.lastSignInAt
            ? formatDateTime(new Date(row.original.lastSignInAt))
            : "-",

        size: 175,
        enableSorting: true,
        enableHiding: true,

        meta: {
          headerTitle: "Last Sign In",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },

      // OPEN USER

      {
        id: "actions",
        header: "",

        cell: () => (
          <ChevronRight className="size-3.5 text-muted-foreground/70" />
        ),

        size: 40,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,

        meta: {
          skeleton: <Skeleton className="size-4" />,
        },
      },
    ],
    [countryMap],
  );

  // =====================================================
  // TABLE INSTANCE
  // =====================================================

  const table = useReactTable({
    columns,
    data: data?.data || [],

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

  // =====================================================
  // TOOLBAR
  // =====================================================

  const DataGridToolbar = () => {
    const [inputValue, setInputValue] = useState(searchQuery);

    const handleSearch = () => {
      setSearchQuery(inputValue.trim());

      setPagination((previous) => ({
        ...previous,
        pageIndex: 0,
      }));
    };

    const handleClearSearch = () => {
      setInputValue("");
      setSearchQuery("");

      setPagination((previous) => ({
        ...previous,
        pageIndex: 0,
      }));
    };

    return (
      <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
        {/* LEFT SIDE */}

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          {/* SEARCH */}

          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              placeholder="Search users"
              value={inputValue}
              onChange={(event) => setInputValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  handleSearch();
                }
              }}
              disabled={isLoading || isFetching}
              className="w-full ps-9 sm:w-64"
            />

            {inputValue.length > 0 && (
              <Button
                type="button"
                mode="icon"
                variant="dim"
                className="absolute end-1.5 top-1/2 size-6 -translate-y-1/2"
                onClick={handleClearSearch}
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
                Search by user name or email.
              </p>
            </TooltipContent>
          </Tooltip>
          {/* ROLE FILTER */}

          <Select
            value={selectedRole}
            onValueChange={handleRoleSelection}
            disabled={isLoading || isFetching}
          >
            <SelectTrigger className="w-full sm:w-36">
              <SelectValue placeholder="Filter by role" />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>

              {roleList?.map((role) => (
                <SelectItem key={role.id} value={role.id}>
                  {role.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* STATUS FILTER */}

          <Select
            value={selectedStatus}
            onValueChange={handleStatusSelection}
            disabled={isLoading || isFetching}
          >
            <SelectTrigger className="w-full sm:w-36">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">All users</SelectItem>

              {Object.entries(UserStatusProps).map(([status, { label }]) => (
                <SelectItem key={status} value={status}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* RIGHT SIDE */}

        <div className="flex flex-wrap items-center justify-end gap-3">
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

          {/* SYNC USERS */}

          {/* <Button
            type="button"
            variant="outline"
            disabled={syncing || !isOnline}
            onClick={syncUsers}
          >
            <RefreshCw className={syncing ? "animate-spin" : ""} />
            {syncing ? "Syncing..." : "Sync Users"}
          </Button> */}

          {/* ADD USER */}

          {canManageUsers && (
            <Button
              type="button"
              disabled={isLoading || isFetching}
              onClick={() => setInviteDialogOpen(true)}
            >
              <Plus />
              Add User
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
          {/* FILTER - LAST */}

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
            handleSearch={handleSearch}
          />
        </div>
      </CardHeader>
    );
  };

  // =====================================================
  // ACCESS DENIED
  // =====================================================

  if (sessionStatus === "authenticated" && !canViewUsers) {
    return (
      <Card>
        <CardHeader>
          <div>
            <h3 className="text-lg font-semibold">Access Denied</h3>

            <p className="mt-1 text-sm text-muted-foreground">
              You do not have permission to view users.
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
        recordCount={data?.pagination?.total || 0}
        isLoading={isLoading}
        onRowClick={handleRowClick}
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

      {/* FETCH ERROR */}

      {error && !isLoading && (
        <p className="mt-3 text-sm text-destructive">
          {error.message || "Unable to load users."}
        </p>
      )}

      {/* ADD USER DIALOG */}
      <UserInviteDialog
        open={inviteDialogOpen}
        closeDialog={() => setInviteDialogOpen(false)}
        onSuccess={async () => {
          setInviteDialogOpen(false);
          await syncUsers();
          await refreshUsers();
        }}
      />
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
                Email Users
              </DialogTitle>

              <DialogDescription>
                Select recipients and send the
                Users report.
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
                    placeholder="Users Report"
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
    </>
  );
};

export default UserList;
