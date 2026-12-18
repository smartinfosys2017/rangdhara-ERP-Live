"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import {
    ArrowLeft,
    Bookmark,
    BookmarkPlus,
    ChevronDown,
    ChevronRight,
    FileSpreadsheet,
    Funnel,
    Info,
    Mail,
    RefreshCw,
    Search,
    Settings2,
    X,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { apiFetch } from "@/lib/api";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DataGrid, useDataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridColumnVisibility } from "@/components/ui/data-grid-column-visibility";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import {
    DataGridTableBase,
    DataGridTableBody,
    DataGridTableBodyRow,
    DataGridTableBodyRowCell,
    DataGridTableBodyRowSkeleton,
    DataGridTableBodyRowSkeletonCell,
    DataGridTableEmpty,
    DataGridTableHead,
    DataGridTableHeadRow,
    DataGridTableHeadRowCell,
    DataGridTableHeadRowCellResize,
} from "@/components/ui/data-grid-table";
import {
    Dialog,
    DialogBody,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { ProductionClientFiltersSheet } from "../../production-data/components/sheet/filters-sheet";
import ReportTemplateDialog from "../../production-data/components/report-template-dialog";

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
        { id, position: "top-center" },
    );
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
    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

const formatNumber = (value) =>
    Number(value || 0).toLocaleString("en-IN", {
        maximumFractionDigits: 3,
    });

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

const formatCustomFieldLabel = (key) =>
    String(key)
        .replace(/([A-Z])/g, " $1")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
};

const getCustomFieldKeys = (items) => {
    const keys = new Set();
    items.forEach((item) =>
        Object.keys(parseCustomFields(item.customFields)).forEach((key) =>
            keys.add(key),
        ),
    );
    return [...keys];
};

const getDisplayUnits = (item) => {
    if (Array.isArray(item?.displayUnits)) return item.displayUnits;
    if (Array.isArray(item?.item?.displayUnits)) return item.item.displayUnits;
    return [];
};

const getDisplayUnitLabel = (unit) => {
    const name = unit?.unitName || "";
    const abbreviation = unit?.abbreviation || "";
    if (name && abbreviation) return `Display Quantity`;
    return name || abbreviation || "Display Quantity";
};

