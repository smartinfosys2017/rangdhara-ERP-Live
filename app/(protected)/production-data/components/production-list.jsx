"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import { format } from "date-fns";
import {
    CalendarIcon,
    CheckCircle,
    Copy,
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
    Bookmark,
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
import { Calendar } from "@/components/ui/calendar";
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
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";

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

import ProductionAddDialog from "./production-add-dialog";
import ProductionEditDialog from "./production-edit-dialog";
import ProductionViewDialog from "./production-view-dialog";
import ProductionDeleteDialog from "./production-delete-dialog";
import { ProductionClientFiltersSheet } from "./sheet/filters-sheet";
import ProductionBulkAddDialog from "./production-bulk-add-dialog";

import ProductionActiveDialog from "./production-active-dialog";
import ProductionInactiveDialog from "./production-inactive-dialog";
import ProductionsDeleteDialog from "./productions-delete-dialog";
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

// Unique custom field keys across a list of production records.
const getCustomFieldKeys = (items) => {
    const keys = new Set();

    items.forEach((item) =>
        Object.keys(parseCustomFields(item.customFields)).forEach((key) =>
            keys.add(key),
        ),
    );

    return [...keys];
};

// Department and staff names come from the production API
// (departmentNames and staffNames are arrays of text).
const getDepartmentNames = (item) =>
    Array.isArray(item?.departmentNames) && item.departmentNames.length
        ? item.departmentNames.join(", ")
        : "-";

const getStaffNames = (item) =>
    Array.isArray(item?.staffNames) && item.staffNames.length
        ? item.staffNames.join(", ")
        : "-";

// =======================================================
// NOTIFICATION
// =======================================================

const createProductionNotification = async ({
    action,
    title,
    message,
    productionId = null,
    entityName = null,
}) => {
    try {
        const response = await fetch("/api/notifications", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                module: "production",
                action,
                title,
                message,
                entityId:
                    productionId !== null && productionId !== undefined
                        ? String(productionId)
                        : null,
                entityType: "production",
                entityName: entityName || "Production",
                url: "/production",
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
        console.error("PRODUCTION NOTIFICATION ERROR:", error);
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

    return Number.isNaN(date.getTime())
        ? "-"
        : date.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
};

const getToday = () => format(new Date(), "yyyy-MM-dd");

const getCopyProductionDate = (value) => {
    if (!value) return getToday();

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? getToday() : format(date, "yyyy-MM-dd");
};

const getBooleanStatus = (value) =>
    value === true || value === 1 || String(value).toLowerCase() === "true";

const getShiftName = (item) => item?.shift?.name || item?.shiftName || "-";

const getMachineName = (item) =>
    item?.machine?.machineName || item?.machineName || "-";

const getMachineNumber = (item) =>
    item?.machine?.machineNumber || item?.machineNumber || "-";

const getItemName = (item) => item?.item?.ItemName || item?.itemName || "-";

const getUnitAbbreviation = (item) =>
    item?.unit?.abbreviation || item?.unitAbbreviation || "";

const getDisplayUnits = (item) => {
    if (Array.isArray(item?.displayUnits)) {
        return item.displayUnits;
    }

    if (Array.isArray(item?.item?.displayUnits)) {
        return item.item.displayUnits;
    }

    return [];
};

const getDisplayUnitLabel = (unit) => {
    const name = unit?.unitName || "";
    const abbreviation = unit?.abbreviation || "";

    if (name && abbreviation) {
        return `Display Quantity (${abbreviation})`;
    }

    return name || abbreviation || "Display Quantity";
};

const getDisplayQuantity = (item, unit) => {
    const quantities = item?.displayQuantities;

    if (!quantities || typeof quantities !== "object" || Array.isArray(quantities)) {
        return "-";
    }

    const value = quantities[String(unit?.id)];

    if (value === undefined || value === null || value === "") {
        return "-";
    }

    const abbreviation = unit?.abbreviation || "";

    return `${value}${abbreviation ? ` ${abbreviation}` : ""}`;
};

const getUniqueDisplayUnits = (items) => {
    const unitsMap = new Map();

    items.forEach((item) => {
        getDisplayUnits(item).forEach((unit) => {
            if (unit?.id !== undefined && unit?.id !== null) {
                unitsMap.set(String(unit.id), unit);
            }
        });
    });

    return [...unitsMap.values()];
};

const normalizeFilterValues = (value) => {
    if (Array.isArray(value)) {
        return value.map(String).filter(Boolean);
    }

    if (
        value === undefined ||
        value === null ||
        value === "" ||
        value === "all"
    ) {
        return [];
    }

    return [String(value)];
};
// =======================================================
// COMPONENT
// =======================================================

const ProductionList = () => {
    const queryClient = useQueryClient();
    const { data: session } = useSession();

    // ===================================================
    // PERMISSIONS
    // ===================================================

    const userPermissions = useMemo(
        () => session?.user?.permissions || [],
        [session?.user?.permissions],
    );

    const canView = can("production.view", userPermissions);
    const canManage = can("production.manage", userPermissions);
    const canEdit = can("production.edit", userPermissions);
    const canDelete = can("production.delete", userPermissions);

    // ===================================================
    // TABLE STATE
    // ===================================================

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });

    const [sorting, setSorting] = useState([{ id: "productionDate", desc: true }]);

    // ===================================================
    // SEARCH AND FILTERS
    // ===================================================

    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");
    const [updatedFrom, setUpdatedFrom] = useState("");
    const [updatedTo, setUpdatedTo] = useState("");

    const [createdByFilter, setCreatedByFilter] = useState([]);
    const [updatedByFilter, setUpdatedByFilter] = useState([]);

    const [shiftFilter, setShiftFilter] = useState([]);
    const [itemFilter, setItemFilter] = useState([]);
    const [machineFilter, setMachineFilter] = useState([]);

    const [departmentFilters, setDepartmentFilters] = useState([]);
    const [staffFilters, setStaffFilters] = useState([]);

    const [productionFrom, setProductionFrom] = useState('');
    const [productionTo, setProductionTo] = useState('');

    const [quantityMin, setQuantityMin] = useState('');
    const [quantityMax, setQuantityMax] = useState('');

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

    const [selectedProduction, setSelectedProduction] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [bulkAddDialogOpen, setBulkAddDialogOpen] = useState(false);
    // ===================================================
    // REPORT TEMPLATES
    // ===================================================

    const [reportDialogOpen, setReportDialogOpen] = useState(false);
    const [reportDraftFilters, setReportDraftFilters] = useState(null);
    const [activeReportTemplate, setActiveReportTemplate] = useState(null);
    const defaultTemplateAppliedRef = useRef(false);

    const [columnVisibility, setColumnVisibility] = useState({});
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
    const [copyProductionDate, setCopyProductionDate] = useState("");
    const [copyLoading, setCopyLoading] = useState(false);

    // ===================================================
    // REFRESH
    // ===================================================

    const refreshProductions = useCallback(async () => {
        await queryClient.invalidateQueries({
            queryKey: ["production"],
        });
    }, [queryClient]);

    // ===================================================
    // INVENTORY SYNC
    // ===================================================

    const syncProductions = useCallback(async () => {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
            setIsOnline(false);
            return null;
        }

        if (syncingRef.current) return null;

        try {
            syncingRef.current = true;
            setSyncing(true);

            const response = await fetch("/api/sync/production-local", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                cache: "no-store",
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result?.message || "Production sync failed");
            }

            window.dispatchEvent(new CustomEvent("notifications-refresh"));

            return result;
        } catch (error) {
            console.error("PRODUCTION SYNC ERROR:", error);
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
    // QUERY PARAMS
    // ===================================================

    const buildParams = useCallback(
        (page, limit) => {
            const params = new URLSearchParams({
                page: String(page),
                limit: String(limit),

                query: searchQuery || "",

                createdFrom: createdFrom || "",
                createdTo: createdTo || "",

                updatedFrom: updatedFrom || "",
                updatedTo: updatedTo || "",

                createdBy: createdByFilter.join(","),
                updatedBy: updatedByFilter.join(","),

                productionFrom: productionFrom || "",
                productionTo: productionTo || "",

                quantityMin: quantityMin || "",
                quantityMax: quantityMax || "",

                shiftId: shiftFilter.join(","),
                itemId: itemFilter.join(","),
                machineId: machineFilter.join(","),

                departmentIds: departmentFilters.join(","),
                staffIds: staffFilters.join(","),

                sort: sorting?.[0]?.id || "productionDate",
                dir: sorting?.[0]?.desc ? "desc" : "asc",
            });

            return params;
        },
        [
            searchQuery,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            createdByFilter,
            updatedByFilter,
            productionFrom,
            productionTo,
            quantityMin,
            quantityMax,
            shiftFilter,
            itemFilter,
            machineFilter,
            departmentFilters,
            staffFilters,
            sorting,
        ],
    );

    // ===================================================
    // FETCH PRODUCTION
    // ===================================================

    const fetchProductions = useCallback(async () => {
        const params = buildParams(
            pagination.pageIndex + 1,
            pagination.pageSize,
        );

        const response = await apiFetch(`/api/production?${params.toString()}`);

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed loading production");
        }

        return result;
    }, [buildParams, pagination.pageIndex, pagination.pageSize]);

    const { data, isLoading } = useQuery({
        queryKey: [
            "production",
            pagination.pageIndex,
            pagination.pageSize,
            sorting,
            searchQuery,

            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,

            createdByFilter,
            updatedByFilter,

            productionFrom,
            productionTo,

            shiftFilter,
            itemFilter,
            machineFilter,

            departmentFilters,
            staffFilters,

            quantityMin,
            quantityMax,
        ],
        queryFn: fetchProductions,
        staleTime: 0,
    });

    const productions = data?.data || [];
    const totalRecords = Number(data?.pagination?.total || 0);


    // ===================================================
    // PRODUCTION FILTER DROPDOWN DATA
    // ===================================================

    // Shifts, Items and Machines
    const { data: dropdownData } = useQuery({
        queryKey: ["production-filter-dropdowns"],
        queryFn: async () => {
            const response = await apiFetch("/api/production?type=dropdowns");
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to load dropdowns");
            }

            return result.data || {};
        },
        staleTime: 5 * 60 * 1000,
    });

    const shifts = dropdownData?.shifts || [];
    const items = dropdownData?.items || [];
    const machines = dropdownData?.machines || [];

    // Departments
    const { data: departmentData } = useQuery({
        queryKey: ["production-filter-departments"],
        queryFn: async () => {
            const response = await apiFetch("/api/hr/departments");
            const result = await response.json();

            if (!response.ok || result.success === false) {
                throw new Error(result.message || "Failed to load departments");
            }

            return Array.isArray(result)
                ? result
                : result.data || [];
        },
        staleTime: 5 * 60 * 1000,
    });

    // Positions
    const { data: positionData } = useQuery({
        queryKey: ["production-filter-positions"],
        queryFn: async () => {
            const response = await apiFetch(
                "/api/hr/Position?page=1&limit=10000&sort=createdAt&dir=desc"
            );

            const result = await response.json();

            if (!response.ok || result.success === false) {
                throw new Error(result.message || "Failed to load positions");
            }

            if (Array.isArray(result)) return result;
            if (Array.isArray(result.data)) return result.data;
            if (Array.isArray(result.data?.data)) return result.data.data;
            if (Array.isArray(result.data?.positions)) return result.data.positions;
            if (Array.isArray(result.items)) return result.items;
            if (Array.isArray(result.results)) return result.results;

            return [];
        },
        staleTime: 5 * 60 * 1000,
    });

    const positions = positionData || [];

    const departments = departmentData || [];

    // Staff (separate from email recipient staffList)
    const { data: filterStaffData } = useQuery({
        queryKey: ["production-filter-staff", departmentFilters],
        queryFn: async () => {
            const params = new URLSearchParams();

            if (departmentFilters.length) {
                params.set("departmentIds", departmentFilters.join(","));
            }

            const response = await apiFetch(
                `/api/production?type=staff&${params.toString()}`
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to load staff");
            }

            return result.data || [];
        },
        staleTime: 5 * 60 * 1000,
    });

    const staff = (filterStaffData || []).map((person) => {
        const position = positions.find(
            (item) =>
                String(item.id) === String(person.positionId)
        );

        const staffName =
            person.name ||
            person.fullName ||
            [person.firstName, person.lastName]
                .filter(Boolean)
                .join(" ") ||
            person.email ||
            "Staff member";

        const designation =
            position?.positionName ||
            position?.PositionName ||
            position?.name ||
            "";

        return {
            id: person.id,
            name: designation
                ? `${staffName} (${designation})`
                : staffName,
        };
    });

    // ===================================================
    // REPORT TEMPLATE QUERY
    // ===================================================

    const { data: reportTemplatesData = [] } = useQuery({
        queryKey: ["report-templates", "Production"],
        queryFn: async () => {
            const response = await apiFetch(
                "/api/inventory/report?moduleName=Production",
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

    const reportTemplates = reportTemplatesData || [];

    // ===================================================
    // FILTER USERS
    // ===================================================

    const { data: filterUsersData = [] } = useQuery({
        queryKey: ["inventory-filter-users"],
        queryFn: async () => {
            const response = await apiFetch("/api/inventory/filter-users");
            const result = await response.json();

            if (!response.ok || !result.success) return [];

            return result.data || [];
        },
        enabled: Boolean(
            reportDialogOpen ||
            createdByFilter.length ||
            updatedByFilter.length,
        ),
        staleTime: 60000,
    });

    const filterUserLabels = useMemo(() => {
        const labels = {};

        filterUsersData.forEach((user) => {
            if (user?.id) {
                labels[String(user.id)] =
                    user.name || user.email || String(user.id);
            }
        });

        return labels;
    }, [filterUsersData]);

    // ===================================================
    // DYNAMIC CUSTOM FIELD KEYS FROM PRODUCTION API
    // ===================================================

    const customFieldKeys = useMemo(
        () => getCustomFieldKeys(productions),
        [productions],
    );

    const displayUnits = useMemo(
        () => getUniqueDisplayUnits(productions),
        [productions],
    );
    // ===================================================
    // SELECTION HELPERS
    // ===================================================

    const currentPageIds = useMemo(
        () => productions.map((item) => String(item.id)),
        [productions],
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

    const getProductionReportRows = useCallback(async () => {
        if (selectedIds.length > 0) {
            const selectedSet = new Set(selectedIds.map(String));

            return productions.filter((item) => selectedSet.has(String(item.id)));
        }

        const params = buildParams(1, 10000);

        const response = await apiFetch(`/api/production?${params.toString()}`);

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed to load production");
        }

        return result.data || [];
    }, [selectedIds, productions, buildParams]);

    // ===================================================
    // SEARCH
    // ===================================================

    const handleSearch = useCallback((value) => {
        setSearchInput(value);

        setPagination((prev) => ({
            ...prev,
            pageIndex: 0,
        }));

        setSearchQuery(value.trim());
    }, []);

    // ===================================================
    // FILTER RESET AND SELECTION RESET
    // ===================================================

    useEffect(() => {
        setPagination((prev) =>
            prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
        );
    }, [
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,

        createdByFilter,
        updatedByFilter,

        productionFrom,
        productionTo,

        shiftFilter,
        itemFilter,
        machineFilter,

        departmentFilters,
        staffFilters,

        quantityMin,
        quantityMax,

        searchQuery,
    ]);

    useEffect(() => {
        setSelectedIds([]);
    }, [
        pagination.pageIndex,
        pagination.pageSize,

        searchQuery,

        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,

        createdByFilter,
        updatedByFilter,

        productionFrom,
        productionTo,

        shiftFilter,
        itemFilter,
        machineFilter,

        departmentFilters,
        staffFilters,

        quantityMin,
        quantityMax,
    ]);

    // ===================================================
    // DELETE PRODUCTION
    // ===================================================

    const handleDelete = useCallback((item) => {
        setSelectedProduction(item);
        setDeleteDialogOpen(true);
    }, []);

    const handleDeleteConfirm = useCallback(async () => {
        if (!selectedProduction?.id || deleteLoading) return;

        try {
            setDeleteLoading(true);

            const response = await apiFetch("/api/production", {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    id: selectedProduction.id,
                }),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Delete failed");
            }

            showSuccess("Production deleted successfully.");

            await createProductionNotification({
                action: "deleted",
                title: "Production Deleted",
                message: `Production record for ${getItemName(selectedProduction)} has been deleted.`,
                productionId: selectedProduction.id,
                entityName: getItemName(selectedProduction),
            });

            setDeleteDialogOpen(false);

            setSelectedIds((prev) =>
                prev.filter((id) => id !== String(selectedProduction.id)),
            );

            setSelectedProduction(null);

            await syncProductions();
            await refreshProductions();
        } catch (error) {
            console.error("PRODUCTION DELETE ERROR:", error);
            showError(error.message || "Delete failed");
        } finally {
            setDeleteLoading(false);
        }
    }, [selectedProduction, deleteLoading, refreshProductions, syncProductions]);

    // ===================================================
    // COPY PRODUCTION
    // ===================================================

    const handleCopyProduction = useCallback((item) => {
        if (!item?.id) {
            showError("Invalid production record.");
            return;
        }

        setCopySourceItem(item);
        setCopyProductionDate(getCopyProductionDate(item.productionDate));
        setCopyDialogOpen(true);
    }, []);

    const closeCopyDialog = useCallback(() => {
        setCopyDialogOpen(false);
        setCopySourceItem(null);
        setCopyProductionDate("");
    }, []);

    const handleConfirmCopyProduction = useCallback(async () => {
        if (!copySourceItem?.id || copyLoading) return;

        if (!copyProductionDate) {
            showError("Please select a production date.");
            return;
        }

        const parsedDate = new Date(`${copyProductionDate}T00:00:00`);

        if (
            Number.isNaN(parsedDate.getTime()) ||
            format(parsedDate, "yyyy-MM-dd") !== copyProductionDate
        ) {
            showError("Please select a valid production date.");
            return;
        }

        const itemId =
            copySourceItem.itemId ||
            copySourceItem.item?.id ||
            copySourceItem.ItemMasterid ||
            "";

        const machineId =
            copySourceItem.machineId || copySourceItem.machine?.id || "";

        const shiftId = copySourceItem.shiftId || copySourceItem.shift?.id || "";

        if (!itemId) {
            showError("Item is missing. Cannot copy this production record.");
            return;
        }

        if (!machineId) {
            showError("Machine is missing. Cannot copy this production record.");
            return;
        }

        if (!shiftId) {
            showError("Shift is missing. Cannot copy this production record.");
            return;
        }

        const departmentIds = Array.isArray(copySourceItem.departmentIds)
            ? copySourceItem.departmentIds
            : [];

        const staffIds = Array.isArray(copySourceItem.staffIds)
            ? copySourceItem.staffIds
            : [];

        const quantity = Number(copySourceItem.productionQuantity ?? 0);

        if (!Number.isFinite(quantity) || quantity < 0) {
            showError("Invalid quantity.");
            return;
        }

        try {
            setCopyLoading(true);

            const response = await apiFetch("/api/production", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    productionDate: copyProductionDate,
                    shiftId: String(shiftId),
                    machineId: String(machineId),
                    itemId: String(itemId),
                    productionQuantity: quantity,

                    displayQuantities:
                        copySourceItem.displayQuantities &&
                            typeof copySourceItem.displayQuantities === "object" &&
                            !Array.isArray(copySourceItem.displayQuantities)
                            ? copySourceItem.displayQuantities
                            : {},

                    remarks: copySourceItem.remarks || "",
                    departmentIds,
                    staffIds,
                    customFields: parseCustomFields(copySourceItem.customFields),
                }),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                const message = result.message || "Failed to copy production.";

                if (
                    message.toLowerCase().includes("already added") ||
                    message.toLowerCase().includes("already exists") ||
                    message.toLowerCase().includes("duplicate")
                ) {
                    throw new Error(
                        "This item is already added for the selected production date. Please select another date.",
                    );
                }

                throw new Error(message);
            }

            showSuccess("Production copied successfully.");

            await createProductionNotification({
                action: "created",
                title: "Production Copied",
                message: `Production record for ${getItemName(copySourceItem)} has been copied.`,
                productionId: result.data?.id,
                entityName: getItemName(copySourceItem),
            });

            closeCopyDialog();

            await syncProductions();
            await refreshProductions();
        } catch (error) {
            console.error("PRODUCTION COPY ERROR:", error);
            showError(error.message);
        } finally {
            setCopyLoading(false);
        }
    }, [
        copySourceItem,
        copyProductionDate,
        copyLoading,
        closeCopyDialog,
        refreshProductions,
        syncProductions,
    ]);

    // ===================================================
    // BULK DELETE
    // ===================================================

    const handleBulkDelete = useCallback(() => {
        if (!selectedIds.length) {
            showError("Select at least one production record");
            return;
        }

        if (!canDelete) {
            showError("You do not have permission to delete production records");

            return;
        }

        setBulkDeleteDialogOpen(true);
    }, [selectedIds, canDelete]);

    const handleConfirmBulkDelete = useCallback(async () => {
        if (!selectedIds.length || bulkLoading) return;

        const idsToDelete = [...selectedIds];

        try {
            setBulkLoading(true);

            const response = await apiFetch("/api/production", {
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
                `${result.count ?? idsToDelete.length} production record(s) deleted`,
                "production-delete",
            );

            setBulkDeleteDialogOpen(false);
            setSelectedIds([]);

            await syncProductions();
            await refreshProductions();
        } catch (error) {
            console.error("BULK PRODUCTION DELETE ERROR:", error);
            showError(error.message);
        } finally {
            setBulkLoading(false);
        }
    }, [selectedIds, bulkLoading, refreshProductions, syncProductions]);

    // ===================================================
    // EMAIL DIALOG
    // ===================================================

    const handleOpenEmailDialog = useCallback(() => {
        setSelectedRecipientEmails([]);
        setAttachExcel(true);

        setEmailSubject("Production Report");

        setEmailMessage(
            [
                "Dear Team,",
                "",
                "Please find the Production report for your review.",
                "",
                "The report includes the production date, item, machine, department, shift,staff, quantity and custom fields creation and update details.",
                "",
                "Please review the information and let us know if any corrections are required.",
                "",
                "Regards,",
                "Production Team",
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
            await syncProductions();
            await refreshProductions();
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
    }, [checkDbStatus, syncProductions, refreshProductions]);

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
                            setSelectedProduction(item);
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
                            setSelectedProduction(item);
                            setEditDialogOpen(true);
                        }}
                    >
                        <Pencil className="mr-2 size-4" />
                        Edit
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() => handleCopyProduction(item)}
                    >
                        <Copy className="mr-2 size-4" />
                        Copy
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
            handleCopyProduction,
            handleDelete,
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
                        disabled={!productions.length || bulkLoading}
                    />
                ),

                cell: ({ row }) => {
                    const item = row.original;
                    const id = String(item.id);

                    return (
                        <Checkbox
                            aria-label={`Select production ${getItemName(item)}`}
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
                enableHiding: false,
            },

            {
                accessorKey: "productionDate",
                id: "productionDate",

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Production Date"
                        column={column}
                        visibility
                    />
                ),
                meta: {
                    headerTitle: "Production Date",
                },

                cell: ({ row }) => <span>{formatDate(row.original.productionDate)}</span>,

                size: 160,
                enableSorting: true,
            },

            {
                accessorKey: "shiftName",
                id: "shiftName",

                header: ({ column }) => (
                    <DataGridColumnHeader title="Shift" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Shift",
                },

                cell: ({ row }) => <span>{getShiftName(row.original)}</span>,

                size: 140,
            },

            {
                accessorKey: "machineName",
                id: "machineName",

                header: ({ column }) => (
                    <DataGridColumnHeader title="Machine" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Machine",
                },

                cell: ({ row }) => <span>{getMachineName(row.original)}</span>,

                size: 180,
            },

            {
                accessorKey: "machineNumber",
                id: "machineNumber",

                header: ({ column }) => (
                    <DataGridColumnHeader title="Machine Number" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Machine Number",
                },

                cell: ({ row }) => <span>{getMachineNumber(row.original)}</span>,

                size: 180,
            },

            {
                accessorKey: "itemName",
                id: "itemName",

                header: ({ column }) => (
                    <DataGridColumnHeader title="Item" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Item",
                },

                cell: ({ row }) => (
                    <span className="font-medium">{getItemName(row.original)}</span>
                ),

                size: 200,
            },

            {
                accessorKey: "Quantity",
                id: "Quantity",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Quantity (Abbreviation)"
                        column={column}
                        visibility
                    />
                ),
                meta: {
                    headerTitle: "Quantity (Abbreviation)",
                },
                cell: ({ row }) => (
                    <span>
                        {row.original.productionQuantity != null
                            ? `${row.original.productionQuantity} ${row.original.unit?.abbreviation || ""}`.trim()
                            : "-"}
                    </span>
                ),
                size: 240,
            },
            ...displayUnits.map((unit) => ({
                id: `displayQuantities.${unit.id}`,

                accessorFn: (row) =>
                    getDisplayQuantity(row, unit),

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title={getDisplayUnitLabel(unit)}
                        column={column}
                        visibility
                    />
                ),

                meta: {
                    headerTitle: getDisplayUnitLabel(unit),
                },

                cell: ({ row }) => (
                    <span>
                        {getDisplayQuantity(row.original, unit)}
                    </span>
                ),

                size: 180,
            })),
            {
                accessorKey: "departmentNames",
                id: "departmentNames",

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

                cell: ({ row }) => (
                    <span
                        className="block max-w-[220px] truncate"
                        title={getDepartmentNames(row.original)}
                    >
                        {getDepartmentNames(row.original)}
                    </span>
                ),

                size: 200,
                // enableSorting: false,
            },

            {
                accessorKey: "staffNames",
                id: "staffNames",

                header: ({ column }) => (
                    <DataGridColumnHeader title="Staff" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Staff",
                },

                cell: ({ row }) => (
                    <span
                        className="block max-w-[260px] truncate"
                        title={getStaffNames(row.original)}
                    >
                        {getStaffNames(row.original)}
                    </span>
                ),

                size: 220,
                // enableSorting: false,
            },
            {
                accessorKey: "remarks",
                id: "remarks",

                header: ({ column }) => (
                    <DataGridColumnHeader title="Remarks" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Remarks",
                },

                cell: ({ row }) => <span>{row.original.remarks || "-"}</span>,

                size: 220,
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
                enableSorting: true,
            })),

            // {
            //     accessorKey: "status",
            //     id: "status",

            //     header: ({ column }) => (
            //         <DataGridColumnHeader title="Status" column={column} visibility />
            //     ),
            //     meta: {
            //         headerTitle: "Status",
            //     },

            //     cell: ({ row }) => (
            //         <span
            //             className={
            //                 row.original.status
            //                     ? "font-medium text-green-600"
            //                     : "font-medium text-red-600"
            //             }
            //         >
            //             {row.original.status ? "Active" : "Inactive"}
            //         </span>
            //     ),

            //     size: 110,
            // },

            {
                accessorKey: "createdAt",
                id: "createdAt",

                header: ({ column }) => (
                    <DataGridColumnHeader title="Created Date" column={column} visibility />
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
                    <DataGridColumnHeader title="Created By" column={column} visibility />
                ),

                cell: ({ row }) => <span>{row.original.createdByName || "-"}</span>,

                size: 180,
                enableSorting: true,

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
                    <DataGridColumnHeader title="Updated By" column={column} visibility />
                ),

                cell: ({ row }) => <span>{row.original.updatedByName || "-"}</span>,

                size: 180,
                enableSorting: true,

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
                                    aria-label={`Actions for production ${getItemName(item)}`}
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
            productions,
            customFieldKeys,
            selectedIds,
            bulkLoading,
            toggleCurrentPageSelection,
            toggleRowSelection,
            renderRowActionItems,
            displayUnits,
        ],
    );
    // ===================================================
    // REPORT TEMPLATE HELPERS
    // ===================================================

    const currentFilterOptions = useMemo(
        () => ({
            search: searchQuery,

            productionFrom,
            productionTo,

            shift: shiftFilter,
            item: itemFilter,
            machine: machineFilter,

            departments: departmentFilters,
            staff: staffFilters,

            quantityMin,
            quantityMax,

            createdFrom,
            createdTo,
            createdBy: createdByFilter,

            updatedFrom,
            updatedTo,
            updatedBy: updatedByFilter,
        }),
        [
            searchQuery,
            productionFrom,
            productionTo,
            shiftFilter,
            itemFilter,
            machineFilter,
            departmentFilters,
            staffFilters,
            quantityMin,
            quantityMax,
            createdFrom,
            createdTo,
            createdByFilter,
            updatedFrom,
            updatedTo,
            updatedByFilter,
        ],
    );

    const columnLabels = useMemo(() => {
        const labels = {};

        columns.forEach((column) => {
            if (column.id && column.id !== "select" && column.id !== "actions") {
                labels[column.id] =
                    column.meta?.headerTitle ||
                    column.id;
            }
        });

        return labels;
    }, [columns]);

    const visibleColumnIds = useMemo(
        () =>
            columns
                .filter(
                    (column) =>
                        column.id &&
                        column.id !== "select" &&
                        column.id !== "actions" &&
                        columnVisibility[column.id] !== false,
                )
                .map((column) => column.id),
        [columns, columnVisibility],
    );

    // ===================================================
    // EXPORT COLUMNS (only the columns visible in the table)
    // ===================================================

    const exportColumns = useMemo(
        () =>
            visibleColumnIds
                .filter((id) => id !== "id")
                .map((id) => ({ id, label: columnLabels[id] || id })),
        [visibleColumnIds, columnLabels],
    );

    const getExportCellValue = useCallback(
        (item, columnId) => {
            switch (columnId) {
                case "productionDate":
                    return formatDate(item.productionDate);
                case "shiftName":
                    return getShiftName(item);
                case "machineName":
                    return getMachineName(item);
                case "machineNumber":
                    return getMachineNumber(item);
                case "itemName":
                    return getItemName(item);
                case "Quantity":
                    return item.productionQuantity != null
                        ? `${item.productionQuantity} ${getUnitAbbreviation(item)}`.trim()
                        : "-";
                case "departmentNames":
                    return getDepartmentNames(item);
                case "staffNames":
                    return getStaffNames(item);
                case "remarks":
                    return item.remarks || "-";
                case "createdAt":
                    return formatDate(item.createdAt);
                case "createdByName":
                    return item.createdByName || "-";
                case "updatedAt":
                    return formatDate(item.updatedAt);
                case "updatedByName":
                    return item.updatedByName || "-";
                default: {
                    if (columnId.startsWith("displayQuantities.")) {
                        const unitId = columnId.replace("displayQuantities.", "");
                        const unit =
                            displayUnits.find((u) => String(u.id) === unitId) ||
                            getDisplayUnits(item).find((u) => String(u.id) === unitId) ||
                            { id: unitId };

                        return getDisplayQuantity(item, unit);
                    }

                    if (columnId.startsWith("customFields.")) {
                        const key = columnId.replace("customFields.", "");

                        return formatCustomFieldValue(
                            parseCustomFields(item.customFields)[key],
                        );
                    }

                    return "-";
                }
            }
        },
        [displayUnits],
    );

    // ===================================================
    // EXCEL
    // ===================================================

    const buildProductionExcel = useCallback(
        (items) => {
            const headers = exportColumns.map((column) => column.label);

            const rows = items.map((item) =>
                Object.fromEntries(
                    exportColumns.map(({ id, label }) => [
                        label,
                        getExportCellValue(item, id),
                    ]),
                ),
            );

            const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });

            worksheet["!cols"] = headers.map((header) => ({
                wch: Math.min(
                    40,
                    Math.max(
                        12,
                        header.length + 2,
                        ...rows.map((row) => String(row[header] ?? "").length + 2),
                    ),
                ),
            }));

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(workbook, worksheet, "Production");

            return workbook;
        },
        [exportColumns, getExportCellValue],
    );

    const downloadProductionExcel = useCallback(
        (items, filename = "Production.xlsx") => {
            if (!items.length) {
                showError("No production records to export");
                return false;
            }

            XLSX.writeFile(buildProductionExcel(items), filename);

            return true;
        },
        [buildProductionExcel],
    );

    // ===================================================
    // PRINT
    // ===================================================

    const handlePrintProductions = useCallback(async () => {
        if (!exportColumns.length) {
            showError("Please select at least one column to print");
            return;
        }

        try {
            const items = await getProductionReportRows();

            if (!items.length) {
                showError("No production records to print");
                return;
            }

            const headers = exportColumns
                .map((column) => `<th>${escapeHtml(column.label)}</th>`)
                .join("");

            const rows = items
                .map(
                    (item) =>
                        `<tr>${exportColumns
                            .map(
                                ({ id }) =>
                                    `<td>${escapeHtml(getExportCellValue(item, id))}</td>`,
                            )
                            .join("")}</tr>`,
                )
                .join("");

            const printWindow = window.open("", "_blank", "width=1400,height=800");

            if (!printWindow) {
                showError("Please allow pop-ups to print the report");
                return;
            }

            printWindow.document.write(`
            <!doctype html>
            <html>
                <head>
                    <title>Production Report</title>
                    <meta charset="utf-8">
                    <style>
                        body { font-family: Arial, sans-serif; padding: 24px; color: #222; }
                        h1 { font-size: 22px; }
                        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                        th, td { border: 1px solid #ccc; padding: 8px; text-align: left; font-size: 10px; }
                        th { background: #f2f2f2; }
                        tr { break-inside: avoid; }
                        @media print { body { padding: 0; } }
                    </style>
                </head>
                <body>
                    <h1>Production Report</h1>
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
            console.error("PRODUCTION PRINT ERROR:", error);
            showError(error.message);
        }
    }, [exportColumns, getProductionReportRows, getExportCellValue]);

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

        if (attachExcel && !exportColumns.length) {
            showError("Please select at least one column for the Excel attachment.");
            return;
        }

        try {
            setEmailSending(true);

            const response = await fetch("/api/production/email-report", {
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

                    // Only the columns visible in the table
                    columns: exportColumns.map((column) => column.id),
                    columnLabels: Object.fromEntries(
                        exportColumns.map((column) => [column.id, column.label]),
                    ),

                    filters: {
                        query: searchQuery,

                        createdFrom,
                        createdTo,
                        updatedFrom,
                        updatedTo,

                        createdBy: createdByFilter,
                        updatedBy: updatedByFilter,

                        productionFrom,
                        productionTo,

                        shiftId: shiftFilter,
                        itemId: itemFilter,
                        machineId: machineFilter,

                        departmentIds: departmentFilters,
                        staffIds: staffFilters,

                        quantityMin,
                        quantityMax,
                    },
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
                "production-email",
            );

            setEmailDialogOpen(false);
        } catch (error) {
            console.error("PRODUCTION EMAIL ERROR:", error);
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
        exportColumns,
        searchQuery,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        createdByFilter,
        updatedByFilter,
        productionFrom,
        productionTo,
        shiftFilter,
        itemFilter,
        machineFilter,
        departmentFilters,
        staffFilters,
        quantityMin,
        quantityMax,
    ]);

    const handleExportFile = useCallback(
        async (format = "xls") => {
            if (!["pdf", "csv", "xls"].includes(format)) {
                showError("Invalid export format.");
                return;
            }

            if (!exportColumns.length) {
                showError("Please select at least one column to export.");
                return;
            }

            if (format === "pdf") {
                await handlePrintProductions();
                return;
            }

            try {
                toast.loading("Preparing export...", {
                    id: "production-export",
                });

                const items = await getProductionReportRows();

                if (!items.length) {
                    showError("No production records to export.", "production-export");
                    return;
                }

                const workbook = buildProductionExcel(items);

                if (format === "csv") {
                    XLSX.writeFile(workbook, "Production.csv", {
                        bookType: "csv",
                    });
                } else {
                    XLSX.writeFile(workbook, "Production.xls", {
                        bookType: "biff8",
                    });
                }

                showSuccess(
                    `${items.length} production record(s) exported successfully.`,
                    "production-export",
                );
            } catch (error) {
                console.error("PRODUCTION EXPORT ERROR:", error);
                showError(error.message || "Export failed.", "production-export");
            }
        },
        [
            exportColumns,
            handlePrintProductions,
            getProductionReportRows,
            buildProductionExcel,
        ],
    );
    // ===================================================
    // REPORT BUTTON EVENTS
    // ===================================================

    useEffect(() => {
        const handleReportButtonClick = (event) => {
            if (!(event.target instanceof Element)) return;

            const button = event.target.closest("#Print, #Export, #Email");

            if (!button) return;

            if (!window.location.pathname.includes("/production")) return;

            switch (button.id) {
                case "Print":
                    event.preventDefault();
                    void handlePrintProductions();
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
    }, [handlePrintProductions, handleExportFile, handleOpenEmailDialog]);

    useEffect(() => {
        const handleProductionExport = (event) => {
            const format = event.detail?.format;

            if (["pdf", "csv", "xls"].includes(format)) {
                void handleExportFile(format);
            }
        };

        window.addEventListener("export", handleProductionExport);

        return () => {
            window.removeEventListener("export", handleProductionExport);
        };
    }, [handleExportFile]);

    const reportFilterLabels = useMemo(() => {
        const toMap = (list, getLabel) =>
            Object.fromEntries(list.map((entry) => [String(entry.id), getLabel(entry)]));

        return {
            shift: toMap(shifts, (s) => s.name || s.shiftName || s.id),
            item: toMap(items, (i) => i.ItemName || i.id),
            machine: toMap(machines, (m) =>
                m.machineNumber
                    ? `${m.machineName} (${m.machineNumber})`
                    : m.machineName || m.id,
            ),
            departments: toMap(departments, (d) => d.departmentName || d.name || d.id),
            staff: toMap(staff, (s) => s.name || s.id),
        };
    }, [shifts, items, machines, departments, staff]);

    const applyReportTemplate = useCallback(
        (template, options = {}) => {
            if (!template) return;

            const filters = template.filterOptions || {};

            setSearchInput(filters.search || "");
            setSearchQuery(filters.search || "");

            setProductionFrom(filters.productionFrom || "");
            setProductionTo(filters.productionTo || "");

            setShiftFilter(normalizeFilterValues(filters.shift));
            setItemFilter(normalizeFilterValues(filters.item));
            setMachineFilter(normalizeFilterValues(filters.machine));

            setDepartmentFilters(
                normalizeFilterValues(filters.departments),
            );

            setStaffFilters(
                normalizeFilterValues(filters.staff),
            );

            setQuantityMin(filters.quantityMin ?? "");
            setQuantityMax(filters.quantityMax ?? "");

            setCreatedFrom(filters.createdFrom || "");
            setCreatedTo(filters.createdTo || "");

            setCreatedByFilter(
                normalizeFilterValues(filters.createdBy),
            );

            setUpdatedFrom(filters.updatedFrom || "");
            setUpdatedTo(filters.updatedTo || "");

            setUpdatedByFilter(
                normalizeFilterValues(filters.updatedBy),
            );

            if (Array.isArray(template.columns)) {
                const visibility = {};

                columns.forEach((column) => {
                    if (
                        column.id &&
                        column.id !== "select" &&
                        column.id !== "actions"
                    ) {
                        visibility[column.id] =
                            template.columns.includes(column.id);
                    }
                });

                setColumnVisibility(visibility);
            }

            if (template.sortBy) {
                const savedSorting = Array.isArray(template.sortBy)
                    ? template.sortBy
                    : [template.sortBy];

                setSorting(
                    savedSorting
                        .filter((item) => item?.id)
                        .map((item) => ({
                            id: item.id,
                            desc: Boolean(item.desc),
                        })),
                );
            }

            setActiveReportTemplate(template);

            setPagination((prev) => ({
                ...prev,
                pageIndex: 0,
            }));

            if (!options.silent) {
                showSuccess(`Report template "${template.name}" applied.`);
            }
        },
        [columns],
    );
    // ===================================================
    // ACTIVE FILTER BADGES
    // ===================================================

    const activeFilterBadges = useMemo(() => {
        const badges = [];

        const rangeLabel = (from, to) =>
            `${from ? formatDate(from) : "Any"} - ${to ? formatDate(to) : "Any"}`;

        const idsToLabel = (ids, list, getLabel) =>
            ids
                .map((id) => {
                    const found = list.find((entry) => String(entry.id) === String(id));
                    return found ? getLabel(found) : String(id);
                })
                .join(", ");

        if (searchQuery) {
            badges.push({ key: "search", label: `Search: ${searchQuery}` });
        }

        if (productionFrom || productionTo) {
            badges.push({
                key: "production",
                label: `Production Date: ${rangeLabel(productionFrom, productionTo)}`,
            });
        }

        if (quantityMin !== "" || quantityMax !== "") {
            badges.push({
                key: "quantity",
                label: `Quantity: ${quantityMin !== "" ? quantityMin : "Any"} - ${quantityMax !== "" ? quantityMax : "Any"}`,
            });
        }

        if (shiftFilter.length) {
            badges.push({
                key: "shift",
                label: `Shift: ${idsToLabel(shiftFilter, shifts, (s) => s.name || s.shiftName || s.id)}`,
            });
        }

        if (itemFilter.length) {
            badges.push({
                key: "item",
                label: `Item: ${idsToLabel(itemFilter, items, (i) => i.ItemName || i.id)}`,
            });
        }

        if (machineFilter.length) {
            badges.push({
                key: "machine",
                label: `Machine: ${idsToLabel(machineFilter, machines, (m) =>
                    m.machineNumber
                        ? `${m.machineName} (${m.machineNumber})`
                        : m.machineName || m.id,
                )}`,
            });
        }

        if (departmentFilters.length) {
            badges.push({
                key: "departments",
                label: `Department: ${idsToLabel(departmentFilters, departments, (d) => d.departmentName || d.name || d.id)}`,
            });
        }

        if (staffFilters.length) {
            badges.push({
                key: "staff",
                label: `Staff: ${idsToLabel(staffFilters, staff, (s) => s.name || s.id)}`,
            });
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

        if (createdByFilter.length) {
            badges.push({
                key: "createdBy",
                label: `Created By: ${createdByFilter
                    .map((id) => filterUserLabels[String(id)] || id)
                    .join(", ")}`,
            });
        }

        if (updatedByFilter.length) {
            badges.push({
                key: "updatedBy",
                label: `Updated By: ${updatedByFilter
                    .map((id) => filterUserLabels[String(id)] || id)
                    .join(", ")}`,
            });
        }

        return badges;
    }, [
        searchQuery,
        productionFrom,
        productionTo,
        quantityMin,
        quantityMax,
        shiftFilter,
        itemFilter,
        machineFilter,
        departmentFilters,
        staffFilters,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        createdByFilter,
        updatedByFilter,
        shifts,
        items,
        machines,
        departments,
        staff,
        filterUserLabels,
    ]);

    const activeFilterCount = activeFilterBadges.length;

    const handleRemoveSingleFilter = useCallback((key) => {
        switch (key) {
            case "search":
                setSearchInput("");
                setSearchQuery("");
                break;
            case "production":
                setProductionFrom("");
                setProductionTo("");
                break;
            case "quantity":
                setQuantityMin("");
                setQuantityMax("");
                break;
            case "shift":
                setShiftFilter([]);
                break;
            case "item":
                setItemFilter([]);
                break;
            case "machine":
                setMachineFilter([]);
                break;
            case "departments":
                setDepartmentFilters([]);
                break;
            case "staff":
                setStaffFilters([]);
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
                setCreatedByFilter([]);
                break;
            case "updatedBy":
                setUpdatedByFilter([]);
                break;
            default:
                break;
        }

        setActiveReportTemplate(null);
    }, []);

    const handleClearAllFilters = useCallback(() => {
        setSearchInput("");
        setSearchQuery("");

        setProductionFrom("");
        setProductionTo("");

        setQuantityMin("");
        setQuantityMax("");

        setShiftFilter([]);
        setItemFilter([]);
        setMachineFilter([]);
        setDepartmentFilters([]);
        setStaffFilters([]);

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
    // ===================================================
    // APPLY DEFAULT REPORT TEMPLATE
    // ===================================================

    useEffect(() => {
        if (
            defaultTemplateAppliedRef.current ||
            !reportTemplates.length
        ) {
            return;
        }

        const defaultTemplate = reportTemplates.find(
            (template) => template.isDefault,
        );

        defaultTemplateAppliedRef.current = true;

        if (defaultTemplate) {
            applyReportTemplate(defaultTemplate, { silent: true });
        }
    }, [reportTemplates, applyReportTemplate]);
    // ===================================================
    // TABLE
    // ===================================================

    const table = useReactTable({
        columns,
        data: productions,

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
            const item = productions[rowIndex];
            if (!item) return;

            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY, item });
        },
        [hasRowActions, productions],
    );
    // ===================================================
    // TOOLBAR
    // ===================================================

    const renderToolbar = () => (
        <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
            <div className="flex w-full items-center gap-2 sm:w-auto">
                {/* SEARCH */}
                <form
                    className="relative flex w-full sm:w-64"
                    onSubmit={(event) => {
                        event.preventDefault();
                        handleSearch(searchInput);
                    }}
                >
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        placeholder="Search production"
                        value={searchInput}
                        onChange={(event) => setSearchInput(event.target.value)}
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
                        <p>Search by shift, item, machine, machine number, department,
                            <br />staff, quantity, remarks or custom fields.</p>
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
                    <>
                        <Button
                            type="button"
                            // variant="outline"
                            onClick={() => setBulkAddDialogOpen(true)}
                        >
                            <Plus className="mr-2 size-4" />
                            Bulk Entry
                        </Button>

                        <Button
                            type="button"
                            onClick={() => setAddDialogOpen(true)}
                        >
                            <Plus className="mr-2 size-4" />
                            Add Production
                        </Button>
                    </>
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

                <ProductionClientFiltersSheet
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

                    shifts={shifts.map((item) => ({
                        id: item.id,
                        name: item.name || item.shiftName || "-",
                        inTime: item.inTime,
                        outTime: item.outTime,
                    }))}

                    items={items.map((item) => ({
                        id: item.id,
                        name: item.ItemName || "-",
                    }))}

                    machines={machines.map((item) => ({
                        id: item.id,
                        machineName: item.machineName || "-",
                        machineNumber: item.machineNumber,
                    }))}

                    departments={departments.map((item) => ({
                        id: item.id,
                        name: item.departmentName || item.name || "-",
                    }))}

                    staff={staff}
                    shiftFilter={shiftFilter}
                    setShiftFilter={setShiftFilter}

                    itemFilter={itemFilter}
                    setItemFilter={setItemFilter}

                    machineFilter={machineFilter}
                    setMachineFilter={setMachineFilter}

                    departmentFilters={departmentFilters}
                    setDepartmentFilters={setDepartmentFilters}

                    staffFilters={staffFilters}
                    setStaffFilters={setStaffFilters}

                    productionFrom={productionFrom}
                    setProductionFrom={setProductionFrom}

                    productionTo={productionTo}
                    setProductionTo={setProductionTo}

                    quantityMin={quantityMin}
                    setQuantityMin={setQuantityMin}

                    quantityMax={quantityMax}
                    setQuantityMax={setQuantityMax}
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
                            You do not have permission to view Production.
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
            {/* ADD PRODUCTION */}
            <ProductionAddDialog
                open={addDialogOpen}
                closeDialog={() => setAddDialogOpen(false)}
                productions={productions}
                onSuccess={async (newProduction) => {
                    setAddDialogOpen(false);

                    const itemName = getItemName(newProduction);

                    await createProductionNotification({
                        action: "created",
                        title: "New Production Created",
                        message: `Production record for ${itemName} has been created.`,
                        productionId: newProduction?.id,
                        entityName: itemName,
                    });
                    await syncProductions();
                    await refreshProductions();
                }}
            />

            {/* BULK ADD PRODUCTION */}
            <ProductionBulkAddDialog
                open={bulkAddDialogOpen}
                closeDialog={() => setBulkAddDialogOpen(false)}
                onSuccess={async (newProductions) => {
                    // setBulkAddDialogOpen(false);

                    const records = Array.isArray(newProductions)
                        ? newProductions
                        : [];

                    for (const production of records) {
                        const itemName = getItemName(production);

                        await createProductionNotification({
                            action: "created",
                            title: "New Production Created",
                            message: `Production record for ${itemName} has been created.`,
                            productionId: production?.id,
                            entityName: itemName,
                        });
                    }

                    await syncProductions();
                    await refreshProductions();
                }}
            />

            {/* VIEW PRODUCTION */}
            <ProductionViewDialog
                open={viewDialogOpen}
                item={selectedProduction}
                closeDialog={() => {
                    setViewDialogOpen(false);
                    setSelectedProduction(null);
                }}
            />

            {/* EDIT PRODUCTION */}
            <ProductionEditDialog
                open={editDialogOpen}
                item={selectedProduction}
                productions={productions}
                closeDialog={() => {
                    setEditDialogOpen(false);
                    setSelectedProduction(null);
                }}
                onSuccess={async (updatedProduction) => {
                    const itemName = getItemName(
                        updatedProduction || selectedProduction,
                    );

                    await createProductionNotification({
                        action: "updated",
                        title: "Production Updated",
                        message: `Production record for ${itemName} has been updated.`,
                        productionId:
                            updatedProduction?.id || selectedProduction?.id,
                        entityName: itemName,
                    });
                    await syncProductions();
                    await refreshProductions();
                }}
            />

            {/* DELETE PRODUCTION */}
            <ProductionDeleteDialog
                open={deleteDialogOpen}
                item={selectedProduction}
                loading={deleteLoading}
                onConfirm={handleDeleteConfirm}
                closeDialog={() => {
                    setDeleteDialogOpen(false);
                    setSelectedProduction(null);
                }}
            />

            {/* COPY PRODUCTION */}
            <Dialog
                open={copyDialogOpen}
                onOpenChange={(open) => {
                    if (copyLoading) return;

                    if (!open) {
                        closeCopyDialog();
                    } else {
                        setCopyDialogOpen(true);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Copy Production</DialogTitle>

                        <DialogDescription>
                            Select a production date. All other details will be copied
                            from the original production record.
                        </DialogDescription>
                    </DialogHeader>

                    {copySourceItem && (
                        <form
                            id="copy-production-form"
                            className="space-y-4"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void handleConfirmCopyProduction();
                            }}
                        >
                            <div className="space-y-2">
                                <label className="text-sm font-medium">
                                    Select Date <span className="text-destructive">*</span>
                                </label>

                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            disabled={copyLoading}
                                            className="w-full justify-between font-normal"
                                        >
                                            {copyProductionDate
                                                ? format(
                                                    new Date(`${copyProductionDate}T00:00:00`),
                                                    "dd MMM yyyy",
                                                )
                                                : "Select date"}

                                            <CalendarIcon className="size-4 text-muted-foreground" />
                                        </Button>
                                    </PopoverTrigger>

                                    <PopoverContent className="w-auto p-0" align="start">
                                        <Calendar
                                            mode="single"
                                            selected={
                                                copyProductionDate
                                                    ? new Date(`${copyProductionDate}T00:00:00`)
                                                    : undefined
                                            }
                                            onSelect={(date) =>
                                                setCopyProductionDate(
                                                    date ? format(date, "yyyy-MM-dd") : "",
                                                )
                                            }
                                            initialFocus
                                        />
                                    </PopoverContent>
                                </Popover>

                                {!copyProductionDate && (
                                    <p className="text-xs text-destructive">
                                        Production date is required.
                                    </p>
                                )}
                            </div>

                            <p className="text-xs text-muted-foreground">
                                Only the production date can be changed. Shift, item, machine, department,
                                staff, quantity, remarks and custom fields will remain the same.
                            </p>
                        </form>
                    )}

                    <DialogFooter className="gap-2 sm:gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={closeCopyDialog}
                            disabled={copyLoading}
                        >
                            Cancel
                        </Button>

                        <Button
                            type="submit"
                            form="copy-production-form"
                            disabled={copyLoading || !copySourceItem || !copyProductionDate}
                        >
                            <Copy className="mr-2 size-4" />
                            {copyLoading ? "Copying..." : "Copy"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* BULK DELETE */}
            <ProductionsDeleteDialog
                open={bulkDeleteDialogOpen}
                onOpenChange={setBulkDeleteDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={handleConfirmBulkDelete}
            />

            {/* EMAIL REPORT */}
            <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
                <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col gap-0 overflow-hidden sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px] p-0">
                    <form
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleSendEmail();
                        }}
                    >
                        <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
                            <DialogTitle>Email Production Report</DialogTitle>

                            <DialogDescription>
                                Select recipients and send the Production report.
                            </DialogDescription>
                        </DialogHeader>

                        <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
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

                                            <span className="text-sm font-medium">Select all staff</span>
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
                                        htmlFor="production-subject"
                                        className="text-sm font-medium"
                                    >
                                        Subject
                                    </label>

                                    <Input
                                        id="production-subject"
                                        required
                                        value={emailSubject}
                                        onChange={(event) => setEmailSubject(event.target.value)}
                                        placeholder="Production Report"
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
                                                Attach the production report as an Excel file (.xlsx).
                                            </span>
                                        </span>

                                        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                                    </label>
                                </div>

                                {/* MESSAGE */}
                                <div className="space-y-2">
                                    <label
                                        htmlFor="production-message"
                                        className="text-sm font-medium"
                                    >
                                        Message
                                    </label>

                                    <Textarea
                                        id="production-message"
                                        required
                                        rows={5}
                                        value={emailMessage}
                                        onChange={(event) => setEmailMessage(event.target.value)}
                                        placeholder="Enter your email message..."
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
                    </form>
                </DialogContent>
            </Dialog>
            {/* REPORT TEMPLATE DIALOG */}

            <ReportTemplateDialog
                open={reportDialogOpen}
                onOpenChange={(open) => {
                    setReportDialogOpen(open);

                    if (!open) {
                        setReportDraftFilters(null);
                    }
                }}
                moduleName="Production Data"
                isProduction={true}
                filterOptions={reportDraftFilters || currentFilterOptions}
                columns={visibleColumnIds}
                columnLabels={columnLabels}
                sortBy={sorting}
                activeTemplate={activeReportTemplate}
                userLabels={filterUserLabels}
                filterLabels={reportFilterLabels}
                onSaved={async (savedTemplate) => {
                    if (reportDraftFilters && savedTemplate) {
                        applyReportTemplate(savedTemplate, { silent: true });
                    } else if (savedTemplate) {
                        setActiveReportTemplate(savedTemplate);
                    }

                    await queryClient.invalidateQueries({
                        queryKey: ["report-templates", "Production Data"],
                    });
                }}
            />
        </>
    );
};

export default ProductionList;