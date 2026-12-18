"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";

import {
  CheckCircle,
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
  Trash2,
  Settings2,
  X,
  FileSpreadsheet,
  XCircle,
} from "lucide-react";

import { toast } from "sonner";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
} from "@tanstack/react-table";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/helpers";
import { can } from "@/lib/permissions";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";

import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { DataGridColumnVisibility } from "@/components/ui/data-grid-column-visibility";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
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

import DepartmentEditDialog from "./department-edit-dialog";
import DepartmentDeleteDialog from "./department-delete-dialog";
import DepartmentViewDialog from "./department-view-dialog";
import DepartmentsActiveDialog from "./departments-active-dialog";
import DepartmentsInactiveDialog from "./departments-inactive-dialog";
import DepartmentsDeleteDialog from "./departments-delete-dialog";
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";
// =======================================================
// HELPERS
// =======================================================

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

const formatDepartmentRoles = (department) => {
  const names = (department?.roles || [])
    .map((role) => role?.name)
    .filter(Boolean);

  return names.length ? names.join(", ") : "-";
};

const formatDepartmentStaff = (department) => {
  const names = (department?.staff || [])
    .map(
      (person) =>
        person?.name ||
        person?.fullName ||
        [person?.firstName, person?.lastName].filter(Boolean).join(" ") ||
        person?.email ||
        "",
    )
    .filter(Boolean);

  return names.length ? names.join(", ") : "-";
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

const createDepartmentNotification = async ({
  action,
  title,
  message,
  departmentId = null,
  departmentName = null,
}) => {
  try {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        module: "department",
        action,
        title,
        message,
        entityId:
          departmentId !== null && departmentId !== undefined
            ? String(departmentId)
            : null,
        entityType: "department",
        entityName: departmentName || "Department",
        url: "/hr/department",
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
    console.error("DEPARTMENT NOTIFICATION ERROR:", error);
    return null;
  }
};

// =======================================================
// DEPARTMENT LIST
// =======================================================

const DepartmentList = () => {
  const queryClient = useQueryClient();
  const { data: session } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session?.user?.permissions],
  );

  const canView = can("department.view", userPermissions);
  const canManage = can("department.manage", userPermissions);
  const canEdit = can("department.edit", userPermissions);
  const canDelete = can("department.delete", userPermissions);

  // =====================================================
  // TABLE STATE
  // =====================================================

  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  // Default sorting: Department name ascending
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
  const [departmentEmailFilter, setDepartmentEmailFilter] = useState("");
  const [departmentMobileFilter, setDepartmentMobileFilter] = useState("");
  const [departmentWhatsappFilter, setDepartmentWhatsappFilter] = useState("");
  const [roleIdFilter, setRoleIdFilter] = useState("");
  const [staffIdFilter, setStaffIdFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isDefaultFilter, setIsDefaultFilter] = useState("");
  const [enableNameInTicketSectionFilter, setEnableNameInTicketSectionFilter] =
    useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState("");
  const [updatedByFilter, setUpdatedByFilter] = useState("");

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

  const [selectedDepartment, setSelectedDepartment] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // =====================================================
  // BULK DIALOGS
  // =====================================================

  const [activeDialogOpen, setActiveDialogOpen] = useState(false);
  const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

  // =====================================================
  // REFRESH
  // =====================================================

  const refreshDepartments = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["support-departments"],
    });
  }, [queryClient]);

  const synchrDepartment = useCallback(async () => {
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
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result?.success !== true) {
        throw new Error(
          result?.message || result?.error || "HR sync failed.",
        );
      }

      // Refresh department list after successful sync.
      await queryClient.invalidateQueries({
        queryKey: ["support-departments"],
      });

      window.dispatchEvent(
        new CustomEvent("notifications-refresh"),
      );

      showSuccessToast(
        result.message || "Department sync completed successfully.",
      );

      return result;
    } catch (error) {
      console.error("DEPARTMENT SYNC ERROR:", error);

      showErrorToast(error.message || "Department sync failed.");

      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [queryClient]);

  // =====================================================
  // FETCH DEPARTMENTS
  // =====================================================

  const fetchDepartments = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(pagination.pageIndex + 1),
      limit: String(pagination.pageSize),
      query: searchQuery || "",
      sort: sorting?.[0]?.id || "name",
      dir: sorting?.[0]?.desc ? "desc" : "asc",
      description: descriptionFilter || "",
      departmentEmail: departmentEmailFilter || "",
      departmentMobile: departmentMobileFilter || "",
      departmentWhatsapp: departmentWhatsappFilter || "",
      roleId: roleIdFilter || "",
      staffId: staffIdFilter || "",
      status: statusFilter || "all",
      isDefault: isDefaultFilter || "",
      enableNameInTicketSection: enableNameInTicketSectionFilter || "",
      createdFrom: createdFrom || "",
      createdTo: createdTo || "",
      updatedFrom: updatedFrom || "",
      updatedTo: updatedTo || "",
      createdBy: createdByFilter || "",
      updatedBy: updatedByFilter || "",
    });

    const response = await apiFetch(
      `/api/hr/departments?${params.toString()}`,
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || "Failed to fetch departments.",
      );
    }

    return result;
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    sorting,
    descriptionFilter,
    departmentEmailFilter,
    departmentMobileFilter,
    departmentWhatsappFilter,
    roleIdFilter,
    staffIdFilter,
    statusFilter,
    isDefaultFilter,
    enableNameInTicketSectionFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const {
    data,
    isLoading,
    isFetching,
    error,
  } = useQuery({
    queryKey: [
      "support-departments",
      pagination.pageIndex,
      pagination.pageSize,
      sorting,
      searchQuery,
      descriptionFilter,
      departmentEmailFilter,
      departmentMobileFilter,
      departmentWhatsappFilter,
      roleIdFilter,
      staffIdFilter,
      statusFilter,
      isDefaultFilter,
      enableNameInTicketSectionFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdByFilter,
      updatedByFilter,
    ],
    queryFn: fetchDepartments,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const departments = data?.data || [];
  const totalRecords = Number(data?.pagination?.total || 0);

  // =====================================================
  // DYNAMIC CUSTOM FIELD KEYS
  // =====================================================

  const customFieldKeys = useMemo(() => {
    const keys = new Set();

    departments.forEach((department) => {
      const customFields = parseCustomFields(department.customFields);

      Object.keys(customFields).forEach((key) => {
        keys.add(key);
      });
    });

    return Array.from(keys);
  }, [departments]);

  // =====================================================
  // CURRENT PAGE SELECTION
  // =====================================================

  const currentPageIds = useMemo(
    () => departments.map((department) => String(department.id)),
    [departments],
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

  // Clear selection when the page or search changes.
  useEffect(() => {
    setSelectedIds([]);
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    descriptionFilter,
    departmentEmailFilter,
    departmentMobileFilter,
    departmentWhatsappFilter,
    roleIdFilter,
    staffIdFilter,
    statusFilter,
    isDefaultFilter,
    enableNameInTicketSectionFilter,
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

  const getDepartmentReportRows = useCallback(async () => {
    // Export selected rows from currently loaded page.
    if (selectedIds.length > 0) {
      const selectedSet = new Set(selectedIds.map(String));

      return departments.filter((department) =>
        selectedSet.has(String(department.id)),
      );
    }

    // Common params for every report page.
    const buildParams = (page) =>
      new URLSearchParams({
        page: String(page),
        limit: "100",
        query: searchQuery || "",
        sort: sorting?.[0]?.id || "name",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
        description: descriptionFilter || "",
        departmentEmail: departmentEmailFilter || "",
        departmentMobile: departmentMobileFilter || "",
        departmentWhatsapp: departmentWhatsappFilter || "",
        roleId: roleIdFilter || "",
        staffId: staffIdFilter || "",
        status: statusFilter || "all",
        isDefault: isDefaultFilter || "",
        enableNameInTicketSection: enableNameInTicketSectionFilter || "",
        createdFrom: createdFrom || "",
        createdTo: createdTo || "",
        updatedFrom: updatedFrom || "",
        updatedTo: updatedTo || "",
        createdBy: createdByFilter || "",
        updatedBy: updatedByFilter || "",
      });

    const firstResponse = await apiFetch(
      `/api/hr/departments?${buildParams(1).toString()}`,
    );

    const firstResult = await firstResponse.json().catch(() => ({}));

    if (!firstResponse.ok || firstResult.success === false) {
      throw new Error(
        firstResult.message || "Failed to load department report.",
      );
    }

    const allDepartments = [...(firstResult.data || [])];

    const totalPages = Number(
      firstResult.pagination?.totalPages || 1,
    );

    for (let page = 2; page <= totalPages; page += 1) {
      const response = await apiFetch(
        `/api/hr/departments?${buildParams(page).toString()}`,
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to load department report.",
        );
      }

      allDepartments.push(...(result.data || []));
    }

    return allDepartments;
  }, [
    selectedIds,
    departments,
    searchQuery,
    sorting,
    descriptionFilter,
    departmentEmailFilter,
    departmentMobileFilter,
    departmentWhatsappFilter,
    roleIdFilter,
    staffIdFilter,
    statusFilter,
    isDefaultFilter,
    enableNameInTicketSectionFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);


  // =====================================================
  // EXCEL EXPORT
  // =====================================================
  const buildDepartmentExcel = useCallback((items) => {
    const allCustomFieldKeys = new Set();

    items.forEach((department) => {
      const customFields = parseCustomFields(department.customFields);

      Object.keys(customFields).forEach((key) => {
        allCustomFieldKeys.add(key);
      });
    });

    const rows = items.map((department) => {
      const customFields = parseCustomFields(department.customFields);

      const row = {
        ID: department.id,
        Department: department.name || "",
        Description: department.description || "",
        "Department Email": department.departmentEmail || "",
        "Department Mobile": department.departmentMobile || "",
        "Department WhatsApp": department.departmentWhatsapp || "",
        Role: formatDepartmentRoles(department),
        Staff: formatDepartmentStaff(department),
        Status: department.status !== false ? "Active" : "Inactive",
        Default: department.isDefault ? "Yes" : "No",
        "Show in Ticket Section": department.enableNameInTicketSection
          ? "Yes"
          : "No",
      };

      // Custom fields before Created Date
      allCustomFieldKeys.forEach((key) => {
        row[formatCustomFieldLabel(key)] =
          formatCustomFieldValue(customFields[key]);
      });

      row["Created Date"] = formatDate(department.createdAt);
      row["Created By"] = department.createdByName || "-";
      row["Updated Date"] = formatDate(department.updatedAt);
      row["Updated By"] = department.updatedByName || "-";

      return row;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Departments",
    );

    return workbook;
  }, []);

  const handleExportExcel = useCallback(async () => {
    try {
      toast.loading("Preparing Excel export...", {
        id: "department-export",
      });

      const items = await getDepartmentReportRows();

      if (!items.length) {
        showErrorToast("No departments available to export.", {
          id: "department-export",
        });
        return;
      }

      XLSX.writeFile(
        buildDepartmentExcel(items),
        "departments.xlsx",
      );

      showSuccessToast(`${items.length} department(s) exported.`, {
        id: "department-export",
      });
    } catch (error) {
      console.error("DEPARTMENT EXPORT ERROR:", error);

      showErrorToast(
        error.message || "Excel export failed.",
        { id: "department-export" },
      );
    }
  }, [getDepartmentReportRows, buildDepartmentExcel]);

  // =====================================================
  // PRINT REPORT
  // =====================================================

  const handlePrintDepartments = useCallback(async () => {
    try {
      const items = await getDepartmentReportRows();

      if (!items.length) {
        showErrorToast("No departments available to print.");
        return;
      }

      // Collect every custom-field key from the report records.
      const allCustomFieldKeys = new Set();

      items.forEach((department) => {
        const customFields = parseCustomFields(department.customFields);

        Object.keys(customFields).forEach((key) => {
          allCustomFieldKeys.add(key);
        });
      });

      const customFieldColumns = Array.from(allCustomFieldKeys);

      const headers = [
        "ID",
        "Department",
        "Description",
        "Department Email",
        "Department Mobile",
        "Department WhatsApp",
        "Role",
        "Staff",
        "Status",
        "Default",
        "Show in Ticket Section",
        ...customFieldColumns.map(formatCustomFieldLabel),
        "Created Date",
        "Created By",
        "Updated Date",
        "Updated By",
      ];

      const rows = items.map((department) => {
        const customFields = parseCustomFields(department.customFields);

        const values = [
          department.id,
          department.name || "-",
          department.description || "-",
          department.departmentEmail || "-",
          department.departmentMobile || "-",
          department.departmentWhatsapp || "-",
          formatDepartmentRoles(department),
          formatDepartmentStaff(department),
          department.status !== false ? "Active" : "Inactive",
          department.isDefault ? "Yes" : "No",
          department.enableNameInTicketSection ? "Yes" : "No",
          ...customFieldColumns.map((key) =>
            formatCustomFieldValue(customFields[key])
          ),
          formatDate(department.createdAt),
          department.createdByName || "-",
          formatDate(department.updatedAt),
          department.updatedByName || "-",
        ];

        return `
        <tr>
          ${values
            .map((value) => `<td>${escapeHtml(value)}</td>`)
            .join("")}
        </tr>
      `;
      }).join("");

      const printWindow = window.open(
        "",
        "_blank",
        "width=1200,height=800",
      );

      if (!printWindow) {
        showErrorToast("Please allow pop-ups to print the report.");
        return;
      }

      printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Departments Report</title>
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
          <h1>Departments Report</h1>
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
      console.error("DEPARTMENT PRINT ERROR:", error);
      showErrorToast(error.message || "Print failed.");
    }
  }, [getDepartmentReportRows]);

  const handleOpenEmailDialog = useCallback(() => {
    setSelectedRecipientEmails([]);
    setAttachExcel(true);
    setEmailSubject("Department Report");
    setEmailMessage(
      [
        "Dear Team,",
        "",
        "Please find the Department report for your review.",
        "",
        "The report includes the department name and creation and update dates.",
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

      // Prevent these handlers from running on unrelated pages.
      if (!window.location.pathname.includes("/department")) return;

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrintDepartments();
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
  }, [
    handlePrintDepartments,
    handleExportExcel,
    handleOpenEmailDialog,
  ]);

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

      const response = await fetch("/api/hr/departments/email-report", {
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
            departmentEmail: departmentEmailFilter,
            departmentMobile: departmentMobileFilter,
            departmentWhatsapp: departmentWhatsappFilter,
            roleId: roleIdFilter,
            staffId: staffIdFilter,
            status: statusFilter,
            isDefault: isDefaultFilter,
            enableNameInTicketSection: enableNameInTicketSectionFilter,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            createdBy: createdByFilter,
            updatedBy: updatedByFilter,
          },
        }),
      });
      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.error || result.message || "Failed to send email.",
        );
      }

      toast.custom(
        () => (
          <Alert variant="mono" icon="success" close={false}>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>
              {attachExcel
                ? "Email sent successfully with the Excel attachment."
                : "Email sent successfully."}
            </AlertTitle>
          </Alert>
        ),
        {
          id: "item-group-email",
          position: "top-center",
        },
      );
      setEmailDialogOpen(false);
    } catch (error) {
      console.error("EMAIL REPORT ERROR", error);
      toast.custom(
        () => (
          <Alert variant="mono" icon="error" close={false}>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>
              {error.message}
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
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
    descriptionFilter,
    departmentEmailFilter,
    departmentMobileFilter,
    departmentWhatsappFilter,
    roleIdFilter,
    staffIdFilter,
    statusFilter,
    isDefaultFilter,
    enableNameInTicketSectionFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // Load staff recipients only while the email dialog is open.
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
          toast.custom(
            () => (
              <Alert variant="mono" icon="error" close={false}>
                <AlertIcon>
                  <RiCheckboxCircleFill />
                </AlertIcon>
                <AlertTitle>
                  {error.message}
                </AlertTitle>
              </Alert>
            ),
            { position: "top-center" },
          );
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
  // DELETE DEPARTMENT
  // =====================================================

  const handleDelete = useCallback((department) => {
    setSelectedDepartment(department);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!selectedDepartment?.id) return;

    try {
      setDeleteLoading(true);

      const params = new URLSearchParams({
        id: String(selectedDepartment.id),
      });

      const response = await apiFetch(
        `/api/hr/departments?${params.toString()}`,
        {
          method: "DELETE",
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Department deletion failed.",
        );
      }

      toast.custom(
        () => (
          <Alert variant="mono" icon="success" close={false}>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>Department deleted successfully.</AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );

      await createDepartmentNotification({
        action: "deleted",
        title: "Department Deleted",
        message: `${selectedDepartment.name} has been deleted.`,
        departmentId: selectedDepartment.id,
        departmentName: selectedDepartment.name,
      });

      setDeleteDialogOpen(false);
      setSelectedDepartment(null);

      setSelectedIds((previous) =>
        previous.filter(
          (id) => id !== String(selectedDepartment.id),
        ),
      );

      await refreshDepartments();
      await synchrDepartment();
    } catch (error) {
      console.error("DEPARTMENT DELETE ERROR:", error);
      showErrorToast(error.message || "Department deletion failed.");
    } finally {
      setDeleteLoading(false);
    }
  }, [selectedDepartment, refreshDepartments, synchrDepartment]);

  // =====================================================
  // SINGLE DEPARTMENT STATUS
  // =====================================================

  const handleToggleDepartmentStatus = useCallback(
    async (department) => {
      if (!(canManage || canEdit)) {
        showErrorToast("You do not have permission to change department status");
        return;
      }

      const nextStatus = !(department.status !== false);

      try {
        const response = await apiFetch("/api/hr/departments", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id: department.id,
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
                {`${department.name} marked ${nextStatus ? "active" : "inactive"}`}
              </AlertTitle>
            </Alert>
          ),
          {
            id: "department-status",
            position: "top-center",
          },
        );

        await refreshDepartments();
        await synchrDepartment();
      } catch (error) {
        console.error("DEPARTMENT STATUS ERROR:", error);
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
    [canManage, canEdit, refreshDepartments, synchrDepartment],
  );

  // =====================================================
  // BULK STATUS
  // =====================================================

  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        showErrorToast("Select at least one department");
        return;
      }

      if (!(canManage || canEdit)) {
        showErrorToast("You do not have permission to change department status");
        return;
      }

      const idsToUpdate = selectedIds.map(String).filter((id) => id.trim() !== "");

      try {
        setBulkLoading(true);

        const response = await apiFetch("/api/hr/departments", {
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
                {`${result.count ?? idsToUpdate.length} department(s) marked ${status ? "active" : "inactive"}`}
              </AlertTitle>
            </Alert>
          ),
          {
            id: "department-status-update",
            position: "top-center",
          },
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshDepartments();
        await synchrDepartment();
      } catch (error) {
        console.error("BULK DEPARTMENT STATUS ERROR:", error);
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
    [selectedIds, canManage, canEdit, refreshDepartments, synchrDepartment],
  );

  // =====================================================
  // BULK DELETE
  // =====================================================

  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      showErrorToast("Select at least one department");
      return;
    }

    if (!canDelete) {
      showErrorToast("You do not have permission to delete departments");
      return;
    }

    setBulkDeleteDialogOpen(true);
  }, [selectedIds, canDelete]);

  const handleConfirmBulkDelete = useCallback(async () => {
    if (!selectedIds.length || bulkLoading) return;

    const idsToDelete = selectedIds.map(String).filter((id) => id.trim() !== "");

    try {
      setBulkLoading(true);

      const response = await apiFetch("/api/hr/departments", {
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
              {`${result.count ?? idsToDelete.length} department(s) deleted`}
            </AlertTitle>
          </Alert>
        ),
        {
          id: "department-delete",
          position: "top-center",
        },
      );

      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      if (departments.length === idsToDelete.length && pagination.pageIndex > 0) {
        setPagination((previous) => ({
          ...previous,
          pageIndex: previous.pageIndex - 1,
        }));
      }

      await refreshDepartments();
      await synchrDepartment();
    } catch (error) {
      console.error("BULK DEPARTMENT DELETE ERROR:", error);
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
  }, [selectedIds, bulkLoading, departments.length, pagination.pageIndex, refreshDepartments, synchrDepartment]);

  // =====================================================
  // ONLINE / OFFLINE EVENTS
  // =====================================================

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await checkDbStatus();
      await refreshDepartments();
      await synchrDepartment();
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
  }, [checkDbStatus, refreshDepartments, synchrDepartment]);

  useEffect(() => {
    void checkDbStatus();

    const interval = setInterval(
      () => void checkDbStatus(),
      30000,
    );

    return () => clearInterval(interval);
  }, [checkDbStatus]);

  // =====================================================
  // DEPARTMENT REFRESH EVENT
  // =====================================================

  useEffect(() => {
    const handleDepartmentRefresh = () => {
      void refreshDepartments();
    };

    window.addEventListener(
      "departments-refresh",
      handleDepartmentRefresh,
    );

    return () => {
      window.removeEventListener(
        "departments-refresh",
        handleDepartmentRefresh,
      );
    };
  }, [refreshDepartments]);

  // =====================================================
  // TABLE COLUMNS
  // =====================================================

  const columns = useMemo(
    () => [
      // Selection
      {
        id: "select",

        header: () => (
          <Checkbox
            aria-label="Select all departments on this page"
            checked={allCurrentPageSelected}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={() => toggleCurrentPageSelection()}
            disabled={!departments.length || bulkLoading}
          />
        ),

        cell: ({ row }) => {
          const department = row.original;
          const id = String(department.id);

          return (
            <Checkbox
              aria-label={`Select ${department.name}`}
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

      // ID
      {
        accessorKey: "id",
        id: "id",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="ID"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <span className="font-medium">
            #{row.original.id}
          </span>
        ),

        size: 100,
        enableSorting: true,
        enableHiding: false,

        meta: {
          headerTitle: "ID",
          skeleton: <Skeleton className="h-7 w-12" />,
        },
      },

      // DEPARTMENT NAME
      {
        accessorKey: "name",
        id: "name",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Department"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.name || "-"}
          </span>
        ),

        size: 220,
        enableSorting: true,
        // enableHiding: false,

        meta: {
          headerTitle: "Department",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },

      // DESCRIPTION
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
            <span
              className="block max-w-[220px] truncate"
              title={value}
            >
              {value}
            </span>
          );
        },

        size: 220,
        enableSorting: true,

        meta: {
          headerTitle: "Description",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },

      // DEPARTMENT EMAIL
      {
        accessorKey: "departmentEmail",
        id: "departmentEmail",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Department Email"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <span
            className="block max-w-[220px] truncate"
            title={row.original.departmentEmail || "-"}
          >
            {row.original.departmentEmail || "-"}
          </span>
        ),

        size: 220,
        enableSorting: true,

        meta: {
          headerTitle: "Department Email",
          skeleton: <Skeleton className="h-7 w-40" />,
        },
      },

      // DEPARTMENT MOBILE
      {
        accessorKey: "departmentMobile",
        id: "departmentMobile",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Department Mobile"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <span>{row.original.departmentMobile || "-"}</span>
        ),

        size: 180,
        enableSorting: true,

        meta: {
          headerTitle: "Department Mobile",
          skeleton: <Skeleton className="h-7 w-32" />,
        },
      },

      // DEPARTMENT WHATSAPP
      {
        accessorKey: "departmentWhatsapp",
        id: "departmentWhatsapp",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Department WhatsApp"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <span>{row.original.departmentWhatsapp || "-"}</span>
        ),

        size: 180,
        enableSorting: true,

        meta: {
          headerTitle: "Department WhatsApp",
          skeleton: <Skeleton className="h-7 w-32" />,
        },
      },

      // ROLE
      {
        id: "roles",
        accessorFn: (row) => formatDepartmentRoles(row),

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Role"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => {
          const value = formatDepartmentRoles(row.original);

          return (
            <span
              className="block max-w-[200px] truncate"
              title={value}
            >
              {value}
            </span>
          );
        },

        size: 180,
        enableSorting: false,

        meta: {
          headerTitle: "Role",
          skeleton: <Skeleton className="h-7 w-28" />,
        },
      },

      // STAFF
      {
        id: "staff",
        accessorFn: (row) => formatDepartmentStaff(row),

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Staff"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => {
          const value = formatDepartmentStaff(row.original);

          return (
            <span
              className="block max-w-[240px] truncate"
              title={value}
            >
              {value}
            </span>
          );
        },

        size: 220,
        enableSorting: false,

        meta: {
          headerTitle: "Staff",
          skeleton: <Skeleton className="h-7 w-36" />,
        },
      },

      // STATUS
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

      // DEFAULT
      {
        accessorKey: "isDefault",
        id: "isDefault",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Default"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <Badge
            size="sm"
            appearance="light"
            variant={row.original.isDefault ? "success" : "secondary"}
          >
            {row.original.isDefault ? "Yes" : "No"}
          </Badge>
        ),

        size: 110,
        enableSorting: true,

        meta: {
          headerTitle: "Default",
          skeleton: <Skeleton className="h-7 w-16" />,
        },
      },

      // SHOW IN TICKET SECTION
      {
        accessorKey: "enableNameInTicketSection",
        id: "enableNameInTicketSection",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Show in Ticket Section"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <Badge
            size="sm"
            appearance="light"
            variant={
              row.original.enableNameInTicketSection ? "success" : "secondary"
            }
          >
            {row.original.enableNameInTicketSection ? "Yes" : "No"}
          </Badge>
        ),

        size: 180,
        enableSorting: true,

        meta: {
          headerTitle: "Show in Ticket Section",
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
          const customFields = parseCustomFields(
            row.original.customFields,
          );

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

      // CREATED DATE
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

      // CREATED BY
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
          <span>{row.original.createdByName || "-"}</span>
        ),

        size: 180,
        enableSorting: true,

        meta: {
          headerTitle: "Created By",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },

      // UPDATED DATE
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

      // UPDATED BY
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
          <span>{row.original.updatedByName || "-"}</span>
        ),

        size: 180,
        enableSorting: true,

        meta: {
          headerTitle: "Updated By",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },

      // ACTIONS
      {
        id: "actions",

        header: "Actions",

        cell: ({ row }) => {
          const department = row.original;

          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  className="h-7 w-7"
                  mode="icon"
                  variant="ghost"
                  aria-label={`Actions for ${department.name}`}
                >
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                {canView && (
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedDepartment(department);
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
                      setSelectedDepartment(department);
                      setEditDialogOpen(true);
                    }}
                  >
                    <Pencil className="mr-2 size-4" />
                    Edit
                  </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                  <DropdownMenuItem
                    onClick={() => void handleToggleDepartmentStatus(department)}
                  >
                    {department.status !== false ? (
                      <XCircle className="mr-2 size-4" />
                    ) : (
                      <CheckCircle className="mr-2 size-4" />
                    )}
                    Mark {department.status !== false ? "Inactive" : "Active"}
                  </DropdownMenuItem>
                )}

                {canDelete && (
                  <>
                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => handleDelete(department)}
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
      departments,
      selectedIds,
      bulkLoading,
      customFieldKeys,
      toggleCurrentPageSelection,
      toggleRowSelection,
      canView,
      canEdit,
      canManage,
      canDelete,
      handleToggleDepartmentStatus,
      handleDelete,
    ],
  );

  // =====================================================
  // TABLE INSTANCE
  // =====================================================

  const table = useReactTable({
    columns,
    data: departments,

    pageCount: Math.ceil(
      totalRecords / pagination.pageSize,
    ),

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
              placeholder="Search departments"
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
                Search by department name, description, email, mobile, WhatsApp, or custom fields.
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
              disabled={checkingDb}
              onClick={() => void checkDbStatus()}
              aria-label="Refresh database status"
            >
              <RefreshCw
                className={`size-4 ${checkingDb ? "animate-spin" : ""
                  }`}
              />
            </Button>
          </div>

          {/* ADD DEPARTMENT */}
          {canManage && (
            <Button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setSelectedDepartment(null);
                setEditDialogOpen(true);
              }}
            >
              <Plus className="mr-2 size-4" />
              Add Department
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
          <StoreClientFiltersSheet
            trigger={
              <Button type="button" variant="outline">
                <Funnel className="mr-2 size-4" />
                Filter
              </Button>
            }
            descriptionFilter={descriptionFilter}
            setDescriptionFilter={setDescriptionFilter}
            departmentEmailFilter={departmentEmailFilter}
            setDepartmentEmailFilter={setDepartmentEmailFilter}
            departmentMobileFilter={departmentMobileFilter}
            setDepartmentMobileFilter={setDepartmentMobileFilter}
            departmentWhatsappFilter={departmentWhatsappFilter}
            setDepartmentWhatsappFilter={setDepartmentWhatsappFilter}
            roleIdFilter={roleIdFilter}
            setRoleIdFilter={setRoleIdFilter}
            staffIdFilter={staffIdFilter}
            setStaffIdFilter={setStaffIdFilter}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            isDefaultFilter={isDefaultFilter}
            setIsDefaultFilter={setIsDefaultFilter}
            enableNameInTicketSectionFilter={enableNameInTicketSectionFilter}
            setEnableNameInTicketSectionFilter={
              setEnableNameInTicketSectionFilter
            }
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
            <h3 className="text-lg font-semibold">
              Access Denied
            </h3>

            <p className="mt-1 text-sm text-muted-foreground">
              You do not have permission to view departments.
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

      {/* =================================================
          ADD / EDIT DEPARTMENT
      ================================================= */}

      <DepartmentEditDialog
        open={editDialogOpen}
        closeDialog={() => {
          setEditDialogOpen(false);
          setSelectedDepartment(null);
        }}
        department={selectedDepartment}
        onSuccess={async (savedDepartment) => {
          const isEdit = Boolean(selectedDepartment);

          const departmentName =
            savedDepartment?.name ||
            selectedDepartment?.name ||
            "Department";

          const departmentId =
            savedDepartment?.id ||
            selectedDepartment?.id ||
            null;

          await createDepartmentNotification({
            action: isEdit ? "updated" : "created",
            title: isEdit
              ? "Department Updated"
              : "Department Created",
            message: isEdit
              ? `${departmentName} has been updated.`
              : `${departmentName} has been created.`,
            departmentId,
            departmentName,
          });

          setEditDialogOpen(false);
          setSelectedDepartment(null);

          await refreshDepartments();
          await synchrDepartment();
        }}
      />

      {/* =================================================
          VIEW DEPARTMENT
      ================================================= */}

      {selectedDepartment && (
        <DepartmentViewDialog
          open={viewDialogOpen}
          closeDialog={() => {
            setViewDialogOpen(false);
            setSelectedDepartment(null);
          }}
          department={selectedDepartment}
        />
      )}

      {/* =================================================
          DELETE DEPARTMENT
      ================================================= */}

      {selectedDepartment && (
        <DepartmentDeleteDialog
          open={deleteDialogOpen}
          closeDialog={() => {
            setDeleteDialogOpen(false);
            setSelectedDepartment(null);
          }}
          department={selectedDepartment}
          loading={deleteLoading}
          onConfirm={handleDeleteConfirm}
          onSuccess={async (deletedDepartment) => {
            const departmentName =
              deletedDepartment?.name ||
              selectedDepartment?.name ||
              "Department";

            await createDepartmentNotification({
              action: "deleted",
              title: "Department Deleted",
              message: `${departmentName} has been deleted.`,
              departmentId:
                deletedDepartment?.id || selectedDepartment?.id,
              departmentName,
            });

            setDeleteDialogOpen(false);
            setSelectedDepartment(null);

            await refreshDepartments();
            await synchrDepartment();
          }}
        />
      )}

      {/* =================================================
          BULK ACTIVE / INACTIVE / DELETE
      ================================================= */}

      <DepartmentsActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(true)}
      />

      <DepartmentsInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleBulkStatus(false)}
      />

      <DepartmentsDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => void handleConfirmBulkDelete()}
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
              <DialogTitle>Email Department</DialogTitle>
              <DialogDescription>
                Select recipients and send the department report.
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
                          (staff) => staff.email === email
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
                                  previous.filter((item) => item !== email)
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
                            selectedRecipientEmails.includes(person.email)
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
                                    (person) => person.email === email
                                  )
                              )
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
                                          (email) =>
                                            email !== person.email
                                        )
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
                    placeholder="Department Report"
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
                        Attach the department report as an Excel file (.xlsx)
                        to the email.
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
                  <ScrollArea className="h-[150px] w-full">
                    <Textarea
                      id="item-group-message"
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
                <Button type="button" variant="outline" onClick={() => setEmailDialogOpen(false)} disabled={emailSending} >
                  Cancel
                </Button>

                <Button type="submit" disabled={emailSending || staffLoading || selectedRecipientEmails.length === 0} >
                  <Mail className="mr-2 size-4" />
                  {emailSending ? "Sending Email..." : "Send Email"}
                </Button>
              </DialogFooter>
            </ScrollArea>
          </form>
        </DialogContent>
      </Dialog >
    </>
  );
};

export default DepartmentList;