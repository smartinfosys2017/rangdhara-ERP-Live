"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { format } from "date-fns";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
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
    RefreshCw,
    Search,
    Trash2,
    Settings2,
    Info,
    X,
    FileSpreadsheet,
    XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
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
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";

// ---------------------------------------------------------------------------
// ADJUST THESE PATHS to the folder where your Production Item components live.
// ---------------------------------------------------------------------------
import ProductionItemAddDialog from "./production-item-add-dialog";
import ProductionItemEditDialog from "./production-item-edit-dialog";
import ProductionItemViewDialog from "./production-item-view-dialog";
import ProductionItemsDeleteDialog from "./production-items-delete-dialog";
import ProductionItemDeleteDialog from "./production-item-delete-dialog";
import { ProductionItemClientFiltersSheet } from "./sheet/filters-sheet";
import ProductionItemActiveDialog from "./production-item-active-dialog";
import ProductionItemInactiveDialog from "./production-item-inactive-dialog";
import ReportTemplateDialog from "./report-template-dialog";

// ===========================================================================
// CONFIG
// ===========================================================================

const API_URL = "/api/inventory/item-master";
const QUERY_KEY = "production-item";
const PAGE_URL = "/production-item";

// Report templates are stored per module, so production templates stay
// separate from the Item Master templates ("Item").
const REPORT_MODULE = "Production Item";

// ===========================================================================
// HELPERS
// ===========================================================================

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
            <Alert variant="mono" icon="destructive" close={true} onClose={() => toast.dismiss(t)}>
                <AlertIcon>
                    <RiErrorWarningFill />
                </AlertIcon>
                <AlertTitle>{message}</AlertTitle>
            </Alert>
        ),
        { position: "top-center" },
    );
};

const createNotification = async ({ action, title, message, id = null, name = null }) => {
    try {
        const response = await fetch("/api/notifications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                module: "production",
                action,
                title,
                message,
                entityId: id !== null && id !== undefined ? String(id) : null,
                entityType: "production_item",
                entityName: name || "Production Item",
                url: PAGE_URL,
            }),
            cache: "no-store",
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result?.success) {
            throw new Error(result?.message || "Failed to create notification.");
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
        console.error("PRODUCTION ITEM NOTIFICATION ERROR", error);
        return null;
    }
};

const formatDate = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
};

const parseCustomFields = (value) => {
    if (!value) return {};

    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);
            return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        } catch {
            return {};
        }
    }

    return typeof value === "object" && !Array.isArray(value) ? value : {};
};

