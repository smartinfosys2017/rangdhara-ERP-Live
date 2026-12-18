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
} from "@/components/ui/tooltip";

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";

import LocationAddDialog from "./location-add-dialog";
import LocationEditDialog from "./location-edit-dialog";
import LocationViewDialog from "./location-view-dialog";
import LocationDeleteDialog from "./location-delete-dialog";
import { StoreClientFiltersSheet } from "./sheet/filters-sheet";

import LocationsActiveDialog from "./locations-active-dialog";
import LocationsInactiveDialog from "./locations-inactive-dialog";
import LocationsDeleteDialog from "./locations-delete-dialog";
import ReportTemplateDialog from "./report-template-dialog";

import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

// =======================================================
// TOAST HELPERS
// =======================================================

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

// =======================================================
// NOTIFICATION
// =======================================================

const createLocationNotification = async ({
    action,
    title,
    message,
    locationId = null,
    locationName = null,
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
                    locationId !== null && locationId !== undefined
                        ? String(locationId)
                        : null,
                entityType: "warehouse",
                entityName: locationName || "Warehouse",
                url: "/inventory/location",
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
        console.error("Warehouse NOTIFICATION ERROR:", error);
        return null;
    }
};

// =======================================================
// HELPERS
// =======================================================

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
// =======================================================
// COMPONENT
// =======================================================
const generateLocationCode = () => {
    const randomPart = Math.random().toString(36).substring(2, 10).toUpperCase();

    return `LOC-${randomPart}`;
};
const LocationList = () => {
    const queryClient = useQueryClient();
    const { data: session } = useSession();

    // ===================================================
    // PERMISSIONS
    // ===================================================

    const userPermissions = useMemo(
        () => session?.user?.permissions || [],
        [session?.user?.permissions],
    );

    const canView = can("location.view", userPermissions);
    const canManage = can("location.manage", userPermissions);
    const canEdit = can("location.edit", userPermissions);
    const canDelete = can("location.delete", userPermissions);

    // ===================================================
    // TABLE STATE
    // ===================================================

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });

    const [sorting, setSorting] = useState([{ id: "locationName", desc: false }]);
    const [columnVisibility, setColumnVisibility] = useState({});

    // ===================================================
    // SEARCH AND FILTERS
    // ===================================================

    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [statusFilter, setStatusFilter] = useState("all");

    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");
    const [updatedFrom, setUpdatedFrom] = useState("");
    const [updatedTo, setUpdatedTo] = useState("");

    const [createdByFilter, setCreatedByFilter] = useState("");
    const [updatedByFilter, setUpdatedByFilter] = useState("");

    // ===================================================
    // SELECTION
    // ===================================================

    const [selectedIds, setSelectedIds] = useState([]);
    const [bulkLoading, setBulkLoading] = useState(false);
    // Right-click row context menu
    const [contextMenu, setContextMenu] = useState(null); // { x, y, item }
    // ===================================================
    // CONNECTION
    // ===================================================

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

    // ===================================================
    // CRUD DIALOGS
    // ===================================================

    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [editDialogOpen, setEditDialogOpen] = useState(false);
    const [viewDialogOpen, setViewDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

    const [selectedLocation, setSelectedLocation] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);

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
    // BULK DIALOGS
    // ===================================================

    const [activeDialogOpen, setActiveDialogOpen] = useState(false);
    const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
    const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

    // ===================================================
    // COPY DIALOG
    // ===================================================

    const [copyDialogOpen, setCopyDialogOpen] = useState(false);
    const [copySourceItem, setCopySourceItem] = useState(null);

    const [copyLocationName, setCopyLocationName] = useState("");
    const [copyLocationCode, setCopyLocationCode] = useState("");

    const [copyLoading, setCopyLoading] = useState(false);

    // ===================================================
    // REPORT TEMPLATES
    // ===================================================

    const [reportDialogOpen, setReportDialogOpen] = useState(false);
    const [reportDraftFilters, setReportDraftFilters] = useState(null);
    const [activeReportTemplate, setActiveReportTemplate] = useState(null);
    const [deletingReportId, setDeletingReportId] = useState(null);
    const defaultTemplateAppliedRef = useRef(false);

    // ===================================================
    // REFRESH
    // ===================================================

    const refreshLocations = useCallback(async () => {
        await queryClient.invalidateQueries({
            queryKey: ["location"],
        });
    }, [queryClient]);

    // ===================================================
    // INVENTORY SYNC
    // ===================================================

    const syncInventoryLocations = useCallback(async () => {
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
                headers: {
                    "Content-Type": "application/json",
                },
                cache: "no-store",
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result?.message || "Inventory sync failed");
            }

            window.dispatchEvent(new CustomEvent("notifications-refresh"));

            return result;
        } catch (error) {
            console.error("Warehouse SYNC ERROR:", error);
            showError(error.message);
            return null;
        } finally {
            syncingRef.current = false;
            setSyncing(false);
        }
    }, []);

    // ===================================================
    // DATABASE STATUS
    // ===================================================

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
            console.error("DATABASE STATUS ERROR:", error);

            setDbStatus((prev) => ({
                ...prev,
                online: false,
                loading: false,
            }));
        } finally {
            setCheckingDb(false);
        }
    }, []);

    // ===================================================
    // FETCH Warehouse
    // ===================================================

    const fetchLocations = useCallback(async () => {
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
            `/api/inventory/location?${params.toString()}`,
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed loading warehouse");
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

    const { data, isLoading } = useQuery({
        queryKey: [
            "location",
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
        queryFn: fetchLocations,
        staleTime: 0,
    });

    const locations = data?.data || [];
    const totalRecords = Number(data?.pagination?.total || 0);

    // ===================================================
    // SAVED REPORT TEMPLATES
    // ===================================================

    const { data: reportTemplatesData, isLoading: reportTemplatesLoading } =
        useQuery({
            queryKey: ["report-templates", "Warehouse"],
            queryFn: async () => {
                const response = await apiFetch(
                    "/api/inventory/report?moduleName=Warehouse",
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

        locations.forEach((location) => {
            const customFields = parseCustomFields(location.customFields);

            Object.keys(customFields).forEach((key) => {
                keys.add(key);
            });
        });

        return Array.from(keys);
    }, [locations]);
    // ===================================================
    // SELECTION HELPERS
    // ===================================================

    const currentPageIds = useMemo(
        () => locations.map((item) => String(item.id)),
        [locations],
    );

    const allCurrentPageSelected =
        currentPageIds.length > 0 &&
        currentPageIds.every((id) => selectedIds.includes(id));

    const toggleRowSelection = useCallback((id) => {
        const normalizedId = String(id);

        setSelectedIds((prev) =>
            prev.includes(normalizedId)
                ? prev.filter((value) => value !== normalizedId)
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

    // ===================================================
    // REPORT DATA
    // ===================================================

    const getLocationReportRows = useCallback(async () => {
        if (selectedIds.length > 0) {
            const selectedSet = new Set(selectedIds.map(String));

            return locations.filter((item) => selectedSet.has(String(item.id)));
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
            `/api/inventory/location?${params.toString()}`,
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed to load warehouse");
        }

        return result.data || [];
    }, [
        selectedIds,
        locations,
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

    // ===================================================
    // SEARCH
    // ===================================================

    const handleSearch = useCallback(
        (event) => {
            event?.preventDefault();

            setPagination((prev) => ({
                ...prev,
                pageIndex: 0,
            }));

            setSearchQuery(searchInput.trim());
        },
        [searchInput],
    );

    // ===================================================
    // FILTER RESET AND SELECTION RESET
    // ===================================================

    useEffect(() => {
        setPagination((prev) =>
            prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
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

    // ===================================================
    // DELETE Warehouse
    // ===================================================

    const handleDelete = useCallback((item) => {
        setSelectedLocation(item);
        setDeleteDialogOpen(true);
    }, []);

    const handleDeleteConfirm = useCallback(async () => {
        if (!selectedLocation?.id) return;

        try {
            setDeleteLoading(true);

            const response = await apiFetch("/api/inventory/location", {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    id: selectedLocation.id,
                }),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Delete failed");
            }

            showSuccess("Warehouse deleted successfully.");

            await createLocationNotification({
                action: "deleted",
                title: "Warehouse Deleted",
                message: `${selectedLocation.locationName} warehouse has been deleted.`,
                locationId: selectedLocation.id,
                locationName: selectedLocation.locationName,
            });

            setDeleteDialogOpen(false);

            setSelectedIds((prev) =>
                prev.filter((id) => id !== String(selectedLocation.id)),
            );

            setSelectedLocation(null);

            await refreshLocations();
            await syncInventoryLocations();
        } catch (error) {
            console.error("Warehouse DELETE ERROR:", error);
            showError(error.message || "Delete failed");
        } finally {
            setDeleteLoading(false);
        }
    }, [selectedLocation, refreshLocations, syncInventoryLocations]);

    // ===================================================
    // EXISTING Warehouse CODES AND NAMES
    // ===================================================

    const getExistingLocations = useCallback(async () => {
        const params = new URLSearchParams({
            page: "1",
            limit: "10000",
            sort: "createdAt",
            dir: "desc",
        });

        const response = await apiFetch(
            `/api/inventory/location?${params.toString()}`,
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Unable to check existing warehouse.");
        }

        return result.data || [];
    }, []);

    // ===================================================
    // COPY Warehouse
    // ===================================================

    const handleCopyLocation = useCallback(
        async (item) => {
            try {
                const originalName = String(item.locationName || "").trim();

                if (!originalName) {
                    showError("Warehouse name is missing.");
                    return;
                }

                const existingLocations = await getExistingLocations();

                const existingNames = new Set(
                    existingLocations.map((location) =>
                        String(location.locationName || "")
                            .trim()
                            .toLowerCase(),
                    ),
                );

                const existingCodes = new Set(
                    existingLocations.map((location) =>
                        String(location.locationCode || "")
                            .trim()
                            .toLowerCase(),
                    ),
                );

                // Generate unique warehouse name.
                let copiedName = `${originalName} (Copy)`;
                let counter = 2;

                while (existingNames.has(copiedName.toLowerCase())) {
                    copiedName = `${originalName} (Copy ${counter})`;
                    counter++;
                }

                // Generate a new unique random warehouse code.
                let copiedCode = generateLocationCode();

                while (existingCodes.has(copiedCode.toLowerCase())) {
                    copiedCode = generateLocationCode();
                }

                setCopySourceItem(item);
                setCopyLocationName(copiedName);
                setCopyLocationCode(copiedCode);
                setCopyDialogOpen(true);
            } catch (error) {
                console.error("OPEN Warehouse COPY ERROR:", error);
                showError(error.message);
            }
        },
        [getExistingLocations],
    );

    const handleConfirmCopyLocation = useCallback(async () => {
        if (!copySourceItem?.id) {
            showError("Please select a warehouse to copy.");
            return;
        }

        const finalName = copyLocationName.trim();
        const finalCode = copyLocationCode.trim();

        if (!finalName || !finalCode) {
            showError("Warehouse name and Warehouse code are required.");

            return;
        }

        if (finalName.length > 255 || finalCode.length > 25) {
            showError("Warehouse name or code exceeds the allowed character limit.");

            return;
        }

        try {
            setCopyLoading(true);

            const existingLocations = await getExistingLocations();

            const nameExists = existingLocations.some(
                (location) =>
                    String(location.locationName || "")
                        .trim()
                        .toLowerCase() === finalName.toLowerCase(),
            );

            const codeExists = existingLocations.some(
                (location) =>
                    String(location.locationCode || "")
                        .trim()
                        .toLowerCase() === finalCode.toLowerCase(),
            );

            if (nameExists) {
                throw new Error("This warehouse name already exists.");
            }

            if (codeExists) {
                throw new Error("This warehouse code already exists.");
            }

            const response = await apiFetch("/api/inventory/location", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    locationName: finalName,
                    locationCode: finalCode,
                    status: Boolean(copySourceItem.status),
                }),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to copy warehouse.");
            }

            showSuccess("Warehouse copied successfully.");

            await createLocationNotification({
                action: "created",
                title: "Warehouse Copied",
                message: `${finalName} was copied from ${copySourceItem.locationName}.`,
                locationId: result.data?.id,
                locationName: finalName,
            });

            setCopyDialogOpen(false);
            setCopySourceItem(null);
            setCopyLocationName("");
            setCopyLocationCode("");

            await refreshLocations();
            await syncInventoryLocations();
        } catch (error) {
            console.error("Warehouse COPY ERROR:", error);
            showError(error.message);
        } finally {
            setCopyLoading(false);
        }
    }, [
        copySourceItem,
        copyLocationName,
        copyLocationCode,
        getExistingLocations,
        refreshLocations,
        syncInventoryLocations,
    ]);

    // ===================================================
    // SINGLE Warehouse STATUS
    // ===================================================

    const handleToggleLocationStatus = useCallback(
        async (item) => {
            const nextStatus = !Boolean(item.status);

            try {
                const response = await apiFetch("/api/inventory/location", {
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
                    throw new Error(result.message || "Status update failed");
                }

                showSuccess(
                    `${item.locationName} marked ${nextStatus ? "active" : "inactive"}`,
                    "warehouse-status",
                );

                await refreshLocations();
                await syncInventoryLocations();
            } catch (error) {
                console.error("Warehouse STATUS ERROR:", error);
                showError(error.message);
            }
        },
        [refreshLocations, syncInventoryLocations],
    );

    // ===================================================
    // BULK STATUS
    // ===================================================

    const handleBulkStatus = useCallback(
        async (status) => {
            if (!selectedIds.length) {
                showError("Select at least one warehouse");
                return;
            }

            if (!(canManage || canEdit)) {
                showError("You do not have permission to change warehouse status");

                return;
            }

            const idsToUpdate = [...selectedIds];

            try {
                setBulkLoading(true);

                const response = await apiFetch("/api/inventory/location", {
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
                    throw new Error(result.message || "Bulk status update failed.");
                }

                showSuccess(
                    `${result.count ?? idsToUpdate.length} warehouse(s) marked ${status ? "active" : "inactive"}`,
                    "warehouse-status-update",
                );

                setActiveDialogOpen(false);
                setInactiveDialogOpen(false);
                setSelectedIds([]);

                await refreshLocations();
                await syncInventoryLocations();
            } catch (error) {
                console.error("BULK Warehouse STATUS ERROR:", error);
                showError(error.message);
            } finally {
                setBulkLoading(false);
            }
        },
        [selectedIds, canManage, canEdit, refreshLocations, syncInventoryLocations],
    );

    // ===================================================
    // BULK DELETE
    // ===================================================

    const handleBulkDelete = useCallback(() => {
        if (!selectedIds.length) {
            showError("Select at least one warehouse");
            return;
        }

        if (!canDelete) {
            showError("You do not have permission to delete warehouse");

            return;
        }

        setBulkDeleteDialogOpen(true);
    }, [selectedIds, canDelete]);

    const handleConfirmBulkDelete = useCallback(async () => {
        if (!selectedIds.length || bulkLoading) return;

        const idsToDelete = [...selectedIds];

        try {
            setBulkLoading(true);

            const response = await apiFetch("/api/inventory/location", {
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
                throw new Error(result.message || "Bulk delete failed.");
            }

            showSuccess(
                `${result.count ?? idsToDelete.length} warehouse(s) deleted`,
                "warehouse-delete",
            );

            setBulkDeleteDialogOpen(false);
            setSelectedIds([]);

            await refreshLocations();
            await syncInventoryLocations();
        } catch (error) {
            console.error("BULK Warehouse DELETE ERROR:", error);
            showError(error.message);
        } finally {
            setBulkLoading(false);
        }
    }, [selectedIds, bulkLoading, refreshLocations, syncInventoryLocations]);

    // ===================================================
    // EMAIL DIALOG
    // ===================================================

    const handleOpenEmailDialog = useCallback(() => {
        setSelectedRecipientEmails([]);
        setAttachExcel(true);

        setEmailSubject("Warehouse Report");

        setEmailMessage(
            [
                "Dear Team,",
                "",
                "Please find the Warehouse report for your review.",
                "",
                "The report includes the warehouse name, warehouse code, status, and creation and update dates.",
                "",
                "Please review the information and let us know if any corrections are required.",
                "",
                "Regards,",
                "Inventory Management Team",
            ].join("\n"),
        );

        setEmailDialogOpen(true);
    }, []);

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

    // ===================================================
    // ONLINE / OFFLINE
    // ===================================================

    useEffect(() => {
        const handleOnline = async () => {
            setIsOnline(true);

            await checkDbStatus();
            await syncInventoryLocations();
            await refreshLocations();
        };

        const handleOffline = () => {
            setIsOnline(false);

            setDbStatus((prev) => ({
                ...prev,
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
    }, [checkDbStatus, syncInventoryLocations, refreshLocations]);

    useEffect(() => {
        void checkDbStatus();

        const interval = setInterval(() => void checkDbStatus(), 30000);

        return () => clearInterval(interval);
    }, [checkDbStatus]);

    // Shared menu items: used by both the "..." button menu and the right-click menu
    const renderRowActionItems = useCallback(
        (item) => (
            <>
                {canView && (
                    <DropdownMenuItem
                        onClick={() => {
                            setSelectedLocation(item);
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
                            setSelectedLocation(item);
                            setEditDialogOpen(true);
                        }}
                    >
                        <Pencil className="mr-2 size-4" />
                        Edit
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() => void handleCopyLocation(item)}
                    >
                        <Copy className="mr-2 size-4" />
                        Copy
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() =>
                            void handleToggleLocationStatus(item)
                        }
                    >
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
            handleCopyLocation,
            handleToggleLocationStatus,
        ],
    );
    // ===================================================
    // TABLE COLUMNS
    // ===================================================

    const columns = useMemo(
        () => [
            {
                id: "select",

                header: () => (
                    <Checkbox
                        aria-label="Select all rows on this page"
                        checked={allCurrentPageSelected}
                        onClick={(event) => event.stopPropagation()}
                        onCheckedChange={toggleCurrentPageSelection}
                        disabled={!locations.length || bulkLoading}
                    />
                ),

                cell: ({ row }) => {
                    const item = row.original;
                    const id = String(item.id);

                    return (
                        <Checkbox
                            aria-label={`Select ${item.locationName}`}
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
                    <span>#{String(row.original.id).substring(0, 8)}</span>
                ),

                size: 120,
                enableHiding: true,
                meta: {
                    headerTitle: "ID",
                },
            },
            {
                accessorKey: "locationName",
                id: "locationName",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Warehouse Name"
                        column={column}
                        visibility
                    />
                ),
                meta: {
                    headerTitle: "Warehouse Name",
                },
                cell: ({ row }) => (
                    <span className="font-medium">
                        {row.original.locationName}
                    </span>
                ),

                size: 220,
            },
            {
                accessorKey: "locationCode",
                id: "locationCode",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Warehouse Code"
                        column={column}
                        visibility
                    />
                ),
                meta: {
                    headerTitle: "Warehouse Code",
                },

                cell: ({ row }) => (
                    <span>{row.original.locationCode || "-"}</span>
                ),

                size: 180,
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
                        {row.original.status ? "Active" : "Inactive"}
                    </span>
                ),

                size: 110,
                meta: {
                    headerTitle: "Status",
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

                cell: ({ row }) => formatDate(row.original?.createdAt),

                size: 150,
                enableSorting: true,

                meta: {
                    headerTitle: "Created Date",
                    skeleton: <Skeleton className="h-7 w-24" />,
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
                    <span>{row.original.createdByName || "-"}</span>
                ),

                size: 180,
                enableSorting: false,

                meta: {
                    headerTitle: "Created By",
                    skeleton: <Skeleton className="h-7 w-24" />,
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

                cell: ({ row }) => formatDate(row.original?.updatedAt),

                size: 150,
                enableSorting: true,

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
                    <span>{row.original.updatedByName || "-"}</span>
                ),

                size: 180,
                enableSorting: false,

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
                                    aria-label={`Actions for ${item.locationName}`}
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
            locations,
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

            const response = await fetch("/api/inventory/location/email-report", {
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

                    // Send currently visible table columns.
                    visibleColumns: visibleColumnIds,

                    // Send column labels for Excel headers.
                    columnLabels,
                }),
            });

            const result = await response.json();

            if (!response.ok || result.success === false) {
                throw new Error(
                    result.error || result.message || "Failed to send email.",
                );
            }

            showSuccess(
                attachExcel
                    ? "Email sent successfully with the Excel attachment."
                    : "Email sent successfully.",
                "warehouse-email",
            );

            setEmailDialogOpen(false);
        } catch (error) {
            console.error("Warehouse EMAIL ERROR:", error);
            showError(error.message);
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
        visibleColumnIds,
        columnLabels,
    ]);
    // ===================================================
    // EXCEL / CSV EXPORT
    // ===================================================

    const buildLocationExcel = useCallback(
        (items) => {
            const selectedColumns = visibleColumnIds.map((columnId) => ({
                id: columnId,
                label: columnLabels[columnId] || columnId,
            }));

            const rows = items.map((item) => {
                const customFields = parseCustomFields(item.customFields);
                const row = {};

                selectedColumns.forEach(({ id, label }) => {
                    switch (id) {
                        case "id":
                            row[label] = item.id || "";
                            break;

                        case "locationName":
                            row[label] = item.locationName || "";
                            break;

                        case "locationCode":
                            row[label] = item.locationCode || "";
                            break;

                        case "status":
                            row[label] = item.status ? "Active" : "Inactive";
                            break;

                        case "createdAt":
                            row[label] = formatDate(item.createdAt);
                            break;

                        case "createdByName":
                            row[label] = item.createdByName || "-";
                            break;

                        case "updatedAt":
                            row[label] = formatDate(item.updatedAt);
                            break;

                        case "updatedByName":
                            row[label] = item.updatedByName || "-";
                            break;

                        default:
                            if (id.startsWith("customFields.")) {
                                const key = id.replace("customFields.", "");
                                row[label] = formatCustomFieldValue(customFields[key]);
                            }
                            break;
                    }
                });

                return row;
            });

            const worksheet = XLSX.utils.json_to_sheet(rows, {
                header: selectedColumns.map((column) => column.label),
            });

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(workbook, worksheet, "Locations");

            return { workbook, selectedColumns };
        },
        [visibleColumnIds, columnLabels],
    );

    // ===================================================
    // PDF / PRINT
    // ===================================================

    const handlePrintLocations = useCallback(async () => {
        try {
            const items = await getLocationReportRows();

            if (!items.length) {
                showError("No locations to print");
                return;
            }

            const { selectedColumns } = buildLocationExcel(items);

            if (!selectedColumns.length) {
                showError("Please select at least one column to print");
                return;
            }

            const headers = selectedColumns
                .map((column) => `<th>${escapeHtml(column.label)}</th>`)
                .join("");

            const rows = items
                .map((item) => {
                    const customFields = parseCustomFields(item.customFields);

                    const cells = selectedColumns.map(({ id }) => {
                        let value = "-";

                        switch (id) {
                            case "id":
                                value = item.id || "-";
                                break;

                            case "locationName":
                                value = item.locationName || "-";
                                break;

                            case "locationCode":
                                value = item.locationCode || "-";
                                break;

                            case "status":
                                value = item.status ? "Active" : "Inactive";
                                break;

                            case "createdAt":
                                value = formatDate(item.createdAt);
                                break;

                            case "createdByName":
                                value = item.createdByName || "-";
                                break;

                            case "updatedAt":
                                value = formatDate(item.updatedAt);
                                break;

                            case "updatedByName":
                                value = item.updatedByName || "-";
                                break;

                            default:
                                if (id.startsWith("customFields.")) {
                                    const key = id.replace("customFields.", "");
                                    value = formatCustomFieldValue(customFields[key]);
                                }
                                break;
                        }

                        return `<td>${escapeHtml(value)}</td>`;
                    }).join("");

                    return `<tr>${cells}</tr>`;
                })
                .join("");

            const printWindow = window.open("", "_blank", "width=1200,height=800");

            if (!printWindow) {
                showError("Please allow pop-ups to print the report");
                return;
            }

            printWindow.document.write(`
            <!doctype html>
            <html>
                <head>
                    <title>Warehouse Report</title>
                    <meta charset="utf-8">
                    <style>
                        body {
                            font-family: Arial, sans-serif;
                            padding: 24px;
                            color: #222;
                        }
                        h1 {
                            font-size: 22px;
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
                    <h1>Warehouse Report</h1>
                    <p>Generated: ${escapeHtml(new Date().toLocaleString())}</p>
                    <p>Total records: ${items.length}</p>

                    <table>
                        <thead>
                            <tr>${headers}</tr>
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
            console.error("Warehouse PRINT ERROR:", error);
            showError(error.message);
        }
    }, [getLocationReportRows, buildLocationExcel]);

    // ===================================================
    // EXPORT FILE
    // ===================================================

    const handleExportFile = useCallback(
        async (format) => {
            try {
                if (format === "pdf") {
                    await handlePrintLocations();
                    return;
                }

                toast.loading("Preparing export...", {
                    id: "warehouse-export",
                });

                const items = await getLocationReportRows();

                if (!items.length) {
                    showError("No warehouses to export", "warehouse-export");
                    return;
                }

                const { workbook } = buildLocationExcel(items);

                if (format === "csv") {
                    XLSX.writeFile(workbook, "Warehouse.csv", {
                        bookType: "csv",
                    });
                } else if (format === "xls") {
                    XLSX.writeFile(workbook, "Warehouse.xls", {
                        bookType: "biff8",
                    });
                }

                showSuccess(
                    `${items.length} warehouse(s) exported successfully.`,
                    "warehouse-export",
                );
            } catch (error) {
                console.error("WAREHOUSE EXPORT ERROR:", error);
                showError(error.message || "Export failed", "warehouse-export");
            }
        },
        [getLocationReportRows, buildLocationExcel, handlePrintLocations],
    );
    // ===================================================
    // REPORT BUTTON EVENTS
    // ===================================================

    useEffect(() => {
        const handleReportButtonClick = (event) => {
            if (!(event.target instanceof Element)) return;

            const button = event.target.closest("#Print, #Export, #Email");

            if (!button) return;
            if (!window.location.pathname.includes("/location")) return;

            switch (button.id) {
                case "Print":
                    event.preventDefault();
                    void handlePrintLocations();
                    break;

                case "Export":
                    event.preventDefault();
                    void handleExportFile("xls");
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
    }, [handlePrintLocations, handleExportFile, handleOpenEmailDialog]);

    useEffect(() => {
        const handleLocationExport = (event) => {
            const format = event.detail?.format;

            if (["pdf", "csv", "xls"].includes(format)) {
                void handleExportFile(format);
            }
        };

        window.addEventListener("export", handleLocationExport);

        return () => {
            window.removeEventListener("export", handleLocationExport);
        };
    }, [handleExportFile]);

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
                    "warehouse-report-template",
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
                    queryKey: ["report-templates", "Warehouse"],
                });

                showSuccess(
                    "Report template deleted successfully.",
                    "warehouse-report-template",
                );
            } catch (error) {
                console.error("DELETE REPORT TEMPLATE ERROR:", error);
                showError(
                    error.message || "Failed to delete report template.",
                    "warehouse-report-template",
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

    // ===================================================
    // TABLE
    // ===================================================

    const table = useReactTable({
        columns,
        data: locations,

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

    // ===================================================
    // TOOLBAR
    // ===================================================
    // Right-click on a body row -> open the same actions menu at the cursor
    const hasRowActions = canView || canEdit || canManage || canDelete;

    const handleRowContextMenu = useCallback(
        (event) => {
            if (!hasRowActions) return;

            // Only react to body rows. Header right-click keeps the browser default.
            const tr = event.target.closest("tbody tr");
            if (!tr) return;

            const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
            const item = locations[rowIndex];
            if (!item) return;

            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY, item });
        },
        [hasRowActions, locations],
    );
    const renderToolbar = () => (
        <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
            <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-[250px] sm:flex-none">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                    <Input
                        type="text"
                        placeholder="Search warehouse"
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
                        <p>Search by warehouse name or warehouse code.</p>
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
                        Add Warehouse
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

            <div className="w-full gap-2">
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

    // ===================================================
    // ACCESS DENIED
    // ===================================================

    if (!canView) {
        return (
            <Card>
                <CardHeader>
                    <div>
                        <h3 className="text-lg font-semibold">Access Denied</h3>

                        <p className="mt-1 text-sm text-muted-foreground">
                            You do not have permission to view Warehouse.
                        </p>
                    </div>
                </CardHeader>
            </Card>
        );
    }

    // ===================================================
    // RENDER
    // ===================================================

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
            {/* ADD warehouse */}
            <LocationAddDialog
                open={addDialogOpen}
                closeDialog={() => setAddDialogOpen(false)}
                onSuccess={async (newLocation) => {
                    //setAddDialogOpen(false);

                    await createLocationNotification({
                        action: "created",
                        title: "New Warehouse Created",
                        message: `${newLocation?.locationName} has been created.`,
                        locationId: newLocation?.id,
                        locationName: newLocation?.locationName,
                    });

                    await refreshLocations();
                    await syncInventoryLocations();
                }}
            />

            {/* VIEW warehouse */}
            <LocationViewDialog
                open={viewDialogOpen}
                Location={selectedLocation}
                closeDialog={() => {
                    setViewDialogOpen(false);
                    setSelectedLocation(null);
                }}
            />

            {/* EDIT LOCATION */}
            <LocationEditDialog
                open={editDialogOpen}
                Location={selectedLocation}
                closeDialog={() => {
                    setEditDialogOpen(false);
                    setSelectedLocation(null);
                }}
                onSuccess={async (updatedLocation) => {
                    const name =
                        updatedLocation?.locationName || selectedLocation?.locationName;

                    await createLocationNotification({
                        action: "updated",
                        title: "Warehouse Updated",
                        message: `${name} has been updated.`,
                        locationId: updatedLocation?.id || selectedLocation?.id,
                        locationName: name,
                    });

                    await refreshLocations();
                    await syncInventoryLocations();
                }}
            />

            {/* DELETE Warehouse */}
            <LocationDeleteDialog
                open={deleteDialogOpen}
                Location={selectedLocation}
                loading={deleteLoading}
                onConfirm={handleDeleteConfirm}
                closeDialog={() => {
                    setDeleteDialogOpen(false);
                    setSelectedLocation(null);
                }}
            />

            {/* COPY Warehouse */}
            <Dialog
                open={copyDialogOpen}
                onOpenChange={(open) => {
                    if (copyLoading) return;

                    setCopyDialogOpen(open);

                    if (!open) {
                        setCopySourceItem(null);
                        setCopyLocationName("");
                        setCopyLocationCode("");
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Copy Warehouse</DialogTitle>

                        <DialogDescription>
                            Enter a unique warehouse name and code for the copied warehouse.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleConfirmCopyLocation();
                        }}
                    >
                        <div className="space-y-2">
                            <label
                                htmlFor="copy-warehouse-name"
                                className="text-sm font-medium"
                            >
                                Warehouse Name
                                <span className="text-destructive"> *</span>
                            </label>

                            <Input
                                id="copy-warehouse-name"
                                value={copyLocationName}
                                onChange={(event) => setCopyLocationName(event.target.value)}
                                placeholder="Enter warehouse name"
                                maxLength={255}
                                required
                                disabled={copyLoading}
                            />

                            {copySourceItem && (
                                <p className="text-xs text-muted-foreground">
                                    Copying from: {copySourceItem.locationName}
                                </p>
                            )}
                        </div>

                        <div className="space-y-2">
                            <label
                                htmlFor="copy-warehouse-code"
                                className="text-sm font-medium"
                            >
                                Warehouse Code
                                <span className="text-destructive"> *</span>
                            </label>

                            <Input
                                id="copy-warehouse-code"
                                value={copyLocationCode}

                                readOnly
                                placeholder="Enter warehouse code"
                                maxLength={25}
                                required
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
                                disabled={
                                    copyLoading ||
                                    !copyLocationName.trim() ||
                                    !copyLocationCode.trim()
                                }
                            >
                                <Copy className="mr-2 size-4" />
                                {copyLoading ? "Copying..." : "Copy"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* BULK ACTIVE */}
            <LocationsActiveDialog
                open={activeDialogOpen}
                onOpenChange={setActiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(true)}
            />

            {/* BULK INACTIVE */}
            <LocationsInactiveDialog
                open={inactiveDialogOpen}
                onOpenChange={setInactiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(false)}
            />

            {/* BULK DELETE */}
            <LocationsDeleteDialog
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
                            <DialogTitle>Email Warehouse</DialogTitle>

                            <DialogDescription>
                                Select recipients and send the Warehouses report.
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
                                        htmlFor="warehouse-subject"
                                        className="text-sm font-medium"
                                    >
                                        Subject
                                    </label>

                                    <Input
                                        id="warehouse-subject"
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
                                                Attach the warehouse report as an Excel file (.xlsx).
                                            </span>
                                        </span>

                                        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                                    </label>
                                </div>

                                {/* MESSAGE */}
                                <div className="space-y-2">
                                    <label
                                        htmlFor="warehouse-message"
                                        className="text-sm font-medium"
                                    >
                                        Message
                                    </label>

                                    <Textarea
                                        id="warehouse-message"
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
                moduleName="Warehouse"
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
                        queryKey: ["report-templates", "Warehouse"],
                    });
                }}
            />
        </>
    );
};

export default LocationList;