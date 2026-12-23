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
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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

import ProductTypeAddDialog from "./product-type-add-dialog";
import ProductTypeEditDialog from "./product-type-edit-dialog";
import ProductTypeViewDialog from "./product-type-view-dialog";
import ProductTypeDeleteDialog from "./product-type-delete-dialog";
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";
import ProductTypesActiveDialog from "./product-types-active-dialog";
import ProductTypesInactiveDialog from "./product-types-inactive-dialog";
import ProductTypesDeleteDialog from "./product-types-delete-dialog";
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
const createProductTypeNotification = async ({
  action,
  title,
  message,
  ProductTypeId = null,
  ProductTypeName = null,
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
          ProductTypeId !== null && ProductTypeId !== undefined
            ? String(ProductTypeId)
            : null,
        entityType: "product_type",
        entityName: ProductTypeName || "Item Condition",
        url: "/inventory/product_type",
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
    console.error("Item Condition NOTIFICATION ERROR", error);
    return null;
  }
};

const getProductTypeName = (item) => item?.ProductType || "";

const isActiveStatus = (value) =>
  value === true || value === 1 || value === "1" || value === "true";

const escapeHtml = (value) =>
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
const getCreatedByName = (item) =>
  item?.createdBy?.name ||
  item?.createdByName ||
  item?.createdByUser?.name ||
  item?.createbyUser?.name ||
  "-";