const formatCustomFieldLabel = (key) => {
    return String(key)
        .replace(/([A-Z])/g, " $1")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatCustomFieldValue = (value) => {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
};

const getYesNo = (value) => (value === true || value === 1 ? "Yes" : "No");

const getDisplayValue = (value) =>
    value === null || value === undefined || value === "" ? "-" : String(value);

const brandName = (entry) => {
    const brand = entry?.brand;
    return (
        brand?.brandName ||
        brand?.manufacturerName ||
        (entry?.ItemBrandid ? `Brand #${entry.ItemBrandid}` : "")
    );
};

const getBrandNames = (item) => {
    if (!Array.isArray(item?.brands) || item.brands.length === 0) return "-";
    return item.brands.map(brandName).filter(Boolean).join(", ") || "-";
};

const getBrandRestockLevels = (item) => {
    if (!Array.isArray(item?.brands) || item.brands.length === 0) return "-";
    return item.brands
        .map((entry) => `${brandName(entry) || "Unknown brand"}: ${entry?.RestockLevel ?? "-"}`)
        .join(" | ");
};

// One definition drives BOTH Excel export and Print report
const getReportColumns = (customFieldKeys = [], getDisplayUnitName = () => "-") => [
    ["ID", (i) => i.id || ""],
    ["Item Name", (i) => i.ItemName || "-"],
    ["SKU", (i) => i.SKU || "-"],
    ["Barcode", (i) => i.Barcode || "-"],
    ["Unit (Abbreviation)", (i) => i.UnitName || i.unitName || "-"],
    ["Display Units", (i) => getDisplayUnitName(i.DisplayUnitids)],
    ["Item Group", (i) => i.GroupName || "-"],
    ["Opening Balance", (i) => i.openingBalance ?? 0],
    ["Warehouse", (i) => i.WarehouseName || "-"],
    ["Machine", (i) => i.MachineName || "-"],
    ["Item Condition", (i) => i.ItemConditionName || "-"],
    ["Brand / Manufacturer", getBrandNames],
    ["Brand Wise Restock Level", getBrandRestockLevels],
    ["Restock Level Type", (i) => i.RestockLevelType || "-"],
    ["Applicable for Restock", (i) => getYesNo(i.ApplicableForRelocateLevel)],
    ["Item Restock Level", (i) => (i.ApplicableForRelocateLevel ? i.RelocateLevel || "-" : "-")],
    ["Rate (₹)", (i) => i.rather ?? "-"],
    ["Tax 1", (i) => i.Tax1 ?? "-"],
    ["Tax 2", (i) => i.Tax2 ?? "-"],
    ["Description", (i) => i.Description || "-"],
    ["Default", (i) => getYesNo(i.isDefault)],

    // Dynamic custom fields before Status
    ...customFieldKeys.map((key) => [
        formatCustomFieldLabel(key),
        (i) => formatCustomFieldValue(parseCustomFields(i.customFields)[key]),
    ]),

    ["Status", (i) => (i.status ? "Active" : "Inactive")],
    ["Created By", (i) => i.createdByName || i.createby || "-"],
    ["Created Date", (i) => formatDate(i.createdAt)],
    ["Updated By", (i) => i.updatedByName || i.updateby || "-"],
    ["Updated Date", (i) => formatDate(i.updatedAt)],
];

const getVisibleReportColumns = (
    reportColumns,
    visibleColumnIds,
    columnLabels,
) => {
    const reportColumnMap = new Map(
        reportColumns.map(([header, getter]) => [header, getter]),
    );

    return visibleColumnIds
        .map((id) => {
            const header = columnLabels[id] || formatCustomFieldLabel(
                id.startsWith("customFields.") ? id.slice("customFields.".length) : id
            );

            const getter = reportColumnMap.get(header);

            return getter ? [header, getter] : null;
        })
        .filter(Boolean);
};

const escapeHtml = (value) =>
    String(value ?? "").replace(
        /[&<>"']/g,
        (char) =>
            ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
    );

// Builds a text column definition for the data grid
const textColumn = (id, title, size, render, extra = {}) => ({
    accessorKey: id,
    id,
    header: ({ column }) => <DataGridColumnHeader title={title} column={column} visibility />,
    cell: ({ row }) => render(row.original),
    size,
    enableSorting: true,
    enableHiding: true,
    meta: { headerTitle: title, skeleton: <Skeleton className="h-7 w-24" /> },
    ...extra,
});

// ===========================================================================
// COMPONENT
// ===========================================================================

export default function ProductionItemList() {
    const queryClient = useQueryClient();
    const { data: session } = useSession();

    const userPermissions = useMemo(() => session?.user?.permissions || [], [session]);

    const canView = can("production_item.view", userPermissions);
    const canManage = can("product_item.manage", userPermissions);
    const canEdit = can("production_item.edit", userPermissions);
    const canDelete = can("product_item.delete", userPermissions);

    // TABLE STATE
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
    const [sorting, setSorting] = useState([{ id: "ItemName", desc: false }]);

    // SEARCH AND FILTERS
    const [columnVisibility, setColumnVisibility] = useState({});
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");
    const [updatedFrom, setUpdatedFrom] = useState("");
    const [updatedTo, setUpdatedTo] = useState("");
    const [createdBy, setCreatedBy] = useState("");
    const [updatedBy, setUpdatedBy] = useState("");
    const [restockLevelMin, setRestockLevelMin] = useState("");
    const [restockLevelMax, setRestockLevelMax] = useState("");
    const [closingBalanceFrom, setClosingBalanceFrom] = useState("");
    const [closingBalanceTo, setClosingBalanceTo] = useState("");
    const [selectedGroupIds, setSelectedGroupIds] = useState([]);
    const [restockFilter, setRestockFilter] = useState("all");

    // SELECTION
    const [selectedIds, setSelectedIds] = useState([]);

    // CONNECTION STATE
    const [isOnline, setIsOnline] = useState(
        typeof navigator === "undefined" ? true : navigator.onLine,
    );
    const [dbStatus, setDbStatus] = useState({ env: "local", online: false, loading: true });
    const [checkingDb, setCheckingDb] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const syncingRef = useRef(false);

    // CRUD DIALOGS
    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [editDialogOpen, setEditDialogOpen] = useState(false);
    const [viewDialogOpen, setViewDialogOpen] = useState(false);
    const [showDeleteDialog, setShowDeleteDialog] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

    const [selectedItem, setSelectedItem] = useState(null);

    const [bulkLoading, setBulkLoading] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    // Right-click row context menu
    const [contextMenu, setContextMenu] = useState(null); // { x, y, item }

    // COPY DIALOG
    const [copyDialogOpen, setCopyDialogOpen] = useState(false);
    const [copySourceItem, setCopySourceItem] = useState(null);
    const [copyItemName, setCopyItemName] = useState("");
    const [copyLoading, setCopyLoading] = useState(false);

    // EMAIL DIALOG
    const [emailDialogOpen, setEmailDialogOpen] = useState(false);
    const [emailSubject, setEmailSubject] = useState("");
    const [emailMessage, setEmailMessage] = useState("");
    const [staffList, setStaffList] = useState([]);
    const [staffLoading, setStaffLoading] = useState(false);
    const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
    const [attachExcel, setAttachExcel] = useState(true);
    const [emailSending, setEmailSending] = useState(false);

    // BULK STATUS DIALOGS
    const [activeDialogOpen, setActiveDialogOpen] = useState(false);
    const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);

    // LOOKUPS
    const [units, setUnits] = useState([]);
    const [unitsLoaded, setUnitsLoaded] = useState(false);
    const [groups, setGroups] = useState([]);

    // REPORT TEMPLATES
    const [reportDialogOpen, setReportDialogOpen] = useState(false);
    const [reportDraftFilters, setReportDraftFilters] = useState(null);
    const [activeReportTemplate, setActiveReportTemplate] = useState(null);
    const [deletingReportId, setDeletingReportId] = useState(null);
    const defaultTemplateAppliedRef = useRef(false);

    const getUnitName = useCallback((id) => {
        const unit = units.find(
            (item) => String(item.id) === String(id)
        );

        if (!unit) return "-";

        return unit.abbreviation
            ? `${unit.unitName} (${unit.abbreviation})`
            : unit.unitName || "-";
    }, [units]);

    const getDisplayUnitName = useCallback((ids) => {
        if (!Array.isArray(ids) || !ids.length) return "-";

        return ids
            .map(getUnitName)
            .filter((name) => name !== "-")
            .join(", ") || "-";
    }, [getUnitName]);

    const refreshItems = useCallback(async () => {
        await queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
    }, [queryClient]);

    // -------------------------------------------------------------------------
    // LOOKUPS: UNITS AND ITEM GROUPS
    // -------------------------------------------------------------------------
    useEffect(() => {
        const loadUnits = async () => {
            try {
                const response = await apiFetch("/api/inventory/unit?limit=10000&sort=unitName&dir=asc&status=active");
                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(result.message || "Failed to load units.");
                }

                setUnits(result.data || []);
            } catch (error) {
                console.error("LOAD UNITS ERROR:", error);
            } finally {
                setUnitsLoaded(true);
            }
        };

        loadUnits();
    }, []);

    // Item groups are used for the "Item Group" filter badge label
    const loadGroupNames = useCallback(async () => {
        try {
            const response = await apiFetch("/api/inventory/item-groups?limit=10000&sort=GroupName&dir=asc&status=active");
            const result = await response.json().catch(() => ({}));

            if (!response.ok || result.success === false) {
                throw new Error(result.message || "Failed to load item groups");
            }

            const groupList = Array.isArray(result.data)
                ? result.data
                : Array.isArray(result.data?.groups)
                    ? result.data.groups
                    : [];

            const uniqueGroups = [
                ...new Map(
                    groupList
                        .filter((group) => group.id && group.groupName?.trim())
                        .map((group) => [
                            group.id,
                            { id: group.id, groupName: group.groupName.trim() },
                        ]),
                ).values(),
            ].sort((a, b) => a.groupName.localeCompare(b.groupName));

            setGroups(uniqueGroups);
        } catch (error) {
            console.error("LOAD GROUP NAMES ERROR:", error);
            setGroups([]);
        }
    }, []);

    useEffect(() => {
        loadGroupNames();
    }, [loadGroupNames]);

    // -------------------------------------------------------------------------
    // SYNC AND CONNECTION
    // -------------------------------------------------------------------------

    const syncInventory = useCallback(async () => {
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

            const result = await response.json().catch(() => ({}));

            if (!response.ok || !result.success) {
                throw new Error(result?.message || "Inventory sync failed");
            }
            if (result.totalFailed > 0) {
                console.warn("INVENTORY SYNC FAILURES", result.localToLive, result.liveToLocal);
                showErrorToast(`${result.totalFailed} record(s) failed to sync. See the browser console.`);
            }
            window.dispatchEvent(new CustomEvent("notifications-refresh"));
            return result;
        } catch (error) {
            console.error("PRODUCTION ITEM SYNC ERROR", error);
            showErrorToast(error?.message || "Inventory sync failed");
            return null;
        } finally {
            syncingRef.current = false;
            setSyncing(false);
        }
    }, []);

    const checkDbStatus = useCallback(async () => {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
            setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
            return;
        }

        try {
            setCheckingDb(true);

            const response = await fetch("/api/settings/toggle", { cache: "no-store" });
            if (!response.ok) throw new Error("Database check failed");

            const result = await response.json();
            setDbStatus({ env: result?.activeEnv || "local", online: true, loading: false });
        } catch (error) {
            console.error("DATABASE STATUS ERROR", error);
            setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
        } finally {
            setCheckingDb(false);
        }
    }, []);

    // -------------------------------------------------------------------------
    // DATA LOADING
    // -------------------------------------------------------------------------

    // The table and the reports share the same filter parameters.
    // isProduction=true is the ONLY difference from Item Master: the API then
    // limits results to Production item groups and their child groups.
    const buildListParams = useCallback(
        ({ page, limit }) => {
            const params = new URLSearchParams({
                page: String(page),
                limit: String(limit),
                query: searchQuery,
                status: statusFilter,
                createdFrom,
                createdTo,
                updatedFrom,
                updatedTo,
                sort: sorting?.[0]?.id || "createdAt",
                dir: sorting?.[0]?.desc ? "desc" : "asc",
                isProduction: "true",
                applicableForRestockLevel: restockFilter,
            });

            // The API reads itemGroupIds
            if (selectedGroupIds.length > 0) params.set("itemGroupIds", selectedGroupIds.join(","));
            const createdByValue = String(createdBy ?? "").trim();
            const updatedByValue = String(updatedBy ?? "").trim();

            if (createdByValue) params.set("createdBy", createdByValue);
            if (updatedByValue) params.set("updatedBy", updatedByValue);
            if (restockLevelMin !== "") params.set("restockLevelMin", restockLevelMin);
            if (restockLevelMax !== "") params.set("restockLevelMax", restockLevelMax);
            if (closingBalanceFrom !== "") params.set("closingBalanceFrom", closingBalanceFrom);
            if (closingBalanceTo !== "") params.set("closingBalanceTo", closingBalanceTo);

            return params;
        },
        [
            searchQuery,
            statusFilter,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            sorting,
            selectedGroupIds,
            restockFilter,
            createdBy,
            updatedBy,
            restockLevelMin,
            restockLevelMax,
            closingBalanceFrom,
            closingBalanceTo,
        ],
    );

    const fetchItems = useCallback(async () => {
        const params = buildListParams({
            page: pagination.pageIndex + 1,
            limit: pagination.pageSize,
        });

        const response = await apiFetch(`${API_URL}?${params.toString()}`);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result.success) {
            throw new Error(result?.message || "Failed to load production items.");
        }

        return result;
    }, [buildListParams, pagination]);

    const { data, isLoading } = useQuery({
        queryKey: [
            QUERY_KEY,
            pagination,
            sorting,
            searchQuery,
            statusFilter,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            selectedGroupIds,
            restockFilter,
            createdBy,
            updatedBy,
            restockLevelMin,
            restockLevelMax,
            closingBalanceFrom,
            closingBalanceTo,
        ],
        queryFn: fetchItems,
        staleTime: 0,
        gcTime: 1000 * 60 * 60,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: 1,
        placeholderData: keepPreviousData,
    });

    const items = useMemo(() => data?.data || [], [data]);
    const totalRecords = Number(data?.pagination?.total || 0);

    // ---------- Saved report templates ----------
    const { data: reportTemplatesData } = useQuery({
        queryKey: ["report-templates", REPORT_MODULE],
        queryFn: async () => {
            const response = await apiFetch(
                `/api/inventory/report?moduleName=${encodeURIComponent(REPORT_MODULE)}`,
            );
            const result = await response.json();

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

    // ---------- Users for Created By / Updated By labels ----------
    const { data: filterUsersData } = useQuery({
        queryKey: ["inventory-filter-users"],
        queryFn: async () => {
            const response = await apiFetch("/api/inventory/filter-users");
            const result = await response.json();

            if (!response.ok || !result.success) return [];

            return result.data || [];
        },
        enabled: Boolean(reportDialogOpen || createdBy || updatedBy),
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

    // Custom field columns are built from the keys found on the current page
    const customFieldKeys = useMemo(() => {
        const keys = new Set();
        items.forEach((item) => {
            Object.keys(parseCustomFields(item.customFields)).forEach((key) => keys.add(key));
        });
        return Array.from(keys);
    }, [items]);

    const currentPageIds = useMemo(() => items.map((item) => String(item.id)), [items]);

    const allCurrentPageSelected =
        currentPageIds.length > 0 && currentPageIds.every((id) => selectedIds.includes(id));

    // -------------------------------------------------------------------------
    // REPORTS: EXPORT, PRINT
    // -------------------------------------------------------------------------

    const getReportRows = useCallback(async () => {
        if (selectedIds.length > 0) {
            const selectedSet = new Set(selectedIds.map(String));

            return items.filter((item) =>
                selectedSet.has(String(item.id))
            );
        }

        const params = buildListParams({
            page: 1,
            limit: 10000,
        });

        const response = await apiFetch(`${API_URL}?${params.toString()}`);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result.success) {
            throw new Error(
                result?.message || "Failed to load production items."
            );
        }

        return Array.isArray(result.data) ? result.data : [];
    }, [selectedIds, items, buildListParams]);

    const getReportCustomFieldKeys = (rows) => [
        ...new Set(
            rows.flatMap((item) =>
                Object.keys(parseCustomFields(item.customFields))
            )
        ),
    ];

    // -------------------------------------------------------------------------
    // SEARCH AND FILTER HANDLERS
    // -------------------------------------------------------------------------

    // Clear selection when the result set or page changes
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
        selectedGroupIds,
        restockFilter,
        createdBy,
        updatedBy,
        restockLevelMin,
        restockLevelMax,
        closingBalanceFrom,
        closingBalanceTo,
    ]);

    // Reset results when the search box is emptied (for example the browser "x")
    useEffect(() => {
        if (searchInput === "" && searchQuery !== "") {
            setSearchQuery("");
            setPagination((prev) => ({ ...prev, pageIndex: 0 }));
        }
    }, [searchInput, searchQuery]);

    const handleSearch = useCallback(
        (event) => {
            event?.preventDefault();
            setPagination((prev) => ({ ...prev, pageIndex: 0 }));
            setSearchQuery(searchInput.trim());
        },
        [searchInput],
    );

    // -------------------------------------------------------------------------
    // CRUD HANDLERS
    // -------------------------------------------------------------------------

    const handleDelete = useCallback((item) => {
        setSelectedItem(item);
        setDeleteDialogOpen(true);
    }, []);

    const handleDeleteConfirm = useCallback(async () => {
        if (!selectedItem?.id || deleteLoading) return;

        const itemToDelete = selectedItem;

        try {
            setDeleteLoading(true);

            const response = await apiFetch(API_URL, {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    id: itemToDelete.id,
                }),
            });

            const result = await response.json().catch(() => ({}));

            if (!response.ok || result.success !== true) {
                throw new Error(result?.message || "Failed to delete production item.");
            }

            setDeleteDialogOpen(false);
            setSelectedItem(null);

            setSelectedIds((prev) =>
                prev.filter((id) => String(id) !== String(itemToDelete.id)),
            );

            await refreshItems();

            showSuccessToast(
                `Production item "${itemToDelete.ItemName}" deleted successfully`,
            );

            await createNotification({
                action: "deleted",
                title: "Production Item Deleted",
                message: `Production item "${itemToDelete.ItemName}" was deleted successfully.`,
                id: itemToDelete.id,
                name: itemToDelete.ItemName,
            });

            await syncInventory();
        } catch (error) {
            console.error("SINGLE PRODUCTION ITEM DELETE ERROR:", error);

            showErrorToast(
                error?.message || "Something went wrong while deleting the item.",
            );
        } finally {
            setDeleteLoading(false);
        }
    }, [selectedItem, deleteLoading, refreshItems, syncInventory]);

    const getExistingItemNames = useCallback(async () => {
        const params = new URLSearchParams({
            page: "1",
            limit: "10000",
            sort: "createdAt",
            dir: "desc",
            isProduction: "true",
        });

        const response = await apiFetch(`${API_URL}?${params.toString()}`);
        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result.success) {
            throw new Error(
                result?.message || "Unable to check existing item names.",
            );
        }

        return new Set(
            (result.data || []).map((item) =>
                String(item.ItemName || "").trim().toLowerCase(),
            ),
        );
    }, []);

    const handleCopyItem = useCallback(
        async (item) => {
            try {
                const originalName = String(item.ItemName || "").trim();

                if (!originalName) {
                    showErrorToast("The original item name is empty.");
                    return;
                }

                const existingNames = await getExistingItemNames();

                let copiedName = `${originalName} (Copy)`;
                let counter = 2;

                while (existingNames.has(copiedName.toLowerCase())) {
                    copiedName = `${originalName} (Copy ${counter})`;
                    counter += 1;
                }

                setCopySourceItem(item);
                setCopyItemName(copiedName);
                setCopyDialogOpen(true);
            } catch (error) {
                console.error("OPEN COPY DIALOG ERROR", error);
                showErrorToast(error.message || "Unable to open copy dialog.");
            }
        },
        [getExistingItemNames],
    );

    const handleConfirmCopyItem = useCallback(async () => {
        if (!copySourceItem?.id) {
            showErrorToast("Please select an item to copy.");
            return;
        }

        const finalName = copyItemName.trim();

        if (!finalName) {
            showErrorToast("Please enter an item name.");
            return;
        }

        try {
            setCopyLoading(true);

            const existingNames = await getExistingItemNames();

            if (existingNames.has(finalName.toLowerCase())) {
                showErrorToast("This item name already exists. Please use another name.");
                return;
            }

            // Copy everything except identity and audit fields
            // eslint-disable-next-line no-unused-vars
            const { id, createdAt, updatedAt, brands, ...fieldsToCopy } = copySourceItem;

            // Carry the brand assignments over in the format the API expects
            const BrandManufacturerids = (brands || []).map((entry) => String(entry.ItemBrandid));
            const BrandRestockLevels = Object.fromEntries(
                (brands || []).map((entry) => [String(entry.ItemBrandid), entry.RestockLevel]),
            );

            const response = await apiFetch(API_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...fieldsToCopy,
                    isProduction: true,
                    BrandManufacturerids,
                    BrandRestockLevels,
                    ItemName: finalName,
                    status: Boolean(copySourceItem.status),
                    isDefault: false,
                }),
            });

            const result = await response.json().catch(() => ({}));

            if (!response.ok || !result.success) throw new Error(result?.message || "Failed to copy item.");

            showSuccessToast(`Production item "${finalName}" copied successfully`);

            await createNotification({
                action: "created",
                title: "Production Item Copied",
                message: `${finalName} was copied from ${copySourceItem.ItemName}.`,
                id: result.data?.id,
                name: finalName,
            });

            setCopyDialogOpen(false);
            setCopySourceItem(null);
            setCopyItemName("");

            await refreshItems();
            await syncInventory();
        } catch (error) {
            console.error("PRODUCTION ITEM COPY ERROR", error);
            showErrorToast(error.message || "Copy failed.");
        } finally {
            setCopyLoading(false);
        }
    }, [copySourceItem, copyItemName, getExistingItemNames, refreshItems, syncInventory]);

    const handleToggleStatus = useCallback(
        async (item) => {
            const nextStatus = !Boolean(item.status);

            try {
                const response = await apiFetch(API_URL, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: item.id, status: nextStatus }),
                });

                const result = await response.json().catch(() => ({}));

                if (!response.ok || !result.success) throw new Error(result?.message || "Status update failed");

                showSuccessToast(`${item.ItemName} marked ${nextStatus ? "active" : "inactive"}`);
                await refreshItems();
                await syncInventory();
            } catch (error) {
                console.error("PRODUCTION ITEM STATUS ERROR", error);
                showErrorToast(error.message || "Status update failed");
            }
        },
        [refreshItems, syncInventory],
    );

    // -------------------------------------------------------------------------
    // SELECTION AND BULK ACTIONS
    // -------------------------------------------------------------------------

    const toggleRowSelection = useCallback((id) => {
        const normalizedId = String(id);
        setSelectedIds((prev) =>
            prev.includes(normalizedId)
                ? prev.filter((value) => value !== normalizedId)
                : [...prev, normalizedId],
        );
    }, []);

    const toggleCurrentPageSelection = useCallback(() => {
        setSelectedIds((prev) =>
            allCurrentPageSelected
                ? prev.filter((id) => !currentPageIds.includes(id))
                : [...new Set([...prev, ...currentPageIds])],
        );
    }, [allCurrentPageSelected, currentPageIds]);

    const handleBulkStatus = useCallback(
        async (status) => {
            if (!selectedIds.length) {
                showErrorToast("Select at least one item");
                return;
            }

            if (!(canManage || canEdit)) {
                showErrorToast("You do not have permission to change item status");
                return;
            }

            const idsToUpdate = [...selectedIds];

            try {
                setBulkLoading(true);

                const response = await apiFetch(API_URL, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ids: idsToUpdate, status }),
                });

                const result = await response.json().catch(() => ({}));

                if (!response.ok || !result.success) throw new Error(result?.message || "Bulk status update failed.");

                showSuccessToast(
                    `${result.count ?? idsToUpdate.length} item(s) marked ${status ? "active" : "inactive"}`,
                );
                setActiveDialogOpen(false);
                setInactiveDialogOpen(false);
                setSelectedIds([]);
                await refreshItems();
                await syncInventory();
            } catch (error) {
                console.error("BULK STATUS ERROR", error);
                showErrorToast(error.message || "Bulk status update failed");
            } finally {
                setBulkLoading(false);
            }
        },
        [selectedIds, canManage, canEdit, refreshItems, syncInventory],
    );

    const handleBulkDelete = useCallback(() => {
        if (!selectedIds.length) {
            showErrorToast("Select at least one item");
            return;
        }

        if (!canDelete) {
            showErrorToast("You do not have permission to delete items");
            return;
        }

        setShowDeleteDialog(true);
    }, [selectedIds, canDelete]);

    const handleConfirmBulkDelete = useCallback(async () => {
        if (!selectedIds.length || bulkLoading) return;

        const idsToDelete = [...selectedIds];

        try {
            setBulkLoading(true);

            const response = await apiFetch(API_URL, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: idsToDelete }),
            });

            const result = await response.json().catch(() => ({}));

            if (!response.ok || !result.success) throw new Error(result?.message || "Bulk delete failed.");

            showSuccessToast(`${result.count ?? idsToDelete.length} item(s) deleted`);

            setShowDeleteDialog(false);
            setSelectedIds([]);

            await refreshItems();
            await syncInventory();
        } catch (error) {
            console.error("BULK DELETE ERROR", error);
            showErrorToast(error.message || "Bulk delete failed");
        } finally {
            setBulkLoading(false);
        }
    }, [selectedIds, bulkLoading, refreshItems, syncInventory]);

    // -------------------------------------------------------------------------
    // EMAIL
    // -------------------------------------------------------------------------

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
                                    [person.firstName, person.lastName].filter(Boolean).join(" ") ||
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

    const handleOpenEmailDialog = useCallback(() => {
        setSelectedRecipientEmails([]);
        setAttachExcel(true);
        setEmailSubject("Production Item Report");
        setEmailMessage(
            [
                "Dear Team,",
                "",
                "Please find the Production Item report for your review.",
                "",
                "The report includes item details, stock information, restock levels, custom fields, rate, status, and creation and update dates.",
                "",
                "Please review the information and let us know if any corrections are required.",
                "",
            ].join("\n"),
        );
        setEmailDialogOpen(true);
    }, []);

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

            // The endpoint must apply the production-group restriction when
            // filters.isProduction is true (or when selectedIds is empty).
            const response = await fetch("/api/production-item/email-report", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    recipients: selectedRecipientEmails,
                    subject: emailSubject.trim(),
                    message: emailMessage.trim(),
                    attachExcel,

                    selectedIds: selectedIds.map(String),

                    visibleColumns: visibleColumnIds,
                    columnLabels,

                    filters: {
                        query: searchQuery,
                        status: statusFilter,
                        itemGroupIds: selectedGroupIds,
                        restockFilter,
                        restockLevelMin,
                        restockLevelMax,
                        createdFrom,
                        createdTo,
                        updatedFrom,
                        updatedTo,
                        createdBy,
                        updatedBy,
                    },
                }),
            });

            const result = await response.json().catch(() => ({}));

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to send email.");
            }

            showSuccessToast(
                attachExcel
                    ? "Email sent successfully with the Excel attachment."
                    : "Email sent successfully.",
            );

            setEmailDialogOpen(false);
        } catch (error) {
            console.error("Email report error:", error);
            showErrorToast(error instanceof Error ? error.message : "Unable to send email.");
        } finally {
            setEmailSending(false);
        }
    };

    // -------------------------------------------------------------------------
    // ONLINE / OFFLINE
    // -------------------------------------------------------------------------

    useEffect(() => {
        const handleOnline = async () => {
            setIsOnline(true);
            await checkDbStatus();
            await syncInventory();
            await refreshItems();
        };

        const handleOffline = () => {
            setIsOnline(false);
            setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
        };

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);

        return () => {
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
        };
    }, [checkDbStatus, syncInventory, refreshItems]);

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
                            setSelectedItem(item);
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
                            setSelectedItem(item);
                            setEditDialogOpen(true);
                        }}
                    >
                        <Pencil className="mr-2 size-4" />
                        Edit
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem onClick={() => handleCopyItem(item)}>
                        <Copy className="mr-2 size-4" />
                        Copy
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem onClick={() => handleToggleStatus(item)}>
                        {item.status ? (
                            <XCircle className="mr-2 size-4" />
                        ) : (
                            <CheckCircle className="mr-2 size-4" />
                        )}
                        Mark {item.status ? "Inactive" : "Active"}
                    </DropdownMenuItem>
                )}

                {canDelete && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => handleDelete(item)}>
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
            handleCopyItem,
            handleToggleStatus,
        ],
    );

    // -------------------------------------------------------------------------
    // TABLE COLUMNS
    // -------------------------------------------------------------------------

    const columns = useMemo(
        () => [
            {
                id: "select",
                header: () => (
                    <Checkbox
                        aria-label="Select all rows on this page"
                        checked={allCurrentPageSelected}
                        onClick={(event) => event.stopPropagation()}
                        onCheckedChange={() => toggleCurrentPageSelection()}
                        disabled={!items.length || bulkLoading}
                    />
                ),
                cell: ({ row }) => {
                    const id = String(row.original.id);

                    return (
                        <Checkbox
                            aria-label={`Select ${row.original.ItemName}`}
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
            textColumn("id", "ID", 110, (i) => {
                const id = getDisplayValue(i.id);
                return <span>#{id.length > 8 ? id.substring(0, 8) : id}</span>;
            }),
            textColumn("ItemName", "Item Name", 220, (i) => (
                <span className="font-medium">{i.ItemName || "-"}</span>
            )),
            textColumn("SKU", "SKU", 140, (i) => <span>{getDisplayValue(i.SKU)}</span>),
            textColumn("Barcode", "Barcode", 150, (i) => <span>{getDisplayValue(i.Barcode)}</span>),
            textColumn("UnitName", "Unit (Abbreviation)", 160, (i) => (
                <span>{i.UnitName || i.unitName || "-"}</span>
            )),
            textColumn(
                "DisplayUnitids",
                "Display Units",
                220,
                (i) => {
                    const displayUnits = Array.isArray(i.DisplayUnitids)
                        ? i.DisplayUnitids.map(getUnitName).filter((name) => name !== "-")
                        : [];

                    const visibleUnits = displayUnits.slice(0, 3);
                    const remainingCount = displayUnits.length - 3;

                    return (
                        <span className="block max-w-[260px] whitespace-normal">
                            {displayUnits.length ? (
                                <>
                                    {visibleUnits.join(", ")}
                                    {remainingCount > 0 && (
                                        <span
                                            className="ml-1 cursor-pointer text-primary font-medium"
                                            title={displayUnits.slice(3).join(", ")}
                                        >
                                            {remainingCount} more
                                        </span>
                                    )}
                                </>
                            ) : (
                                "-"
                            )}
                        </span>
                    );
                },
                { enableSorting: false },
            ),
            textColumn("GroupName", "Item Group", 160, (i) => <span>{i.GroupName || "-"}</span>),
            textColumn("openingBalance", "Opening Balance", 140, (i) => (
                <span>{i.openingBalance ?? 0}</span>
            )),
            textColumn("WarehouseName", "Warehouse", 160, (i) => <span>{i.WarehouseName || "-"}</span>),
            textColumn("MachineName", "Machine", 160, (i) => <span>{i.MachineName || "-"}</span>),
            textColumn("ItemConditionName", "Item Condition", 160, (i) => (
                <span>{i.ItemConditionName || "-"}</span>
            )),
            textColumn(
                "brands",
                "Brand / Manufacturer",
                260,
                (i) => <span className="block max-w-[300px] whitespace-normal">{getBrandNames(i)}</span>,
                { enableSorting: false },
            ),
            textColumn(
                "brandRestockLevels",
                "Brand Wise Restock Level",
                320,
                (i) => (
                    <span className="block max-w-[360px] whitespace-normal">{i.ApplicableForRelocateLevel && getDisplayValue(i.RestockLevelType) == "BRAND" ? getBrandRestockLevels(i) : "-"}</span>
                ),
                { enableSorting: false },
            ),
            textColumn("RestockLevelType", "Restock Level Type", 160, (i) => (
                <span>{getDisplayValue(i.RestockLevelType)}</span>
            )),
            textColumn("ApplicableForRelocateLevel", "Applicable for Restock", 180, (i) => (
                <span>{getYesNo(i.ApplicableForRelocateLevel)}</span>
            )),
            textColumn("RelocateLevel", "Item Restock Level", 150, (i) => (
                <span>{i.ApplicableForRelocateLevel ? getDisplayValue(i.RelocateLevel) : "-"}</span>
            )),
            textColumn("rather", "Rate (₹)", 120, (i) => (
                <span className="font-medium">{i.rather ?? "-"}</span>
            )),
            textColumn("Tax1", "Tax 1", 100, (i) => <span>{getDisplayValue(i.Tax1)}</span>),
            textColumn("Tax2", "Tax 2", 100, (i) => <span>{getDisplayValue(i.Tax2)}</span>),
            textColumn("Description", "Description", 280, (i) => (
                <span className="block max-w-[350px] truncate" title={i.Description || ""}>
                    {i.Description || "-"}
                </span>
            )),
            textColumn("isDefault", "Default", 100, (i) => <span>{getYesNo(i.isDefault)}</span>),

            // Dynamic custom field columns
            ...customFieldKeys.map((key) => ({
                id: `customFields.${key}`,
                accessorFn: (row) => parseCustomFields(row.customFields)[key],
                header: ({ column }) => (
                    <DataGridColumnHeader title={formatCustomFieldLabel(key)} column={column} visibility />
                ),
                meta: { headerTitle: formatCustomFieldLabel(key) },
                cell: ({ row }) => {
                    const value = formatCustomFieldValue(parseCustomFields(row.original.customFields)[key]);

                    return (
                        <span className="block max-w-[220px] truncate" title={value}>
                            {value}
                        </span>
                    );
                },
                size: 180,
                enableSorting: false,
            })),
            textColumn("status", "Status", 110, (i) => (
                <span className={i.status ? "font-medium text-green-600" : "font-medium text-red-600"}>
                    {i.status ? "Active" : "Inactive"}
                </span>
            )),
            textColumn("createdAt", "Created Date", 150, (i) => formatDate(i.createdAt)),
            textColumn(
                "createby",
                "Created By",
                170,
                (i) => <span>{getDisplayValue(i.createdByName || i.createby)}</span>,
            ),
            textColumn("updatedAt", "Updated Date", 150, (i) => formatDate(i.updatedAt)),
            textColumn(
                "updateby",
                "Updated By",
                170,
                (i) => <span>{getDisplayValue(i.updatedByName || i.updateby)}</span>,
            ),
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
                                    className="h-7 w-7"
                                    aria-label={`Actions for ${item.ItemName}`}
                                >
                                    <Ellipsis />
                                </Button>
                            </DropdownMenuTrigger>

                            <DropdownMenuContent side="bottom" align="end">
                                {renderRowActionItems(item)}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    );
                },
                size: 75,
                enableSorting: false,
                enableResizing: false,
                enableHiding: false,
                meta: { skeleton: <Skeleton className="size-5" /> },
            },
        ],
        [
            allCurrentPageSelected,
            getUnitName,
            items.length,
            selectedIds,
            bulkLoading,
            toggleCurrentPageSelection,
            toggleRowSelection,
            customFieldKeys,
            renderRowActionItems,
        ],
    );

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

    const columnLabels = useMemo(() => {
        const labels = {};

        columns.forEach((col) => {
            const id = col.id || col.accessorKey;

            if (!id || id === "select" || id === "actions") return;

            labels[id] = col.meta?.headerTitle || id;
        });

        return labels;
    }, [columns]);

    // -------------------------------------------------------------------------
    // REPORTS: EXPORT, PRINT
    // -------------------------------------------------------------------------
    const handlePrint = useCallback(async () => {
        let printWindow = null;

        try {
            if (!unitsLoaded) {
                showErrorToast("Please wait. Units are still loading.");
                return;
            }

            printWindow = window.open(
                "",
                "_blank",
                "width=1200,height=800",
            );

            if (!printWindow) {
                showErrorToast("Please allow pop-ups to print the report.");
                return;
            }

            printWindow.document.write(
                "<p style='font-family:Arial;padding:24px'>Preparing report...</p>",
            );

            const rows = await getReportRows();

            if (!rows.length) {
                printWindow.close();
                showErrorToast("No production items available to print.");
                return;
            }

            const reportCustomFieldKeys =
                getReportCustomFieldKeys(rows);

            const allReportColumns = getReportColumns(
                reportCustomFieldKeys,
                getDisplayUnitName,
            );

            const reportColumns = getVisibleReportColumns(
                allReportColumns,
                visibleColumnIds,
                columnLabels,
            );

            if (!reportColumns.length) {
                printWindow.close();

                showErrorToast(
                    "No visible columns available. Please select columns to print.",
                );

                return;
            }

            const headerHtml = reportColumns
                .map(([header]) => `<th>${escapeHtml(header)}</th>`)
                .join("");

            const bodyHtml = rows
                .map(
                    (item) => `
                    <tr>
                        ${reportColumns
                            .map(
                                ([, getter]) =>
                                    `<td>${escapeHtml(getter(item))}</td>`,
                            )
                            .join("")}
                    </tr>
                `,
                )
                .join("");

            printWindow.document.open();

            printWindow.document.write(`
            <!doctype html>
            <html>
                <head>
                    <title>Production Item Report</title>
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
                            padding: 7px;
                            text-align: left;
                            font-size: 10px;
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
                                margin: 10mm;
                            }

                            body {
                                padding: 0;
                            }

                            th, td {
                                font-size: 9px;
                            }
                        }
                    </style>
                </head>

                <body>
                    <h1>Production Item Report</h1>

                    <p>
                        Generated: ${escapeHtml(new Date().toLocaleString())}
                    </p>

                    <p>Total records: ${rows.length}</p>

                    <table>
                        <thead>
                            <tr>${headerHtml}</tr>
                        </thead>

                        <tbody>
                            ${bodyHtml}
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
            if (printWindow && !printWindow.closed) {
                printWindow.close();
            }

            console.error("PRODUCTION ITEM PRINT ERROR:", error);

            showErrorToast(
                error?.message || "Unable to prepare print report.",
            );
        }
    }, [
        unitsLoaded,
        getReportRows,
        getDisplayUnitName,
        visibleColumnIds,
        columnLabels,
    ]);

    const buildExcel = useCallback(
        (rowsData) => {
            if (!Array.isArray(rowsData) || rowsData.length === 0) {
                throw new Error("No production items available to export.");
            }

            const customKeys = getReportCustomFieldKeys(rowsData);

            const allColumns = getReportColumns(
                customKeys,
                getDisplayUnitName,
            );

            const reportColumns = getVisibleReportColumns(
                allColumns,
                visibleColumnIds,
                columnLabels,
            );

            if (!reportColumns.length) {
                throw new Error(
                    "No visible columns available. Please select columns to export."
                );
            }

            const headers = reportColumns.map(([header]) => header);

            const dataRows = rowsData.map((item) =>
                reportColumns.map(([, getter]) => {
                    const value = getter(item);
                    return value === null || value === undefined ? "" : value;
                })
            );

            const worksheet = XLSX.utils.aoa_to_sheet([
                headers,
                ...dataRows,
            ]);

            worksheet["!cols"] = headers.map((header) => ({
                wch: Math.max(14, Math.min(40, String(header).length + 6)),
            }));

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Production Items",
            );

            return workbook;
        },
        [
            getDisplayUnitName,
            visibleColumnIds,
            columnLabels,
        ],
    );

    const handleExportFile = useCallback(
        async (fileFormat = "xls") => {
            try {
                if (!unitsLoaded) {
                    showErrorToast("Please wait. Units are still loading.");
                    return;
                }

                const rows = await getReportRows();

                if (!rows.length) {
                    showErrorToast("No production items available to export.");
                    return;
                }

                if (fileFormat === "pdf") {
                    await handlePrint();
                    return;
                }

                const workbook = buildExcel(rows);

                const date = format(new Date(), "yyyy-MM-dd");
                const baseName = `production-items-${date}`;

                if (fileFormat === "csv") {
                    XLSX.writeFile(
                        workbook,
                        `${baseName}.csv`,
                        { bookType: "csv" },
                    );
                } else if (fileFormat === "xls") {
                    XLSX.writeFile(
                        workbook,
                        `${baseName}.xls`,
                        { bookType: "biff8" },
                    );
                } else if (fileFormat === "xlsx") {
                    XLSX.writeFile(
                        workbook,
                        `${baseName}.xlsx`,
                        { bookType: "xlsx" },
                    );
                } else {
                    throw new Error("Unsupported export format.");
                }

                showSuccessToast(
                    `Production Item ${fileFormat.toUpperCase()} exported successfully.`
                );
            } catch (error) {
                console.error("PRODUCTION ITEM EXPORT ERROR:", error);

                showErrorToast(
                    error?.message || "Unable to export Production Items."
                );
            }
        },
        [
            unitsLoaded,
            getReportRows,
            buildExcel,
            handlePrint,
        ],
    );

    // The Print / Export / Email buttons live in the layout toolbar
    useEffect(() => {
        const handleHeaderButtonClick = (event) => {
            if (!(event.target instanceof Element)) return;

            const button = event.target.closest("#Print, #Email, #Export");

            if (!button) return;

            event.preventDefault();

            switch (button.id) {
                case "Print":
                    void handlePrint();
                    break;

                case "Export":
                    void handleExportFile("xls");
                    break;

                case "Email":
                    handleOpenEmailDialog();
                    break;

                default:
                    break;
            }
        };

        const handleExportEvent = (event) => {
            const requestedFormat = String(
                event.detail?.format || "xls"
            ).toLowerCase();

            if (["pdf", "csv", "xls", "xlsx"].includes(requestedFormat)) {
                void handleExportFile(requestedFormat);
            }
        };

        document.addEventListener("click", handleHeaderButtonClick, true);
        window.addEventListener("export", handleExportEvent);

        return () => {
            document.removeEventListener("click", handleHeaderButtonClick, true);
            window.removeEventListener("export", handleExportEvent);
        };
    }, [
        handlePrint,
        handleExportFile,
        handleOpenEmailDialog,
    ]);

    const applyReportTemplate = useCallback(
        (template, { silent = false } = {}) => {
            if (!template) return;

            const filters = template.filterOptions || {};
            const nextSearch = String(filters.search ?? filters.query ?? "").trim();

            setSearchInput(nextSearch);
            setSearchQuery(nextSearch);
            setStatusFilter(filters.status || "all");
            setCreatedFrom(filters.createdFrom || "");
            setCreatedTo(filters.createdTo || "");
            setUpdatedFrom(filters.updatedFrom || "");
            setUpdatedTo(filters.updatedTo || "");
            const firstValue = (value) =>
                Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "");

            setCreatedBy(firstValue(filters.createdBy));
            setUpdatedBy(firstValue(filters.updatedBy));
            setSelectedGroupIds(
                Array.isArray(filters.groupIds) ? filters.groupIds : [],
            );
            setRestockFilter(filters.restockFilter || "all");
            setRestockLevelMin(filters.restockLevelMin ?? "");
            setRestockLevelMax(filters.restockLevelMax ?? "");
            setClosingBalanceFrom(filters.closingBalanceFrom ?? "");
            setClosingBalanceTo(filters.closingBalanceTo ?? "");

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
                        .map((item) => ({ id: item.id, desc: Boolean(item.desc) })),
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
                showSuccessToast(`Applied template "${template.name}".`);
            }
        },
        [columns],
    );

    // Apply the default saved template once, when templates first load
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

    const handleDeleteReportTemplate = useCallback(
        async (event, template) => {
            event.preventDefault();
            event.stopPropagation();

            if (!template?.id || deletingReportId) return;

            try {
                setDeletingReportId(template.id);

                const response = await apiFetch("/api/inventory/report", {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: template.id }),
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(result.message || "Failed to delete report template.");
                }

                if (activeReportTemplate?.id === template.id) {
                    setActiveReportTemplate(null);
                }

                await queryClient.invalidateQueries({
                    queryKey: ["report-templates", REPORT_MODULE],
                });

                showSuccessToast("Report template deleted successfully.");
            } catch (error) {
                console.error("DELETE REPORT TEMPLATE ERROR:", error);
                showErrorToast(error.message || "Failed to delete report template.");
            } finally {
                setDeletingReportId(null);
            }
        },
        [activeReportTemplate?.id, deletingReportId, queryClient],
    );

    const currentFilterOptions = useMemo(
        () => ({
            search: searchQuery || String(searchInput ?? "").trim() || "",
            query: searchQuery || String(searchInput ?? "").trim() || "",
            status: statusFilter || "all",
            createdFrom: createdFrom || "",
            createdTo: createdTo || "",
            updatedFrom: updatedFrom || "",
            updatedTo: updatedTo || "",
            createdBy: createdBy || "",
            updatedBy: updatedBy || "",
            groupIds: selectedGroupIds,
            restockFilter: restockFilter || "all",
            restockLevelMin,
            restockLevelMax,
            closingBalanceFrom,
            closingBalanceTo,
        }),
        [
            searchQuery,
            searchInput,
            statusFilter,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            createdBy,
            updatedBy,
            selectedGroupIds,
            restockFilter,
            restockLevelMin,
            restockLevelMax,
            closingBalanceFrom,
            closingBalanceTo,
        ],
    );

    // -------------------------------------------------------------------------
    // ACTIVE FILTER BADGES
    // -------------------------------------------------------------------------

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
                setCreatedBy("");
                break;
            case "updatedBy":
                setUpdatedBy("");
                break;
            case "groups":
                setSelectedGroupIds([]);
                break;
            case "restock":
                setRestockFilter("all");
                break;
            case "restockLevel":
                setRestockLevelMin("");
                setRestockLevelMax("");
                break;
            case "closingBalance":
                setClosingBalanceFrom("");
                setClosingBalanceTo("");
                break;
            default:
                break;
        }

        setPagination((prev) =>
            prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
        );
        setActiveReportTemplate(null);
    };

    const activeFilterBadges = useMemo(() => {
        const badges = [];

        const rangeLabel = (from, to, format = (v) => v) => {
            const f = from !== "" && from != null ? format(from) : "Any";
            const t = to !== "" && to != null ? format(to) : "Any";
            return `${f} - ${t}`;
        };

        if (searchQuery) {
            badges.push({ key: "search", label: `Search: ${searchQuery}` });
        }

        if (statusFilter && statusFilter !== "all") {
            const text =
                String(statusFilter).charAt(0).toUpperCase() +
                String(statusFilter).slice(1);
            badges.push({ key: "status", label: `Status: ${text}` });
        }

        if (selectedGroupIds.length > 0) {
            const names = selectedGroupIds
                .map((id) => groups.find((g) => String(g.id) === String(id))?.groupName)
                .filter(Boolean)
                .join(", ");
            badges.push({
                key: "groups",
                label: `Item Group: ${names || `${selectedGroupIds.length} selected`}`,
            });
        }

        if (restockFilter && restockFilter !== "all") {
            badges.push({ key: "restock", label: `Restock: ${restockFilter}` });
        }

        if (restockLevelMin !== "" || restockLevelMax !== "") {
            badges.push({
                key: "restockLevel",
                label: `Restock Level: ${rangeLabel(restockLevelMin, restockLevelMax)}`,
            });
        }

        if (closingBalanceFrom !== "" || closingBalanceTo !== "") {
            badges.push({
                key: "closingBalance",
                label: `Closing Balance: ${rangeLabel(closingBalanceFrom, closingBalanceTo)}`,
            });
        }

        if (createdFrom || createdTo) {
            badges.push({
                key: "created",
                label: `Created: ${rangeLabel(createdFrom, createdTo, formatDate)}`,
            });
        }

        if (updatedFrom || updatedTo) {
            badges.push({
                key: "updated",
                label: `Updated: ${rangeLabel(updatedFrom, updatedTo, formatDate)}`,
            });
        }

        if (createdBy) {
            badges.push({
                key: "createdBy",
                label: `Created By: ${filterUserLabels[String(createdBy)] || createdBy}`,
            });
        }

        if (updatedBy) {
            badges.push({
                key: "updatedBy",
                label: `Updated By: ${filterUserLabels[String(updatedBy)] || updatedBy}`,
            });
        }

        return badges;
    }, [
        searchQuery,
        statusFilter,
        selectedGroupIds,
        groups,
        restockFilter,
        restockLevelMin,
        restockLevelMax,
        closingBalanceFrom,
        closingBalanceTo,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        createdBy,
        updatedBy,
        filterUserLabels,
    ]);

    const handleClearAllFilters = useCallback(() => {
        setSearchInput("");
        setSearchQuery("");
        setStatusFilter("all");
        setCreatedFrom("");
        setCreatedTo("");
        setUpdatedFrom("");
        setUpdatedTo("");
        setCreatedBy("");
        setUpdatedBy("");
        setSelectedGroupIds([]);
        setRestockFilter("all");
        setRestockLevelMin("");
        setRestockLevelMax("");
        setClosingBalanceFrom("");
        setClosingBalanceTo("");
        setColumnVisibility({});
        setActiveReportTemplate(null);
        setPagination((prev) =>
            prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
        );
    }, []);

    // -------------------------------------------------------------------------
    // TABLE
    // -------------------------------------------------------------------------

    const table = useReactTable({
        columns,
        data: items,
        pageCount: Math.ceil(totalRecords / pagination.pageSize),
        getRowId: (row) => String(row.id),
        // columnVisibility is wired in so the Columns button and saved
        // report templates both control which columns are shown
        state: { pagination, sorting, columnVisibility },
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
            const item = items[rowIndex];
            if (!item) return;

            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY, item });
        },
        [hasRowActions, items],
    );

    // -------------------------------------------------------------------------
    // TOOLBAR
    // -------------------------------------------------------------------------

    const renderToolbar = () => (
        <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="flex w-full items-center gap-2 sm:w-auto">
                    <div className="relative flex-1 sm:w-[250px] sm:flex-none">
                        <form
                            onSubmit={handleSearch}
                            className="flex w-full flex-col gap-2 sm:flex-row xl:max-w-2xl"
                        >
                            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                            <Input
                                type="text"
                                placeholder="Search production item"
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
                            <p>Search by item name, item group, description, unit of measure.</p>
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
                        <RefreshCw className={`size-4 ${checkingDb ? "animate-spin" : ""}`} />
                    </Button>
                </div>

                {canManage && (
                    <Button type="button" onClick={() => setAddDialogOpen(true)}>
                        <Plus className="mr-2 size-4" />
                        Add Production Item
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

                <ProductionItemClientFiltersSheet
                    trigger={
                        <Button type="button" variant="outline">
                            <Funnel className="mr-2 size-4" />
                            Filter
                        </Button>
                    }
                    statusFilter={statusFilter}
                    setStatusFilter={setStatusFilter}
                    selectedGroupIds={selectedGroupIds}
                    setSelectedGroupIds={setSelectedGroupIds}
                    restockFilter={restockFilter}
                    setRestockFilter={setRestockFilter}
                    createdFrom={createdFrom}
                    setCreatedFrom={setCreatedFrom}
                    createdTo={createdTo}
                    setCreatedTo={setCreatedTo}
                    updatedFrom={updatedFrom}
                    setUpdatedFrom={setUpdatedFrom}
                    updatedTo={updatedTo}
                    setUpdatedTo={setUpdatedTo}
                    createdBy={createdBy}
                    setCreatedBy={setCreatedBy}
                    updatedBy={updatedBy}
                    setUpdatedBy={setUpdatedBy}
                    restockLevelMin={restockLevelMin}
                    setRestockLevelMin={setRestockLevelMin}
                    restockLevelMax={restockLevelMax}
                    setRestockLevelMax={setRestockLevelMax}
                    closingBalanceFrom={closingBalanceFrom}
                    setClosingBalanceFrom={setClosingBalanceFrom}
                    closingBalanceTo={closingBalanceTo}
                    setClosingBalanceTo={setClosingBalanceTo}
                    searchInput={searchInput}
                    setSearchInput={setSearchInput}
                    handleSearch={handleSearch}
                    setPagination={setPagination}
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

    // -------------------------------------------------------------------------
    // RENDER
    // -------------------------------------------------------------------------

    if (!canView) {
        return (
            <Card>
                <CardHeader>
                    <div>
                        <h3 className="text-lg font-semibold">Access Denied</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                            You do not have permission to view Production Items.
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
                tableClassNames={{ edgeCell: "px-5" }}
            >
                <Card>
                    {/* Direct invocation prevents the search field from remounting */}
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

            {/* ADD */}
            <ProductionItemAddDialog
                open={addDialogOpen}
                closeDialog={() => setAddDialogOpen(false)}
                onSuccess={async (item) => {
                    await createNotification({
                        action: "created",
                        title: "Production Item Created",
                        message: item?.ItemName
                            ? `Production item "${item.ItemName}" was created successfully.`
                            : "A new production item was created successfully.",
                        id: item?.id || null,
                        name: item?.ItemName,
                    });

                    showSuccessToast(
                        item?.ItemName
                            ? `Production item "${item.ItemName}" created successfully`
                            : "Production item created successfully",
                    );

                    await refreshItems();
                    await syncInventory();
                }}
            />

            {/* EDIT */}
            {selectedItem && editDialogOpen && (
                <ProductionItemEditDialog
                    open={editDialogOpen}
                    ItemMaster={selectedItem}
                    closeDialog={() => {
                        setEditDialogOpen(false);
                        setSelectedItem(null);
                    }}
                    onSuccess={async (item) => {
                        const updated = item || selectedItem;

                        setEditDialogOpen(false);
                        setSelectedItem(null);

                        await createNotification({
                            action: "updated",
                            title: "Production Item Updated",
                            message: updated?.ItemName
                                ? `Production item "${updated.ItemName}" was updated successfully.`
                                : "A production item was updated successfully.",
                            id: updated?.id,
                            name: updated?.ItemName,
                        });

                        showSuccessToast("Production item updated successfully");

                        await refreshItems();
                        await syncInventory();
                    }}
                />
            )}

            {/* VIEW */}
            {selectedItem && viewDialogOpen && (
                <ProductionItemViewDialog
                    open={viewDialogOpen}
                    ItemMaster={selectedItem}
                    closeDialog={() => {
                        setViewDialogOpen(false);
                        setSelectedItem(null);
                    }}
                />
            )}

            {/* EMAIL */}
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
                            <DialogTitle>Email Production Items</DialogTitle>
                            <DialogDescription>
                                Select recipients and send the production item report.
                            </DialogDescription>
                        </DialogHeader>

                        <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
                            <DialogBody className="space-y-6 px-6 min-h-0">
                                <div className="flex items-center justify-between gap-3">
                                    <label className="text-sm font-medium">Recipient Email</label>
                                    <span className="text-xs text-muted-foreground">
                                        {selectedRecipientEmails.length} of {staffList.length} selected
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
                                                const person = staffList.find((staff) => staff.email === email);

                                                return (
                                                    <span
                                                        key={email}
                                                        className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs"
                                                    >
                                                        <span className="max-w-[220px] truncate">{person?.name || email}</span>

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

                                <div className="overflow-hidden rounded-lg border">
                                    <div className="border-b bg-muted/30 p-2">
                                        <label className="flex cursor-pointer items-center gap-2">
                                            <Checkbox
                                                checked={
                                                    staffList.length > 0 &&
                                                    staffList.every((person) => selectedRecipientEmails.includes(person.email))
                                                }
                                                disabled={staffLoading || staffList.length === 0}
                                                onCheckedChange={(checked) => {
                                                    setSelectedRecipientEmails((previous) =>
                                                        checked === true
                                                            ? [...new Set([...previous, ...staffList.map((person) => person.email)])]
                                                            : previous.filter(
                                                                (email) => !staffList.some((person) => person.email === email),
                                                            ),
                                                    );
                                                }}
                                            />
                                            <span className="text-sm font-medium">Select all staff</span>
                                        </label>
                                    </div>

                                    <ScrollArea className="grow max-h-50 flex flex-col h-full overflow-hidden">
                                        <div className="p-2">
                                            {staffLoading ? (
                                                <p className="p-3 text-sm text-muted-foreground">Loading staff...</p>
                                            ) : staffList.length === 0 ? (
                                                <p className="p-3 text-sm text-muted-foreground">
                                                    No staff email addresses found.
                                                </p>
                                            ) : (
                                                <div className="space-y-1">
                                                    {staffList.map((person) => {
                                                        const isSelected = selectedRecipientEmails.includes(person.email);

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
                                                                                ? [...new Set([...previous, person.email])]
                                                                                : previous.filter((email) => email !== person.email),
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
                                    <label htmlFor="production-item-subject" className="text-sm font-medium">
                                        Subject
                                    </label>
                                    <Input
                                        id="production-item-subject"
                                        required
                                        value={emailSubject}
                                        onChange={(event) => setEmailSubject(event.target.value)}
                                        placeholder="Production Item Report"
                                    />
                                </div>

                                <div className="rounded-lg border p-3 transition-colors hover:bg-muted/30">
                                    <label className="flex cursor-pointer items-start gap-3">
                                        <Checkbox
                                            className="mt-0.5"
                                            checked={attachExcel}
                                            onCheckedChange={(checked) => setAttachExcel(checked === true)}
                                        />

                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-medium">Add Excel attachment</span>
                                            <span className="mt-1 block text-xs text-muted-foreground">
                                                Attach the production item report as an Excel file (.xlsx) to the email.
                                            </span>
                                        </span>
                                        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                                    </label>
                                </div>

                                <div className="space-y-2">
                                    <label htmlFor="production-item-message" className="text-sm font-medium">
                                        Message
                                    </label>
                                    <ScrollArea className="h-[150px] w-full">
                                        <Textarea
                                            id="production-item-message"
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
                                    disabled={emailSending || staffLoading || selectedRecipientEmails.length === 0}
                                >
                                    <Mail className="mr-2 size-4" />
                                    {emailSending ? "Sending Email..." : "Send Email"}
                                </Button>
                            </DialogFooter>
                        </ScrollArea>
                    </form>
                </DialogContent>
            </Dialog>

            {/* COPY */}
            <Dialog
                open={copyDialogOpen}
                onOpenChange={(open) => {
                    if (copyLoading) return;

                    setCopyDialogOpen(open);

                    if (!open) {
                        setCopySourceItem(null);
                        setCopyItemName("");
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Copy Production Item</DialogTitle>
                        <DialogDescription>
                            Enter a unique name for the copied item. The suggested name can be changed before
                            saving.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            handleConfirmCopyItem();
                        }}
                    >
                        <div className="space-y-2">
                            <label htmlFor="copy-production-item-name" className="text-sm font-medium">
                                Item Name <span className="text-destructive">*</span>
                            </label>

                            <Input
                                id="copy-production-item-name"
                                value={copyItemName}
                                onChange={(event) => setCopyItemName(event.target.value)}
                                placeholder="Enter item name"
                                maxLength={150}
                                required
                                autoFocus
                                disabled={copyLoading}
                            />

                            {copySourceItem && (
                                <p className="text-xs text-muted-foreground">
                                    Copying from: {copySourceItem.ItemName}
                                </p>
                            )}
                        </div>

                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setCopyDialogOpen(false)}
                                disabled={copyLoading}
                            >
                                Cancel
                            </Button>

                            <Button type="submit" disabled={copyLoading || !copyItemName.trim()}>
                                <Copy className="mr-2 size-4" />
                                {copyLoading ? "Copying..." : "Copy Item"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Single Item Delete Dialog */}
            {selectedItem && (
                <ProductionItemDeleteDialog
                    open={deleteDialogOpen}
                    ItemMaster={selectedItem}
                    loading={deleteLoading}
                    onConfirm={handleDeleteConfirm}
                    closeDialog={() => {
                        if (deleteLoading) return;

                        setDeleteDialogOpen(false);
                        setSelectedItem(null);
                    }}
                />
            )}

            {/* Bulk Delete Dialog */}
            <ProductionItemsDeleteDialog
                open={showDeleteDialog}
                onOpenChange={setShowDeleteDialog}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={handleConfirmBulkDelete}
            />

            {/* BULK STATUS */}
            <ProductionItemActiveDialog
                open={activeDialogOpen}
                onOpenChange={setActiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(true)}
            />

            <ProductionItemInactiveDialog
                open={inactiveDialogOpen}
                onOpenChange={setInactiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(false)}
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
                moduleName={REPORT_MODULE}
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
                        queryKey: ["report-templates", REPORT_MODULE],
                    });
                }}
            />
        </>
    );
}