"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RiRefreshLine, RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { toast } from "sonner";
import { format } from "date-fns";
import { CalendarDays, Plus, X } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogBody,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { MultiSelect } from "@/components/ui/multi-select";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { SelectSearch } from "@/components/ui/select-search";
import ProductionCustomFields, {
    validateRequiredCustomFields,
} from "./production-custom-fields";

// ======================================================
// API
// ======================================================

const API = {
    dropdowns: "/api/production?type=dropdowns",
    production: "/api/production",
    departments: "/api/hr/departments",
    staff: "/api/production?type=staff",
    positions: "/api/hr/Position?page=1&limit=10000&sort=createdAt&dir=desc",
};

// ======================================================
// HELPERS
// ======================================================

// Default production date is yesterday.
const getToday = () => {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    return format(date, "yyyy-MM-dd");
};

const createEntry = (previous = null) => ({
    rowId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,

    productionDate: previous?.productionDate || getToday(),
    shiftId: previous?.shiftId || "",

    departmentIds: [],
    staffIds: [],
    machineId: "",
    itemId: "",
    unitId: "",
    productionQuantity: "",
    displayQuantities: {},
    remarks: "",
    customFields: {},
});

const omitKey = (object, key) => {
    const next = { ...object };
    delete next[key];
    return next;
};

const getResponseList = (result) => {
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.data)) return result.data;
    if (Array.isArray(result?.data?.data)) return result.data.data;
    if (Array.isArray(result?.data?.positions)) return result.data.positions;
    if (Array.isArray(result?.data?.items)) return result.data.items;
    if (Array.isArray(result?.positions)) return result.positions;
    if (Array.isArray(result?.items)) return result.items;
    if (Array.isArray(result?.results)) return result.results;

    return [];
};

const toArray = (value) => (Array.isArray(value) ? value : []);

const getItemId = (item) =>
    item?.id || item?.ItemMasterid || item?.itemId || "";

const getItemName = (item) =>
    item?.ItemName || item?.itemName || item?.name || "";

const getItemUnitId = (item) =>
    item?.Unitid || item?.unitId || item?.unit?.id || item?.Unit?.id || "";

const getItemUnitLabel = (item, units = []) => {
    const unitId = getItemUnitId(item);

    const unit =
        units.find((record) => String(record.id) === String(unitId)) ||
        item?.unit ||
        item?.Unit ||
        null;

    return {
        unitName:
            unit?.unitName ||
            item?.unitName ||
            item?.UnitName ||
            "",
        abbreviation:
            unit?.abbreviation ||
            item?.unitAbbreviation ||
            item?.abbreviation ||
            "",
    };
};

const getDisplayUnitLabel = (unit) => ({
    unitName: unit?.unitName || "",
    abbreviation: unit?.abbreviation || "",
});

const getItemDisplayUnits = (item, units = []) =>
    toArray(item?.DisplayUnitids)
        .map((id) => units.find((unit) => String(unit.id) === String(id)))
        .filter(Boolean);

const normalizeText = (value) => String(value || "").trim().toLowerCase();

const machineHasItem = (machine, item) => {
    const itemId = String(getItemId(item));
    const itemName = normalizeText(getItemName(item));

    return (machine.itemDetails || []).some((detail) => {
        const selectedItem = String(detail.Selecteditem || "").trim();

        return (
            selectedItem === itemId || normalizeText(selectedItem) === itemName
        );
    });
};

const getMachineDepartmentIds = (machine) =>
    Array.isArray(machine?.departmentIds)
        ? machine.departmentIds.map(String)
        : [];

const getMachineStaffIds = (machine) =>
    Array.isArray(machine?.staffIds) ? machine.staffIds.map(String) : [];

const normalizeMachine = (machine) => ({
    ...machine,
    departmentIds: getMachineDepartmentIds(machine),
    staffIds: getMachineStaffIds(machine),
    itemDetails: toArray(machine.itemDetails),
});

const fetchJson = async (url, key) => {
    const response = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
    });

    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
        throw new Error(
            `Invalid API response from ${url}. HTTP Status: ${response.status}`,
        );
    }

    const result = await response.json();

    if (!response.ok || result.success === false) {
        throw new Error(result.message || `Failed to load ${key}.`);
    }

    return result;
};

const capitalizeWords = (value = "") =>
    String(value).replace(
        /(^|\s)([a-z])/g,
        (_, space, char) => `${space}${char.toUpperCase()}`,
    );

const formatShiftTime = (value) => {
    if (!value) return "--";

    const match = String(value).match(/(\d{1,2}):(\d{2})/);

    if (!match) return String(value);

    const hours = Number(match[1]);
    const period = hours >= 12 ? "PM" : "AM";
    const hour12 = hours % 12 || 12;

    return `${String(hour12).padStart(2, "0")}:${match[2]} ${period}`;
};

const getShiftLabel = (shift) =>
    `${shift?.name || ""} (${formatShiftTime(shift?.inTime)} - ${formatShiftTime(shift?.outTime)})`;

const getDepartmentName = (department) =>
    department?.name ||
    department?.departmentName ||
    `Department #${department?.id}`;

const getStaffName = (staff, positions = []) => {
    const name =
        `${staff?.firstName || ""} ${staff?.lastName || ""}`.trim() ||
        staff?.email ||
        `Staff #${staff?.id}`;

    const position = positions.find(
        (item) => String(item.id) === String(staff?.positionId),
    );

    const designation = position?.positionName || position?.name || "";

    return designation ? `${name} (${designation})` : name;
};

