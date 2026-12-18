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

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { DataGridColumnVisibility } from '@/components/ui/data-grid-column-visibility';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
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
    Alert,
    AlertIcon,
    AlertTitle,
} from "@/components/ui/alert";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import ReportTemplateDialog from "./report-template-dialog";
import { RiCheckboxCircleFill } from "@remixicon/react";

// Keep these existing dialog imports until their individual files are renamed.
import MachineMasterAddDialog from "./machine-master-add-dialog";
import MachineMasterEditDialog from "./machine-master-edit-dialog";
import MachineMasterViewDialog from "./machine-master-view-dialog";
import MachineMasterDeleteDialog from "./machine-master-delete-dialog";

import { StoreClientFiltersSheet } from "./sheet/filters-sheet";

import MachineMastersActiveDialog from "./machine-masters-active-dialog";
import MachineMastersInactiveDialog from "./machine-masters-inactive-dialog";
import MachineMastersDeleteDialog from "./machine-masters-delete-dialog";

// ======================================================
// CONFIG
// ======================================================

const API_URL = "/api/inventory/machine-master";
const QUERY_KEY = "machine-masters";
const MODULE_NAME = "machine-master";

// ======================================================
// NOTIFICATION
// ======================================================

const createMachineMasterNotification = async ({
    action,
    title,
    message,
    machineMasterId = null,
    machineMasterName = null,
}) => {
    try {
        const response = await fetch("/api/notifications", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                module: "inventory",
                action,
                title,
                message,
                entityId:
                    machineMasterId !== null &&
                        machineMasterId !== undefined
                        ? String(machineMasterId)
                        : null,
                entityType: "machine_master",
                entityName: machineMasterName || "Machine",
                url: "/inventory/machine-master",
            }),
            cache: "no-store",
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result?.success) {
            throw new Error(result?.message || "Notification failed");
        }

        if (typeof window !== "undefined") {
            window.dispatchEvent(
                new CustomEvent("notifications-refresh"),
            );

            window.dispatchEvent(
                new CustomEvent("notifications-received", {
                    detail: result.notification
                        ? [result.notification]
                        : [],
                }),
            );
        }

        return result;
    } catch (error) {
        console.error("MACHINE NOTIFICATION ERROR", error);
        return null;
    }
};

// ======================================================
// HELPERS
// ======================================================