const getUpdatedByName = (item) =>
  item?.updatedBy?.name ||
  item?.updatedByName ||
  item?.updatedByUser?.name ||
  item?.updatebyUser?.name ||
  "-";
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
const ProductTypeList = () => {
  const queryClient = useQueryClient();
  const { data: session } = useSession();

  const userPermissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  const canView = can("product_type.view", userPermissions);
  const canManage = can("product_type.manage", userPermissions);
  const canEdit = can("product_type.edit", userPermissions);
  const canDelete = can("product_type.delete", userPermissions);

  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [sorting, setSorting] = useState([{ id: "ProductType", desc: false }]);
  const [columnVisibility, setColumnVisibility] = useState({});
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [createdByFilter, setCreatedByFilter] = useState("");
  const [updatedByFilter, setUpdatedByFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  // Right-click row context menu
  const [contextMenu, setContextMenu] = useState(null); // { x, y, item }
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

  const [selectedProductType, setSelectedProductType] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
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
  const refreshProductTypes = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["product-type"],
    });
  }, [queryClient]);

  const syncInventoryProductType = useCallback(async () => {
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
        throw new Error(result?.message || "Inventory sync failed");
      }

      window.dispatchEvent(new CustomEvent("notifications-refresh"));

      return result;
    } catch (error) {
      console.error("Item Condition SYNC ERROR", error);
      showErrorToast(error.message || "Inventory sync failed");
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

  const fetchProductType = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(pagination.pageIndex + 1),
      limit: String(pagination.pageSize),
      query: searchQuery || "",
      status: statusFilter || "all",
      createdFrom: createdFrom || "",
      createdTo: createdTo || "",
      updatedFrom: updatedFrom || "",
      updatedTo: updatedTo || "",
      createdBy: createdByFilter || "",
      updatedBy: updatedByFilter || "",
      sort: sorting?.[0]?.id || "createdAt",
      dir: sorting?.[0]?.desc ? "desc" : "asc",
    });

    const response = await apiFetch(
      `/api/inventory/product-type?${params.toString()}`,
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Failed loading Item Condition");
    }

    return result;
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
    sorting,
  ]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      "product-type",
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
    queryFn: fetchProductType,
    staleTime: 0,
  });

  const productTypes = data?.data || [];
  const totalRecords = Number(data?.pagination?.total || 0);
  // ===================================================
  // SAVED REPORT TEMPLATES
  // ===================================================

  const { data: reportTemplatesData, isLoading: reportTemplatesLoading } =
    useQuery({
      queryKey: ["report-templates", "Item Condition"],
      queryFn: async () => {
        const response = await apiFetch(
          "/api/inventory/report?moduleName=Item Condition",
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
      reportDialogOpen || createdByFilter || updatedByFilter,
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

    productTypes.forEach((location) => {
      const customFields = parseCustomFields(location.customFields);

      Object.keys(customFields).forEach((key) => {
        keys.add(key);
      });
    });

    return Array.from(keys);
  }, [productTypes]);
  const currentPageIds = useMemo(
    () => productTypes.map((item) => String(item.id)),
    [productTypes],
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

  // Clear selected rows when the result set or page changes. 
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
  ]);

  const handleSearch = useCallback(
    (event) => {
      event?.preventDefault();

      setPagination((previous) => ({
        ...previous,
        pageIndex: 0,
      }));

      setSearchQuery(searchInput.trim());
    },
    [searchInput],
  );

  const clearFilters = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("all");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setSelectedIds([]);

    setPagination((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  }, []);

  const getProductTypeReportRows = useCallback(async () => {
    if (selectedIds.length > 0) {
      const selectedSet = new Set(selectedIds.map(String));

      // The table contains only the current page. Fetch matching
      // records across all pages so selections on other pages work.
      const params = new URLSearchParams({
        page: "1",
        limit: "10000",
        query: searchQuery || "",
        status: statusFilter || "all",
        createdFrom: createdFrom || "",
        createdTo: createdTo || "",
        updatedFrom: updatedFrom || "",
        updatedTo: updatedTo || "",
        createdBy: createdByFilter || "",
        updatedBy: updatedByFilter || "",
        sort: sorting?.[0]?.id || "createdAt",
        dir: sorting?.[0]?.desc ? "desc" : "asc",
      });

      const response = await apiFetch(
        `/api/inventory/product-type?${params.toString()}`,
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed loading report records");
      }

      return (result.data || []).filter((item) =>
        selectedSet.has(String(item.id)),
      );
    }

    const params = new URLSearchParams({
      page: "1",
      limit: "10000",
      query: searchQuery,
      status: statusFilter,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
      createdBy: createdByFilter || "",
      updatedBy: updatedByFilter || "",
      sort: sorting?.[0]?.id || "createdAt",
      dir: sorting?.[0]?.desc ? "desc" : "asc",
    });

    const response = await apiFetch(
      `/api/inventory/product-type?${params.toString()}`,
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Failed loading report records");
    }

    return result.data || [];
  }, [
    selectedIds,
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

  const filteredStaffList = useMemo(() => {
    const query = recipientSearch.trim().toLowerCase();

    if (!query) return staffList;

    return staffList.filter(
      (person) =>
        person.name.toLowerCase().includes(query) ||
        person.email.toLowerCase().includes(query),
    );
  }, [staffList, recipientSearch]);

  const allFilteredStaffSelected =
    filteredStaffList.length > 0 &&
    filteredStaffList.every((person) =>
      selectedRecipientEmails.includes(person.email),
    );

  const toggleAllFilteredStaff = useCallback(() => {
    setSelectedRecipientEmails((previous) => {
      if (allFilteredStaffSelected) {
        const filteredEmails = new Set(
          filteredStaffList.map((person) => person.email),
        );

        return previous.filter((email) => !filteredEmails.has(email));
      }

      return [
        ...new Set([
          ...previous,
          ...filteredStaffList.map((person) => person.email),
        ]),
      ];
    });
  }, [allFilteredStaffSelected, filteredStaffList]);

  const toggleRecipient = useCallback((email) => {
    setSelectedRecipientEmails((previous) =>
      previous.includes(email)
        ? previous.filter((item) => item !== email)
        : [...previous, email],
    );
  }, []);

  const removeRecipient = useCallback((email) => {
    setSelectedRecipientEmails((previous) =>
      previous.filter((item) => item !== email),
    );
  }, []);
  const handleOpenEmailDialog = useCallback(() => {
    setSelectedRecipientEmails([]);
    setRecipientSearch("");
    setAttachExcel(true);
    setEmailSubject("Item Condition Report");

    setEmailMessage(
      [
        "Dear Team,",
        "",
        "Please find the Item Condition report for your review.",
        "",
        "The report includes the item condition name, description, status, and creation and update dates.",
        "",
        "Please review the information and let us know if any corrections are required.",
        "",
      ].join("\n"),
    );

    setEmailDialogOpen(true);
  }, []);

  const handleSendEmail = async () => {
    if (!selectedRecipientEmails.length) {
      showErrorToast("Please select at least one recipient.");
      return;
    }

    if (!emailSubject.trim() || !emailMessage.trim()) {
      showErrorToast("Please enter the email subject and message.");
      return;
    }

    try {
      setEmailSending(true);

      const response = await fetch("/api/inventory/product-type/email-report", {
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

          visibleColumns: visibleColumnIds,
          columnLabels,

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

          sorting,
        }),
      });

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.error || result.message || "Failed to send email.",
        );
      }

      showSuccessToast(
        attachExcel
          ? "Email sent successfully with the Excel attachment."
          : "Email sent successfully.",
      );

      setEmailDialogOpen(false);
    } catch (error) {
      console.error("Item Condition EMAIL ERROR", error);

      showErrorToast(error.message || "Unable to send email.");
    } finally {
      setEmailSending(false);
    }
  };

  // =======================================================
  // SINGLE DELETE
  // =======================================================

  const handleDelete = useCallback((item) => {
    setSelectedProductType(item);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!selectedProductType?.id) return;

    try {
      setDeleteLoading(true);

      const response = await apiFetch("/api/inventory/product-type", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedProductType.id,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Delete failed");
      }

      showSuccessToast("Item Condition deleted successfully");

      await createProductTypeNotification({
        action: "deleted",
        title: "Item Condition Deleted",
        message: `${getProductTypeName(selectedProductType)} Item Condition has been deleted.`,
        ProductTypeId: selectedProductType.id,
        ProductTypeName: getProductTypeName(selectedProductType),
      });

      setDeleteDialogOpen(false);
      setSelectedIds((previous) =>
        previous.filter((id) => id !== String(selectedProductType.id)),
      );
      setSelectedProductType(null);

      await refreshProductTypes();
      await syncInventoryProductType();
    } catch (error) {
      console.error("Item Condition  DELETE ERROR", error);
      showErrorToast(error.message || "Delete failed");
    } finally {
      setDeleteLoading(false);
    }
  }, [selectedProductType, refreshProductTypes, syncInventoryProductType]);

  const getExistingProductTypeNames = useCallback(async () => {
    const params = new URLSearchParams({
      page: "1",
      limit: "10000",
      sort: "createdAt",
      dir: "desc",
    });

    const response = await apiFetch(
      `/api/inventory/product-type?${params.toString()}`,
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Unable to check existing item condition.");
    }

    return new Set(
      (result.data || []).map((item) =>
        String(item.ProductType || "")
          .trim()
          .toLowerCase(),
      ),
    );
  }, []);

  const handleCopyProductType = useCallback(
    async (item) => {
      try {
        const originalName = String(item.ProductType || "").trim();

        if (!originalName) {
          showErrorToast("The original item condition name is empty.");
          return;
        }

        const existingNames = await getExistingProductTypeNames();

        let copiedName = `${originalName} (Copy)`;
        let counter = 2;

        while (existingNames.has(copiedName.toLowerCase())) {
          copiedName = `${originalName} (Copy ${counter})`;
          counter += 1;
        }

        setCopySourceItem(item);
        setCopyProductType(copiedName);
        setCopyDescription(item.Description || "");
        setCopyDialogOpen(true);
      } catch (error) {
        console.error("OPEN COPY DIALOG ERROR", error);
        showErrorToast(error.message || "Unable to open copy dialog.");
      }
    },
    [getExistingProductTypeNames],
  );

  const handleConfirmCopyProductType = useCallback(async () => {
    if (!copySourceItem?.id) {
      showErrorToast("Please select an item condition to copy.");
      return;
    }

    const finalName = copyProductType.trim();

    if (!finalName) {
      showErrorToast("Please enter an item condition name.");
      return;
    }

    try {
      setCopyLoading(true);

      const existingNames = await getExistingProductTypeNames();

      if (existingNames.has(finalName.toLowerCase())) {
        showErrorToast("This item condition already exists. Please use another name.");
        return;
      }

      const response = await apiFetch("/api/inventory/product-type", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ProductType: finalName,
          Description: copyDescription.trim(),
          status: isActiveStatus(copySourceItem.status),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to copy item condition.");
      }

      const createdItem = result.data || {};

      showSuccessToast("Item Condition copied successfully.");

      await createProductTypeNotification({
        action: "created",
        title: "Item Condition Copied",
        message: `${finalName} was copied from ${getProductTypeName(copySourceItem)}.`,
        ProductTypeId: createdItem.id,
        ProductTypeName: finalName,
      });

      setCopyDialogOpen(false);
      setCopySourceItem(null);
      setCopyProductType("");
      setCopyDescription("");

      await refreshProductTypes();
      await syncInventoryProductType();
    } catch (error) {
      console.error("Item Condition COPY ERROR", error);
      showErrorToast(error.message || "Copy failed.");
    } finally {
      setCopyLoading(false);
    }
  }, [
    copySourceItem,
    copyProductType,
    copyDescription,
    getExistingProductTypeNames,
    refreshProductTypes,
    syncInventoryProductType,
  ]);

  const handleToggleProductTypeStatus = useCallback(
    async (item) => {
      const nextStatus = !isActiveStatus(item.status);

      try {
        const response = await apiFetch("/api/inventory/product-type", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: item.id,
            status: nextStatus,
          }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Status update failed");
        }

        showSuccessToast(
          `${getProductTypeName(item)} marked ${nextStatus ? "active" : "inactive"}`,
        );

        await refreshProductTypes();
        await syncInventoryProductType();
      } catch (error) {
        console.error("Item Condition STATUS ERROR", error);
        showErrorToast(error.message || "Status update failed");
      }
    },
    [refreshProductTypes, syncInventoryProductType],
  );

  const handleBulkStatus = useCallback(
    async (status) => {
      if (!selectedIds.length) {
        showErrorToast("Select at least one item condition");
        return;
      }

      if (!(canManage || canEdit)) {
        showErrorToast("You do not have permission to change item condition status");
        return;
      }

      const idsToUpdate = [...selectedIds];

      try {
        setBulkLoading(true);

        const response = await apiFetch("/api/inventory/product-type", {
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
            "Bulk status update failed. Your API must support ids.",
          );
        }

        showSuccessToast(
          `${result.count ?? idsToUpdate.length} item condition(s) marked ${status ? "active" : "inactive"}`,
        );

        setActiveDialogOpen(false);
        setInactiveDialogOpen(false);
        setSelectedIds([]);

        await refreshProductTypes();
        await syncInventoryProductType();
      } catch (error) {
        console.error("BULK Item Condition STATUS ERROR", error);
        showErrorToast(error.message || "Bulk status update failed");
      } finally {
        setBulkLoading(false);
      }
    },
    [
      selectedIds,
      canManage,
      canEdit,
      refreshProductTypes,
      syncInventoryProductType,
    ],
  );

  const handleBulkDelete = useCallback(() => {
    if (!selectedIds.length) {
      showErrorToast("Please select at least one item condition to delete.");
      return;
    }

    if (!canDelete) {
      showErrorToast("You do not have permission to delete item condition.");
      return;
    }

    setShowDeleteDialog(true);
  }, [selectedIds, canDelete]);

  const handleConfirmBulkDelete = useCallback(async () => {
    if (isDeleting || !selectedIds.length) {
      return;
    }

    const idsToDelete = [...selectedIds];

    try {
      setIsDeleting(true);

      const response = await apiFetch("/api/inventory/product-type", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ids: idsToDelete,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to delete selected item condition.",
        );
      }

      showSuccessToast(
        result.message ||
        `${idsToDelete.length} item condition(s) deleted successfully.`,
      );

      setShowDeleteDialog(false);
      setBulkDeleteDialogOpen(false);
      setSelectedIds([]);

      await refreshProductTypes();
      await syncInventoryProductType();
    } catch (error) {
      console.error("BULK Item Condition DELETE ERROR", error);

      showErrorToast(error.message || "Failed to delete selected item condition.");
    } finally {
      setIsDeleting(false);
    }
  }, [selectedIds, isDeleting, refreshProductTypes, syncInventoryProductType]);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await checkDbStatus();
      await syncInventoryProductType();
      await refreshProductTypes();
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
  }, [checkDbStatus, syncInventoryProductType, refreshProductTypes]);

  useEffect(() => {
    checkDbStatus();

    const interval = setInterval(checkDbStatus, 30000);

    return () => clearInterval(interval);
  }, [checkDbStatus]);
  // Shared menu items: used by both the "..." button menu and the right-click menu
  const renderRowActionItems = useCallback(
    (item) => (
      <>
        {canView && (
          <DropdownMenuItem
            onClick={() => {
              setSelectedProductType(item);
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
              setSelectedProductType(item);
              setEditDialogOpen(true);
            }}
          >
            <Pencil className="mr-2 size-4" />
            Edit
          </DropdownMenuItem>
        )}

        {(canManage || canEdit) && (
          <>
            <DropdownMenuItem
              onClick={() => handleCopyProductType(item)}
            >
              <Copy className="mr-2 size-4" />
              Copy
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => handleToggleProductTypeStatus(item)}
            >
              {isActiveStatus(item.status) ? (
                <XCircle className="mr-2 size-4" />
              ) : (
                <CheckCircle className="mr-2 size-4" />
              )}
              Mark {isActiveStatus(item.status) ? "Inactive" : "Active"}
            </DropdownMenuItem>
          </>
        )}

        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive"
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
      handleCopyProductType,
      handleToggleProductTypeStatus,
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
            disabled={!productTypes.length || bulkLoading}
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const id = String(item.id);

          return (
            <Checkbox
              aria-label={`Select ${getProductTypeName(item)}`}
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
          <span>
            #{row.original?.id ? String(row.original.id).substring(0, 8) : "-"}
          </span>
        ),
        size: 120,
        enableSorting: false,
        enableHiding: true,
        meta: {
          headerTitle: "ID",
          skeleton: <Skeleton className="h-7 w-12" />,
        },
      },
      {
        accessorKey: "ProductType",
        id: "ProductType",
        header: ({ column }) => (
          <DataGridColumnHeader title="Item Condition" column={column} visibility />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original?.ProductType || "-"}
          </span>
        ),
        size: 250,
        enableSorting: true,
        meta: {
          headerTitle: "Item Condition",
          skeleton: <Skeleton className="h-7 w-40" />,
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
          <span className="block max-w-[350px] truncate">
            {row.original?.Description || "-"}
          </span>
        ),
        size: 300,
        enableSorting: true,
        meta: {
          headerTitle: "Description",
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
          const active = isActiveStatus(row.original?.status);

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
        size: 120,
        enableSorting: true,
        meta: {
          headerTitle: "Status",
          skeleton: <Skeleton className="h-7 w-20" />,
        },
      },
      {
        accessorKey: "isDefault",
        id: "isDefault",
        header: "Default",
        cell: ({ row }) => <span>{row.original.isDefault ? "Yes" : "No"}</span>,
        size: 100,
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
          <DataGridColumnHeader
            title="Created Date"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => {
          const value = row.original?.createdAt;

          if (!value) return "-";

          const date = new Date(value);

          return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
        },
        size: 160,
        enableSorting: true,
        meta: {
          headerTitle: "Created Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },
      {
        accessorKey: "createdBy",
        id: "createdBy",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Created By"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original?.createdBy?.name ||
              row.original?.createdByName ||
              row.original?.createdBy ||
              "-"}
          </span>
        ),
        size: 180,
        enableSorting: false,
        meta: {
          headerTitle: "Created By",
          skeleton: <Skeleton className="h-7 w-28" />,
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
        cell: ({ row }) => {
          const value = row.original?.updatedAt;

          if (!value) return "-";

          const date = new Date(value);

          return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
        },
        size: 160,
        enableSorting: true,
        meta: {
          headerTitle: "Updated Date",
          skeleton: <Skeleton className="h-7 w-24" />,
        },
      },

      {
        accessorKey: "updatedBy",
        id: "updatedBy",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Updated By"
            column={column}
            visibility
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium">
            {row.original?.updatedBy?.name ||
              row.original?.updatedByName ||
              row.original?.updatedBy ||
              "-"}
          </span>
        ),
        size: 180,
        enableSorting: false,
        meta: {
          headerTitle: "Updated By",
          skeleton: <Skeleton className="h-7 w-28" />,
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
                  aria-label={`Actions for ${getProductTypeName(item)}`}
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
        size: 80,
        enableSorting: false,
        enableHiding: false,
        meta: {
          skeleton: <Skeleton className="size-5" />,
        },
      },
    ],
    [
      allCurrentPageSelected,
      productTypes.length,
      selectedIds,
      bulkLoading,
      toggleCurrentPageSelection,
      toggleRowSelection,
      customFieldKeys,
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
  const getProductTypeColumnValue = useCallback((item, columnId) => {
    if (columnId.startsWith("customFields.")) {
      const key = columnId.slice("customFields.".length);
      const customFields = parseCustomFields(item.customFields);

      return formatCustomFieldValue(customFields[key]);
    }

    switch (columnId) {
      case "id":
        return item.id || "-";
      case "ProductType":
        return item.ProductType || "-";
      case "Description":
        return item.Description || "-";
      case "status":
        return isActiveStatus(item.status) ? "Active" : "Inactive";
      case "isDefault":
        return item.isDefault ? "Yes" : "No";
      case "createdAt":
        return item.createdAt
          ? new Date(item.createdAt).toLocaleString()
          : "-";
      case "createdBy":
        return getCreatedByName(item);
      case "updatedAt":
        return item.updatedAt
          ? new Date(item.updatedAt).toLocaleString()
          : "-";
      case "updatedBy":
        return getUpdatedByName(item);
      default:
        return "-";
    }
  }, []);
  const buildProductTypeExcel = useCallback(
    (items) => {
      const reportColumns = visibleColumnIds.map((id) => ({
        id,
        label: columnLabels[id] || id,
      }));

      const headers = reportColumns.map((column) => column.label);

      const rows = items.map((item) =>
        reportColumns.map((column) =>
          getProductTypeColumnValue(item, column.id),
        ),
      );

      const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);

      worksheet["!cols"] = reportColumns.map((column) => ({
        wch: Math.min(Math.max(String(column.label).length + 4, 16), 45),
      }));

      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Item Condition",
      );

      return workbook;
    },
    [visibleColumnIds, columnLabels, getProductTypeColumnValue],
  );

  const downloadProductTypeExcel = useCallback(
    (items, filename = "item-conditions.xlsx", format = "xlsx") => {
      if (!items.length) return false;

      const normalizedFormat = String(format || "xlsx").toLowerCase();

      const workbook = buildProductTypeExcel(items);

      XLSX.writeFile(workbook, filename, {
        bookType:
          normalizedFormat === "xls" ? "biff8" : normalizedFormat,
      });

      return true;
    },
    [buildProductTypeExcel],
  );
  const handlePrintProductTypes = useCallback(async () => {
    try {
      const items = await getProductTypeReportRows();

      if (!items.length) {
        showErrorToast("No item condition to print");
        return;
      }

      const reportColumns = visibleColumnIds.map((id) => ({
        id,
        label: columnLabels[id] || id,
      }));

      const headers = reportColumns
        .map((column) => `<th>${escapeHtml(column.label)}</th>`)
        .join("");

      const rows = items
        .map(
          (item) => `
          <tr>
            ${reportColumns
              .map(
                (column) => `
                  <td>${escapeHtml(
                  getProductTypeColumnValue(item, column.id),
                )}</td>
                `,
              )
              .join("")}
          </tr>
        `,
        )
        .join("");

      const printWindow = window.open("", "_blank", "width=1200,height=800");

      if (!printWindow) {
        showErrorToast("Please allow pop-ups to print the report");
        return;
      }

      printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Item Condition Report</title>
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
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <h1>Item Condition Report</h1>
          <p>Generated: ${escapeHtml(new Date().toLocaleString())}</p>
          <p>Total records: ${items.length}</p>
          <table>
            <thead><tr>${headers}</tr></thead>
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
      console.error("Item Condition PRINT ERROR", error);
      showErrorToast(error.message || "Unable to prepare print report");
    }
  }, [
    getProductTypeReportRows,
    visibleColumnIds,
    columnLabels,
    getProductTypeColumnValue,
  ]);
  const handleExportFile = useCallback(
    async (format = "xlsx") => {
      const normalizedFormat = String(format || "xlsx").toLowerCase();

      if (normalizedFormat === "pdf") {
        await handlePrintProductTypes();
        return;
      }

      if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
        showErrorToast("Unsupported export format");
        return;
      }

      try {
        toast.loading("Preparing export...", {
          id: "product-type-export",
        });

        const items = await getProductTypeReportRows();

        if (!items.length) {
          toast.dismiss("product-type-export");
          showErrorToast("No item condition to export");
          return;
        }

        const date = new Date().toISOString().slice(0, 10);

        const filename = `item-conditions-${date}.${normalizedFormat}`;

        downloadProductTypeExcel(items, filename, normalizedFormat);

        toast.dismiss("product-type-export");
        showSuccessToast(`${items.length} item condition(s) exported`);
      } catch (error) {
        console.error("Item Condition EXPORT ERROR", error);

        toast.dismiss("product-type-export");
        showErrorToast(error.message || "Export failed");
      }
    },
    [getProductTypeReportRows, downloadProductTypeExcel, handlePrintProductTypes],
  );

  const handleExportExcel = useCallback(
    () => handleExportFile("xlsx"),
    [handleExportFile],
  );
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
      setCreatedByFilter(filters.createdBy || "");
      setUpdatedByFilter(filters.updatedBy || "");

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
        showSuccessToast(
          `Applied template "${template.name}".`,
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
        setCreatedByFilter("");
        break;
      case "updatedBy":
        setUpdatedByFilter("");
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
    setCreatedByFilter("");
    setUpdatedByFilter("");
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
          queryKey: ["report-templates", "Item Condition"],
        });

        showSuccessToast(
          "Report template deleted successfully.",
        );
      } catch (error) {
        console.error("DELETE REPORT TEMPLATE ERROR:", error);
        showErrorToast(
          error.message || "Failed to delete report template.",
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
  useEffect(() => {
    const handleItemGroupExport = (event) => {
      const format = String(event.detail?.format || "").toLowerCase();

      if (["pdf", "csv", "xls", "xlsx"].includes(format)) {
        void handleExportFile(format);
      }
    };

    window.addEventListener("export", handleItemGroupExport);

    return () => {
      window.removeEventListener("export", handleItemGroupExport);
    };
  }, [handleExportFile]);
  useEffect(() => {
    const handleReportButtonClick = (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest(
        "#Print, #Export, #ExportCSV, #ExportXLS, #ExportPDF, #Email",
      );

      if (!button) return;

      if (!window.location.pathname.includes("/product_type")) return;

      switch (button.id) {
        case "Print":
          event.preventDefault();
          void handlePrintProductTypes();
          break;

        case "Export":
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
    handlePrintProductTypes,
    handleExportFile,
    handleOpenEmailDialog,
  ]);
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (searchQuery) count++;
    if (statusFilter && statusFilter !== "all") count++;
    if (createdFrom || createdTo) count++;
    if (updatedFrom || updatedTo) count++;
    if (createdByFilter) count++;
    if (updatedByFilter) count++;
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
      createdBy: createdByFilter || "",
      updatedBy: updatedByFilter || "",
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
    data: productTypes,
    pageCount: Math.ceil(totalRecords / pagination.pageSize),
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
      const item = productTypes[rowIndex];
      if (!item) return;

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, item });
    },
    [hasRowActions, productTypes],
  );
  const renderToolbar = () => {
    const hasActiveFilters =
      Boolean(searchInput.trim()) ||
      Boolean(searchQuery) ||
      statusFilter !== "all" ||
      Boolean(createdFrom) ||
      Boolean(createdTo) ||
      Boolean(updatedFrom) ||
      Boolean(updatedTo);

    return (
      <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-[250px] sm:flex-none">
            <form onSubmit={handleSearch} className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

              <Input
                type="text"
                placeholder="Search item condition"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    handleSearch(event);
                  }
                }}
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

                    setPagination((prev) => ({
                      ...prev,
                      pageIndex: 0,
                    }));
                  }}
                >
                  <X className="size-4" />
                </button>
              )}
            </form>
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
              <p>Search by item condition or description.</p>
            </TooltipContent>
          </Tooltip>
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
            <Button type="button" onClick={() => setAddDialogOpen(true)}>
              <Plus className="mr-2 size-4" />
              Add Item Condition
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

  // =======================================================
  // ACCESS CHECK
  // =======================================================

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <div>
            <h3 className="text-lg font-semibold">Access Denied</h3>

            <p className="mt-1 text-sm text-muted-foreground">
              You do not have permission to view Item Condition.
            </p>
          </div>
        </CardHeader>
      </Card>
    );
  }

  // =======================================================
  // RENDER
  // =======================================================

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
          {/* Direct invocation preserves toolbar input state. */}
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
      {/* ADD Item Condition */}

      <ProductTypeAddDialog
        open={addDialogOpen}
        closeDialog={() => setAddDialogOpen(false)}
        onSuccess={async (newProductType) => {
          //setAddDialogOpen(false);

          await createProductTypeNotification({
            action: "created",
            title: "New Item Condition Created",
            message: `${getProductTypeName(newProductType) || "Item Condition"} has been created.`,
            ProductTypeId: newProductType?.id,
            ProductTypeName: getProductTypeName(newProductType),
          });

          await refreshProductTypes();
          await syncInventoryProductType();
        }}
      />

      {/* VIEW Item Condition */}

      <ProductTypeViewDialog
        open={viewDialogOpen}
        ProductType={selectedProductType}
        closeDialog={() => {
          setViewDialogOpen(false);
          setSelectedProductType(null);
        }}
      />

      {/* EDIT Item Condition */}

      <ProductTypeEditDialog
        open={editDialogOpen}
        ProductType={selectedProductType}
        closeDialog={() => {
          setEditDialogOpen(false);
          setSelectedProductType(null);
        }}
        onSuccess={async (updatedProductType) => {
          await createProductTypeNotification({
            action: "updated",
            title: "Item Condition Updated",
            message: `${getProductTypeName(updatedProductType) ||
              getProductTypeName(selectedProductType) ||
              "Item Condition"
              } has been updated.`,
            ProductTypeId: updatedProductType?.id || selectedProductType?.id,
            ProductTypeName:
              getProductTypeName(updatedProductType) ||
              getProductTypeName(selectedProductType),
          });

          await refreshProductTypes();
          await syncInventoryProductType();
        }}
      />

      {/* DELETE Item Condition */}

      <ProductTypeDeleteDialog
        open={deleteDialogOpen}
        ProductType={selectedProductType}
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        closeDialog={() => {
          setDeleteDialogOpen(false);
          setSelectedProductType(null);
        }}
      />

      {/* EMAIL REPORT DIALOG */}

      <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
        <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col gap-0 overflow-hidden sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px] p-0">

          <form className="flex flex-col h-full max-h-[90vh] overflow-hidden" onSubmit={(event) => { event.preventDefault(); handleSendEmail(); }} >
            <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
              <DialogTitle>Email Item Condition</DialogTitle>
              <DialogDescription>
                Send the Item Condition report to selected staff members.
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

                <div className="space-y-2">
                  <label
                    htmlFor="item-type-subject"
                    className="text-sm font-medium"
                  >
                    Subject
                  </label>

                  <Input
                    id="item-type-subject"
                    required
                    value={emailSubject}
                    onChange={(event) => setEmailSubject(event.target.value)}
                    placeholder="Item Condition Report"
                  />
                </div>

                <div className="rounded-md border p-3">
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
                        Attach the item group report as an Excel file (.xlsx)
                        to the email.
                      </span>
                    </span>
                    <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                  </label>
                </div>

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
                    selectedRecipientEmails.length === 0 ||
                    !emailSubject.trim() ||
                    !emailMessage.trim()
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

      {/* COPY Item Condition DIALOG */}

      <Dialog
        open={copyDialogOpen}
        onOpenChange={(open) => {
          if (copyLoading) return;

          setCopyDialogOpen(open);

          if (!open) {
            setCopySourceItem(null);
            setCopyProductType("");
            setCopyDescription("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Copy Item Condition</DialogTitle>

            <DialogDescription>
              Enter a unique name for the copied Item Condition. The suggested name
              can be changed before saving.
            </DialogDescription>
          </DialogHeader>

          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleConfirmCopyProductType();
            }}
          >
            <div className="space-y-2">
              <label htmlFor="copy-item-type" className="text-sm font-medium">
                Item Condition Name <span className="text-destructive">*</span>
              </label>

              <Input
                id="copy-item-type"
                value={copyProductType}
                onChange={(event) => setCopyProductType(event.target.value)}
                placeholder="Enter item condition name"
                maxLength={150}
                required
                autoFocus
                disabled={copyLoading}
              />

              {copySourceItem && (
                <p className="text-xs text-muted-foreground">
                  Copying from: {getProductTypeName(copySourceItem)}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="copy-item-type-description"
                className="text-sm font-medium"
              >
                Description
              </label>

              <textarea
                id="copy-item-type-description"
                rows={4}
                className="w-full rounded-md border border-input bg-background p-3 text-sm"
                value={copyDescription}
                onChange={(event) => setCopyDescription(event.target.value)}
                placeholder="Enter description"
                disabled={copyLoading}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCopyDialogOpen(false)}
                disabled={copyLoading}
              >
                Cancel
              </Button>

              <Button
                type="submit"
                disabled={copyLoading || !copyProductType.trim()}
              >
                <Copy className="mr-2 size-4" />
                {copyLoading ? "Copying..." : "Copy"}
              </Button>
            </DialogFooter>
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
                {selectedIds.length} selected item condition
                {selectedIds.length !== 1 ? "s" : ""}
              </span>
              ? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-2">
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
      <ProductTypesActiveDialog
        open={activeDialogOpen}
        onOpenChange={setActiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => handleBulkStatus(true)}
      />

      <ProductTypesInactiveDialog
        open={inactiveDialogOpen}
        onOpenChange={setInactiveDialogOpen}
        selectedCount={selectedIds.length}
        loading={bulkLoading}
        onConfirm={() => handleBulkStatus(false)}
      />

      <ProductTypesDeleteDialog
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
        moduleName="Item Condition"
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
            queryKey: ["report-templates", "Item Condition"],
          });
        }}
      />
    </>
  );
};

export default ProductTypeList;