const toLocalDate = (value) =>
    value ? new Date(`${value.slice(0, 10)}T00:00:00`) : undefined;

// ======================================================
// TOASTS
// ======================================================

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

// ======================================================
// REFRESH BUTTON (defined once, outside the component,
// so it is not re-created on every render)
// ======================================================

function RefreshButton({ disabled, spinning, onClick }) {
    return (
        <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            disabled={disabled}
            onClick={onClick}
            title="Refresh options"
        >
            <RiRefreshLine
                className={`size-4 ${spinning ? "animate-spin" : ""}`}
            />
        </Button>
    );
}

const errorBorder = (invalid) => (invalid ? "!border-destructive" : "");

// ======================================================
// COMPONENT
// ======================================================

export default function ProductionBulkAddDialog({
    open,
    closeDialog,
    onSuccess,
}) {
    const [entries, setEntries] = useState(() => [createEntry()]);

    const [errors, setErrors] = useState({});
    const [saveErrors, setSaveErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const [loadingDropdowns, setLoadingDropdowns] = useState(false);

    const [positions, setPositions] = useState([]);
    const [shifts, setShifts] = useState([]);
    const [machines, setMachines] = useState([]);
    const [items, setItems] = useState([]);
    const [units, setUnits] = useState([]);
    const [departments, setDepartments] = useState([]);

    const [staffByEntry, setStaffByEntry] = useState({});
    const [loadingStaffByEntry, setLoadingStaffByEntry] = useState({});
    const [refreshing, setRefreshing] = useState({});
    const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);

    // ======================================================
    // FAST LOOKUPS
    // ======================================================

    const itemsById = useMemo(
        () => new Map(items.map((item) => [String(getItemId(item)), item])),
        [items],
    );

    const machinesById = useMemo(
        () => new Map(machines.map((machine) => [String(machine.id), machine])),
        [machines],
    );

    const shiftsById = useMemo(
        () => new Map(shifts.map((shift) => [String(shift.id), shift])),
        [shifts],
    );

    // ======================================================
    // DROPDOWN LOADING
    // ======================================================

    const applyDropdownData = useCallback((data = {}) => {
        setShifts(toArray(data.shifts));
        setMachines(toArray(data.machines).map(normalizeMachine));
        setItems(toArray(data.items));
        setUnits(toArray(data.units));
    }, []);

    const refreshDropdown = useCallback(async (key, loadFunction) => {
        try {
            setRefreshing((prev) => ({ ...prev, [key]: true }));

            await loadFunction();

            showSuccessToast("Dropdown refreshed successfully.");
        } catch (error) {
            console.error(`REFRESH ${key} ERROR:`, error);
            showErrorToast(error?.message || "Failed to refresh dropdown.");
        } finally {
            setRefreshing((prev) => ({ ...prev, [key]: false }));
        }
    }, []);

    const loadAllDropdowns = useCallback(async () => {
        const [dropdownResult, departmentResult, positionResult] =
            await Promise.all([
                fetchJson(API.dropdowns, "production dropdowns"),
                fetchJson(API.departments, "departments"),
                fetchJson(API.positions, "positions"),
            ]);

        applyDropdownData(dropdownResult?.data);
        setDepartments(getResponseList(departmentResult));
        setPositions(getResponseList(positionResult));
    }, [applyDropdownData]);

    const refreshDisabled =
        loadingDropdowns || Object.values(refreshing).some(Boolean);

    // ======================================================
    // OPTIONS
    // ======================================================

    const shiftOptions = useMemo(
        () =>
            shifts.map((shift) => {
                const label = getShiftLabel(shift);
                return { value: String(shift.id), label, title: label };
            }),
        [shifts],
    );

    const itemOptions = useMemo(
        () =>
            items.map((item) => {
                const label = getItemName(item);
                return { value: String(getItemId(item)), label, title: label };
            }),
        [items],
    );

    const machineOptions = useMemo(
        () =>
            machines.map((machine) => {
                const label = `${machine.machineName || ""} - ${machine.machineNumber || ""}`;
                return { value: String(machine.id), label, title: label };
            }),
        [machines],
    );

    const departmentOptions = useMemo(
        () =>
            departments.map((department) => ({
                label: capitalizeWords(getDepartmentName(department)),
                value: String(department.id),
            })),
        [departments],
    );

    const selectedDisplayUnits = useMemo(() => {
        const selectedUnits = new Map();

        entries.forEach((entry) => {
            getItemDisplayUnits(itemsById.get(String(entry.itemId)), units).forEach(
                (unit) => selectedUnits.set(String(unit.id), unit),
            );
        });

        return [...selectedUnits.values()];
    }, [entries, itemsById, units]);

    const visibleCustomFields = useMemo(
        () => customFieldDefinitions.filter((field) => field?.slug),
        [customFieldDefinitions],
    );

    // ======================================================
    // RESET
    // ======================================================

    const resetForm = useCallback(() => {
        setEntries([createEntry()]);
        setErrors({});
        setSaveErrors({});
        setStaffByEntry({});
        setLoadingStaffByEntry({});
    }, []);

    useEffect(() => {
        if (open) resetForm();
    }, [open, resetForm]);

    // ======================================================
    // LOAD DROPDOWNS
    // ======================================================

    useEffect(() => {
        if (!open) return;

        let cancelled = false;

        const loadDropdowns = async () => {
            setLoadingDropdowns(true);

            try {
                const [dropdownResult, departmentResult, positionResult] =
                    await Promise.allSettled([
                        fetchJson(API.dropdowns, "production dropdowns"),
                        fetchJson(API.departments, "departments"),
                        fetchJson(API.positions, "positions"),
                    ]);

                if (cancelled) return;

                if (departmentResult.status === "fulfilled") {
                    setDepartments(getResponseList(departmentResult.value));
                } else {
                    console.error(
                        "PRODUCTION DEPARTMENTS ERROR:",
                        departmentResult.reason,
                    );
                    setDepartments([]);
                }

                if (positionResult.status === "fulfilled") {
                    setPositions(getResponseList(positionResult.value));
                } else {
                    console.error(
                        "PRODUCTION POSITIONS ERROR:",
                        positionResult.reason,
                    );
                    setPositions([]);
                }

                if (dropdownResult.status === "fulfilled") {
                    applyDropdownData(dropdownResult.value?.data);
                } else {
                    console.error(
                        "PRODUCTION DROPDOWNS ERROR:",
                        dropdownResult.reason,
                    );

                    showErrorToast(
                        dropdownResult.reason?.message ||
                        "Failed to load dropdowns.",
                    );

                    applyDropdownData({});
                }
            } finally {
                if (!cancelled) setLoadingDropdowns(false);
            }
        };

        void loadDropdowns();

        return () => {
            cancelled = true;
        };
    }, [open, applyDropdownData]);

    // ======================================================
    // LOAD STAFF INDEPENDENTLY FOR EACH ENTRY
    // ======================================================

    const staffRequestKey = entries
        .map((entry) => `${entry.rowId}:${entry.departmentIds.join(",")}`)
        .join("|");

    useEffect(() => {
        if (!open) return;

        let cancelled = false;

        const setRowLoading = (rowId, value) =>
            setLoadingStaffByEntry((prev) => ({ ...prev, [rowId]: value }));

        const setRowStaff = (rowId, list) =>
            setStaffByEntry((prev) => ({ ...prev, [rowId]: list }));

        const loadStaffForEntries = async () => {
            const requests = entries.map(async (entry) => {
                const departmentKey = entry.departmentIds.join(",");

                if (!departmentKey) {
                    setRowStaff(entry.rowId, []);
                    setRowLoading(entry.rowId, false);
                    return;
                }

                setRowLoading(entry.rowId, true);

                try {
                    const result = await fetchJson(
                        `${API.staff}&departmentIds=${encodeURIComponent(departmentKey)}`,
                        "staff",
                    );

                    if (cancelled) return;

                    const list = getResponseList(result);

                    setRowStaff(entry.rowId, list);

                    const validIds = new Set(list.map((staff) => String(staff.id)));

                    setEntries((prev) =>
                        prev.map((current) =>
                            current.rowId === entry.rowId
                                ? {
                                    ...current,
                                    staffIds: current.staffIds.filter((id) =>
                                        validIds.has(String(id)),
                                    ),
                                }
                                : current,
                        ),
                    );
                } catch (error) {
                    if (cancelled) return;

                    console.error("PRODUCTION STAFF ERROR:", error);

                    showErrorToast(
                        error.message ||
                        "Failed to load staff for the selected departments.",
                    );

                    setRowStaff(entry.rowId, []);
                } finally {
                    if (!cancelled) setRowLoading(entry.rowId, false);
                }
            });

            await Promise.all(requests);
        };

        void loadStaffForEntries();

        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, staffRequestKey]);

    // ======================================================
    // ENTRY STATE HELPERS
    // ======================================================

    const clearSaveError = useCallback((rowId) => {
        setSaveErrors((prev) => omitKey(prev, rowId));
    }, []);

    const clearRowFieldErrors = useCallback((rowId, fields) => {
        setErrors((prev) => ({
            ...prev,
            [rowId]: {
                ...(prev[rowId] || {}),
                ...Object.fromEntries(fields.map((field) => [field, ""])),
            },
        }));
    }, []);

    const patchEntry = useCallback((rowId, patch) => {
        setEntries((prev) =>
            prev.map((entry) =>
                entry.rowId === rowId ? { ...entry, ...patch } : entry,
            ),
        );
    }, []);

    const updateEntry = (rowId, field, value) => {
        patchEntry(rowId, { [field]: value });
        clearRowFieldErrors(rowId, [field]);
        clearSaveError(rowId);
    };

    const updateDisplayQuantity = (rowId, unitId, value) => {
        setEntries((prev) =>
            prev.map((entry) =>
                entry.rowId === rowId
                    ? {
                        ...entry,
                        displayQuantities: {
                            ...(entry.displayQuantities || {}),
                            [String(unitId)]: value,
                        },
                    }
                    : entry,
            ),
        );

        clearSaveError(rowId);
    };

    // Add new row with previous date and shift
    const addEntryAfter = (rowId) => {
        setEntries((prev) => {
            const index = prev.findIndex((entry) => entry.rowId === rowId);

            if (index === -1) return prev;

            const next = [...prev];
            next.splice(index + 1, 0, createEntry(prev[index]));

            return next;
        });
    };

    // Reset individual entry
    const clearEntry = (rowId) => {
        setEntries((prev) =>
            prev.map((entry) =>
                entry.rowId === rowId ? { ...createEntry(), rowId } : entry,
            ),
        );

        setErrors((prev) => omitKey(prev, rowId));
        clearSaveError(rowId);
        setStaffByEntry((prev) => ({ ...prev, [rowId]: [] }));
    };

    // Remove entry
    const removeEntry = (rowId) => {
        if (entries.length <= 1) {
            clearEntry(rowId);
            return;
        }

        setEntries((prev) => prev.filter((entry) => entry.rowId !== rowId));

        [setErrors, setSaveErrors, setStaffByEntry, setLoadingStaffByEntry].forEach(
            (setter) => setter((prev) => omitKey(prev, rowId)),
        );
    };

    const handleDepartmentsChange = (rowId, values) => {
        const selected = Array.isArray(values) ? values.map(String) : [];

        setEntries((prev) =>
            prev.map((entry) =>
                entry.rowId === rowId
                    ? {
                        ...entry,
                        departmentIds: selected,
                        staffIds: selected.length ? entry.staffIds : [],
                    }
                    : entry,
            ),
        );

        clearSaveError(rowId);
    };

    const handleMachineChange = (rowId, machineId) => {
        const selectedMachine = machinesById.get(String(machineId));

        patchEntry(rowId, {
            machineId: machineId || "",
            departmentIds: getMachineDepartmentIds(selectedMachine),
            staffIds: getMachineStaffIds(selectedMachine),
        });

        clearRowFieldErrors(rowId, ["machineId"]);
        clearSaveError(rowId);
    };

    const handleItemChange = (rowId, itemId) => {
        const selectedItem = itemsById.get(String(itemId));

        if (!selectedItem) {
            patchEntry(rowId, {
                itemId: "",
                machineId: "",
                departmentIds: [],
                staffIds: [],
                unitId: "",
                displayQuantities: {},
            });
        } else {
            const matchedMachine =
                machinesById.get(String(selectedItem.Machineid)) ||
                machines.find((machine) => machineHasItem(machine, selectedItem));

            patchEntry(rowId, {
                itemId: String(itemId),
                unitId: getItemUnitId(selectedItem),
                machineId: matchedMachine?.id ? String(matchedMachine.id) : "",
                departmentIds: getMachineDepartmentIds(matchedMachine),
                staffIds: getMachineStaffIds(matchedMachine),
                displayQuantities: {},
            });
        }

        clearRowFieldErrors(rowId, ["itemId", "machineId"]);
        clearSaveError(rowId);
    };

    // ======================================================
    // VALIDATION
    // Required fields + duplicate rows inside this batch
    // (same date + shift + item + machine).
    // Rows that duplicate an already saved record are rejected
    // by the server and shown against that row after saving.
    // ======================================================

    const validateEntries = (entriesToValidate) => {
        const newErrors = {};
        const submittedCombinations = new Map();

        let valid = true;
        let duplicateEntryFound = false;

        entriesToValidate.forEach((entry) => {
            const rowErrors = {};

            if (!entry.productionDate) rowErrors.productionDate = true;

            if (!entry.shiftId || !shiftsById.has(String(entry.shiftId))) {
                rowErrors.shiftId = true;
            }

            if (!entry.machineId || !machinesById.has(String(entry.machineId))) {
                rowErrors.machineId = true;
            }

            if (!entry.itemId || !itemsById.has(String(entry.itemId))) {
                rowErrors.itemId = true;
            }

            if (
                entry.productionQuantity === "" ||
                !Number.isFinite(Number(entry.productionQuantity)) ||
                Number(entry.productionQuantity) <= 0
            ) {
                rowErrors.productionQuantity = true;
            }

            // Duplicate validation inside this batch
            if (
                entry.productionDate &&
                entry.shiftId &&
                entry.itemId &&
                entry.machineId
            ) {
                const key = [
                    entry.productionDate.slice(0, 10),
                    entry.shiftId,
                    entry.itemId,
                    entry.machineId,
                ].join("_");

                if (submittedCombinations.has(key)) {
                    duplicateEntryFound = true;
                    valid = false;

                    rowErrors.duplicateEntry = true;

                    const previousRowId = submittedCombinations.get(key);

                    newErrors[previousRowId] = {
                        ...(newErrors[previousRowId] || {}),
                        duplicateEntry: true,
                    };
                } else {
                    submittedCombinations.set(key, entry.rowId);
                }
            }

            // Required custom fields
            const missingCustomFields = validateRequiredCustomFields(
                customFieldDefinitions,
                entry.customFields || {},
            );

            if (missingCustomFields.length) {
                rowErrors.customFields = missingCustomFields;
            }

            if (Object.keys(rowErrors).length) {
                valid = false;

                newErrors[entry.rowId] = {
                    ...(newErrors[entry.rowId] || {}),
                    ...rowErrors,
                };
            }
        });

        setErrors(newErrors);

        if (duplicateEntryFound) {
            showErrorToast(
                "Duplicate entry: the same date, shift, item and machine appears more than once. Kindly correct it.",
            );
        } else if (!valid) {
            showErrorToast(
                "Please complete the required production details in every entry.",
            );
        }

        return valid;
    };

    // ======================================================
    // CLOSE
    // ======================================================

    const handleClose = () => {
        if (saving) return;

        resetForm();
        closeDialog?.();
    };

    // ======================================================
    // SAVE ALL ENTRIES
    // ======================================================

    const handleSaveAll = async () => {
        if (saving || loadingDropdowns) return;

        // Validate EVERY row, including empty rows.
        if (!validateEntries(entries)) return;

        // Convert entries into the flat API payload.
        const payloadEntries = entries.map((entry) => ({
            rowId: entry.rowId,
            productionDate: entry.productionDate?.slice(0, 10),
            shiftId: String(entry.shiftId),
            machineId: String(entry.machineId),
            itemId: String(entry.itemId),
            productionQuantity: Number(entry.productionQuantity),
            displayQuantities: Object.fromEntries(
                Object.entries(entry.displayQuantities || {})
                    .filter(
                        ([, value]) =>
                            value !== "" && value !== null && value !== undefined,
                    )
                    .map(([unitId, value]) => [unitId, Number(value)]),
            ),
            remarks: entry.remarks?.trim() || "",
            departmentIds: entry.departmentIds || [],
            staffIds: entry.staffIds || [],
            customFields: entry.customFields || {},
        }));

        if (!payloadEntries.length) {
            showErrorToast("Please provide at least one production entry.");
            return;
        }

        setSaving(true);

        try {
            const response = await fetch(API.production, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ bulk: true, entries: payloadEntries }),
            });

            const contentType = response.headers.get("content-type") || "";

            if (!contentType.includes("application/json")) {
                throw new Error(
                    `Invalid server response. HTTP Status: ${response.status}`,
                );
            }

            const result = await response.json();

            if (!response.ok || result.success !== true) {
                throw new Error(result.message || "Bulk production save failed.");
            }

            if (!Array.isArray(result.results)) {
                throw new Error("Invalid bulk production response.");
            }

            const successfulRows = result.results.filter(
                (row) => row.success === true,
            );

            const failedRows = result.results.filter(
                (row) => row.success !== true,
            );

            const successfulIds = new Set(
                successfulRows.map((row) => row.rowId).filter(Boolean).map(String),
            );

            // ALL ENTRIES SUCCESSFUL
            if (failedRows.length === 0) {
                if (Array.isArray(result.data) && result.data.length > 0) {
                    onSuccess?.(result.data);
                }

                showSuccessToast(
                    `${successfulRows.length} production ${successfulRows.length === 1 ? "entry" : "entries"
                    } added successfully.`,
                );

                resetForm();
                return;
            }

            // PARTIAL SUCCESS OR FAILURE
            const errorMap = {};

            failedRows.forEach((row) => {
                if (row.rowId) {
                    errorMap[row.rowId] = row.message || "Unable to save this entry.";
                }
            });

            setSaveErrors(errorMap);

            // Remove successfully saved entries only.
            if (successfulIds.size > 0) {
                setEntries((prev) => {
                    const remaining = prev.filter(
                        (entry) => !successfulIds.has(String(entry.rowId)),
                    );

                    return remaining.length > 0 ? remaining : [createEntry()];
                });

                const withoutSuccessful = (prev) => {
                    const next = { ...prev };
                    successfulIds.forEach((id) => delete next[id]);
                    return next;
                };

                setErrors(withoutSuccessful);
                setSaveErrors(withoutSuccessful);

                showSuccessToast(
                    `${successfulIds.size} production ${successfulIds.size === 1 ? "entry" : "entries"
                    } saved successfully.`,
                );
            }

            showErrorToast(
                `${failedRows.length} ${failedRows.length === 1 ? "entry" : "entries"
                } failed. Please correct the respective entries and try again.`,
            );
        } catch (error) {
            console.error("BULK PRODUCTION ERROR:", error);

            showErrorToast(
                error.message || "Something went wrong while saving entries.",
            );
        } finally {
            setSaving(false);
        }
    };

    const totalEntries = entries.length;

    // ======================================================
    // RENDER
    // ======================================================

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => {
                if (!value) handleClose();
            }}
        >
            <DialogContent
                className="mx-auto flex w-[calc(100%-1rem)] max-w-[1500px] max-h-[94vh] flex-col gap-0 overflow-hidden px-4 sm:px-6"
                variant="fullscreen"
            >
                <DialogHeader>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <DialogTitle>
                                Bulk Production Entry
                                <RefreshButton
                                    disabled={refreshDisabled}
                                    spinning={Boolean(refreshing.all)}
                                    onClick={() =>
                                        refreshDropdown("all", loadAllDropdowns)
                                    }
                                />
                            </DialogTitle>

                            <DialogDescription>
                                Add and manage multiple independent
                                production records.
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-1 pe-1">
                    <DialogBody className="w-full min-w-0 max-w-full space-y-2">
                        <div className="flex w-full min-w-0 overflow-hidden rounded-md border border-border bg-card shadow-xs">
                            {/* SCROLLABLE HEADER + ALL INPUT ROWS */}
                            <ScrollArea className="min-w-0 flex-1">
                                <div
                                    className="w-max min-w-full"
                                    data-production-rows-container
                                >
                                    {/* COMMON HEADER */}
                                    <div className="flex h-[42px] items-center gap-3 border-b bg-muted/50 px-2">
                                        <div className="w-[170px] shrink-0 text-xs font-semibold">
                                            Production Date <span className="text-destructive">*</span>
                                        </div>
                                        <div className="w-[190px] shrink-0 text-xs font-semibold">
                                            Shift <span className="text-destructive">*</span>
                                        </div>
                                        <div className="w-[200px] shrink-0 text-xs font-semibold">
                                            Item <span className="text-destructive">*</span>
                                        </div>
                                        <div className="w-[200px] shrink-0 text-xs font-semibold">
                                            Machine <span className="text-destructive">*</span>
                                        </div>
                                        <div className="w-[200px] shrink-0 text-xs font-semibold">
                                            Department
                                        </div>
                                        <div className="w-[200px] shrink-0 text-xs font-semibold">
                                            Staff
                                        </div>
                                        <div className="w-[180px] shrink-0 text-xs font-semibold">
                                            {capitalizeWords(
                                                entries.some((entry) => entry.itemId)
                                                    ? getItemUnitLabel(
                                                        itemsById.get(
                                                            String(entries.find((entry) => entry.itemId)?.itemId),
                                                        ),
                                                        units,
                                                    ).unitName || "Quantity"
                                                    : "Quantity",
                                            )}{" "}
                                            <span className="text-destructive">*</span>  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                                Primary Unit
                                            </span>
                                        </div>

                                        {selectedDisplayUnits.map((unit) => (
                                            <>
                                                <div
                                                    key={unit.id}
                                                    className="w-[180px] shrink-0 text-xs font-semibold"
                                                >
                                                    {capitalizeWords(unit.unitName || "Display Quantity")}{" "}
                                                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                                        Display Unit
                                                    </span>
                                                </div>
                                            </>
                                        ))}

                                        <div className="w-[220px] shrink-0 text-xs font-semibold">
                                            Remarks
                                        </div>

                                        {visibleCustomFields.map((field) => (
                                            <div
                                                key={field.id}
                                                className="w-[180px] shrink-0 text-xs font-semibold"
                                            >
                                                {field.name || field.label || field.slug}
                                                {field.required && (
                                                    <span className="ml-1 text-destructive">*</span>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    {/* DYNAMIC INPUT ROWS */}
                                    {entries.map((entry) => {
                                        const rowErrors = errors[entry.rowId] || {};

                                        const selectedItem = itemsById.get(
                                            String(entry.itemId),
                                        );

                                        const unitLabel = selectedItem
                                            ? getItemUnitLabel(selectedItem, units)
                                            : { unitName: "", abbreviation: "" };

                                        const rowDisplayUnitIds = new Set(
                                            getItemDisplayUnits(selectedItem, units).map(
                                                (unit) => String(unit.id),
                                            ),
                                        );

                                        const staffOptions = (
                                            staffByEntry[entry.rowId] || []
                                        ).map((staff) => ({
                                            label: capitalizeWords(
                                                getStaffName(staff, positions),
                                            ),
                                            value: String(staff.id),
                                        }));

                                        const duplicateOrError = (field) =>
                                            errorBorder(
                                                rowErrors[field] || rowErrors.duplicateEntry,
                                            );

                                        return (
                                            <div
                                                key={entry.rowId}
                                                data-production-row={entry.rowId}
                                                className="flex h-[70px] min-h-[70px] max-h-[70px] flex-col justify-center border-b last:border-b-0"
                                            >
                                                {/* RESERVE ERROR AREA FOR CONSISTENT BUTTON ALIGNMENT */}
                                                <div className="flex h-5 min-h-5 shrink-0 items-center overflow-hidden px-1">
                                                    {saveErrors[entry.rowId] && (
                                                        <div className="flex items-center gap-2 text-xs text-destructive">
                                                            <RiErrorWarningFill className="size-4 shrink-0" />
                                                            <span className="font-medium">
                                                                Unable to save this entry:
                                                            </span>
                                                            <span>{saveErrors[entry.rowId]}</span>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="flex min-h-[30px] items-start gap-3 px-2">
                                                    {/* PRODUCTION DATE */}
                                                    <div className="w-[170px] shrink-0 space-y-1">
                                                        <Popover>
                                                            <PopoverTrigger asChild>
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    className={`w-full justify-start text-left font-normal ${rowErrors.productionDate
                                                                        ? "border-destructive"
                                                                        : ""
                                                                        }`}
                                                                >
                                                                    <CalendarDays className="mr-2 size-4" />
                                                                    <span className="truncate">
                                                                        {entry.productionDate
                                                                            ? format(
                                                                                toLocalDate(entry.productionDate),
                                                                                "dd MMM yyyy",
                                                                            )
                                                                            : "Select date"}
                                                                    </span>
                                                                </Button>
                                                            </PopoverTrigger>

                                                            <PopoverContent
                                                                className="w-auto p-0"
                                                                align="start"
                                                            >
                                                                <Calendar
                                                                    mode="single"
                                                                    selected={toLocalDate(entry.productionDate)}
                                                                    onSelect={(date) =>
                                                                        updateEntry(
                                                                            entry.rowId,
                                                                            "productionDate",
                                                                            date ? format(date, "yyyy-MM-dd") : "",
                                                                        )
                                                                    }
                                                                    initialFocus
                                                                />
                                                            </PopoverContent>
                                                        </Popover>
                                                        {rowErrors.productionDate && (
                                                            <p className="text-xs text-destructive">
                                                                {rowErrors.productionDate}
                                                            </p>
                                                        )}
                                                    </div>

                                                    {/* SHIFT */}
                                                    <div className="w-[190px] shrink-0">
                                                        <SelectSearch
                                                            options={shiftOptions}
                                                            value={entry.shiftId}
                                                            onValueChange={(value) =>
                                                                updateEntry(entry.rowId, "shiftId", value)
                                                            }
                                                            placeholder="Select shift"
                                                            searchPlaceholder="Search shift..."
                                                            emptyMessage="No shifts found."
                                                            disabled={loadingDropdowns}
                                                            triggerClassName={duplicateOrError("shiftId")}
                                                        />
                                                    </div>

                                                    {/* ITEM */}
                                                    <div className="w-[200px] shrink-0 space-y-1">
                                                        <SelectSearch
                                                            options={itemOptions}
                                                            value={entry.itemId}
                                                            onValueChange={(value) =>
                                                                handleItemChange(entry.rowId, value)
                                                            }
                                                            placeholder="Select item"
                                                            searchPlaceholder="Search item..."
                                                            emptyMessage="No items found."
                                                            disabled={loadingDropdowns || items.length === 0}
                                                            triggerClassName={duplicateOrError("itemId")}
                                                        />
                                                    </div>

                                                    {/* MACHINE */}
                                                    <div className="w-[200px] shrink-0">
                                                        <SelectSearch
                                                            options={machineOptions}
                                                            value={entry.machineId}
                                                            onValueChange={(value) =>
                                                                handleMachineChange(entry.rowId, value)
                                                            }
                                                            placeholder="Select machine"
                                                            searchPlaceholder="Search machine..."
                                                            emptyMessage="No machines found."
                                                            disabled={loadingDropdowns}
                                                            triggerClassName={duplicateOrError("machineId")}
                                                        />
                                                    </div>

                                                    {/* DEPARTMENT */}
                                                    <div className="w-[200px] shrink-0">
                                                        <MultiSelect
                                                            options={departmentOptions}
                                                            value={entry.departmentIds}
                                                            title={
                                                                departmentOptions
                                                                    .filter((department) =>
                                                                        entry.departmentIds.includes(
                                                                            String(department.value),
                                                                        ),
                                                                    )
                                                                    .map((department) => department.label)
                                                                    .join(", ") || "Select departments"
                                                            }
                                                            onValueChange={(values) =>
                                                                handleDepartmentsChange(entry.rowId, values)
                                                            }
                                                            placeholder="Select departments"
                                                            searchPlaceholder="Search departments..."
                                                            className="w-full"
                                                            disabled={loadingDropdowns}
                                                        />
                                                        {/* {entry.departmentIds.length > 0 && (
                                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                                {departmentOptions
                                                                    .filter((option) =>
                                                                        entry.departmentIds.includes(String(option.value))
                                                                    )
                                                                    .map((option) => (
                                                                        <span
                                                                            key={option.value}
                                                                            className="rounded-md border bg-muted px-2 py-1 text-xs"
                                                                        >
                                                                            {option.label}
                                                                        </span>
                                                                    ))}
                                                            </div>
                                                        )} */}
                                                    </div>

                                                    {/* STAFF */}
                                                    <div className="w-[200px] shrink-0">
                                                        <MultiSelect
                                                            options={staffOptions}
                                                            value={entry.staffIds}
                                                            title={
                                                                staffOptions
                                                                    .filter((staff) =>
                                                                        entry.staffIds.includes(
                                                                            String(staff.value),
                                                                        ),
                                                                    )
                                                                    .map((staff) => staff.label)
                                                                    .join(", ") || "Select staff"
                                                            }
                                                            onValueChange={(values) =>
                                                                updateEntry(
                                                                    entry.rowId,
                                                                    "staffIds",
                                                                    Array.isArray(values)
                                                                        ? values.map(String)
                                                                        : [],
                                                                )
                                                            }
                                                            placeholder={
                                                                entry.departmentIds.length
                                                                    ? "Select staff"
                                                                    : "Select department first"
                                                            }
                                                            searchPlaceholder="Search staff..."
                                                            emptyMessage="No staff found in selected departments."
                                                            className="w-full"
                                                            disabled={
                                                                loadingDropdowns ||
                                                                loadingStaffByEntry[entry.rowId] ||
                                                                !entry.departmentIds.length
                                                            }
                                                        />

                                                        {/* {entry.staffIds.length > 0 && (
                                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                                {staffOptions
                                                                    .filter((option) =>
                                                                        entry.staffIds.includes(String(option.value))
                                                                    )
                                                                    .map((option) => (
                                                                        <span
                                                                            key={option.value}
                                                                            className="rounded-md border bg-muted px-2 py-1 text-xs"
                                                                        >
                                                                            {option.label}
                                                                        </span>
                                                                    ))}
                                                            </div>
                                                        )} */}
                                                    </div>

                                                    {/* QUANTITY */}
                                                    <div className="w-[180px] shrink-0 space-y-1">
                                                        <div className="relative">
                                                            <Input
                                                                type="number"
                                                                min="0"
                                                                step="any"
                                                                value={entry.productionQuantity}
                                                                placeholder="Enter quantity"
                                                                onChange={(event) =>
                                                                    updateEntry(
                                                                        entry.rowId,
                                                                        "productionQuantity",
                                                                        event.target.value,
                                                                    )
                                                                }
                                                                className={`h-9 text-xs ${unitLabel.abbreviation ? "pr-15" : ""
                                                                    } ${rowErrors.productionQuantity ? "border-destructive" : ""}`}
                                                            />

                                                            {unitLabel.abbreviation && (
                                                                <span className="pointer-events-none absolute right-2 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-xs text-muted-foreground">
                                                                    ({unitLabel.abbreviation})
                                                                </span>
                                                            )}
                                                        </div>

                                                        {rowErrors.productionQuantity && (
                                                            <p className="text-xs text-destructive">
                                                                {rowErrors.productionQuantity}
                                                            </p>
                                                        )}
                                                    </div>

                                                    {/* DISPLAY QUANTITIES */}
                                                    {selectedDisplayUnits.map((unit) => {
                                                        const displayUnitLabel = getDisplayUnitLabel(unit);

                                                        return (
                                                            <div
                                                                key={unit.id}
                                                                className="w-[180px] shrink-0"
                                                            >
                                                                {rowDisplayUnitIds.has(String(unit.id)) ? (
                                                                    <div className="relative">
                                                                        <Input
                                                                            type="number"
                                                                            min="0"
                                                                            step="any"
                                                                            value={
                                                                                entry.displayQuantities?.[String(unit.id)] ?? ""
                                                                            }
                                                                            placeholder="Enter quantity"
                                                                            onChange={(event) =>
                                                                                updateDisplayQuantity(
                                                                                    entry.rowId,
                                                                                    unit.id,
                                                                                    event.target.value,
                                                                                )
                                                                            }
                                                                            className={`h-9 text-xs ${displayUnitLabel.abbreviation ? "pr-15" : ""
                                                                                }`}
                                                                        />

                                                                        {(displayUnitLabel.abbreviation || displayUnitLabel.unitName) && (
                                                                            <span
                                                                                title={displayUnitLabel.unitName}
                                                                                className="pointer-events-none absolute right-2 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-xs text-muted-foreground"
                                                                            >
                                                                                {displayUnitLabel.abbreviation
                                                                                    ? `(${displayUnitLabel.abbreviation})`
                                                                                    : displayUnitLabel.unitName}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                ) : (
                                                                    <div className="h-9" />
                                                                )}
                                                            </div>
                                                        );
                                                    })}

                                                    {/* REMARKS */}
                                                    <div className="w-[220px] shrink-0">
                                                        <Textarea
                                                            value={entry.remarks}
                                                            placeholder="Enter remarks..."
                                                            rows={1}
                                                            onChange={(event) =>
                                                                updateEntry(
                                                                    entry.rowId,
                                                                    "remarks",
                                                                    event.target.value,
                                                                )
                                                            }
                                                            className="min-h-9 resize-y text-xs"
                                                        />
                                                    </div>

                                                    {/* CUSTOM FIELDS */}
                                                    <div className="w-max shrink-0 space-y-1">
                                                        <ProductionCustomFields
                                                            moduleKey="production"
                                                            moduleField="production"
                                                            layout="horizontal-6"
                                                            allowFieldSelection={false}
                                                            showLabels={false}
                                                            values={entry.customFields || {}}
                                                            onChange={(values) =>
                                                                updateEntry(
                                                                    entry.rowId,
                                                                    "customFields",
                                                                    values,
                                                                )
                                                            }
                                                            onFieldsLoaded={setCustomFieldDefinitions}
                                                        />

                                                        {Array.isArray(rowErrors.customFields) &&
                                                            rowErrors.customFields.length > 0 && (
                                                                <p className="text-xs text-destructive">
                                                                    Required: {rowErrors.customFields.join(", ")}
                                                                </p>
                                                            )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* ONE COMMON HORIZONTAL SCROLLBAR */}
                                <ScrollBar
                                    orientation="horizontal"
                                    className="h-2.5 bg-muted [&>div]:bg-gray-400"
                                />
                                <ScrollBar
                                    orientation="vertical"
                                    className="w-2.5 [&>div]:bg-gray-400"
                                />
                            </ScrollArea>

                            {/* FIXED ACTION COLUMN - OUTSIDE SCROLL AREA */}
                            <div className="z-10 w-[70px] shrink-0 border-l bg-card">
                                <div className="flex h-[42px] items-center justify-center border-b bg-muted/50 px-2 text-xs font-semibold">
                                    Action
                                </div>

                                {/* ACTION BUTTONS - MATCH EXACT INPUT ROW HEIGHT */}
                                {entries.map((entry, index) => (
                                    <div
                                        key={entry.rowId}
                                        className="flex h-[70px] min-h-[70px] max-h-[70px] items-center justify-center gap-1 border-b px-1 last:border-b-0"
                                    >
                                        {index > 0 && (
                                            <Button
                                                type="button"
                                                variant="destructive"
                                                size="icon"
                                                className="size-7 shrink-0"
                                                title="Remove Entry"
                                                onClick={() => removeEntry(entry.rowId)}
                                                disabled={saving}
                                            >
                                                <X className="size-3" />
                                            </Button>
                                        )}

                                        {index === entries.length - 1 && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                className="size-7 shrink-0"
                                                title="Add Entry"
                                                onClick={() => addEntryAfter(entry.rowId)}
                                                disabled={saving}
                                            >
                                                <Plus className="size-3" />
                                            </Button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </DialogBody>
                </div>

                {/* FOOTER */}
                <DialogFooter className="gap-2 border-t pt-4">
                    <div className="flex items-center text-sm text-muted-foreground">
                        No of total entries ({totalEntries})
                    </div>

                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleClose}
                        disabled={saving}
                    >
                        Cancel
                    </Button>

                    <Button
                        type="button"
                        onClick={handleSaveAll}
                        disabled={saving || loadingDropdowns}
                    >
                        {saving
                            ? "Saving Entries..."
                            : loadingDropdowns
                                ? "Loading..."
                                : "Save All Entries"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}