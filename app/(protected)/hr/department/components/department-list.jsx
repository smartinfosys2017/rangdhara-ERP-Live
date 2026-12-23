"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";

import {
  Bookmark,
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
import ReportTemplateDialog from "./report-template-dialog";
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

const formatAssignedUsers = (department) => {
  const names = (department?.assignedUsers || [])
    .map(
      (user) =>
        user?.name ||
        [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
        user?.email ||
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

  // Column visibility tracking (used for Print / Export / Email Report)
  const [columnVisibility, setColumnVisibility] = useState({});
  const visibleColumnIdsRef = useRef([]);
  const columnLabelsRef = useRef({});

  // Right-click context menu state: { x, y, department }
  const [contextMenu, setContextMenu] = useState(null);

  // Report templates
  const [activeReportTemplate, setActiveReportTemplate] = useState(null);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportDraftFilters, setReportDraftFilters] = useState(null);
  const defaultTemplateAppliedRef = useRef(false);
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

  const synchrDepartment = useCallback(
    async ({ deleteDepartmentIds = [] } = {}) => {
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
          body: JSON.stringify(
            deleteDepartmentIds.length > 0 ? { deleteDepartmentIds } : {},
          ),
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

        window.dispatchEvent(new CustomEvent("notifications-refresh"));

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
    },
    [queryClient],
  );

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
      createdBy: Array.isArray(createdByFilter)
        ? createdByFilter.join(",")
        : createdByFilter || "",
      updatedBy: Array.isArray(updatedByFilter)
        ? updatedByFilter.join(",")
        : updatedByFilter || "",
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

  const departments = useMemo(() => data?.data || [], [data]);
  const totalRecords = Number(data?.pagination?.total || 0);

  // Saved report templates for Department
  const { data: reportTemplatesData } = useQuery({
    queryKey: ["report-templates", "Department"],
    queryFn: async () => {
      const response = await apiFetch(
        "/api/inventory/report?moduleName=Department",
      );
      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to load report templates.");
      }

      return result.data || [];
    },
    staleTime: 30000,
  });

  const reportTemplates = useMemo(
    () => reportTemplatesData || [],
    [reportTemplatesData],
  );

  // Lookup labels for active filter badges & ReportTemplateDialog
  const { data: filterUsersData } = useQuery({
    queryKey: ["inventory-filter-users"],
    queryFn: async () => {
      const response = await apiFetch("/api/inventory/filter-users");
      const result = await response.json().catch(() => ({}));
      return response.ok && result.success ? result.data || [] : [];
    },
    enabled: Boolean(
      createdByFilter.length > 0 ||
        updatedByFilter.length > 0 ||
        reportDialogOpen,
    ),
    staleTime: 60000,
  });

  const { data: rolesLookupData } = useQuery({
    queryKey: ["department-filter-roles"],
    queryFn: async () => {
      const response = await apiFetch("/api/user-management/roles?limit=1000");
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.success === false) return [];
      return Array.isArray(result) ? result : result.data || [];
    },
    enabled: Boolean(roleIdFilter || reportDialogOpen),
    staleTime: 60000,
  });

  const { data: staffLookupData } = useQuery({
    queryKey: ["department-filter-staff"],
    queryFn: async () => {
      const response = await apiFetch("/api/staff?limit=10000");
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.success === false) return [];
      if (Array.isArray(result)) return result;
      if (Array.isArray(result.data)) return result.data;
      if (Array.isArray(result.data?.staff)) return result.data.staff;
      return [];
    },
    enabled: Boolean(staffIdFilter || reportDialogOpen),
    staleTime: 60000,
  });

  const userLabels = useMemo(() => {
    const map = {};
    (filterUsersData || []).forEach((user) => {
      map[String(user.id)] = user.name || user.email || String(user.id);
    });
    return map;
  }, [filterUsersData]);

  const roleLabels = useMemo(() => {
    const map = {};
    (rolesLookupData || []).forEach((role) => {
      map[String(role.id)] = role.name || String(role.id);
    });
    return map;
  }, [rolesLookupData]);

  const staffLabels = useMemo(() => {
    const map = {};
    (staffLookupData || []).forEach((person) => {
      map[String(person.id)] =
        person.name ||
        person.fullName ||
        [person.firstName, person.lastName].filter(Boolean).join(" ") ||
        person.email ||
        String(person.id);
    });
    return map;
  }, [staffLookupData]);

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
        createdBy: Array.isArray(createdByFilter)
          ? createdByFilter.join(",")
          : createdByFilter || "",
        updatedBy: Array.isArray(updatedByFilter)
          ? updatedByFilter.join(",")
          : updatedByFilter || "",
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
  // COLUMN VALUE RESOLVER (USED BY EXPORT & PRINT)
  // =====================================================

  const getDepartmentColumnValue = useCallback((department, columnId) => {
    if (columnId.startsWith("customFields.")) {
      const key = columnId.slice("customFields.".length);
      return formatCustomFieldValue(parseCustomFields(department.customFields)[key]);
    }

    switch (columnId) {
      case "id":
        return department.id ?? "";
      case "name":
        return department.name || "-";
      case "parentName":
        return (
          department.parentName ||
          (department.parentId ? "-" : "Root (No Parent)")
        );
      case "description":
        return department.description || "-";
      case "departmentEmail":
        return department.departmentEmail || "-";
      case "departmentMobile":
        return department.departmentMobile || "-";
      case "departmentWhatsapp":
        return department.departmentWhatsapp || "-";
      case "assignedUsers":
        return formatAssignedUsers(department);
      case "roles":
        return formatDepartmentRoles(department);
      case "staff":
        return formatDepartmentStaff(department);
      case "status":
        return department.status !== false ? "Active" : "Inactive";
      case "isDefault":
        return department.isDefault ? "Yes" : "No";
      case "enableNameInTicketSection":
        return department.enableNameInTicketSection ? "Yes" : "No";
      case "createdAt":
        return formatDate(department.createdAt);
      case "createdByName":
        return department.createdByName || "-";
      case "updatedAt":
        return formatDate(department.updatedAt);
      case "updatedByName":
        return department.updatedByName || "-";
      default:
        return "-";
    }
  }, []);

  // =====================================================
  // PRINT REPORT (RESPECTS VISIBLE COLUMNS)
  // =====================================================

  const handlePrintDepartments = useCallback(async () => {
    try {
      const items = await getDepartmentReportRows();

      if (!items.length) {
        showErrorToast("No departments available to print.");
        return;
      }

      const reportColumns = visibleColumnIdsRef.current.map((id) => ({
        id,
        label: columnLabelsRef.current[id] || id,
      }));

      if (!reportColumns.length) {
        showErrorToast("Please select at least one visible column to print.");
        return;
      }

      const tableHeaders = reportColumns
        .map((col) => `<th>${escapeHtml(col.label)}</th>`)
        .join("");

      const tableRows = items
        .map((department) => {
          const cells = reportColumns
            .map((col) => {
              const value = getDepartmentColumnValue(department, col.id);
              return `<td>${escapeHtml(value)}</td>`;
            })
            .join("");

          return `<tr>${cells}</tr>`;
        })
        .join("");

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

            .report-info {
              color: #555;
              font-size: 12px;
              margin: 2px 0;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 20px;
            }

            th, td {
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

              th, td {
                font-size: 10px;
              }
            }
          </style>
        </head>
        <body>
          <h1>Departments Report</h1>
          <p class="report-info">Generated: ${escapeHtml(new Date().toLocaleString("en-IN"))}</p>
          <p class="report-info">Total Records: ${items.length}</p>

          <table>
            <thead>
              <tr>${tableHeaders}</tr>
            </thead>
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
      console.error("DEPARTMENT PRINT ERROR:", error);
      showErrorToast(error.message || "Print failed.");
    }
  }, [getDepartmentReportRows, getDepartmentColumnValue]);

  // =====================================================
  // EXPORT (XLSX / CSV / XLS / PDF - RESPECTS VISIBLE COLUMNS)
  // =====================================================

  const handleExportFile = useCallback(
    async (format = "xlsx") => {
      const normalizedFormat = String(format || "xlsx").toLowerCase();

      if (normalizedFormat === "pdf") {
        await handlePrintDepartments();
        return;
      }

      if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
        showErrorToast("Unsupported export format.");
        return;
      }

      try {
        toast.loading("Preparing export...", { id: "department-export" });

        const items = await getDepartmentReportRows();

        if (!items.length) {
          toast.dismiss("department-export");
          showErrorToast("No departments available to export.");
          return;
        }

        const reportColumns = visibleColumnIdsRef.current.map((id) => ({
          id,
          label: columnLabelsRef.current[id] || id,
        }));

        if (!reportColumns.length) {
          toast.dismiss("department-export");
          showErrorToast("Please select at least one visible column to export.");
          return;
        }

        const headers = reportColumns.map((col) => col.label);
        const dataRows = items.map((department) =>
          reportColumns.map((col) =>
            getDepartmentColumnValue(department, col.id),
          ),
        );

        const worksheet = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
        worksheet["!cols"] = reportColumns.map((col) => ({
          wch: Math.min(Math.max(String(col.label).length + 4, 16), 45),
        }));

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Departments");

        const date = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `departments-${date}.${normalizedFormat}`, {
          bookType: normalizedFormat === "xls" ? "biff8" : normalizedFormat,
        });

        toast.dismiss("department-export");
        showSuccessToast(`Exported ${items.length} department(s).`);
      } catch (error) {
        console.error("DEPARTMENT EXPORT ERROR:", error);
        toast.dismiss("department-export");
        showErrorToast(error.message || "Export failed.");
      }
    },
    [getDepartmentReportRows, getDepartmentColumnValue, handlePrintDepartments],
  );

  const handleExportExcel = useCallback(
    () => handleExportFile("xlsx"),
    [handleExportFile],
  );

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

      const button = event.target.closest(
        "#Print, #Export, #ExportExcel, #ExportCSV, #ExportXLS, #ExportPDF, #Email",
      );

      if (!button) return;

      // Prevent these handlers from running on unrelated pages.
      if (!window.location.pathname.includes("/department")) return;

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrintDepartments();
          break;

        case "Export":
        case "ExportExcel":
          event.preventDefault();
          void handleExportExcel();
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
  }, [
    handlePrintDepartments,
    handleExportExcel,
    handleExportFile,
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
          visibleColumns: visibleColumnIdsRef.current,
          columnLabels: columnLabelsRef.current,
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
      await synchrDepartment({
        deleteDepartmentIds: [String(selectedDepartment.id)],
      });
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
      await synchrDepartment({ deleteDepartmentIds: idsToDelete });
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
  // SHARED ROW ACTION ITEMS (ACTION MENU & RIGHT-CLICK)
  // =====================================================

  const hasRowActions = canView || canEdit || canManage || canDelete;

  const renderRowActionItems = useCallback(
    (department) => (
      <>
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
      </>
    ),
    [canView, canEdit, canManage, canDelete, handleToggleDepartmentStatus, handleDelete],
  );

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

      // PARENT DEPARTMENT
      {
        accessorKey: "parentName",
        id: "parentName",

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Parent Department"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => (
          <span className="font-medium">
            {row.original.parentName ||
              (row.original.parentId ? "-" : "Root (No Parent)")}
          </span>
        ),

        size: 200,
        enableSorting: false,

        meta: {
          headerTitle: "Parent Department",
          skeleton: <Skeleton className="h-7 w-36" />,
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

      // ASSIGN USERS
      {
        id: "assignedUsers",
        accessorFn: (row) => formatAssignedUsers(row),

        header: ({ column }) => (
          <DataGridColumnHeader
            title="Assign Users"
            column={column}
            visibility
          />
        ),

        cell: ({ row }) => {
          const value = formatAssignedUsers(row.original);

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
          headerTitle: "Assign Users",
          skeleton: <Skeleton className="h-7 w-36" />,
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
                {renderRowActionItems(department)}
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
      renderRowActionItems,
    ],
  );

  // =====================================================
  // VISIBLE COLUMNS & LABELS (USED BY PRINT / EXPORT / EMAIL / TEMPLATES)
  // =====================================================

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

  // =====================================================
  // REPORT TEMPLATES & ACTIVE FILTER BADGES
  // =====================================================

  const applyReportTemplate = useCallback(
    (template, { silent = false } = {}) => {
      if (!template) return;

      const filters = template.filterOptions || {};
      const nextSearch = String(filters.search ?? filters.query ?? "").trim();

      setSearchInput(nextSearch);
      setSearchQuery(nextSearch);
      setDescriptionFilter(filters.description || "");
      setDepartmentEmailFilter(filters.departmentEmail || "");
      setDepartmentMobileFilter(filters.departmentMobile || "");
      setDepartmentWhatsappFilter(filters.departmentWhatsapp || "");
      setRoleIdFilter(filters.roleId || "");
      setStaffIdFilter(filters.staffId || "");
      setStatusFilter(filters.status || "all");
      setIsDefaultFilter(filters.isDefault || "");
      setEnableNameInTicketSectionFilter(
        filters.enableNameInTicketSection || "",
      );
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
      }

      setPagination((prev) =>
        prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
      );
      setActiveReportTemplate(template);

      if (!silent) {
        showSuccessToast(`Applied template: ${template.name}`);
      }
    },
    [columns],
  );

  // Auto-apply default template once when templates load.
  useEffect(() => {
    if (defaultTemplateAppliedRef.current || !reportTemplates.length) {
      return;
    }
    const defaultTemplate = reportTemplates.find((tpl) => tpl.isDefault);
    if (defaultTemplate) {
      defaultTemplateAppliedRef.current = true;
      applyReportTemplate(defaultTemplate, { silent: true });
    }
  }, [reportTemplates, applyReportTemplate]);

  const activeFilterBadges = useMemo(() => {
    const badges = [];
    const rangeLabel = (from, to) => `${from || "Any"} - ${to || "Any"}`;

    if (searchQuery) {
      badges.push({ key: "search", label: `Search: ${searchQuery}` });
    }
    if (statusFilter && statusFilter !== "all") {
      badges.push({
        key: "status",
        label: `Status: ${statusFilter === "active" ? "Active" : "Inactive"}`,
      });
    }
    if (descriptionFilter) {
      badges.push({
        key: "description",
        label: `Description: ${descriptionFilter}`,
      });
    }
    if (departmentEmailFilter) {
      badges.push({
        key: "departmentEmail",
        label: `Email: ${departmentEmailFilter}`,
      });
    }
    if (departmentMobileFilter) {
      badges.push({
        key: "departmentMobile",
        label: `Mobile: ${departmentMobileFilter}`,
      });
    }
    if (departmentWhatsappFilter) {
      badges.push({
        key: "departmentWhatsapp",
        label: `WhatsApp: ${departmentWhatsappFilter}`,
      });
    }
    if (roleIdFilter) {
      badges.push({
        key: "roleId",
        label: `Role: ${roleLabels[roleIdFilter] || roleIdFilter}`,
      });
    }
    if (staffIdFilter) {
      badges.push({
        key: "staffId",
        label: `Staff: ${staffLabels[staffIdFilter] || staffIdFilter}`,
      });
    }
    if (isDefaultFilter === "true" || isDefaultFilter === "false") {
      badges.push({
        key: "isDefault",
        label: `Default: ${isDefaultFilter === "true" ? "Yes" : "No"}`,
      });
    }
    if (
      enableNameInTicketSectionFilter === "true" ||
      enableNameInTicketSectionFilter === "false"
    ) {
      badges.push({
        key: "enableNameInTicketSection",
        label: `Ticket Section: ${enableNameInTicketSectionFilter === "true" ? "Yes" : "No"}`,
      });
    }
    if (createdFrom || createdTo) {
      badges.push({
        key: "createdDate",
        label: `Created Date: ${rangeLabel(createdFrom, createdTo)}`,
      });
    }
    if (createdByFilter.length > 0) {
      const names = createdByFilter.map((id) => userLabels[id] || id).join(", ");
      badges.push({ key: "createdBy", label: `Created By: ${names}` });
    }
    if (updatedFrom || updatedTo) {
      badges.push({
        key: "updatedDate",
        label: `Updated Date: ${rangeLabel(updatedFrom, updatedTo)}`,
      });
    }
    if (updatedByFilter.length > 0) {
      const names = updatedByFilter.map((id) => userLabels[id] || id).join(", ");
      badges.push({ key: "updatedBy", label: `Updated By: ${names}` });
    }

    return badges;
  }, [
    searchQuery,
    statusFilter,
    descriptionFilter,
    departmentEmailFilter,
    departmentMobileFilter,
    departmentWhatsappFilter,
    roleIdFilter,
    staffIdFilter,
    isDefaultFilter,
    enableNameInTicketSectionFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
    userLabels,
    roleLabels,
    staffLabels,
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
      case "description":
        setDescriptionFilter("");
        break;
      case "departmentEmail":
        setDepartmentEmailFilter("");
        break;
      case "departmentMobile":
        setDepartmentMobileFilter("");
        break;
      case "departmentWhatsapp":
        setDepartmentWhatsappFilter("");
        break;
      case "roleId":
        setRoleIdFilter("");
        break;
      case "staffId":
        setStaffIdFilter("");
        break;
      case "isDefault":
        setIsDefaultFilter("");
        break;
      case "enableNameInTicketSection":
        setEnableNameInTicketSectionFilter("");
        break;
      case "createdDate":
        setCreatedFrom("");
        setCreatedTo("");
        break;
      case "createdBy":
        setCreatedByFilter([]);
        break;
      case "updatedDate":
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
    setDescriptionFilter("");
    setDepartmentEmailFilter("");
    setDepartmentMobileFilter("");
    setDepartmentWhatsappFilter("");
    setRoleIdFilter("");
    setStaffIdFilter("");
    setStatusFilter("all");
    setIsDefaultFilter("");
    setEnableNameInTicketSectionFilter("");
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

  // Right-click on a body row -> open actions menu at the cursor
  const handleRowContextMenu = useCallback(
    (event) => {
      if (!hasRowActions) return;

      // Only react to body rows; header right-click keeps the browser default.
      const tr = event.target.closest("tbody tr");
      if (!tr) return;

      const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
      const department = departments[rowIndex];
      if (!department) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, department });
    },
    [hasRowActions, departments],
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
            onSaveReportTemplate={(draftFilters) => {
              setReportDraftFilters(draftFilters);
              setReportDialogOpen(true);
            }}
          />

        </div>

        {/* FILTER OPTIONS VIEW ABOVE LISTING TABLE */}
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

      {/* =================================================
          RIGHT-CLICK CONTEXT MENU
      ================================================= */}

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
            {renderRowActionItems(contextMenu.department)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* =================================================
          SAVE AS REPORT TEMPLATE
      ================================================= */}

      <ReportTemplateDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        moduleName="Department"
        filterOptions={
          reportDraftFilters || {
            search: searchQuery,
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
          }
        }
        columns={visibleColumnIds}
        columnLabels={columnLabels}
        sortBy={sorting}
        activeTemplate={activeReportTemplate}
        userLabels={userLabels}
        roleLabels={roleLabels}
        staffLabels={staffLabels}
        onSaved={(savedTemplate) => {
          queryClient.invalidateQueries({
            queryKey: ["report-templates", "Department"],
          });
          if (savedTemplate) {
            applyReportTemplate(savedTemplate, { silent: true });
            setActiveReportTemplate(savedTemplate);
          }
        }}
      />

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

          // Keep the Add modal open after saving; only close in Edit mode.
          if (isEdit) {
            setEditDialogOpen(false);
            setSelectedDepartment(null);
          }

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
            await synchrDepartment({
              deleteDepartmentIds: [
                String(deletedDepartment?.id || selectedDepartment?.id),
              ].filter(Boolean),
            });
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