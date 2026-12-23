"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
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
    Info,
    RefreshCw,
    Search,
    Trash2,
    Settings2,
    X,
    FileSpreadsheet,
    XCircle,
    ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
} from "@/components/ui/tooltip";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";

import DocumentGroupAddDialog from "./document-group-add-dialog";
import DocumentGroupEditDialog from "./document-group-edit-dialog";
import DocumentGroupViewDialog from "./document-group-view-dialog";
import DocumentGroupDeleteDialog from "./document-group-delete-dialog";
import { DocumentGroupClientFiltersSheet } from "./sheet/filters-sheet";
import DocumentGroupsActiveDialog from "./document-group-active-dialog";
import DocumentGroupsInactiveDialog from "./document-group-inactive-dialog";
import DocumentGroupsDeleteDialog from "./documents-group-delete-dialog";
// import ReportTemplateDialog from "./report-template-dialog";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

// =======================================================
// TOAST & HTML HELPERS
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
        { id, position: "top-center" },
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
        { id, position: "top-center" },
    );
};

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

const createItemGroupNotification = async ({
    action,
    title,
    message,
    itemGroupId = null,
    itemGroupName = null,
}) => {
    try {
        const response = await fetch("/api/notifications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                module: "Document",
                action,
                title,
                message,
                entityId:
                    itemGroupId !== null && itemGroupId !== undefined
                        ? String(itemGroupId)
                        : null,
                entityType: "Document_group",
                entityName: itemGroupName || "Document Group",
                url: "/document-group",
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
        console.error("DOCUMENT GROUP NOTIFICATION ERROR", error);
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

            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
                ? parsed
                : {};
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

const ItemGroupList = () => {
    const queryClient = useQueryClient();
    const { data: session } = useSession();

    const userPermissions = useMemo(
        () => session?.user?.permissions || [],
        [session?.user?.permissions],
    );

    const canView = can("item_group.view", userPermissions);
    const canManage = can("item_group.manage", userPermissions);
    const canEdit = can("item_group.edit", userPermissions);
    const canDelete = can("item_group.delete", userPermissions);

    // Table state
    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [sorting, setSorting] = useState([{ id: "groupName", asc: true }]);
    const [columnVisibility, setColumnVisibility] = useState({});

    // Search and filters
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [statusFilter, setStatusFilter] = useState("all");
    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");
    const [updatedFrom, setUpdatedFrom] = useState("");
    const [updatedTo, setUpdatedTo] = useState("");
    const [createdByFilter, setCreatedByFilter] = useState("");
    const [updatedByFilter, setUpdatedByFilter] = useState("");

    // Selection and bulk actions
    const [selectedIds, setSelectedIds] = useState([]);
    const [bulkLoading, setBulkLoading] = useState(false);

    // Right-click row context menu
    const [contextMenu, setContextMenu] = useState(null);

    // Connection state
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

    // CRUD dialogs
    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [editDialogOpen, setEditDialogOpen] = useState(false);
    const [viewDialogOpen, setViewDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [selectedItemGroup, setSelectedItemGroup] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);

    // Email report
    const [emailDialogOpen, setEmailDialogOpen] = useState(false);
    const [emailSubject, setEmailSubject] = useState("");
    const [emailMessage, setEmailMessage] = useState("");
    const [staffList, setStaffList] = useState([]);
    const [staffLoading, setStaffLoading] = useState(false);
    const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
    const [attachExcel, setAttachExcel] = useState(true);
    const [emailSending, setEmailSending] = useState(false);

    // Bulk confirmation dialogs
    const [activeDialogOpen, setActiveDialogOpen] = useState(false);
    const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
    const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

    // Copy dialog
    const [copyDialogOpen, setCopyDialogOpen] = useState(false);
    const [copySourceItem, setCopySourceItem] = useState(null);
    const [copyGroupName, setCopyGroupName] = useState("");
    const [copyDescription, setCopyDescription] = useState("");
    const [copyLoading, setCopyLoading] = useState(false);

    // ===================================================
    // REPORT TEMPLATES
    // ===================================================
    const [reportDialogOpen, setReportDialogOpen] = useState(false);
    const [reportDraftFilters, setReportDraftFilters] = useState(null);
    const [activeReportTemplate, setActiveReportTemplate] = useState(null);
    const [deletingReportId, setDeletingReportId] = useState(null);
    const defaultTemplateAppliedRef = useRef(false);

    const SYSTEM_FLAGS = ["isProduction", "isDocument"];

    const isSystemGroup = (group) =>
        Boolean(
            group &&
                SYSTEM_FLAGS.some(
                    (flag) => group[flag] === true || group[flag] === 1,
                ),
        );

    const refreshItemGroups = useCallback(async () => {
        await queryClient.invalidateQueries({
            queryKey: ["item-groups"],
        });
    }, [queryClient]);

    const syncInventoryItemGroups = useCallback(async () => {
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
            console.error("DOCUMENT GROUP SYNC ERROR", error);
            showError(error.message);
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

    const fetchFilteredDocumentGroups = useCallback(async () => {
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
            `/api/inventory/item-groups?${params.toString()}`,
        );
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed loading document groups");
        }

        const hierarchyResponse = await apiFetch(
            "/api/inventory/item-groups?page=1&limit=10000",
        );
        const hierarchyResult = await hierarchyResponse.json();

        if (!hierarchyResponse.ok || !hierarchyResult.success) {
            throw new Error(
                hierarchyResult.message ||
                    "Failed loading document group hierarchy",
            );
        }

        const groupMap = new Map(
            (hierarchyResult.data || []).map((group) => [
                String(group.id),
                group,
            ]),
        );

        const isTrue = (value) =>
            value === true || value === 1 || value === "1" || value === "true";

        const filteredGroups = (result.data || []).filter((group) => {
            let current = group;
            const visited = new Set();

            while (current) {
                const currentId = String(current.id);
                if (visited.has(currentId)) break;
                visited.add(currentId);

                if (isTrue(current.isDocument)) return true;

                current = current.parentId
                    ? groupMap.get(String(current.parentId))
                    : null;
            }
            return false;
        });

        return { result, filteredGroups };
    }, [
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

    const fetchItemGroups = useCallback(async () => {
        const { result, filteredGroups } = await fetchFilteredDocumentGroups();

        const startIndex = pagination.pageIndex * pagination.pageSize;

        return {
            ...result,
            data: filteredGroups.slice(
                startIndex,
                startIndex + pagination.pageSize,
            ),
            pagination: {
                ...result.pagination,
                page: pagination.pageIndex + 1,
                limit: pagination.pageSize,
                total: filteredGroups.length,
            },
        };
    }, [fetchFilteredDocumentGroups, pagination.pageIndex, pagination.pageSize]);

    const { data, isLoading } = useQuery({
        queryKey: [
            "item-groups",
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
        queryFn: fetchItemGroups,
        staleTime: 0,
    });

    const itemGroups = data?.data || [];
    const totalRecords = Number(data?.pagination?.total || 0);

    // ===================================================
    // SAVED REPORT TEMPLATES
    // ===================================================
    const { data: reportTemplatesData } = useQuery({
        queryKey: ["report-templates", "Item Group"],
        queryFn: async () => {
            const response = await apiFetch(
                "/api/inventory/report?moduleName=Item Group",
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
                labels[String(user.id)] =
                    user.name || user.email || String(user.id);
            }
        });
        return labels;
    }, [filterUsersData]);

    // ===================================================
    // DYNAMIC CUSTOM FIELD KEYS
    // ===================================================
    const customFieldKeys = useMemo(() => {
        const keys = new Set();

        itemGroups.forEach((group) => {
            const customFields = parseCustomFields(group.customFields);

            Object.keys(customFields).forEach((key) => {
                keys.add(key);
            });
        });

        return Array.from(keys);
    }, [itemGroups]);

    const currentPageIds = useMemo(
        () => itemGroups.map((item) => String(item.id)),
        [itemGroups],
    );

    const deletableSelectedIds = useMemo(() => {
        const selectedSet = new Set(selectedIds.map(String));
        return itemGroups
            .filter(
                (item) =>
                    selectedSet.has(String(item.id)) && !isSystemGroup(item),
            )
            .map((item) => String(item.id));
    }, [itemGroups, selectedIds]);

    const deactivatableSelectedIds = useMemo(() => {
        const selectedSet = new Set(selectedIds.map(String));
        return itemGroups
            .filter(
                (item) =>
                    selectedSet.has(String(item.id)) && !isSystemGroup(item),
            )
            .map((item) => String(item.id));
    }, [itemGroups, selectedIds]);

    const allCurrentPageSelected =
        currentPageIds.length > 0 &&
        currentPageIds.every((id) => selectedIds.includes(id));

    const handleSearch = useCallback((value) => {
        const text =
            typeof value === "string"
                ? value
                : typeof value?.target?.value === "string"
                  ? value.target.value
                  : "";

        setSearchInput(text);

        setPagination((prev) => ({
            ...prev,
            pageIndex: 0,
        }));

        setSearchQuery(text.trim());
    }, []);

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

    const handleDelete = useCallback((item) => {
        setSelectedItemGroup(item);
        setDeleteDialogOpen(true);
    }, []);

    const handleDeleteConfirm = useCallback(async () => {
        if (!selectedItemGroup?.id) return;

        try {
            setDeleteLoading(true);

            const response = await apiFetch("/api/inventory/item-groups", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: selectedItemGroup.id }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Delete failed");
            }

            showSuccess("Document group deleted successfully");

            await createItemGroupNotification({
                action: "deleted",
                title: "Document Group Deleted",
                message: `${selectedItemGroup.groupName} document group has been deleted.`,
                itemGroupId: selectedItemGroup.id,
                itemGroupName: selectedItemGroup.groupName,
            });

            setDeleteDialogOpen(false);
            setSelectedIds((prev) =>
                prev.filter((id) => id !== String(selectedItemGroup.id)),
            );
            setSelectedItemGroup(null);

            await refreshItemGroups();
            await syncInventoryItemGroups();
        } catch (error) {
            console.error("DOCUMENT GROUP DELETE ERROR", error);
            showError(error.message || "Delete failed");
        } finally {
            setDeleteLoading(false);
        }
    }, [selectedItemGroup, refreshItemGroups, syncInventoryItemGroups]);

    const getExistingGroupNames = useCallback(async () => {
        const params = new URLSearchParams({
            page: "1",
            limit: "10000",
            sort: "createdAt",
            dir: "desc",
        });

        const response = await apiFetch(
            `/api/inventory/item-groups?${params.toString()}`,
        );
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Unable to check existing group names.",
            );
        }

        return new Set(
            (result.data || []).map((group) =>
                String(group.groupName || "")
                    .trim()
                    .toLowerCase(),
            ),
        );
    }, []);

    const handleCopyItemGroup = useCallback(
        async (item) => {
            try {
                const originalName = String(item.groupName || "").trim();

                if (!originalName) {
                    showError("The original group name is empty.");
                    return;
                }

                const existingNames = await getExistingGroupNames();
                let copiedName = `${originalName} (Copy)`;
                let counter = 2;

                while (existingNames.has(copiedName.toLowerCase())) {
                    copiedName = `${originalName} (Copy ${counter})`;
                    counter += 1;
                }

                setCopySourceItem(item);
                setCopyGroupName(copiedName);
                setCopyDescription(item.description || "");
                setCopyDialogOpen(true);
            } catch (error) {
                console.error("OPEN COPY DIALOG ERROR", error);
                showError(error.message);
            }
        },
        [getExistingGroupNames],
    );

    const handleConfirmCopyItemGroup = useCallback(async () => {
        if (!copySourceItem?.id) {
            showError("Please select a document group to copy.");
            return;
        }

        const finalName = copyGroupName.trim();

        if (!finalName) {
            showError("Please enter a group name.");
            return;
        }

        try {
            setCopyLoading(true);

            const existingNames = await getExistingGroupNames();

            if (existingNames.has(finalName.toLowerCase())) {
                showError(
                    "This group name already exists. Please use another name.",
                );
                return;
            }

            const response = await apiFetch("/api/inventory/item-groups", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    groupName: finalName,
                    description: copyDescription.trim() || "",
                    status: Boolean(copySourceItem.status),
                    isDefault: false,
                }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Failed to copy document group.",
                );
            }

            showSuccess("Document group copied successfully.");

            await createItemGroupNotification({
                action: "created",
                title: "Document Group Copied",
                message: `${finalName} was copied from ${copySourceItem.groupName}.`,
                itemGroupId: result.data?.id,
                itemGroupName: finalName,
            });

            setCopyDialogOpen(false);
            setCopySourceItem(null);
            setCopyGroupName("");
            setCopyDescription("");
            await refreshItemGroups();
            await syncInventoryItemGroups();
        } catch (error) {
            console.error("DOCUMENT GROUP COPY ERROR", error);
            showError(error.message);
        } finally {
            setCopyLoading(false);
        }
    }, [
        copySourceItem,
        copyGroupName,
        copyDescription,
        getExistingGroupNames,
        refreshItemGroups,
        syncInventoryItemGroups,
    ]);

    const handleToggleItemGroupStatus = useCallback(
        async (item) => {
            const nextStatus = !Boolean(item.status);

            try {
                const response = await apiFetch("/api/inventory/item-groups", {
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

                showSuccess(
                    `${item.groupName} marked ${nextStatus ? "active" : "inactive"}`,
                    "item-group-status",
                );

                await refreshItemGroups();
                await syncInventoryItemGroups();
            } catch (error) {
                console.error("DOCUMENT GROUP STATUS ERROR", error);
                showError(error.message);
            }
        },
        [refreshItemGroups, syncInventoryItemGroups],
    );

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

    const handleBulkStatus = useCallback(
        async (status) => {
            const idsToUpdate =
                status === false
                    ? [...deactivatableSelectedIds]
                    : [...selectedIds];

            if (!selectedIds.length || bulkLoading) {
                showError("Select at least one document group");
                return;
            }

            if (!(canManage || canEdit)) {
                showError(
                    "You do not have permission to change document group status",
                );
                return;
            }

            if (!idsToUpdate.length) {
                showError("System document groups cannot be marked inactive.");
                return;
            }

            try {
                setBulkLoading(true);

                const response = await apiFetch("/api/inventory/item-groups", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ids: idsToUpdate, status }),
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.message ||
                            "Bulk status update failed. Check your API route.",
                    );
                }

                showSuccess(
                    `${result.count ?? idsToUpdate.length} document group(s) marked ${status ? "active" : "inactive"}`,
                    "item-group-status-update",
                );

                setActiveDialogOpen(false);
                setInactiveDialogOpen(false);
                setSelectedIds([]);

                await refreshItemGroups();
                await syncInventoryItemGroups();
            } catch (error) {
                console.error("BULK STATUS ERROR", error);
                showError(error.message);
            } finally {
                setBulkLoading(false);
            }
        },
        [
            selectedIds,
            bulkLoading,
            canManage,
            canEdit,
            refreshItemGroups,
            syncInventoryItemGroups,
            deactivatableSelectedIds,
        ],
    );

    const handleBulkInactive = useCallback(() => {
        if (!selectedIds.length) {
            showError("Select at least one document group");
            return;
        }

        if (!(canManage || canEdit)) {
            showError(
                "You do not have permission to change document group status",
            );
            return;
        }

        if (deactivatableSelectedIds.length === 0) {
            showError("System document groups cannot be marked inactive.");
            return;
        }

        if (deactivatableSelectedIds.length < selectedIds.length) {
            showError(
                "System document groups will be excluded from bulk inactive.",
            );
        }

        setInactiveDialogOpen(true);
    }, [selectedIds, canManage, canEdit, deactivatableSelectedIds]);

    const handleBulkDelete = useCallback(() => {
        if (!selectedIds.length) {
            showError("Select at least one document group");
            return;
        }

        if (!canDelete) {
            showError("You do not have permission to delete document groups");
            return;
        }

        if (deletableSelectedIds.length === 0) {
            showError("System document groups cannot be deleted.");
            return;
        }

        if (deletableSelectedIds.length < selectedIds.length) {
            showError(
                "System document groups will be excluded from bulk deletion.",
            );
        }

        setBulkDeleteDialogOpen(true);
    }, [selectedIds, canDelete, deletableSelectedIds]);

    const handleConfirmBulkDelete = useCallback(async () => {
        if (!selectedIds.length || bulkLoading) return;

        const idsToDelete = [...deletableSelectedIds];

        if (!idsToDelete.length) {
            showError("No deletable document groups selected.");
            return;
        }

        try {
            setBulkLoading(true);

            const response = await apiFetch("/api/inventory/item-groups", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: idsToDelete }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message ||
                        "Bulk delete failed. Your API route must support ids.",
                );
            }

            showSuccess(
                `${result.count ?? idsToDelete.length} document group(s) deleted`,
                "document-group-delete",
            );

            setBulkDeleteDialogOpen(false);
            setSelectedIds([]);

            await refreshItemGroups();
            await syncInventoryItemGroups();
        } catch (error) {
            console.error("BULK DELETE ERROR", error);
            showError(error.message);
        } finally {
            setBulkLoading(false);
        }
    }, [
        selectedIds,
        bulkLoading,
        refreshItemGroups,
        syncInventoryItemGroups,
        deletableSelectedIds,
    ]);

    const handleOpenEmailDialog = useCallback(() => {
        setSelectedRecipientEmails([]);
        setAttachExcel(true);
        setEmailSubject("Document Groups Report");
        setEmailMessage(
            [
                "Dear Team,",
                "",
                "Please find the Document Groups report for your review.",
                "",
                "The report includes the Document group name, description, status, default setting, and creation and update dates.",
                "",
                "Please review the information and let us know if any corrections are required.",
            ].join("\n"),
        );
        setEmailDialogOpen(true);
    }, []);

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
                    showError(error.message);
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

    useEffect(() => {
        const handleOnline = async () => {
            setIsOnline(true);
            await checkDbStatus();
            await syncInventoryItemGroups();
            await refreshItemGroups();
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
    }, [checkDbStatus, syncInventoryItemGroups, refreshItemGroups]);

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
                            setSelectedItemGroup(item);
                            setViewDialogOpen(true);
                        }}
                    >
                        <Eye className="mr-2 size-4" />
                        View
                    </DropdownMenuItem>
                )}

                {canEdit && (
                    <DropdownMenuItem
                        disabled={isSystemGroup(item)}
                        onClick={() => {
                            setSelectedItemGroup(item);
                            setEditDialogOpen(true);
                        }}
                    >
                        <Pencil className="mr-2 size-4" />
                        Edit
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() => void handleCopyItemGroup(item)}
                    >
                        <Copy className="mr-2 size-4" />
                        Copy
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() => void handleToggleItemGroupStatus(item)}
                        disabled={isSystemGroup(item)}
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
                            disabled={isSystemGroup(item)}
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
            handleCopyItemGroup,
            handleToggleItemGroupStatus,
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
                        onCheckedChange={toggleCurrentPageSelection}
                        disabled={!itemGroups.length || bulkLoading}
                    />
                ),
                cell: ({ row }) => {
                    const item = row.original;
                    const id = String(item.id);

                    return (
                        <Checkbox
                            aria-label={`Select ${item.groupName}`}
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
                    <DataGridColumnHeader
                        title="ID"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => (
                    <span>#{String(row.original.id).substring(0, 8)}</span>
                ),
                size: 120,
                enableHiding: true,
                meta: { headerTitle: "ID" },
            },
            {
                accessorKey: "groupName",
                id: "groupName",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Group Name"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => {
                    const item = row.original;
                    return (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">
                                {item.groupName}
                            </span>

                            {isSystemGroup(item) && (
                                <Badge variant="outline">
                                    <ShieldAlert className="text-destructive" />
                                    System
                                </Badge>
                            )}
                        </div>
                    );
                },
                size: 250,
                meta: { headerTitle: "Group Name" },
            },
            {
                accessorKey: "parentName",
                id: "parentName",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Parent Category" column={column} visibility />
                ),
                cell: ({ row }) => (
                    <span className="font-medium">{row.original.parentName}</span>
                ),
                size: 220,
            },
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
                cell: ({ row }) => (
                    <span className="block max-w-[350px] truncate">
                        {row.original.description || "-"}
                    </span>
                ),
                size: 300,
                meta: { headerTitle: "Description" },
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
                        {row.original.status ? "Active" : "Inactive"}
                    </span>
                ),
                size: 110,
                meta: { headerTitle: "Status" },
            },
            {
                accessorKey: "isDefault",
                id: "isDefault",
                header: "Default",
                cell: ({ row }) => (
                    <span>{row.original.isDefault ? "Yes" : "No"}</span>
                ),
                size: 100,
                meta: { headerTitle: "Default" },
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
                        row.original.customFields,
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
                                    aria-label={`Actions for ${item.groupName}`}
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
            itemGroups,
            selectedIds,
            bulkLoading,
            toggleCurrentPageSelection,
            toggleRowSelection,
            customFieldKeys,
            renderRowActionItems,
        ],
    );

    const columnLabels = useMemo(() => {
        const defaultLabels = {
            id: "ID",
            groupName: "Group Name",
            parentName: "Parent Category",
            description: "Description",
            status: "Status",
            isDefault: "Default",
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
                defaultLabels[id] ||
                (id.startsWith("customFields.")
                    ? formatCustomFieldLabel(id.slice("customFields.".length))
                    : id);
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

    const getItemGroupReportRows = useCallback(async () => {
        if (selectedIds.length > 0) {
            const selectedSet = new Set(selectedIds.map(String));
            return itemGroups.filter((item) =>
                selectedSet.has(String(item.id)),
            );
        }

        const { filteredGroups } = await fetchFilteredDocumentGroups();
        return filteredGroups;
    }, [selectedIds, itemGroups, fetchFilteredDocumentGroups]);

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

            const rows = await getItemGroupReportRows();

            if (!rows.length) {
                showError("No document groups to include in the report.");
                return;
            }

            if (!visibleColumnIds.length) {
                showError("Please make at least one column visible.");
                return;
            }

            const response = await fetch(
                "/api/inventory/item-groups/email-report",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        module: "document-group",
                        recipients: selectedRecipientEmails,
                        subject: emailSubject.trim(),
                        message: emailMessage.trim(),
                        attachExcel,
                        selectedIds: rows.map((item) => String(item.id)),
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
                    }),
                },
            );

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
                "item-group-email",
            );

            setEmailDialogOpen(false);
        } catch (error) {
            console.error("EMAIL REPORT ERROR", error);
            showError(error.message || "Failed to send email.");
        } finally {
            setEmailSending(false);
        }
    }, [
        selectedRecipientEmails,
        emailSubject,
        emailMessage,
        attachExcel,
        getItemGroupReportRows,
        visibleColumnIds,
        columnLabels,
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
    // EXCEL / CSV EXPORT
    // ===================================================

    const buildDocumentGroupExcel = useCallback(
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
                            row[label] = item.id
                                ? `#${String(item.id).substring(0, 8)}`
                                : "-";
                            break;

                        case "groupName":
                            row[label] = item.groupName || "-";
                            break;

                        case "parentName":
                            row[label] = item.parentName || "Root (No Parent)";
                            break;

                        case "description":
                            row[label] = item.description || "-";
                            break;

                        case "status":
                            row[label] = item.status ? "Active" : "Inactive";
                            break;

                        case "isDefault":
                            row[label] = item.isDefault ? "Yes" : "No";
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
                                row[label] = formatCustomFieldValue(
                                    customFields[key],
                                );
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
            XLSX.utils.book_append_sheet(workbook, worksheet, "Document Groups");

            return { workbook, selectedColumns };
        },
        [visibleColumnIds, columnLabels],
    );

    // ===================================================
    // PDF / PRINT
    // ===================================================

    const handlePrintDocumentGroups = useCallback(async () => {
        try {
            const items = await getItemGroupReportRows();

            if (!items.length) {
                showError("No document groups to print");
                return;
            }

            const { selectedColumns } = buildDocumentGroupExcel(items);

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

                    const cells = selectedColumns
                        .map(({ id }) => {
                            let value = "-";

                            switch (id) {
                                case "id":
                                    value = item.id
                                        ? `#${String(item.id).substring(0, 8)}`
                                        : "-";
                                    break;

                                case "groupName":
                                    value = item.groupName || "-";
                                    break;

                                case "parentName":
                                    value =
                                        item.parentName || "Root (No Parent)";
                                    break;

                                case "description":
                                    value = item.description || "-";
                                    break;

                                case "status":
                                    value = item.status ? "Active" : "Inactive";
                                    break;

                                case "isDefault":
                                    value = item.isDefault ? "Yes" : "No";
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
                                        const key = id.replace(
                                            "customFields.",
                                            "",
                                        );
                                        value = formatCustomFieldValue(
                                            customFields[key],
                                        );
                                    }
                                    break;
                            }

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
                showError("Please allow pop-ups to print the report");
                return;
            }

            printWindow.document.write(`
                <!doctype html>
                <html>
                    <head>
                        <title>Document Groups Report</title>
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
                        <h1>Document Groups Report</h1>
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
            console.error("DOCUMENT GROUP PRINT ERROR:", error);
            showError(error.message || "Print failed");
        }
    }, [getItemGroupReportRows, buildDocumentGroupExcel]);

    // ===================================================
    // EXPORT FILE
    // ===================================================

    const handleExportFile = useCallback(
        async (format) => {
            try {
                if (format === "pdf") {
                    await handlePrintDocumentGroups();
                    return;
                }

                toast.loading("Preparing export...", {
                    id: "document-group-export",
                });

                const items = await getItemGroupReportRows();

                if (!items.length) {
                    showError(
                        "No document groups to export",
                        "document-group-export",
                    );
                    return;
                }

                const { workbook } = buildDocumentGroupExcel(items);

                if (format === "csv") {
                    XLSX.writeFile(workbook, "Document-Groups.csv", {
                        bookType: "csv",
                    });
                } else if (format === "xls") {
                    XLSX.writeFile(workbook, "Document-Groups.xls", {
                        bookType: "biff8",
                    });
                }

                showSuccess(
                    `${items.length} document group(s) exported successfully.`,
                    "document-group-export",
                );
            } catch (error) {
                console.error("DOCUMENT GROUP EXPORT ERROR:", error);
                showError(
                    error.message || "Export failed",
                    "document-group-export",
                );
            }
        },
        [
            getItemGroupReportRows,
            buildDocumentGroupExcel,
            handlePrintDocumentGroups,
        ],
    );

    // ===================================================
    // REPORT BUTTON EVENTS (Print, Export, Email)
    // ===================================================

    useEffect(() => {
        const handleReportButtonClick = (event) => {
            if (!(event.target instanceof Element)) return;

            const button = event.target.closest("#Print, #Export, #Email");

            if (!button) return;
            if (!window.location.pathname.includes("/document-group")) return;

            switch (button.id) {
                case "Print":
                    event.preventDefault();
                    void handlePrintDocumentGroups();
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
    }, [
        handlePrintDocumentGroups,
        handleExportFile,
        handleOpenEmailDialog,
    ]);

    useEffect(() => {
        const handleDocumentGroupExport = (event) => {
            const format = event.detail?.format;

            if (["pdf", "csv", "xls"].includes(format)) {
                void handleExportFile(format);
            }
        };

        window.addEventListener("export", handleDocumentGroupExport);

        return () => {
            window.removeEventListener("export", handleDocumentGroupExport);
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

            if (
                Array.isArray(template.columns) &&
                template.columns.length > 0
            ) {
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
                    "document-group-report-template",
                );
            }
        },
        [columns],
    );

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

    // Kept in case report template delete UI is re-enabled
    const _handleDeleteReportTemplate = useCallback(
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
                    throw new Error(
                        result.message || "Failed to delete report template.",
                    );
                }

                if (activeReportTemplate?.id === template.id) {
                    setActiveReportTemplate(null);
                }

                await queryClient.invalidateQueries({
                    queryKey: ["report-templates", "Item Group"],
                });

                showSuccess(
                    "Report template deleted successfully.",
                    "document-group-report-template",
                );
            } catch (error) {
                console.error("DELETE REPORT TEMPLATE ERROR:", error);
                showError(
                    error.message || "Failed to delete report template.",
                    "document-group-report-template",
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

    const table = useReactTable({
        columns,
        data: itemGroups,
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

            const tr = event.target.closest("tbody tr");
            if (!tr) return;

            const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
            const item = itemGroups[rowIndex];
            if (!item) return;

            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY, item });
        },
        [hasRowActions, itemGroups],
    );

    const renderToolbar = () => {
        return (
            <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
                <div className="flex w-full items-center gap-2 sm:w-auto">
                    <div className="relative flex-1 sm:w-[250px] sm:flex-none">
                        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                        <Input
                            type="text"
                            placeholder="Search document group"
                            value={searchInput}
                            onChange={(event) => handleSearch(event.target.value)}
                            className="w-full pl-9 pr-9"
                            autoComplete="off"
                        />

                        {(searchInput?.length ?? 0) > 0 && (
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
                            <p>Search by group name, description.</p>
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
                            className={`size-2.5 shrink-0 rounded-full ${
                                dbStatus.loading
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
                                        .replace(/\b\w/g, (char) =>
                                            char.toUpperCase(),
                                        )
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
                        <Button
                            type="button"
                            onClick={() => setAddDialogOpen(true)}
                        >
                            <Plus className="mr-2 size-4" />
                            Add Document Group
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

                    <DocumentGroupClientFiltersSheet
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
                                            onClick={() =>
                                                handleRemoveSingleFilter(key)
                                            }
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
                                        onClick={handleBulkInactive}
                                    >
                                        <XCircle className="mr-2 size-4" />
                                        {deactivatableSelectedIds.length} Mark
                                        Inactive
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
                                    {deletableSelectedIds.length} Delete Selected
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </CardHeader>
        );
    };

    if (!canView) {
        return (
            <Card>
                <CardHeader>
                    <div>
                        <h3 className="text-lg font-semibold">Access Denied</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                            You do not have permission to view Document Group.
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

            <DocumentGroupAddDialog
                open={addDialogOpen}
                closeDialog={() => setAddDialogOpen(false)}
                onSuccess={async (newItemGroup) => {
                    await createItemGroupNotification({
                        action: "created",
                        title: "New Document Group Created",
                        message: `${newItemGroup?.groupName} has been created.`,
                        itemGroupId: newItemGroup?.id,
                        itemGroupName: newItemGroup?.groupName,
                    });

                    await refreshItemGroups();
                    await syncInventoryItemGroups();
                }}
            />

            <DocumentGroupViewDialog
                open={viewDialogOpen}
                ItemGroup={selectedItemGroup}
                closeDialog={() => {
                    setViewDialogOpen(false);
                    setSelectedItemGroup(null);
                }}
            />

            <DocumentGroupEditDialog
                open={editDialogOpen}
                ItemGroup={selectedItemGroup}
                closeDialog={() => {
                    setEditDialogOpen(false);
                    setSelectedItemGroup(null);
                }}
                onSuccess={async (updatedItemGroup) => {
                    await createItemGroupNotification({
                        action: "updated",
                        title: "Document Group Updated",
                        message: `${
                            updatedItemGroup?.groupName ||
                            selectedItemGroup?.groupName
                        } has been updated.`,
                        itemGroupId:
                            updatedItemGroup?.id || selectedItemGroup?.id,
                        itemGroupName:
                            updatedItemGroup?.groupName ||
                            selectedItemGroup?.groupName,
                    });

                    await refreshItemGroups();
                    await syncInventoryItemGroups();
                }}
            />

            <DocumentGroupDeleteDialog
                open={deleteDialogOpen}
                ItemGroup={selectedItemGroup}
                loading={deleteLoading}
                onConfirm={handleDeleteConfirm}
                closeDialog={() => {
                    setDeleteDialogOpen(false);
                    setSelectedItemGroup(null);
                }}
            />

            {/* Email report dialog */}
            <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
                <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px]">
                    <form
                        className="flex h-full max-h-[90vh] flex-col overflow-hidden"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleSendEmail();
                        }}
                    >
                        <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
                            <DialogTitle>Email Document Groups</DialogTitle>
                            <DialogDescription>
                                Select recipients and send the document groups
                                report.
                            </DialogDescription>
                        </DialogHeader>

                        <ScrollArea className="flex h-full max-h-[90vh] min-h-0 grow flex-col overflow-hidden">
                            <DialogBody className="min-h-0 space-y-6 px-6">
                                <div className="flex items-center justify-between gap-3">
                                    <label className="text-sm font-medium">
                                        Recipient Email
                                    </label>

                                    <span className="text-xs text-muted-foreground">
                                        {selectedRecipientEmails.length} of{" "}
                                        {staffList.length} selected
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
                                                onClick={() =>
                                                    setSelectedRecipientEmails([])
                                                }
                                            >
                                                Clear all
                                            </button>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            {selectedRecipientEmails.map(
                                                (email) => {
                                                    const person = staffList.find(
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
                                                                        (
                                                                            previous,
                                                                        ) =>
                                                                            previous.filter(
                                                                                (
                                                                                    item,
                                                                                ) =>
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

                                <div className="overflow-hidden rounded-lg border">
                                    <div className="border-b bg-muted/30 p-2">
                                        <label className="flex cursor-pointer items-center gap-2">
                                            <Checkbox
                                                checked={
                                                    staffList.length > 0 &&
                                                    staffList.every((person) =>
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
                                                                              (
                                                                                  person,
                                                                              ) =>
                                                                                  person.email,
                                                                          ),
                                                                      ]),
                                                                  ]
                                                                : previous.filter(
                                                                      (email) =>
                                                                          !staffList.some(
                                                                              (
                                                                                  person,
                                                                              ) =>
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

                                    <ScrollArea className="flex h-full max-h-52 flex-col overflow-hidden grow">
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
                                                    {staffList.map((person) => {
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
                                                                        {
                                                                            person.name
                                                                        }
                                                                    </span>

                                                                    <span className="block break-all text-xs text-muted-foreground">
                                                                        {
                                                                            person.email
                                                                        }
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

                                {!staffLoading &&
                                    selectedRecipientEmails.length === 0 && (
                                        <p className="text-xs text-muted-foreground">
                                            Select at least one recipient to
                                            send the report.
                                        </p>
                                    )}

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
                                        onChange={(event) =>
                                            setEmailSubject(event.target.value)
                                        }
                                        placeholder="Document Groups Report"
                                    />
                                </div>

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
                                                Attach the document group report
                                                as an Excel file (.xlsx) to the
                                                email.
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
                                        Enter the message to include in the
                                        email sent to the selected staff.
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

            {/* Copy item group dialog */}
            <Dialog
                open={copyDialogOpen}
                onOpenChange={(open) => {
                    if (copyLoading) return;

                    setCopyDialogOpen(open);

                    if (!open) {
                        setCopySourceItem(null);
                        setCopyGroupName("");
                        setCopyDescription("");
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Copy Document Group</DialogTitle>
                        <DialogDescription>
                            Enter a unique name for the copied document group.
                            You can change the suggested name before saving.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleConfirmCopyItemGroup();
                        }}
                    >
                        <div className="space-y-2">
                            <label
                                htmlFor="copy-group-name"
                                className="text-sm font-medium"
                            >
                                Group Name{" "}
                                <span className="text-destructive">*</span>
                            </label>

                            <Input
                                id="copy-group-name"
                                value={copyGroupName}
                                onChange={(event) =>
                                    setCopyGroupName(event.target.value)
                                }
                                placeholder="Enter group name"
                                maxLength={150}
                                required
                                autoFocus
                                disabled={copyLoading}
                            />

                            {copySourceItem && (
                                <p className="text-xs text-muted-foreground">
                                    Copying from: {copySourceItem.groupName}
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
                                onChange={(event) =>
                                    setCopyDescription(event.target.value)
                                }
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
                                disabled={copyLoading || !copyGroupName.trim()}
                            >
                                <Copy className="mr-2 size-4" />
                                {copyLoading ? "Copying..." : "Copy"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <DocumentGroupsActiveDialog
                open={activeDialogOpen}
                onOpenChange={setActiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(true)}
            />

            <DocumentGroupsInactiveDialog
                open={inactiveDialogOpen}
                onOpenChange={setInactiveDialogOpen}
                selectedCount={deactivatableSelectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(false)}
            />

            <DocumentGroupsDeleteDialog
                open={bulkDeleteDialogOpen}
                onOpenChange={setBulkDeleteDialogOpen}
                selectedCount={deletableSelectedIds.length}
                loading={bulkLoading}
                onConfirm={handleConfirmBulkDelete}
            />
        </>
    );
};

export default ItemGroupList;