const getDisplayQuantity = (item, unit) => {
    const quantities = item?.displayQuantities;
    if (!quantities || typeof quantities !== "object" || Array.isArray(quantities)) {
        return "-";
    }
    const unitId = typeof unit === "object" && unit !== null ? unit.id : unit;
    const value = quantities[String(unitId)];
    if (value === undefined || value === null || value === "") {
        return "-";
    }
    const abbreviation =
        typeof unit === "object" && unit !== null ? unit.abbreviation || "" : "";
    return `${value} (${abbreviation ? `${abbreviation}` : ""})`;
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

const getMachineDetails = (row) => {
    const machine = row?.machine || {};
    const name = machine.machineName || row?.machineName || "Unknown Machine";
    const number = machine.machineNumber || row?.machineNumber || "";
    const code = machine.machineCode || row?.machineCode || "";
    const heading = `${name}${number ? ` - ${number}` : ""}${code ? ` (${code})` : ""}`;

    return {
        id: String(machine.id || row?.machineId || heading),
        name,
        number: number || "-",
        code: code || "-",
        heading,
    };
};

const getShiftName = (row) => row?.shift?.name || row?.shiftName || "-";
const getItemName = (row) => row?.item?.ItemName || row?.itemName || "Unknown Item";
const getQuantity = (row) => Number(row?.productionQuantity || 0);
const getUnitName = (row) =>
    row?.unit?.unitName ||
    row?.item?.unit?.unitName ||
    row?.unit?.abbreviation ||
    row?.item?.unit?.abbreviation ||
    "-";
const getUnitShort = (row) =>
    row?.unit?.abbreviation ||
    row?.item?.unit?.abbreviation ||
    row?.unit?.unitName ||
    row?.item?.unit?.unitName ||
    "-";
const getDepartmentNames = (row) =>
    Array.isArray(row?.departmentNames) && row.departmentNames.length
        ? row.departmentNames.join(", ")
        : "-";
const getStaffNames = (row) =>
    Array.isArray(row?.staffNames) && row.staffNames.length
        ? row.staffNames.join(", ")
        : "-";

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

const buildMachineGroups = (items = [], getOriginal = (item) => item) => {
    const groups = new Map();

    items.forEach((entry) => {
        const row = getOriginal(entry);
        const machine = getMachineDetails(row);

        if (!groups.has(machine.id)) {
            groups.set(machine.id, {
                machine,
                items: [],
                totals: new Map(),
            });
        }

        const group = groups.get(machine.id);
        group.items.push(entry);

        const itemName = getItemName(row);
        const unitName = getUnitName(row);
        const totalKey = `${itemName}|||${unitName}`;

        const current = group.totals.get(totalKey) || {
            itemName,
            unitName,
            quantity: 0,
        };
        current.quantity += getQuantity(row);
        group.totals.set(totalKey, current);
    });

    return Array.from(groups.values()).map((group) => ({
        ...group,
        totals: Array.from(group.totals.values()),
    }));
};

// =======================================================
// ROW-GROUPED DATA GRID TABLE
// =======================================================

function ProductionGroupedDataGridTable({
    groups,
    collapsedGroups,
    onToggleGroup,
}) {
    const { table, isLoading, props } = useDataGrid();
    const pagination = table.getState().pagination;
    const visibleColumns = table.getVisibleFlatColumns();
    const visibleColSpan = Math.max(visibleColumns.length, 1);

    return (
        <DataGridTableBase>
            <DataGridTableHead>
                {table.getHeaderGroups().map((headerGroup, index) => (
                    <DataGridTableHeadRow headerGroup={headerGroup} key={index}>
                        {headerGroup.headers.map((header, cellIndex) => {
                            const { column } = header;
                            return (
                                <DataGridTableHeadRowCell header={header} key={cellIndex}>
                                    {header.isPlaceholder
                                        ? null
                                        : flexRender(
                                            header.column.columnDef.header,
                                            header.getContext(),
                                        )}
                                    {props.tableLayout?.columnsResizable &&
                                        column.getCanResize() && (
                                            <DataGridTableHeadRowCellResize header={header} />
                                        )}
                                </DataGridTableHeadRowCell>
                            );
                        })}
                    </DataGridTableHeadRow>
                ))}
            </DataGridTableHead>

            <DataGridTableBody>
                {props.loadingMode === "skeleton" &&
                    isLoading &&
                    pagination?.pageSize ? (
                    Array.from({ length: pagination.pageSize }).map((_, rowIndex) => (
                        <DataGridTableBodyRowSkeleton key={rowIndex}>
                            {visibleColumns.map((column, colIndex) => (
                                <DataGridTableBodyRowSkeletonCell
                                    column={column}
                                    key={colIndex}
                                >
                                    {column.columnDef.meta?.skeleton || (
                                        <Skeleton className="h-5 w-24" />
                                    )}
                                </DataGridTableBodyRowSkeletonCell>
                            ))}
                        </DataGridTableBodyRowSkeleton>
                    ))
                ) : groups.length ? (
                    groups.map((group) => {
                        const isCollapsed = Boolean(collapsedGroups[group.machine.id]);

                        return (
                            <Fragment key={`machine-group-${group.machine.id}`}>
                                {/* GROUP HEADER ROW */}
                                <tr className="bg-muted/70 hover:bg-muted/80 border-b border-border">
                                    <td
                                        colSpan={visibleColSpan}
                                        className="px-5 py-3"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => onToggleGroup(group.machine.id)}
                                            className="flex w-full items-center justify-between gap-3 text-left"
                                        >
                                            <div className="flex items-center gap-2 min-w-0">
                                                {isCollapsed ? (
                                                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                                                ) : (
                                                    <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                                                )}

                                                <span className="font-semibold text-foreground truncate">
                                                    {group.machine.heading}
                                                </span>
                                            </div>

                                            <Badge
                                                variant="secondary"
                                                size="sm"
                                                className="shrink-0"
                                            >
                                                {group.items.length}{" "}
                                                {group.items.length === 1 ? "Record" : "Records"}
                                            </Badge>
                                        </button>
                                    </td>
                                </tr>

                                {/* GROUP DATA ROWS */}
                                {!isCollapsed &&
                                    group.items.map((row, idx) => (
                                        <DataGridTableBodyRow row={row} key={row.id || idx}>
                                            {row.getVisibleCells().map((cell, colIndex) => (
                                                <DataGridTableBodyRowCell
                                                    cell={cell}
                                                    key={colIndex}
                                                >
                                                    {flexRender(
                                                        cell.column.columnDef.cell,
                                                        cell.getContext(),
                                                    )}
                                                </DataGridTableBodyRowCell>
                                            ))}
                                        </DataGridTableBodyRow>
                                    ))}

                                {/* GROUP ITEM-WISE TOTALS ROW */}
                                {!isCollapsed && (
                                    <tr className="bg-muted/25 border-b border-border">
                                        <td
                                            colSpan={visibleColSpan}
                                            className="px-5 py-2.5 text-sm text-muted-foreground"
                                        >
                                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                                                <span className="font-semibold text-foreground">
                                                    Total:
                                                </span>
                                                {group.totals.map((total, index) => (
                                                    <span
                                                        key={`${group.machine.id}-${total.itemName}-${total.unitName}`}
                                                    >
                                                        {index > 0 && ", "}
                                                        <span className="font-medium text-foreground">
                                                            {formatNumber(total.quantity)}
                                                        </span>{" "}
                                                        {total.itemName} ({total.unitName})
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        );
                    })
                ) : (
                    <DataGridTableEmpty />
                )}
            </DataGridTableBody>
        </DataGridTableBase>
    );
}

// =======================================================
// MAIN COMPONENT
// =======================================================

export default function ProductionGroupList() {
    const queryClient = useQueryClient();

    // ===================================================
    // TABLE STATE
    // ===================================================

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [sorting, setSorting] = useState([{ id: "productionDate", desc: true }]);
    const [columnVisibility, setColumnVisibility] = useState({});
    const [collapsedGroups, setCollapsedGroups] = useState({});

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

    const [productionFrom, setProductionFrom] = useState("");
    const [productionTo, setProductionTo] = useState("");

    const [quantityMin, setQuantityMin] = useState("");
    const [quantityMax, setQuantityMax] = useState("");

    // ===================================================
    // REPORT TEMPLATES
    // ===================================================

    const [reportDialogOpen, setReportDialogOpen] = useState(false);
    const [reportDraftFilters, setReportDraftFilters] = useState(null);
    const [activeReportTemplate, setActiveReportTemplate] = useState(null);
    const defaultTemplateAppliedRef = useRef(false);

    // ===================================================
    // SELECTION
    // ===================================================

    const [selectedIds, setSelectedIds] = useState([]);

    // ===================================================
    // EMAIL DIALOG STATE
    // ===================================================

    const [emailDialogOpen, setEmailDialogOpen] = useState(false);
    const [emailSubject, setEmailSubject] = useState("");
    const [emailMessage, setEmailMessage] = useState("");
    const [staffList, setStaffList] = useState([]);
    const [staffLoading, setStaffLoading] = useState(false);
    const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
    const [attachExcel, setAttachExcel] = useState(true);
    const [emailSending, setEmailSending] = useState(false);

    // Debounced search
    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchQuery(searchInput.trim());
        }, 350);

        return () => clearTimeout(timer);
    }, [searchInput]);

    const handleSearch = useCallback((value) => {
        setSearchInput(value);
        setPagination((prev) => ({ ...prev, pageIndex: 0 }));
        setSearchQuery(value.trim());
    }, []);

    // Reset pageIndex and selection when filters change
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
    // QUERY PARAMS & FETCH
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

    const { data, isLoading, isFetching, refetch } = useQuery({
        queryKey: [
            "production-group-list",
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
        queryFn: async () => {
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
        },
        staleTime: 0,
    });

    const productions = useMemo(() => data?.data || [], [data]);
    const totalRecords = Number(data?.pagination?.total || 0);

    // ===================================================
    // FILTER DROPDOWN DATA
    // ===================================================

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

    const { data: departmentData } = useQuery({
        queryKey: ["production-filter-departments"],
        queryFn: async () => {
            const response = await apiFetch("/api/hr/departments");
            const result = await response.json();

            if (!response.ok || result.success === false) {
                throw new Error(result.message || "Failed to load departments");
            }

            return Array.isArray(result) ? result : result.data || [];
        },
        staleTime: 5 * 60 * 1000,
    });

    const { data: positionData } = useQuery({
        queryKey: ["production-filter-positions"],
        queryFn: async () => {
            const response = await apiFetch(
                "/api/hr/Position?page=1&limit=10000&sort=createdAt&dir=desc",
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

    const positions = useMemo(() => positionData || [], [positionData]);
    const departments = useMemo(() => departmentData || [], [departmentData]);

    const { data: filterStaffData } = useQuery({
        queryKey: ["production-filter-staff", departmentFilters],
        queryFn: async () => {
            const params = new URLSearchParams();
            if (departmentFilters.length) {
                params.set("departmentIds", departmentFilters.join(","));
            }

            const response = await apiFetch(
                `/api/production?type=staff&${params.toString()}`,
            );
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to load staff");
            }

            return result.data || [];
        },
        staleTime: 5 * 60 * 1000,
    });

    const staff = useMemo(
        () =>
            (filterStaffData || []).map((person) => {
                const position = positions.find(
                    (item) => String(item.id) === String(person.positionId),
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
                    name: designation ? `${staffName} (${designation})` : staffName,
                };
            }),
        [filterStaffData, positions],
    );

    const customFieldKeys = useMemo(
        () => getCustomFieldKeys(productions),
        [productions],
    );
    const displayUnits = useMemo(
        () => getUniqueDisplayUnits(productions),
        [productions],
    );

    // ===================================================
    // REPORT TEMPLATE QUERY & FILTER USERS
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

    // ===================================================
    // ACTIVE FILTER BADGES (SHOW / CLEAR ONE BY ONE / CLEAR ALL)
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

    const toggleGroupCollapsed = useCallback((machineId) => {
        setCollapsedGroups((prev) => ({
            ...prev,
            [machineId]: !prev[machineId],
        }));
    }, []);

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
                        disabled={!productions.length}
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
                        />
                    );
                },
                size: 48,
                enableSorting: false,
                enableHiding: false,
            },
            {
                accessorKey: "productionDate",
                id: "productionDate",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Date" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Date",
                    skeleton: <Skeleton className="h-5 w-24" />,
                },
                cell: ({ row }) => (
                    <span>{formatDate(row.original.productionDate)}</span>
                ),
                size: 135,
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
                    skeleton: <Skeleton className="h-5 w-20" />,
                },
                cell: ({ row }) => <span>{getShiftName(row.original)}</span>,
                size: 120,
                enableSorting: true,
            },
            {
                accessorKey: "itemName",
                id: "itemName",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Item" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Item",
                    skeleton: <Skeleton className="h-5 w-36" />,
                },
                cell: ({ row }) => (
                    <span className="font-medium text-foreground">
                        {getItemName(row.original)}
                    </span>
                ),
                size: 200,
                enableSorting: true,
            },

            {
                accessorKey: "productionQuantity",
                id: "productionQuantity",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Qty" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Qty",
                    skeleton: <Skeleton className="h-5 w-20" />,
                },
                cell: ({ row }) => (
                    <span className="font-medium">
                        {formatNumber(getQuantity(row.original))}
                    </span>
                ),
                size: 110,
                enableSorting: true,
            },
            {
                id: "unitName",
                accessorFn: (row) => getUnitName(row),
                header: ({ column }) => (
                    <DataGridColumnHeader title="Unit" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Unit",
                    skeleton: <Skeleton className="h-5 w-20" />,
                },
                cell: ({ row }) => <span>{getUnitName(row.original)}</span>,
                size: 120,
                enableSorting: false,
            },
            ...displayUnits.map((unit) => ({
                id: `displayQuantities.${unit.id}`,
                accessorFn: (row) => getDisplayQuantity(row, unit),
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title={getDisplayUnitLabel(unit)}
                        column={column}
                        visibility
                    />
                ),
                meta: {
                    headerTitle: getDisplayUnitLabel(unit),
                    skeleton: <Skeleton className="h-5 w-24" />,
                },
                cell: ({ row }) => (
                    <span>{getDisplayQuantity(row.original, unit)}</span>
                ),
                size: 170,
                enableSorting: false,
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
                    skeleton: <Skeleton className="h-5 w-28" />,
                },
                cell: ({ row }) => (
                    <span
                        className="block max-w-[200px] truncate"
                        title={getDepartmentNames(row.original)}
                    >
                        {getDepartmentNames(row.original)}
                    </span>
                ),
                size: 170,
                enableSorting: false,
            },
            {
                accessorKey: "staffNames",
                id: "staffNames",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Staff" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Staff",
                    skeleton: <Skeleton className="h-5 w-32" />,
                },
                cell: ({ row }) => (
                    <span
                        className="block max-w-[220px] truncate"
                        title={getStaffNames(row.original)}
                    >
                        {getStaffNames(row.original)}
                    </span>
                ),
                size: 190,
                enableSorting: false,
            },
            {
                accessorKey: "remarks",
                id: "remarks",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Remarks" column={column} visibility />
                ),
                meta: {
                    headerTitle: "Remarks",
                    skeleton: <Skeleton className="h-5 w-32" />,
                },
                cell: ({ row }) => (
                    <span
                        className="block max-w-[240px] truncate text-muted-foreground"
                        title={row.original.remarks || "-"}
                    >
                        {row.original.remarks || "-"}
                    </span>
                ),
                size: 200,
                enableSorting: true,
            },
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
                    skeleton: <Skeleton className="h-5 w-24" />,
                },
                cell: ({ row }) => {
                    const customFields = parseCustomFields(row.original.customFields);
                    const value = formatCustomFieldValue(customFields[key]);

                    return (
                        <span
                            className="block max-w-[200px] truncate"
                            title={value}
                        >
                            {value}
                        </span>
                    );
                },
                size: 160,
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
                meta: {
                    headerTitle: "Created Date",
                    skeleton: <Skeleton className="h-5 w-24" />,
                },
                cell: ({ row }) => (
                    <span>{formatDate(row.original.createdAt)}</span>
                ),
                size: 140,
                enableSorting: true,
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
                meta: {
                    headerTitle: "Created By",
                    skeleton: <Skeleton className="h-5 w-24" />,
                },
                cell: ({ row }) => (
                    <span>{row.original.createdByName || "-"}</span>
                ),
                size: 150,
                enableSorting: false,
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
                meta: {
                    headerTitle: "Updated Date",
                    skeleton: <Skeleton className="h-5 w-24" />,
                },
                cell: ({ row }) => (
                    <span>{formatDate(row.original.updatedAt)}</span>
                ),
                size: 140,
                enableSorting: true,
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
                meta: {
                    headerTitle: "Updated By",
                    skeleton: <Skeleton className="h-5 w-24" />,
                },
                cell: ({ row }) => (
                    <span>{row.original.updatedByName || "-"}</span>
                ),
                size: 150,
                enableSorting: false,
            },
        ],
        [
            allCurrentPageSelected,
            productions.length,
            selectedIds,
            toggleCurrentPageSelection,
            toggleRowSelection,
            displayUnits,
            customFieldKeys,
        ],
    );

    const table = useReactTable({
        columns,
        data: productions,
        pageCount: Math.max(1, Math.ceil(totalRecords / pagination.pageSize)),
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

    const tableRows = table.getRowModel().rows;
    const groupedTableRows = useMemo(
        () => buildMachineGroups(tableRows, (row) => row.original),
        [tableRows],
    );

    const columnLabels = useMemo(() => {
        const labels = {};
        columns.forEach((col) => {
            const id = col.id || col.accessorKey;
            if (!id || id === "select") return;
            labels[id] = col.meta?.headerTitle || id;
        });
        return labels;
    }, [columns]);

    const visibleColumnIds = useMemo(
        () =>
            columns
                .map((col) => col.id || col.accessorKey)
                .filter(
                    (id) =>
                        id &&
                        id !== "select" &&
                        columnVisibility[id] !== false,
                ),
        [columns, columnVisibility],
    );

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

            setDepartmentFilters(normalizeFilterValues(filters.departments));
            setStaffFilters(normalizeFilterValues(filters.staff));

            setQuantityMin(filters.quantityMin ?? "");
            setQuantityMax(filters.quantityMax ?? "");

            setCreatedFrom(filters.createdFrom || "");
            setCreatedTo(filters.createdTo || "");
            setCreatedByFilter(normalizeFilterValues(filters.createdBy));

            setUpdatedFrom(filters.updatedFrom || "");
            setUpdatedTo(filters.updatedTo || "");
            setUpdatedByFilter(normalizeFilterValues(filters.updatedBy));

            if (Array.isArray(template.columns)) {
                const visibility = {};

                columns.forEach((column) => {
                    const colId = column.id || column.accessorKey;
                    if (colId && colId !== "select") {
                        visibility[colId] = template.columns.includes(colId);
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

    useEffect(() => {
        if (defaultTemplateAppliedRef.current || !reportTemplates.length) {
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
    // REPORT DATA FETCH FOR EXPORT / PRINT
    // ===================================================

    const getReportRows = useCallback(async () => {
        if (selectedIds.length > 0) {
            const selectedSet = new Set(selectedIds.map(String));
            return productions.filter((item) => selectedSet.has(String(item.id)));
        }

        const params = buildParams(1, 10000);
        const response = await apiFetch(`/api/production?${params.toString()}`);
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed to load production records");
        }

        return result.data || [];
    }, [selectedIds, productions, buildParams]);

    const resolveExportColumns = useCallback(
        (reportItems) => {
            const allDisplayUnits = getUniqueDisplayUnits(reportItems);
            const allCustomKeys = getCustomFieldKeys(reportItems);

            const baseColumns = visibleColumnIds.map((colId) => ({
                id: colId,
                label: columnLabels[colId] || colId,
            }));

            // Include any display unit / custom field columns present across the full dataset
            // if they are not disabled in columnVisibility
            const existingIds = new Set(baseColumns.map((col) => col.id));

            allDisplayUnits.forEach((unit) => {
                const colId = `displayQuantities.${unit.id}`;
                if (!existingIds.has(colId) && columnVisibility[colId] !== false) {
                    baseColumns.push({
                        id: colId,
                        label: getDisplayUnitLabel(unit),
                    });
                    existingIds.add(colId);
                }
            });

            allCustomKeys.forEach((key) => {
                const colId = `customFields.${key}`;
                if (!existingIds.has(colId) && columnVisibility[colId] !== false) {
                    baseColumns.push({
                        id: colId,
                        label: formatCustomFieldLabel(key),
                    });
                    existingIds.add(colId);
                }
            });

            return baseColumns;
        },
        [visibleColumnIds, columnLabels, columnVisibility],
    );

    const getCellValueForColumn = useCallback(
        (row, colId) => {
            const customFields = parseCustomFields(row.customFields);

            switch (colId) {
                case "productionDate":
                    return formatDate(row.productionDate);
                case "shiftName":
                    return getShiftName(row);
                case "itemName":
                    return getItemName(row);
                case "unitName":
                    return getUnitName(row);
                case "productionQuantity":
                    return getQuantity(row);
                case "departmentNames":
                    return getDepartmentNames(row);
                case "staffNames":
                    return getStaffNames(row);
                case "remarks":
                    return row.remarks || "-";
                case "createdAt":
                    return formatDate(row.createdAt);
                case "createdByName":
                    return row.createdByName || "-";
                case "updatedAt":
                    return formatDate(row.updatedAt);
                case "updatedByName":
                    return row.updatedByName || "-";
                default:
                    if (colId.startsWith("displayQuantities.")) {
                        const unitId = colId.replace("displayQuantities.", "");
                        const unit =
                            displayUnits.find((u) => String(u.id) === unitId) ||
                            getDisplayUnits(row).find((u) => String(u.id) === unitId) ||
                            { id: unitId };
                        return getDisplayQuantity(row, unit);
                    }
                    if (colId.startsWith("customFields.")) {
                        const key = colId.replace("customFields.", "");
                        return formatCustomFieldValue(customFields[key]);
                    }
                    return "-";
            }
        },
        [displayUnits],
    );

    // ===================================================
    // BUILD GROUPED EXCEL / CSV WORKBOOK
    // ===================================================

    const buildGroupedWorkbook = useCallback(
        (reportItems) => {
            const selectedColumns = resolveExportColumns(reportItems);
            const groups = buildMachineGroups(reportItems);
            const sheetRows = [];
            const merges = [];
            const lastCol = Math.max(selectedColumns.length - 1, 0);

            groups.forEach((group) => {
                const headingIndex = sheetRows.length;
                sheetRows.push([group.machine.heading]);
                if (lastCol > 0) {
                    merges.push({
                        s: { r: headingIndex, c: 0 },
                        e: { r: headingIndex, c: lastCol },
                    });
                }

                sheetRows.push(selectedColumns.map((col) => col.label));

                group.items.forEach((row) => {
                    sheetRows.push(
                        selectedColumns.map((col) =>
                            getCellValueForColumn(row, col.id),
                        ),
                    );
                });

                const totalText = group.totals
                    .map(
                        (total) =>
                            `${formatNumber(total.quantity)} ${total.itemName} (${total.unitName})`,
                    )
                    .join(", ");

                const totalIndex = sheetRows.length;
                sheetRows.push([`Total: ${totalText}`]);
                if (lastCol > 0) {
                    merges.push({
                        s: { r: totalIndex, c: 0 },
                        e: { r: totalIndex, c: lastCol },
                    });
                }

                sheetRows.push([]);
            });

            const worksheet = XLSX.utils.aoa_to_sheet(sheetRows);
            worksheet["!merges"] = merges;
            worksheet["!cols"] = selectedColumns.map((col, idx) => ({
                wch: Math.min(
                    45,
                    Math.max(
                        14,
                        col.label.length + 3,
                        ...sheetRows.map((r) => String(r?.[idx] ?? "").length + 3),
                    ),
                ),
            }));

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "Production Grouped");

            return { workbook, selectedColumns, groups };
        },
        [resolveExportColumns, getCellValueForColumn],
    );

    // ===================================================
    // PRINT / PDF
    // ===================================================

    const handlePrintGrouped = useCallback(async () => {
        try {
            const reportItems = await getReportRows();

            if (!reportItems.length) {
                showError("No production records available to print.");
                return;
            }

            const selectedColumns = resolveExportColumns(reportItems);
            if (!selectedColumns.length) {
                showError("Please select at least one column to print.");
                return;
            }

            const printGroups = buildMachineGroups(reportItems);

            const printWindow = window.open("", "_blank", "width=1200,height=850");
            if (!printWindow) {
                showError("Please allow pop-ups to print this report.");
                return;
            }

            const headerHtml = selectedColumns
                .map((col) => `<th>${escapeHtml(col.label)}</th>`)
                .join("");

            const sectionsHtml = printGroups
                .map((group) => {
                    const rowsHtml = group.items
                        .map((row) => {
                            const cells = selectedColumns
                                .map((col) => {
                                    const val = getCellValueForColumn(row, col.id);
                                    const isQty = col.id === "productionQuantity";
                                    return `<td${isQty ? ' class="number"' : ""}>${escapeHtml(
                                        isQty ? formatNumber(val) : val,
                                    )}</td>`;
                                })
                                .join("");
                            return `<tr>${cells}</tr>`;
                        })
                        .join("");

                    const totalsHtml = group.totals
                        .map(
                            (total) =>
                                `<span><strong>${escapeHtml(formatNumber(total.quantity))}</strong> ${escapeHtml(total.itemName)} (${escapeHtml(total.unitName)})</span>`,
                        )
                        .join(", ");

                    return `
                        <section class="machine-section">
                            <div class="machine-heading">
                                <span>${escapeHtml(group.machine.heading)}</span>
                                <span class="badge">${group.items.length} ${group.items.length === 1 ? "Record" : "Records"}</span>
                            </div>
                            <table>
                                <thead>
                                    <tr>${headerHtml}</tr>
                                </thead>
                                <tbody>${rowsHtml}</tbody>
                            </table>
                            <div class="machine-total">
                                <strong>Total:</strong> ${totalsHtml}
                            </div>
                        </section>
                    `;
                })
                .join("");

            printWindow.document.write(`
                <!doctype html>
                <html>
                    <head>
                        <title>Production Data Grouped by Machine</title>
                        <meta charset="utf-8" />
                        <style>
                            @page {
                                size: landscape;
                                margin: 12mm;
                            }
                            * { box-sizing: border-box; }
                            body {
                                font-family: Arial, sans-serif;
                                padding: 20px;
                                margin: 0;
                                color: #111827;
                                font-size: 11px;
                            }
                            .report-header {
                                display: flex;
                                justify-content: space-between;
                                align-items: flex-start;
                                border-bottom: 2px solid #e5e7eb;
                                padding-bottom: 12px;
                                margin-bottom: 18px;
                            }
                            .report-title {
                                font-size: 19px;
                                font-weight: 700;
                                margin: 0 0 4px;
                            }
                            .report-meta {
                                text-align: right;
                                font-size: 11px;
                                color: #4b5563;
                                line-height: 1.6;
                            }
                            .machine-section {
                                margin-bottom: 22px;
                                break-inside: auto;
                            }
                            .machine-heading {
                                display: flex;
                                justify-content: space-between;
                                align-items: center;
                                background: #eef2f7;
                                border: 1px solid #cbd5e1;
                                border-bottom: 2px solid #64748b;
                                padding: 8px 10px;
                                font-size: 13px;
                                font-weight: 700;
                            }
                            .badge {
                                font-size: 10px;
                                font-weight: 600;
                                background: #ffffff;
                                border: 1px solid #cbd5e1;
                                border-radius: 999px;
                                padding: 2px 8px;
                            }
                            table {
                                width: 100%;
                                border-collapse: collapse;
                                font-size: 10px;
                            }
                            thead { display: table-header-group; }
                            th, td {
                                border: 1px solid #d1d5db;
                                padding: 6px 8px;
                                text-align: left;
                                vertical-align: top;
                            }
                            th {
                                background: #f8fafc;
                                font-weight: 700;
                            }
                            tbody tr:nth-child(even) { background: #f9fafb; }
                            .number { text-align: right; }
                            .machine-total {
                                padding: 8px 10px;
                                border: 1px solid #d1d5db;
                                border-top: 0;
                                background: #f8fafc;
                                font-size: 11px;
                                line-height: 1.6;
                            }
                            @media print {
                                body { padding: 0; }
                                .machine-heading { break-after: avoid; }
                                .machine-total { break-inside: avoid; }
                            }
                        </style>
                    </head>
                    <body>
                        <div class="report-header">
                            <div>
                                <h1 class="report-title">Production Data Grouped by Machine</h1>
                            </div>
                            <div class="report-meta">
                                <div><strong>Total Records:</strong> ${reportItems.length}</div>
                                <div><strong>Total Machines:</strong> ${printGroups.length}</div>
                                <div><strong>Generated:</strong> ${escapeHtml(new Date().toLocaleString())}</div>
                            </div>
                        </div>
                        ${sectionsHtml}
                        <script>
                            window.onload = function () {
                                window.focus();
                                setTimeout(function () {
                                    window.print();
                                }, 150);
                            };
                        </script>
                    </body>
                </html>
            `);

            printWindow.document.close();
        } catch (error) {
            console.error("PRODUCTION GROUP PRINT ERROR:", error);
            showError(error.message || "Failed to print report.");
        }
    }, [getReportRows, resolveExportColumns, getCellValueForColumn]);

    // ===================================================
    // EXPORT FILE (PDF / CSV / XLS / XLSX)
    // ===================================================

    const handleExportFile = useCallback(
        async (format) => {
            const toastId = "production-group-export";
            try {
                if (format === "pdf") {
                    await handlePrintGrouped();
                    return;
                }

                toast.loading("Preparing export...", { id: toastId });

                const reportItems = await getReportRows();
                if (!reportItems.length) {
                    showError("No production records available to export.", toastId);
                    return;
                }

                const { workbook, selectedColumns } = buildGroupedWorkbook(reportItems);
                if (!selectedColumns.length) {
                    showError("Please select at least one column to export.", toastId);
                    return;
                }

                const dateTag = new Date().toISOString().slice(0, 10);
                const baseName = `production-grouped-by-machine-${dateTag}`;

                if (format === "csv") {
                    XLSX.writeFile(workbook, `${baseName}.csv`, {
                        bookType: "csv",
                    });
                } else if (format === "xls") {
                    XLSX.writeFile(workbook, `${baseName}.xls`, {
                        bookType: "biff8",
                    });
                } else {
                    XLSX.writeFile(workbook, `${baseName}.xlsx`);
                }

                showSuccess(
                    `${reportItems.length} production record(s) exported.`,
                    toastId,
                );
            } catch (error) {
                console.error("PRODUCTION GROUP EXPORT ERROR:", error);
                showError(error.message || "Failed to export report.", toastId);
            }
        },
        [getReportRows, buildGroupedWorkbook, handlePrintGrouped],
    );

    // ===================================================
    // EMAIL DIALOG & SEND
    // ===================================================

    const handleOpenEmailDialog = useCallback(() => {
        setSelectedRecipientEmails([]);
        setAttachExcel(true);
        setEmailSubject("Production Data Grouped by Machine");
        setEmailMessage(
            [
                "Dear Team,",
                "",
                "Please find the Production Data Grouped by Machine report for your review.",
                "",
                "The report includes machine-wise grouped production records, quantities, units, and item totals.",
                "",
                "Please review the information and let us know if any corrections are required.",
                "",
                "Regards,",
                "Production Team",
            ].join("\n"),
        );
        setEmailDialogOpen(true);
    }, []);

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

                const list = Array.isArray(result)
                    ? result
                    : Array.isArray(result.data)
                        ? result.data
                        : Array.isArray(result.data?.staff)
                            ? result.data.staff
                            : [];

                if (!cancelled) {
                    setStaffList(
                        list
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

    const handleSendEmail = useCallback(async () => {
        if (!selectedRecipientEmails.length) {
            showError("Please select at least one recipient.");
            return;
        }

        if (!emailSubject.trim() || !emailMessage.trim()) {
            showError("Please enter the email subject and message.");
            return;
        }

        if (attachExcel && !visibleColumnIds.length) {
            showError("Please select at least one column for the Excel attachment.");
            return;
        }

        try {
            setEmailSending(true);

            const response = await fetch("/api/production/email-report", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    recipients: selectedRecipientEmails,
                    subject: emailSubject.trim(),
                    message: emailMessage.trim(),
                    attachExcel,
                    selectedIds,
                    groupedByMachine: true,
                    columns: visibleColumnIds,
                    columnLabels: Object.fromEntries(
                        visibleColumnIds.map((id) => [id, columnLabels[id] || id]),
                    ),
                    filters: {
                        query: searchQuery,
                        createdFrom,
                        createdTo,
                        updatedFrom,
                        updatedTo,
                        createdBy: createdByFilter.join(","),
                        updatedBy: updatedByFilter.join(","),
                        productionFrom,
                        productionTo,
                        shiftId: shiftFilter.join(","),
                        itemId: itemFilter.join(","),
                        machineId: machineFilter.join(","),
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
                "production-group-email",
            );

            setEmailDialogOpen(false);
        } catch (error) {
            console.error("PRODUCTION GROUP EMAIL ERROR:", error);
            showError(error.message || "Failed to send email.");
        } finally {
            setEmailSending(false);
        }
    }, [
        selectedRecipientEmails,
        emailSubject,
        emailMessage,
        attachExcel,
        selectedIds,
        visibleColumnIds,
        columnLabels,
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
    // TOOLBAR BUTTON & EXPORT EVENT LISTENERS (Demo6Layout)
    // ===================================================

    useEffect(() => {
        const handleReportButtonClick = (event) => {
            if (!(event.target instanceof Element)) return;

            const button = event.target.closest("#Print, #Export, #Email");
            if (!button) return;
            if (!window.location.pathname.includes("/production-report/production-group")) {
                return;
            }

            switch (button.id) {
                case "Print":
                    event.preventDefault();
                    void handlePrintGrouped();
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
    }, [handlePrintGrouped, handleExportFile, handleOpenEmailDialog]);

    useEffect(() => {
        const handleGroupExport = (event) => {
            const format = event.detail?.format;
            if (["pdf", "csv", "xls", "xlsx"].includes(format)) {
                void handleExportFile(format);
            }
        };

        window.addEventListener("export", handleGroupExport);
        return () => {
            window.removeEventListener("export", handleGroupExport);
        };
    }, [handleExportFile]);

    // ===================================================
    // TOOLBAR RENDER
    // ===================================================

    const renderToolbar = () => (
        <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex w-full items-center gap-2 sm:w-auto">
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
                        <p>
                            Search by shift, item, machine, machine number,
                            department,
                            <br />
                            staff, quantity, remarks or custom fields.
                        </p>
                    </TooltipContent>
                </Tooltip>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                    type="button"
                    variant="outline"
                    disabled={isFetching}
                    onClick={() => void refetch()}
                >
                    <RefreshCw
                        className={`mr-2 size-4 ${isFetching ? "animate-spin" : ""}`}
                    />
                </Button>

                <DataGridColumnVisibility
                    table={table}
                    trigger={
                        <Button type="button" variant="outline">
                            <Settings2 className="mr-2 size-4" />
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
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                            <Funnel className="size-3.5" />
                            <span>Filter Options</span>

                            {activeReportTemplate && (
                                <span className="ml-2 inline-flex items-center gap-1 text-foreground">
                                    <Bookmark className="size-3.5 text-primary" />
                                    Template: {activeReportTemplate.name}
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setReportDraftFilters(null);
                                    setReportDialogOpen(true);
                                }}
                                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                                <BookmarkPlus className="size-3.5" />
                                Save as Report Template
                            </button>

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
        </CardHeader>
    );

    // ===================================================
    // RENDER
    // ===================================================

    return (
        <div className="space-y-4">
            {/* SUBPAGE HEADER */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-base font-semibold text-foreground">
                        Production Data Grouped by Machine
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Row-grouped production records with machine-wise item totals.
                    </p>
                </div>

                <div className="ml-auto flex items-center gap-3">
                    {selectedIds.length > 0 && (
                        <Badge variant="secondary" size="sm">
                            {selectedIds.length} row(s) selected for Export / Print / Email
                        </Badge>
                    )}

                    <Button asChild type="button" variant="outline" size="sm">
                        <Link href="/production-report">
                            <ArrowLeft className="mr-1.5 size-4" />
                            Back
                        </Link>
                    </Button>
                </div>
            </div>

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
                        <ScrollArea className="w-full whitespace-nowrap rounded-md">
                            <ProductionGroupedDataGridTable
                                groups={groupedTableRows}
                                collapsedGroups={collapsedGroups}
                                onToggleGroup={toggleGroupCollapsed}
                            />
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

            {/* EMAIL REPORT DIALOG */}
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
                            <DialogTitle>
                                Email Production Grouped Report
                            </DialogTitle>
                            <DialogDescription>
                                Select recipients and send the machine-grouped Production report.
                            </DialogDescription>
                        </DialogHeader>

                        <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
                            <DialogBody className="space-y-6 px-6 min-h-0">
                                {/* RECIPIENTS */}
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
                                                onClick={() => setSelectedRecipientEmails([])}
                                            >
                                                Clear all
                                            </button>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            {selectedRecipientEmails.map((email) => {
                                                const person = staffList.find(
                                                    (item) => item.email === email,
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
                                                                setSelectedRecipientEmails((prev) =>
                                                                    prev.filter((item) => item !== email),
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
                                                        selectedRecipientEmails.includes(
                                                            person.email,
                                                        ),
                                                    )
                                                }
                                                disabled={staffLoading || staffList.length === 0}
                                                onCheckedChange={(checked) => {
                                                    setSelectedRecipientEmails((previous) =>
                                                        checked === true
                                                            ? [
                                                                ...new Set([
                                                                    ...previous,
                                                                    ...staffList.map((p) => p.email),
                                                                ]),
                                                            ]
                                                            : previous.filter(
                                                                (email) =>
                                                                    !staffList.some(
                                                                        (p) => p.email === email,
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
                                                                    checked={isSelected}
                                                                    onCheckedChange={(checked) => {
                                                                        setSelectedRecipientEmails(
                                                                            (previous) =>
                                                                                checked === true
                                                                                    ? [
                                                                                        ...new Set([
                                                                                            ...previous,
                                                                                            person.email,
                                                                                        ]),
                                                                                    ]
                                                                                    : previous.filter(
                                                                                        (email) =>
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
                                        htmlFor="production-group-subject"
                                        className="text-sm font-medium"
                                    >
                                        Subject
                                    </label>
                                    <Input
                                        id="production-group-subject"
                                        required
                                        value={emailSubject}
                                        onChange={(event) =>
                                            setEmailSubject(event.target.value)
                                        }
                                        placeholder="Production Data Grouped by Machine"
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
                                                Attach the machine-grouped production report as an Excel file (.xlsx).
                                            </span>
                                        </span>
                                        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                                    </label>
                                </div>

                                {/* MESSAGE */}
                                <div className="space-y-2">
                                    <label
                                        htmlFor="production-group-message"
                                        className="text-sm font-medium"
                                    >
                                        Message
                                    </label>
                                    <Textarea
                                        id="production-group-message"
                                        required
                                        rows={5}
                                        value={emailMessage}
                                        onChange={(event) =>
                                            setEmailMessage(event.target.value)
                                        }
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
                moduleName="Production"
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
                        queryKey: ["report-templates", "Production"],
                    });
                }}
            />
        </div>
    );
}