const showSuccess = (message, id) => {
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

const showError = (message, id) => {
    toast.custom(
        () => (
            <Alert variant="mono" icon="destructive" close={false}>
                <AlertIcon>
                    <RiErrorWarningFill />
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

const formatDate = (value) => {
    if (!value) return "-";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? "-"
        : date.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
};

const formatDateTime = (value) => {
    if (!value) return "";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? ""
        : date.toLocaleString();
};

const getOperatorName = (item) => {
    return (
        item?.operatorName ||
        item?.OperateName ||
        item?.operateName ||
        item?.operator?.name ||
        item?.OperateId ||
        "-"
    );
};

const getCreatedByName = (item) => {
    return (
        item?.createdByName ||
        item?.createbyName ||
        item?.createdBy?.name ||
        item?.createby ||
        "-"
    );
};

const getUpdatedByName = (item) => {
    return (
        item?.updatedByName ||
        item?.updatebyName ||
        item?.updatedBy?.name ||
        item?.updateby ||
        "-"
    );
};

const getItemDetailsSummary = (item) => {
    const details = Array.isArray(item?.itemDetails)
        ? item.itemDetails
        : [];

    if (details.length > 0) {
        return details
            .filter((detail) => !detail.deletedAt)
            .map((detail) => {
                const name = detail.Selecteditem || "Item";
                const quantity = detail.itemQty || "-";
                const unit = detail.itemUnit
                    ? ` ${detail.itemUnit}`
                    : "";
                const description = detail.itemdescription
                    ? `, Description: ${detail.itemdescription}`
                    : "";

                return `${name}: Quantity - ${quantity}${unit}${description}`;
            })
            .join("; ");
    }

    return item?.Specification || "-";
};

const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    })[char]);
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

const getMachineMasterColumnValue = (item, columnId) => {
    switch (columnId) {
        case "id":
            return item?.id ? `#${String(item.id).substring(0, 8)}` : "-";
        case "machineName":
            return item?.machineName || "-";
        case "machineNumber":
            return item?.machineNumber || "-";
        case "machineCode":
            return item?.machineCode || "-";
        case "departmentNames":
            return Array.isArray(item?.departmentNames)
                ? item.departmentNames.join(", ") || "-"
                : item?.departmentNames || "-";
        case "staffNames":
            return Array.isArray(item?.staffNames)
                ? item.staffNames.join(", ") || "-"
                : item?.staffNames || "-";
        case "comment":
            return item?.comment || "-";
        case "specifications":
            return getItemDetailsSummary(item);
        case "status":
            return item?.status ? "Yes" : "No";
        case "createdAt":
            return formatDate(item?.createdAt);
        case "createdByName":
            return getCreatedByName(item);
        case "updatedAt":
            return formatDate(item?.updatedAt);
        case "updatedByName":
            return getUpdatedByName(item);
        default:
            if (columnId?.startsWith("customFields.")) {
                const key = columnId.slice("customFields.".length);
                return formatCustomFieldValue(
                    parseCustomFields(item?.customFields)[key],
                );
            }
            return "-";
    }
};
// ======================================================
// COMPONENT
// ======================================================

const MachineMasterList = () => {
    const queryClient = useQueryClient();
    const { data: session } = useSession();

    const userPermissions = useMemo(
        () => session?.user?.permissions || [],
        [session?.user?.permissions],
    );

    // Update these permission keys if your permission records use
    // a different naming convention.
    const canView = can("machine-master.view", userPermissions);
    const canManage = can("machinemaster.manage", userPermissions);
    const canEdit = can("machinemaster.edit", userPermissions);
    const canDelete = can("machinemaster.delete", userPermissions);

    // ==================================================
    // TABLE STATE
    // ==================================================

    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10, });

    const [sorting, setSorting] = useState([{ id: "machineName", desc: false, },]);

    const [columnVisibility, setColumnVisibility] = useState({});
    const exportColumnsRef = useRef([]);

    // ==================================================
    // SEARCH AND FILTERS
    // ==================================================

    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [statusFilter, setStatusFilter] = useState("all");

    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");

    const [updatedFrom, setUpdatedFrom] = useState("");
    const [updatedTo, setUpdatedTo] = useState("");

    const [createdByFilter, setCreatedByFilter] = useState("");
    const [updatedByFilter, setUpdatedByFilter] = useState("");
    const [departmentFilter, setDepartmentFilter] = useState([]);
    const [staffFilter, setStaffFilter] = useState([]);

    const [departments, setDepartments] = useState([]);
    const [filterStaffList, setFilterStaffList] = useState([]);
    // ==================================================
    // SELECTION AND BULK ACTIONS
    // ==================================================

    const [selectedIds, setSelectedIds] = useState([]);
    const [bulkLoading, setBulkLoading] = useState(false);
    // Right-click row context menu
    const [contextMenu, setContextMenu] = useState(null); // { x, y, item }
    // ==================================================
    // CONNECTION STATE
    // ==================================================

    const [isOnline, setIsOnline] = useState(
        typeof navigator === "undefined"
            ? true
            : navigator.onLine,
    );

    const [dbStatus, setDbStatus] = useState({
        env: "local",
        online: false,
        loading: true,
    });

    const [checkingDb, setCheckingDb] = useState(false);
    const [syncing, setSyncing] = useState(false);

    const syncingRef = useRef(false);

    // ==================================================
    // CRUD DIALOGS
    // ==================================================

    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [editDialogOpen, setEditDialogOpen] = useState(false);
    const [viewDialogOpen, setViewDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

    const [selectedMachineMaster, setSelectedMachineMaster] =
        useState(null);

    const [deleteLoading, setDeleteLoading] = useState(false);

    // ==================================================
    // BULK DIALOGS
    // ==================================================

    const [activeDialogOpen, setActiveDialogOpen] = useState(false);
    const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
    const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] =
        useState(false);
    // ===================================================
    // EMAIL REPORT
    // ===================================================

    const [emailDialogOpen, setEmailDialogOpen] = useState(false);
    const [emailSubject, setEmailSubject] = useState("");
    const [emailMessage, setEmailMessage] = useState("");

    const [staffList, setStaffList] = useState([]);
    const [staffLoading, setStaffLoading] = useState(false);

    const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);

    const [attachExcel, setAttachExcel] = useState(true);
    const [emailSending, setEmailSending] = useState(false);

    // ===================================================
    // REPORT TEMPLATES
    // ===================================================

    const [reportDialogOpen, setReportDialogOpen] = useState(false);
    const [reportDraftFilters, setReportDraftFilters] = useState(null);
    const [activeReportTemplate, setActiveReportTemplate] = useState(null);
    const [deletingReportId, setDeletingReportId] = useState(null);
    const defaultTemplateAppliedRef = useRef(false);
    // ==================================================
    // REFRESH
    // ==================================================

    const refreshMachineMasters = useCallback(async () => {
        await queryClient.invalidateQueries({
            queryKey: [QUERY_KEY],
        });
    }, [queryClient]);

    useEffect(() => {
        const loadFilterOptions = async () => {
            try {
                const [departmentRes, staffRes] = await Promise.all([
                    apiFetch("/api/hr/departments"),
                    apiFetch("/api/staff?limit=10000"),
                ]);

                const [departmentResult, staffResult] = await Promise.all([
                    departmentRes.json(),
                    staffRes.json(),
                ]);

                setDepartments(
                    Array.isArray(departmentResult.data)
                        ? departmentResult.data
                        : []
                );

                setFilterStaffList(
                    Array.isArray(staffResult.data)
                        ? staffResult.data
                        : []
                );
            } catch (error) {
                console.error("FILTER OPTIONS ERROR:", error);
            }
        };

        loadFilterOptions();
    }, []);

    // ==================================================
    // INVENTORY SYNC
    // ==================================================

    const syncInventoryMachineMasters = useCallback(async () => {
        if (
            typeof navigator !== "undefined" &&
            !navigator.onLine
        ) {
            setIsOnline(false);
            return null;
        }

        if (syncingRef.current) return null;

        try {
            syncingRef.current = true;
            setSyncing(true);

            const response = await fetch(
                "/api/sync/inventory-local",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    cache: "no-store",
                },
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result?.message || "Inventory sync failed",
                );
            }

            window.dispatchEvent(
                new CustomEvent("notifications-refresh"),
            );

            return result;
        } catch (error) {
            console.error("MACHINE SYNC ERROR", error);

            toast.custom(
                () => (
                    <Alert variant="mono" icon="error" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>{error.message}</AlertTitle>
                    </Alert>
                ),
                {
                    position: "top-center",
                },
            );

            return null;
        } finally {
            syncingRef.current = false;
            setSyncing(false);
        }
    }, []);

    // ==================================================
    // DATABASE STATUS
    // ==================================================

    const checkDbStatus = useCallback(async () => {
        if (
            typeof navigator !== "undefined" &&
            !navigator.onLine
        ) {
            setDbStatus((previous) => ({
                ...previous,
                online: false,
                loading: false,
            }));

            return;
        }

        try {
            setCheckingDb(true);

            const response = await fetch(
                "/api/settings/toggle",
                {
                    cache: "no-store",
                },
            );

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

            setDbStatus((previous) => ({
                ...previous,
                online: false,
                loading: false,
            }));
        } finally {
            setCheckingDb(false);
        }
    }, []);

    // ==================================================
    // FETCH MACHINE
    // ==================================================

    const fetchMachineMasters = useCallback(async () => {
        const params = new URLSearchParams({
            page: String(pagination.pageIndex + 1),
            limit: String(pagination.pageSize),

            query: searchQuery || "",
            status: statusFilter || "all",
            departmentIds: departmentFilter.join(","),
            staffIds: staffFilter.join(","),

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
            `${API_URL}?${params.toString()}`,
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Failed to load machine",
            );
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
        departmentFilter,
        staffFilter,
    ]);

    const {
        data,
        isLoading,
        error,
    } = useQuery({
        queryKey: [
            QUERY_KEY,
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
            departmentFilter,
            staffFilter,
        ],
        queryFn: fetchMachineMasters,
        staleTime: 0,
    });

    const machineMasters = data?.data || [];

    const totalRecords = Number(data?.pagination?.total || 0,);

    // ===================================================
    // SAVED REPORT TEMPLATES
    // ===================================================

    const { data: reportTemplatesData, isLoading: reportTemplatesLoading } =
        useQuery({
            queryKey: ["report-templates", "Machine"],
            queryFn: async () => {
                const response = await apiFetch(
                    "/api/inventory/report?moduleName=Machine",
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

        machineMasters.forEach((location) => {
            const customFields = parseCustomFields(location.customFields);

            Object.keys(customFields).forEach((key) => {
                keys.add(key);
            });
        });

        return Array.from(keys);
    }, [machineMasters]);
    // ==================================================
    // SELECTION
    // ==================================================

    const currentPageIds = useMemo(
        () => machineMasters.map((item) => String(item.id)),
        [machineMasters],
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
                return previous.filter(
                    (id) => !currentPageIds.includes(id),
                );
            }

            return [
                ...new Set([
                    ...previous,
                    ...currentPageIds,
                ]),
            ];
        });
    }, [allCurrentPageSelected, currentPageIds]);

    // ==================================================
    // FILTER RESET
    // ==================================================

    useEffect(() => {
        setPagination((previous) =>
            previous.pageIndex === 0
                ? previous
                : {
                    ...previous,
                    pageIndex: 0,
                },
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

    // ==================================================
    // SEARCH
    // ==================================================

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

    // ==================================================
    // EXPORT DATA
    // ==================================================

    const getMachineMasterReportRows = useCallback(async () => {
        if (selectedIds.length > 0) {
            const selectedSet = new Set(
                selectedIds.map(String),
            );

            return machineMasters.filter((item) =>
                selectedSet.has(String(item.id)),
            );
        }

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
            `${API_URL}?${params.toString()}`,
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Failed to load machine",
            );
        }

        return result.data || [];
    }, [
        selectedIds,
        machineMasters,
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

    // Include custom fields found anywhere in the exported records.
    // Fields already present in the table use the user's column visibility setting.
    const getMachineMasterExportColumns = useCallback((items = []) => {
        const selectedColumns = [...exportColumnsRef.current];
        const tableCustomKeys = new Set(customFieldKeys);

        const exportCustomKeys = new Set();
        items.forEach((item) => {
            Object.keys(parseCustomFields(item?.customFields)).forEach((key) => {
                exportCustomKeys.add(key);
            });
        });

        const additionalCustomColumns = [...exportCustomKeys]
            .filter((key) => !tableCustomKeys.has(key))
            .sort((a, b) => a.localeCompare(b))
            .map((key) => ({
                id: `customFields.${key}`,
                label: formatCustomFieldLabel(key),
            }));

        return [...selectedColumns, ...additionalCustomColumns];
    }, [customFieldKeys]);

    const buildMachineMasterExcel = useCallback((items) => {
        const selectedColumns = getMachineMasterExportColumns(items);
        const headers = selectedColumns.map((column) => column.label);
        const rows = items.map((item) =>
            selectedColumns.map((column) =>
                getMachineMasterColumnValue(item, column.id),
            ),
        );

        const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
        worksheet["!cols"] = selectedColumns.map((column) => ({
            wch: Math.min(
                Math.max(String(column.label).length + 4, 16),
                45,
            ),
        }));

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Machine");

        return workbook;
    }, [getMachineMasterExportColumns]);

    const downloadMachineMasterExcel = useCallback(
        (items, filename = "machine.xlsx", format = "xlsx") => {
            if (!items.length) return false;

            const workbook = buildMachineMasterExcel(items);
            XLSX.writeFile(workbook, filename, {
                bookType: format === "xls" ? "biff8" : format,
            });
            return true;
        },
        [buildMachineMasterExcel],
    );

    const handlePrintMachineMasters = useCallback(async () => {
        try {
            const items = await getMachineMasterReportRows();
            if (!items.length) {
                toast.error("No machine to print", { position: "top-center" });
                return;
            }

            const selectedColumns = getMachineMasterExportColumns(items);
            const headers = selectedColumns
                .map((column) => `<th>${escapeHtml(column.label)}</th>`)
                .join("");
            const rows = items.map((item) => `
                <tr>${selectedColumns
                    .map((column) => `<td>${escapeHtml(getMachineMasterColumnValue(item, column.id))}</td>`)
                    .join("")}</tr>
            `).join("");

            const printWindow = window.open("", "_blank", "width=1400,height=850");
            if (!printWindow) {
                toast.error("Please allow pop-ups to print the report", {
                    position: "top-center",
                });
                return;
            }

            printWindow.document.write(`
                <!doctype html>
                <html>
                    <head>
                        <title>Machine Report</title>
                        <meta charset="utf-8">
                        <style>
                            body { font-family: Arial, sans-serif; padding: 24px; color: #222; }
                            h1 { font-size: 22px; margin-bottom: 6px; }
                            p { color: #555; font-size: 12px; }
                            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                            th, td { border: 1px solid #ccc; padding: 8px; text-align: left; vertical-align: top; font-size: 10px; }
                            th { background: #f2f2f2; }
                            tr { break-inside: avoid; }
                            @media print { body { padding: 0; } }
                        </style>
                    </head>
                    <body>
                        <h1>Machine Report</h1>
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
            console.error("MACHINE PRINT ERROR", error);
            toast.error(error.message || "Print failed", { position: "top-center" });
        }
    }, [getMachineMasterReportRows, getMachineMasterExportColumns]);

    const handleExportFile = useCallback(async (format = "xlsx") => {
        const normalizedFormat = String(format || "xlsx").toLowerCase();
        if (normalizedFormat === "pdf") {
            await handlePrintMachineMasters();
            return;
        }
        if (!["csv", "xls", "xlsx"].includes(normalizedFormat)) {
            toast.error("Unsupported export format", { position: "top-center" });
            return;
        }

        try {
            toast.loading("Preparing export", { id: "machine-export" });
            const items = await getMachineMasterReportRows();
            if (!items.length) {
                toast.error("No machine to export", {
                    id: "machine-export",
                    position: "top-center",
                });
                return;
            }

            const extension = normalizedFormat;
            const filename = `machine-master-${new Date().toISOString().slice(0, 10)}.${extension}`;
            downloadMachineMasterExcel(items, filename, normalizedFormat);
            toast.success(`${items.length} machine exported.`, {
                id: "machine-export",
                position: "top-center",
            });
        } catch (error) {
            console.error("MACHINE EXPORT ERROR", error);
            toast.error(error.message || "Export failed", {
                id: "machine-export",
                position: "top-center",
            });
        }
    }, [
        getMachineMasterReportRows,
        downloadMachineMasterExcel,
        handlePrintMachineMasters,
    ]);

    const handleExportExcel = useCallback(
        () => handleExportFile("xlsx"),
        [handleExportFile],
    );

    // ===================================================
    // EMAIL DIALOG
    // ===================================================

    const handleOpenEmailDialog = useCallback(() => {
        setSelectedRecipientEmails([]);
        setAttachExcel(true);

        setEmailSubject("Machine Report");

        setEmailMessage(
            [
                "Dear Team,",
                "",
                "Please find the Machine Master report for your review.",
                "",
                "The report includes machine number, machine name, machine code, specifications, operational status, and creation and update details.",
                "",
                "Please review the information and let us know if any corrections are required.",
                "",
            ].join("\n")
        );

        setEmailDialogOpen(true);
    }, []);
    // ==================================================
    // DELETE
    // ==================================================

    const handleDelete = useCallback((item) => {
        setSelectedMachineMaster(item);
        setDeleteDialogOpen(true);
    }, []);

    const handleDeleteConfirm = useCallback(async () => {
        if (!selectedMachineMaster?.id) return;

        try {
            setDeleteLoading(true);

            const response = await apiFetch(API_URL, {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    id: selectedMachineMaster.id,
                }),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Machine delete failed",
                );
            }

            toast.custom(
                () => (
                    <Alert variant="mono" icon="success" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>Machine deleted successfully</AlertTitle>
                    </Alert>
                ),
                {
                    position: "top-center",
                },
            );

            await createMachineMasterNotification({
                action: "deleted",
                title: "Machine Deleted",
                message: `${selectedMachineMaster.machineNumber} - ${selectedMachineMaster.machineName} has been deleted.`,
                machineMasterId: selectedMachineMaster.id,
                machineMasterName: selectedMachineMaster.machineName,
            });

            setDeleteDialogOpen(false);

            setSelectedIds((previous) =>
                previous.filter(
                    (id) => id !== String(selectedMachineMaster.id),
                ),
            );

            setSelectedMachineMaster(null);

            await refreshMachineMasters();
            await syncInventoryMachineMasters();
        } catch (error) {
            console.error("MACHINE DELETE ERROR", error);
            toast.custom(
                () => (
                    <Alert variant="mono" icon="error" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>
                            {error.message || "Delete failed"}
                        </AlertTitle>
                    </Alert>
                ),
                {
                    position: "top-center",
                },
            );
        } finally {
            setDeleteLoading(false);
        }
    }, [
        selectedMachineMaster,
        refreshMachineMasters,
        syncInventoryMachineMasters,
    ]);

    // ==================================================
    // STATUS UPDATE
    // ==================================================

    const handleToggleMachineMasterStatus = useCallback(
        async (item) => {
            const nextStatus = !Boolean(item.status);

            try {
                const response = await apiFetch(API_URL, {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        id: item.id,
                        status: nextStatus,
                    }),
                });

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.message || "Operational update failed",
                    );
                }

                toast.custom(
                    () => (
                        <Alert variant="mono" icon="success" close={false}>
                            <AlertIcon>
                                <RiCheckboxCircleFill />
                            </AlertIcon>
                            <AlertTitle>
                                {`${item.machineNumber} marked ${nextStatus ? "yes" : "no"}`}
                            </AlertTitle>
                        </Alert>
                    ),
                    {
                        position: "top-center",
                    },
                );

                await refreshMachineMasters();
                await syncInventoryMachineMasters();
            } catch (error) {
                console.error("MACHINE Operational ERROR", error);
                toast.custom(
                    () => (
                        <Alert variant="mono" icon="error" close={false}>
                            <AlertIcon>
                                <RiCheckboxCircleFill />
                            </AlertIcon>
                            <AlertTitle>
                                {error.message || "Operational update failed"}
                            </AlertTitle>
                        </Alert>
                    ),
                    {
                        position: "top-center",
                    },
                );
            }
        },
        [
            refreshMachineMasters,
            syncInventoryMachineMasters,
        ],
    );

    // ==================================================
    // BULK Operational
    // ==================================================

    const handleBulkStatus = useCallback(
        async (status) => {
            if (!selectedIds.length) {
                toast.custom(
                    () => (
                        <Alert variant="mono" icon="error" close={false}>
                            <AlertIcon>
                                <RiCheckboxCircleFill />
                            </AlertIcon>
                            <AlertTitle>Select at least one machine</AlertTitle>
                        </Alert>
                    ),
                    {
                        position: "top-center",
                    },
                );
                return;
            }

            if (!(canManage || canEdit)) {
                toast.custom(
                    () => (
                        <Alert variant="mono" icon="error" close={false}>
                            <AlertIcon>
                                <RiCheckboxCircleFill />
                            </AlertIcon>
                            <AlertTitle>
                                You do not have permission to change machine status
                            </AlertTitle>
                        </Alert>
                    ),
                    {
                        position: "top-center",
                    },
                );
                return;
            }

            const idsToUpdate = [...selectedIds];

            try {
                setBulkLoading(true);

                const response = await apiFetch(API_URL, {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        ids: idsToUpdate,
                        status,
                    }),
                });

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.message || "Bulk status update failed",
                    );
                }

                toast.custom(
                    () => (
                        <Alert variant="mono" icon="success" close={false}>
                            <AlertIcon>
                                <RiCheckboxCircleFill />
                            </AlertIcon>
                            <AlertTitle>
                                {`${result.count ?? idsToUpdate.length} machine marked ${status ? "yes" : "no"}`}
                            </AlertTitle>
                        </Alert>
                    ),
                    {
                        position: "top-center",
                    },
                );

                setActiveDialogOpen(false);
                setInactiveDialogOpen(false);
                setSelectedIds([]);

                await refreshMachineMasters();
                await syncInventoryMachineMasters();
            } catch (error) {
                console.error("MACHINE BULK Operational ERROR", error);
                toast.custom(
                    () => (
                        <Alert variant="mono" icon="error" close={false}>
                            <AlertIcon>
                                <RiCheckboxCircleFill />
                            </AlertIcon>
                            <AlertTitle>
                                {error.message || "Bulk Operational update failed"}
                            </AlertTitle>
                        </Alert>
                    ),
                    {
                        position: "top-center",
                    },
                );
            } finally {
                setBulkLoading(false);
            }
        },
        [
            selectedIds,
            canManage,
            canEdit,
            refreshMachineMasters,
            syncInventoryMachineMasters,
        ],
    );

    // ==================================================
    // BULK DELETE
    // ==================================================

    const handleBulkDelete = useCallback(() => {
        if (!selectedIds.length) {
            toast.custom(
                () => (
                    <Alert variant="mono" icon="error" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>Select at least one machine</AlertTitle>
                    </Alert>
                ),
                {
                    position: "top-center",
                },
            );
            return;
        }

        if (!canDelete) {
            toast.custom(
                () => (
                    <Alert variant="mono" icon="error" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>
                            You do not have permission to delete machine
                        </AlertTitle>
                    </Alert>
                ),
                {
                    position: "top-center",
                },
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

            const response = await apiFetch(API_URL, {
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
                    result.message || "Bulk delete failed",
                );
            }

            toast.custom(
                () => (
                    <Alert variant="mono" icon="success" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>
                            {`${result.count ?? idsToDelete.length} machine deleted`}
                        </AlertTitle>
                    </Alert>
                ),
                {
                    position: "top-center",
                },
            );

            setBulkDeleteDialogOpen(false);
            setSelectedIds([]);

            await refreshMachineMasters();
            await syncInventoryMachineMasters();
        } catch (error) {
            console.error("MACHINE BULK DELETE ERROR", error);
            toast.custom(
                () => (
                    <Alert variant="mono" icon="error" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>
                            {error.message || "Bulk delete failed"}
                        </AlertTitle>
                    </Alert>
                ),
                {
                    position: "top-center",
                },
            );
        } finally {
            setBulkLoading(false);
        }
    }, [
        selectedIds,
        bulkLoading,
        refreshMachineMasters,
        syncInventoryMachineMasters,
    ]);

    // ==================================================
    // SHARED HEADER REPORT BUTTONS
    // ==================================================


    useEffect(() => {
        const handleReportButtonClick = (event) => {
            if (!(event.target instanceof Element)) return;

            const button = event.target.closest(
                "#Print, #Export, #Email"
            );

            if (!button) return;

            if (!window.location.pathname.includes("/machine-master")) {
                return;
            }

            event.preventDefault();

            if (button.id === "Print") {
                void handlePrintMachineMasters();
            } else if (button.id === "Export") {
                void handleExportExcel();
            } else if (button.id === "Email") {
                handleOpenEmailDialog();
            }
        };

        document.addEventListener("click", handleReportButtonClick);

        return () => {
            document.removeEventListener("click", handleReportButtonClick);
        };
    }, [
        handlePrintMachineMasters,
        handleExportExcel,
        handleOpenEmailDialog,
    ]);

    // Shared export menu can dispatch: new CustomEvent("export", { detail: { format: "pdf" | "csv" | "xls" | "xlsx" } }).
    useEffect(() => {
        const handleMachineExport = (event) => {
            const format = String(event.detail?.format || "").toLowerCase();
            if (["pdf", "csv", "xls", "xlsx"].includes(format)) {
                void handleExportFile(format);
            }
        };

        window.addEventListener("export", handleMachineExport);
        return () => window.removeEventListener("export", handleMachineExport);
    }, [handleExportFile]);

    // ===================================================
    // SEND EMAIL
    // ===================================================


    const handleSendEmail = useCallback(async () => {
        if (!selectedRecipientEmails.length) {
            showError("Please select at least one recipient.");
            return;
        }

        if (!emailSubject.trim() || !emailMessage.trim()) {
            showError("Please enter the email subject and message.");
            return;
        }

        try {
            setEmailSending(true);

            const response = await fetch(
                "/api/inventory/machine-master/email-report",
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
                        visibleColumns: exportColumnsRef.current.map((column) => column.id),
                        columnLabels: Object.fromEntries(
                            exportColumnsRef.current.map((column) => [column.id, column.label]),
                        ),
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
                }
            );

            const result = await response.json();

            if (!response.ok || result.success === false) {
                throw new Error(
                    result.message ||
                    result.error ||
                    "Failed to send email."
                );
            }

            showSuccess(
                result.message ||
                "Machine Master email sent successfully.",
                "machine-master-email"
            );

            setEmailDialogOpen(false);
        } catch (error) {
            console.error("MACHINE MASTER EMAIL ERROR:", error);
            showError(
                error.message || "Failed to send Machine Master email."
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
        showError,
        showSuccess,
    ]);


    // ===================================================
    // LOAD STAFF
    // ===================================================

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
                console.error("STAFF RECIPIENT LOAD ERROR:", error);

                if (!cancelled) {
                    setStaffList([]);
                    showError(error.message);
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

    // ==================================================
    // ONLINE / OFFLINE
    // ==================================================

    useEffect(() => {
        const handleOnline = async () => {
            setIsOnline(true);

            await checkDbStatus();
            await syncInventoryMachineMasters();
            await refreshMachineMasters();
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
    }, [
        checkDbStatus,
        syncInventoryMachineMasters,
        refreshMachineMasters,
    ]);

    useEffect(() => {
        void checkDbStatus();

        const interval = setInterval(
            () => void checkDbStatus(),
            30000,
        );

        return () => clearInterval(interval);
    }, [checkDbStatus]);
    // Shared menu items: used by both the "..." button menu and the right-click menu
    const renderRowActionItems = useCallback(
        (item) => (
            <>
                {canView && (
                    <DropdownMenuItem
                        onClick={() => {
                            setSelectedMachineMaster(item);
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
                            setSelectedMachineMaster(item);
                            setEditDialogOpen(true);
                        }}
                    >
                        <Pencil className="mr-2 size-4" />
                        Edit
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() =>
                            void handleToggleMachineMasterStatus(
                                item,
                            )
                        }
                    >
                        {item.status ? (
                            <XCircle className="mr-2 size-4" />
                        ) : (
                            <CheckCircle className="mr-2 size-4" />
                        )}

                        Mark{" "}
                        {item.status
                            ? "No"
                            : "Yes"}
                    </DropdownMenuItem>
                )}

                {canDelete && (
                    <>
                        <DropdownMenuSeparator />

                        <DropdownMenuItem
                            className="text-destructive"
                            onClick={() =>
                                handleDelete(item)
                            }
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
            handleToggleMachineMasterStatus,
        ],
    );
    // ==================================================
    // TABLE COLUMNS
    // ==================================================

    const columns = useMemo(
        () => [
            {
                id: "select",

                header: () => (
                    <Checkbox
                        aria-label="Select all rows on this page"
                        checked={allCurrentPageSelected}
                        onClick={(event) => event.stopPropagation()}
                        onCheckedChange={() =>
                            toggleCurrentPageSelection()
                        }
                        disabled={
                            !machineMasters.length || bulkLoading
                        }
                    />
                ),

                cell: ({ row }) => {
                    const item = row.original;
                    const id = String(item.id);

                    return (
                        <Checkbox
                            aria-label={`Select ${item.machineNumber}`}
                            checked={selectedIds.includes(id)}
                            onClick={(event) => event.stopPropagation()}
                            onCheckedChange={() =>
                                toggleRowSelection(id)
                            }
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
                enableHiding: true,
            },
            {
                accessorKey: "machineName",
                id: "machineName",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Machine Name"
                        column={column}
                        visibility
                    />
                ),

                cell: ({ row }) => (
                    <span className="font-medium">
                        {row.original.machineName || "-"}
                    </span>
                ),

                size: 190,
            },
            {
                accessorKey: "machineNumber",
                id: "machineNumber",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Machine Number"
                        column={column}
                        visibility
                    />
                ),

                cell: ({ row }) => (
                    <span>
                        {row.original.machineNumber || "-"}
                    </span>
                ),

                size: 160,
            },



            {
                accessorKey: "machineCode",
                id: "machineCode",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Machine Code"
                        column={column}
                        visibility
                    />
                ),

                cell: ({ row }) => (
                    <span>{row.original.machineCode || "-"}</span>
                ),

                size: 140,
            },
            {
                accessorKey: "departmentNames",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Department"
                        column={column}
                        visibility
                    />
                ),
                meta: {
                    headerTitle: "Department",
                },
                cell: ({ row }) => {
                    const names = row.original.departmentNames || [];

                    return names.length ? names.join(", ") : "-";
                },
                enableSorting: true,
                enableHiding: true,
            },
            {
                accessorKey: "staffNames",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Staff"
                        column={column}
                        visibility
                    />
                ),
                 meta: {
                    headerTitle: "Staff",
                },
                cell: ({ row }) => {
                    const names = row.original.staffNames || [];

                    return names.length ? names.join(", ") : "-";
                },
                enableSorting: true,
                enableHiding: true,
            },
            {
                accessorKey: "comment",
                id: "comment",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Comment"
                        column={column}
                        visibility
                    />
                ),

                cell: ({ row }) => (
                    <span className="block max-w-[220px] truncate">
                        {row.original.comment || "-"}
                    </span>
                ),

                size: 200,
                enableSorting: true,
            },

            {
                accessorKey: "specifications",
                id: "specifications",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Specifications"
                        column={column}
                        visibility
                    />
                ),
                 meta: {
                    headerTitle: "Specifications",
                },
                cell: ({ row }) => {
                    const summary = getItemDetailsSummary(
                        row.original,
                    );

                    return (
                        <span
                            className="block max-w-[350px] truncate"
                            title={summary}
                        >
                            {summary}
                        </span>
                    );
                },

                size: 350,
                enableSorting: true,
                enableHiding: true,
            },

            {
                accessorKey: "status",
                id: "status",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Operational"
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
                            ? "Yes"
                            : "No"}
                    </span>
                ),

                size: 110,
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
                enableSorting: true,
                enableHiding: true,
            })),
            {
                accessorKey: "createdAt",
                id: "createdAt",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Created Date" column={column} visibility />
                ),
                cell: ({ row }) => (<span>{formatDate(row.original.createdAt)}</span>),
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

                cell: ({ row }) => (<span> {getCreatedByName(row.original)}
                </span>
                ),

                size: 160,
                enableSorting: true,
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
                    <DataGridColumnHeader title="Updated Date" column={column} visibility />
                ),

                cell: ({ row }) => (
                    <span>
                        {formatDate(row.original.updatedAt)}
                    </span>
                ),

                size: 165,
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
                    <DataGridColumnHeader
                        title="Updated By"
                        column={column}
                        visibility
                    />
                ),

                cell: ({ row }) => (
                    <span>
                        {getUpdatedByName(row.original)}
                    </span>
                ),

                size: 170,
                enableSorting: true,
                enableHiding: true,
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
                                    aria-label={`Actions for ${item.machineName}`}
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
            machineMasters,
            selectedIds,
            bulkLoading,
            toggleCurrentPageSelection,
            toggleRowSelection,
            customFieldKeys,
            renderRowActionItems,
        ],
    );
    const columnLabels = useMemo(() => {
        const fallbackLabels = {
            id: "ID",
            machineName: "Machine Name",
            machineNumber: "Machine Number",
            machineCode: "Machine Code",
            departmentNames: "Department",
            staffNames: "Staff",
            comment: "Comment",
            specifications: "Specifications",
            status: "Operational",
            createdAt: "Created Date",
            createdByName: "Created By",
            updatedAt: "Updated Date",
            updatedByName: "Updated By",
        };
        const labels = {};

        columns.forEach((col) => {
            const id = col.id || col.accessorKey;
            if (!id || id === "select" || id === "actions") return;
            labels[id] =
                col.meta?.headerTitle ||
                fallbackLabels[id] ||
                (id.startsWith("customFields.")
                    ? formatCustomFieldLabel(id.slice("customFields.".length))
                    : formatCustomFieldLabel(id));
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
        exportColumnsRef.current = visibleColumnIds.map((id) => ({
            id,
            label: columnLabels[id] || formatCustomFieldLabel(id),
        }));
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
                showSuccess(
                    `Applied template "${template.name}".`,
                    "machine-report-template",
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
                    queryKey: ["report-templates", "Machine"],
                });

                showSuccess(
                    "Report template deleted successfully.",
                    "machine-report-template",
                );
            } catch (error) {
                console.error("DELETE REPORT TEMPLATE ERROR:", error);
                showError(
                    error.message || "Failed to delete report template.",
                    "machine-report-template",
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
    // ==================================================
    // TABLE
    // ==================================================

    const table = useReactTable({
        columns,
        data: machineMasters,

        pageCount: Math.ceil(
            totalRecords / pagination.pageSize,
        ),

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

    // ==================================================
    // TOOLBAR
    // ==================================================
    // Right-click on a body row -> open the same actions menu at the cursor
    const hasRowActions = canView || canEdit || canManage || canDelete;

    const handleRowContextMenu = useCallback(
        (event) => {
            if (!hasRowActions) return;

            // Only react to body rows. Header right-click keeps the browser default.
            const tr = event.target.closest("tbody tr");
            if (!tr) return;

            const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
            const item = machineMasters[rowIndex];
            if (!item) return;

            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY, item });
        },
        [hasRowActions, machineMasters],
    );
    const renderToolbar = () => (
        <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
            <div className="flex w-full items-center gap-2 sm:w-auto">
                <form
                    className="relative flex-1 sm:w-[250px] sm:flex-none"
                    onSubmit={handleSearch}
                >
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                    <Input
                        type="text"
                        placeholder="Search machine"
                        value={searchInput}
                        onChange={(event) =>
                            setSearchInput(event.target.value)
                        }
                        className="w-full pl-9 pr-9"
                        autoComplete="off"
                    />

                    {searchInput.length > 0 && (
                        <button
                            type="button"
                            aria-label="Clear search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                            onClick={() => {
                                setSearchInput("");
                                setSearchQuery("");

                                setPagination((previous) => ({
                                    ...previous,
                                    pageIndex: 0,
                                }));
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
                        <p>Search by machine number, machine name, machine code, comment, specifications.</p>
                    </TooltipContent>
                </Tooltip>

            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">

                {/* Database connection status */}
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
                        aria-label="Refresh database status"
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
                    >
                        <Plus className="mr-2 size-4" />
                        Add Machinery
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
                    handleSearch={handleSearch}
                    departmentFilter={departmentFilter}
                    setDepartmentFilter={setDepartmentFilter}
                    staffFilter={staffFilter}
                    setStaffFilter={setStaffFilter}
                    departments={departments}
                    staffList={filterStaffList}
                    setSearchQuery={setSearchQuery}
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

            <div className="w-full gap-2">
                {selectedIds.length > 0 && (
                    <>
                        <div className="flex flex-wrap gap-2">
                            {(canManage || canEdit) && (
                                <>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={bulkLoading}
                                        onClick={() =>
                                            setActiveDialogOpen(true)
                                        }
                                    >
                                        <CheckCircle className="mr-2 size-4" />
                                        {selectedIds.length} Mark Yes
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={bulkLoading}
                                        onClick={() =>
                                            setInactiveDialogOpen(true)
                                        }
                                    >
                                        <XCircle className="mr-2 size-4" />
                                        {selectedIds.length} Mark No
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
                    </>
                )}
            </div>
        </CardHeader >
    );

    // ==================================================
    // PERMISSION CHECK
    // ==================================================

    if (!canView) {
        return (
            <Card>
                <CardHeader>
                    <div>
                        <h3 className="text-lg font-semibold">
                            Access Denied
                        </h3>

                        <p className="mt-1 text-sm text-muted-foreground">
                            You do not have permission to view Machine.
                        </p>
                    </div>
                </CardHeader>
            </Card>
        );
    }

    // ==================================================
    // RENDER
    // ==================================================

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
            {/* ==========================================
                ADD DIALOG
            ========================================== */}

            <MachineMasterAddDialog
                open={addDialogOpen}
                closeDialog={() => setAddDialogOpen(false)}
                onSuccess={async (newMachineMaster) => {
                    //setAddDialogOpen(false);

                    await createMachineMasterNotification({
                        action: "created",
                        title: "New Machine Created",
                        message: `${newMachineMaster?.machineNumber || ""
                            } - ${newMachineMaster?.machineName || ""
                            } has been created.`,
                        machineMasterId: newMachineMaster?.id,
                        machineMasterName:
                            newMachineMaster?.machineName,
                    });

                    await refreshMachineMasters();
                    await syncInventoryMachineMasters();
                }}
            />

            {/* ==========================================
                VIEW DIALOG
            ========================================== */}

            <MachineMasterViewDialog
                open={viewDialogOpen}
                MachineMaster={selectedMachineMaster}
                closeDialog={() => {
                    setViewDialogOpen(false);
                    setSelectedMachineMaster(null);
                }}
            />

            {/* ==========================================
                EDIT DIALOG
            ========================================== */}

            <MachineMasterEditDialog
                open={editDialogOpen}
                MachineMaster={selectedMachineMaster}
                closeDialog={() => {
                    setEditDialogOpen(false);
                    setSelectedMachineMaster(null);
                }}
                onSuccess={async (updatedMachineMaster) => {
                    setEditDialogOpen(false);

                    await createMachineMasterNotification({
                        action: "updated",
                        title: "Machine Updated",
                        message: `${updatedMachineMaster?.machineNumber ||
                            selectedMachineMaster?.machineNumber ||
                            ""
                            } - ${updatedMachineMaster?.machineName ||
                            selectedMachineMaster?.machineName ||
                            ""
                            } has been updated.`,
                        machineMasterId:
                            updatedMachineMaster?.id ||
                            selectedMachineMaster?.id,
                        machineMasterName:
                            updatedMachineMaster?.machineName ||
                            selectedMachineMaster?.machineName,
                    });

                    setSelectedMachineMaster(null);

                    await refreshMachineMasters();
                    await syncInventoryMachineMasters();
                }}
            />

            {/* ==========================================
                DELETE DIALOG
            ========================================== */}

            <MachineMasterDeleteDialog
                open={deleteDialogOpen}
                MachineMaster={selectedMachineMaster}
                loading={deleteLoading}
                onConfirm={handleDeleteConfirm}
                closeDialog={() => {
                    setDeleteDialogOpen(false);
                    setSelectedMachineMaster(null);
                }}
            />

            {/* ==========================================
                BULK ACTIVE DIALOG
            ========================================== */}

            <MachineMastersActiveDialog
                open={activeDialogOpen}
                onOpenChange={setActiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(true)}
            />

            {/* ==========================================
                BULK INACTIVE DIALOG
            ========================================== */}

            <MachineMastersInactiveDialog
                open={inactiveDialogOpen}
                onOpenChange={setInactiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(false)}
            />

            {/* ==========================================
                BULK DELETE DIALOG
            ========================================== */}

            <MachineMastersDeleteDialog
                open={bulkDeleteDialogOpen}
                onOpenChange={setBulkDeleteDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={handleConfirmBulkDelete}
            />
            {/* EMAIL REPORT  */}
            <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
                <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col gap-0 overflow-hidden sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px] p-0">
                    <form
                        className="flex h-full max-h-[90vh] flex-col overflow-hidden"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleSendEmail();
                        }}
                    >
                        <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
                            <DialogTitle>Email Machine</DialogTitle>

                            <DialogDescription>
                                Select recipients and send the Machine report.
                            </DialogDescription>
                        </DialogHeader>

                        <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
                            {/* Recipient Selection */}
                            <DialogBody className="space-y-6 px-6 min-h-0">
                                {/* RECIPIENTS */}
                                <div className="flex items-center justify-between gap-3">
                                    <label className="text-sm font-medium">Recipient Email</label>

                                    <span className="text-xs text-muted-foreground">
                                        {selectedRecipientEmails.length} of {staffList.length}{" "}
                                        selected
                                    </span>
                                </div>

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

                                {/* SELECT ALL STAFF */}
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

                                    <ScrollArea className="max-h-52">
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
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    </ScrollArea>
                                </div>

                                {/* SUBJECT */}
                                <div className="space-y-2">
                                    <label
                                        htmlFor="machine-subject"
                                        className="text-sm font-medium"
                                    >
                                        Subject
                                    </label>

                                    <Input
                                        id="machine-subject"
                                        required
                                        value={emailSubject}
                                        onChange={(event) => setEmailSubject(event.target.value)}
                                        placeholder="Locations Report"
                                    />
                                </div>

                                {/* EXCEL ATTACHMENT */}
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
                                                Attach the Machinereport as an Excel file (.xlsx).
                                            </span>
                                        </span>

                                        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                                    </label>
                                </div>

                                {/* MESSAGE */}
                                <div className="space-y-2">
                                    <label
                                        htmlFor="machine-message"
                                        className="text-sm font-medium"
                                    >
                                        Message
                                    </label>

                                    <Textarea
                                        id="machine-message"
                                        required
                                        rows={5}
                                        value={emailMessage}
                                        onChange={(event) => setEmailMessage(event.target.value)}
                                        placeholder="Enter your email message..."
                                    />
                                </div>
                            </DialogBody>

                            <DialogFooter className="gap-2 px-6 pb-4">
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
            {/* SAVE REPORT TEMPLATE */}
            <ReportTemplateDialog
                open={reportDialogOpen}
                onOpenChange={(open) => {
                    setReportDialogOpen(open);
                    if (!open) {
                        setReportDraftFilters(null);
                    }
                }}
                moduleName="Machine"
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
                        queryKey: ["report-templates", "Machine"],
                    });
                }}
            />
        </>
    );
};

export default MachineMasterList;