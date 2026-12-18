"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RiRefreshLine } from "@remixicon/react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
    CalendarDays,
    Check,
    ChevronsUpDown,
    Search,
    Plus,
    Minus,
    X,
} from "lucide-react";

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
import {
    ScrollArea,
    ScrollBar,
} from "@/components/ui/scroll-area";
import { MultiSelect } from "@/components/ui/multi-select";

import {
    RiCheckboxCircleFill,
    RiErrorWarningFill,
} from "@remixicon/react";

import {
    Alert,
    AlertIcon,
    AlertTitle,
} from "@/components/ui/alert";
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

const isPristineEntry = (entry) =>
    !entry.shiftId &&
    !entry.machineId &&
    !entry.itemId &&
    entry.productionQuantity === "" &&
    !String(entry.remarks || "").trim() &&
    !(entry.departmentIds || []).length &&
    !(entry.staffIds || []).length &&
    !Object.keys(entry.customFields || {}).length;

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

const getItemId = (item) =>
    item?.id || item?.ItemMasterid || item?.itemId || "";

const getItemName = (item) =>
    item?.ItemName || item?.itemName || item?.name || "";

const getItemUnitId = (item) =>
    item?.Unitid ||
    item?.unitId ||
    item?.unit?.id ||
    item?.Unit?.id ||
    "";

const getItemUnitLabel = (item, units = []) => {
    const unitId = getItemUnitId(item);

    const unit =
        units.find((record) => String(record.id) === String(unitId)) ||
        item?.unit ||
        item?.Unit ||
        null;

    const unitName =
        unit?.unitName ||
        item?.unitName ||
        item?.UnitName ||
        "";

    const abbreviation =
        unit?.abbreviation ||
        item?.unitAbbreviation ||
        item?.abbreviation ||
        "";

    if (unitName && abbreviation) {
        return `(${abbreviation})`;
    }

    return unitName || abbreviation || "";
};

const getItemDisplayUnits = (item, units = []) => {
    const displayUnitIds = Array.isArray(item?.DisplayUnitids)
        ? item.DisplayUnitids
        : [];

    return displayUnitIds
        .map((id) =>
            units.find((unit) => String(unit.id) === String(id))
        )
        .filter(Boolean);
};

const getDisplayUnitLabel = (unit) => {
    const name = unit?.unitName || "";
    const abbreviation = unit?.abbreviation || "";

    if (name && abbreviation) return `(${abbreviation})`;
    return name || abbreviation;
};

const normalizeText = (value) =>
    String(value || "").trim().toLowerCase();

const machineHasItem = (machine, item) => {
    const itemId = String(getItemId(item));
    const itemName = normalizeText(getItemName(item));

    return (machine.itemDetails || []).some((detail) => {
        const selectedItem = String(detail.Selecteditem || "").trim();

        return (
            selectedItem === itemId ||
            normalizeText(selectedItem) === itemName
        );
    });
};


const getMachineDepartmentIds = (machine) =>
    Array.isArray(machine?.departmentIds)
        ? machine.departmentIds.map(String)
        : [];

const getMachineStaffIds = (machine) =>
    Array.isArray(machine?.staffIds)
        ? machine.staffIds.map(String)
        : [];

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
    String(value).replace(/(^|\s)([a-z])/g, (_, space, char) =>
        `${space}${char.toUpperCase()}`,
    );

const formatShiftTime = (value) => {
    if (!value) return "--";

    const match = String(value).match(/(\d{1,2}):(\d{2})/);

    if (!match) return String(value);

    const hours = Number(match[1]);
    const minutes = match[2];
    const period = hours >= 12 ? "PM" : "AM";
    const hour12 = hours % 12 || 12;

    return `${String(hour12).padStart(2, "0")}:${minutes} ${period}`;
};

const getShiftLabel = (shift) =>
    `${shift?.name || ""} (${formatShiftTime(
        shift?.inTime,
    )} - ${formatShiftTime(shift?.outTime)})`;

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
        (item) => String(item.id) === String(staff?.positionId)
    );

    const designation =
        position?.positionName ||
        position?.name ||
        "";

    return designation ? `${name} (${designation})` : name;
};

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
// SEARCHABLE DROPDOWN
// ======================================================

function SearchableDropdown({
    label,
    placeholder,
    searchPlaceholder,
    value,
    options,
    getOptionId,
    getOptionLabel,
    getOptionDescription,
    onChange,
    disabled,
    loading,
    error,
    invalid = false,
}) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");

    const filteredOptions = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) return options;

        return options.filter((option) => {
            const optionLabel = String(getOptionLabel(option) || "");
            const description = String(
                getOptionDescription?.(option) || "",
            );

            return `${optionLabel} ${description}`
                .toLowerCase()
                .includes(query);
        });
    }, [options, search, getOptionLabel, getOptionDescription]);

    const selected = options.find(
        (option) =>
            String(getOptionId(option)) === String(value),
    );

    return (
        <div className="min-w-0 space-y-1.5">
            {/* <label className="block text-xs font-medium">
                {toTitleCase(label)}{" "}
                <span className="text-destructive">*</span>
            </label> */}

            <Popover
                open={open}
                onOpenChange={(nextOpen) => {
                    setOpen(nextOpen);
                    if (!nextOpen) setSearch("");
                }}
            >
                <PopoverTrigger asChild>
                    <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        title={
                            selected
                                ? getOptionLabel(selected)
                                : placeholder
                        }
                        aria-expanded={open}
                        disabled={disabled || loading}
                        className={`h-9 w-full justify-between px-2.5 text-xs font-normal ${invalid
                            ? "border-destructive"
                            : ""
                            }`}
                    >
                        <span className="min-w-0 flex-1 truncate text-left">
                            {loading
                                ? "Loading..."
                                : selected
                                    ? capitalizeWords(
                                        getOptionLabel(selected) || "",
                                    )
                                    : placeholder}
                        </span>

                        <ChevronsUpDown className="ml-1 size-3.5 shrink-0 opacity-50" />
                    </Button>
                </PopoverTrigger>

                <PopoverContent
                    align="start"
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                >
                    <div className="flex items-center border-b px-3">
                        <Search className="mr-2 size-4 shrink-0 text-muted-foreground" />

                        <Input
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                            placeholder={searchPlaceholder}
                            className="h-10 border-0 shadow-none focus-visible:ring-0"
                        />
                    </div>

                    <div className="max-h-56 overflow-y-auto overscroll-contain">
                        <div className="p-1">
                            <button
                                type="button"
                                onClick={() => {
                                    onChange("");
                                    setOpen(false);
                                    setSearch("");
                                }}
                                className="flex w-full items-center justify-between rounded-sm px-3 py-2 text-left text-sm hover:bg-accent"
                            >
                                <span className="text-muted-foreground">
                                    {placeholder}
                                </span>

                                <Check
                                    className={`size-4 ${!value
                                        ? "opacity-100"
                                        : "opacity-0"
                                        }`}
                                />
                            </button>

                            {filteredOptions.length > 0 ? (
                                filteredOptions.map((option) => {
                                    const optionId = getOptionId(option);

                                    return (
                                        <button
                                            key={optionId}
                                            type="button"
                                            title={getOptionLabel(option) || ""}
                                            onClick={() => {
                                                onChange(String(optionId));
                                                setOpen(false);
                                                setSearch("");
                                            }}
                                            className="flex w-full items-center justify-between gap-2 rounded-sm px-3 py-2 text-left text-sm hover:bg-accent"
                                        >
                                            <span className="min-w-0 flex-1 truncate">
                                                {capitalizeWords(
                                                    getOptionLabel(option) || "",
                                                )}
                                            </span>

                                            <Check
                                                className={`size-4 shrink-0 ${String(value) ===
                                                    String(optionId)
                                                    ? "opacity-100"
                                                    : "opacity-0"
                                                    }`}
                                            />
                                        </button>
                                    );
                                })
                            ) : (
                                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                                    No options found.
                                </p>
                            )}
                        </div>
                    </div>
                </PopoverContent>
            </Popover>

            {error && (
                <p className="text-xs text-destructive">{error}</p>
            )}
        </div>
    );
}

const PRODUCTION_ROW_MIN_HEIGHT = 70;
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

    const refreshDropdown = useCallback(async (key, loadFunction) => {
        try {
            setRefreshing((prev) => ({
                ...prev,
                [key]: true,
            }));

            await loadFunction();

            showSuccessToast("Dropdown refreshed successfully.");
        } catch (error) {
            console.error(`REFRESH ${key} ERROR:`, error);
            showErrorToast(error?.message || "Failed to refresh dropdown.");
        } finally {
            setRefreshing((prev) => ({
                ...prev,
                [key]: false,
            }));
        }
    }, []);

    const loadAllDropdowns = async () => {
        const [dropdownResult, departmentResult, positionResult] =
            await Promise.all([
                fetchJson(API.dropdowns, "production dropdowns"),
                fetchJson(API.departments, "departments"),
                fetchJson(API.positions, "positions"),
            ]);

        const data = dropdownResult?.data || {};

        setShifts(Array.isArray(data.shifts) ? data.shifts : []);
        setMachines(Array.isArray(data.machines) ? data.machines : []);
        setItems(Array.isArray(data.items) ? data.items : []);
        setUnits(Array.isArray(data.units) ? data.units : []);

        setDepartments(getResponseList(departmentResult));
        setPositions(getResponseList(positionResult));
    };
    const RefreshButton = ({ dropdownKey, loadFunction }) => (
        <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            disabled={
                loadingDropdowns ||
                refreshing[dropdownKey] ||
                (dropdownKey === "all" && Object.values(refreshing).some(Boolean))
            }
            onClick={() => refreshDropdown(dropdownKey, loadFunction)}
            title="Refresh options"
        >
            <RiRefreshLine
                className={`size-4 ${refreshing[dropdownKey] ? "animate-spin" : ""
                    }`}
            />
        </Button>
    );
    const shiftOptions = useMemo(
        () =>
            shifts.map((shift) => {
                const label = getShiftLabel(shift);

                return {
                    value: String(shift.id),
                    label,
                    title: label,
                };
            }),
        [shifts],
    );

    const itemOptions = useMemo(
        () =>
            items.map((item) => {
                const label = getItemName(item);

                return {
                    value: String(getItemId(item)),
                    label,
                    title: label,
                };
            }),
        [items],
    );
    const selectedDisplayUnits = useMemo(() => {
        const selectedUnits = new Map();

        entries.forEach((entry) => {
            const selectedItem = items.find(
                (item) => String(getItemId(item)) === String(entry.itemId)
            );

            getItemDisplayUnits(selectedItem, units).forEach((unit) => {
                selectedUnits.set(String(unit.id), unit);
            });
        });

        return [...selectedUnits.values()];
    }, [entries, items, units]);
    const machineOptions = useMemo(
        () =>
            machines.map((machine) => {
                const label = `${machine.machineName || ""} - ${machine.machineNumber || ""}`;

                return {
                    value: String(machine.id),
                    label,
                    title: label,
                };
            }),
        [machines],
    );

    // ======================================================
    // INITIALIZE
    // ======================================================

    useEffect(() => {
        if (!open) return;

        setErrors({});
        setEntries([createEntry()]);
        setSaveErrors({});
        setStaffByEntry({});
        setLoadingStaffByEntry({});
    }, [open]);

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
                    setDepartments(
                        getResponseList(departmentResult.value),
                    );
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
                    console.error("PRODUCTION POSITIONS ERROR:", positionResult.reason);
                    setPositions([]);
                }

                if (dropdownResult.status === "fulfilled") {
                    const data = dropdownResult.value?.data || {};
                    setShifts(
                        Array.isArray(data.shifts) ? data.shifts : [],
                    );
                    setMachines(
                        (Array.isArray(data?.machines) ? data.machines : []).map(
                            (machine) => ({
                                ...machine,
                                departmentIds: Array.isArray(machine.departmentIds)
                                    ? machine.departmentIds.map(String)
                                    : [],
                                staffIds: Array.isArray(machine.staffIds)
                                    ? machine.staffIds.map(String)
                                    : [],
                                itemDetails: Array.isArray(machine.itemDetails)
                                    ? machine.itemDetails
                                    : [],
                            })
                        )
                    );
                    setItems(
                        Array.isArray(data.items) ? data.items : [],
                    );
                    setUnits(
                        Array.isArray(data.units) ? data.units : [],
                    );
                } else {
                    console.error(
                        "PRODUCTION DROPDOWNS ERROR:",
                        dropdownResult.reason,
                    );

                    showErrorToast(
                        dropdownResult.reason?.message ||
                        "Failed to load dropdowns.",
                    );

                    setShifts([]);
                    setMachines([]);
                    setItems([]);
                    setUnits([]);
                }
            } finally {
                if (!cancelled) setLoadingDropdowns(false);
            }
        };

        void loadDropdowns();

        return () => {
            cancelled = true;
        };
    }, [open]);

    // ======================================================
    // LOAD STAFF INDEPENDENTLY FOR EACH ENTRY
    // ======================================================

    const staffRequestKey = entries
        .map(
            (entry) =>
                `${entry.rowId}:${entry.departmentIds.join(",")}`,
        )
        .join("|");

    useEffect(() => {
        if (!open) return;

        let cancelled = false;

        const loadStaffForEntries = async () => {
            const requests = entries.map(async (entry) => {
                const departmentKey = entry.departmentIds.join(",");

                if (!departmentKey) {
                    setStaffByEntry((prev) => ({
                        ...prev,
                        [entry.rowId]: [],
                    }));

                    setLoadingStaffByEntry((prev) => ({
                        ...prev,
                        [entry.rowId]: false,
                    }));

                    return;
                }

                setLoadingStaffByEntry((prev) => ({
                    ...prev,
                    [entry.rowId]: true,
                }));

                try {
                    const result = await fetchJson(
                        `${API.staff}&departmentIds=${encodeURIComponent(
                            departmentKey,
                        )}`,
                        "staff",
                    );

                    if (cancelled) return;

                    const list = getResponseList(result);

                    setStaffByEntry((prev) => ({
                        ...prev,
                        [entry.rowId]: list,
                    }));

                    const validIds = new Set(
                        list.map((staff) => String(staff.id)),
                    );

                    setEntries((prev) =>
                        prev.map((current) => {
                            if (current.rowId !== entry.rowId) {
                                return current;
                            }

                            const staffIds = current.staffIds.filter(
                                (id) => validIds.has(String(id)),
                            );

                            return {
                                ...current,
                                staffIds,
                            };
                        }),
                    );
                } catch (error) {
                    if (cancelled) return;

                    console.error(
                        "PRODUCTION STAFF ERROR:",
                        error,
                    );

                    showErrorToast(
                        error.message || "Failed to load staff for the selected departments.",
                    );

                    setStaffByEntry((prev) => ({
                        ...prev,
                        [entry.rowId]: [],
                    }));
                } finally {
                    if (!cancelled) {
                        setLoadingStaffByEntry((prev) => ({
                            ...prev,
                            [entry.rowId]: false,
                        }));
                    }
                }
            });

            await Promise.all(requests);
        };

        void loadStaffForEntries();

        return () => {
            cancelled = true;
        };
    }, [open, staffRequestKey]);

    // ======================================================
    // DROPDOWN OPTIONS
    // ======================================================

    const departmentOptions = useMemo(
        () =>
            departments.map((department) => ({
                label: capitalizeWords(
                    getDepartmentName(department),
                ),
                value: String(department.id),
            })),
        [departments],
    );

    const updateEntry = (rowId, field, value) => {
        const updatedEntries = entries.map((entry) =>
            entry.rowId === rowId
                ? { ...entry, [field]: value }
                : entry
        );

        setEntries(updatedEntries);

        setErrors((prev) => ({
            ...prev,
            [rowId]: {
                ...(prev[rowId] || {}),
                [field]: "",
            },
        }));

        setSaveErrors((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });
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
                    : entry
            )
        );

        setSaveErrors((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });
    };

    // Add new row with previous date and shift
    const addEntryAfter = (rowId) => {
        setEntries((prev) => {
            const index = prev.findIndex(
                (entry) => entry.rowId === rowId
            );

            if (index === -1) return prev;

            const previous = prev[index];
            const next = [...prev];

            next.splice(index + 1, 0, createEntry(previous));

            return next;
        });
    };

    // Remove entry
    const removeEntry = (rowId) => {
        if (entries.length <= 1) {
            clearEntry(rowId);
            return;
        }

        setEntries((prev) =>
            prev.filter((entry) => entry.rowId !== rowId)
        );

        [setErrors, setSaveErrors, setStaffByEntry, setLoadingStaffByEntry]
            .forEach((setter) => {
                setter((prev) => {
                    const next = { ...prev };
                    delete next[rowId];
                    return next;
                });
            });
    };

    // Reset individual entry
    const clearEntry = (rowId) => {
        setEntries((prev) =>
            prev.map((entry) =>
                entry.rowId === rowId
                    ? {
                        ...createEntry(),
                        rowId,
                    }
                    : entry
            )
        );

        setErrors((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });

        setSaveErrors((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });

        setStaffByEntry((prev) => ({
            ...prev,
            [rowId]: [],
        }));
    };

    const handleDepartmentsChange = (rowId, values) => {
        const selected = Array.isArray(values)
            ? values.map(String)
            : [];

        setEntries((prev) =>
            prev.map((entry) =>
                entry.rowId === rowId
                    ? {
                        ...entry,
                        departmentIds: selected,
                        staffIds: selected.length
                            ? entry.staffIds
                            : [],
                    }
                    : entry,
            ),
        );
        setSaveErrors((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });
    };

    const handleMachineChange = (rowId, machineId) => {
        const selectedMachine = machines.find(
            (machine) => String(machine.id) === String(machineId)
        );

        const departmentIds = getMachineDepartmentIds(selectedMachine);
        const staffIds = getMachineStaffIds(selectedMachine);

        setEntries((prev) =>
            prev.map((entry) =>
                entry.rowId === rowId
                    ? {
                        ...entry,
                        machineId: machineId || "",
                        departmentIds,
                        staffIds,
                    }
                    : entry
            )
        );

        setErrors((prev) => ({
            ...prev,
            [rowId]: {
                ...(prev[rowId] || {}),
                machineId: "",
            },
        }));

        setSaveErrors((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });
    };


    const handleItemChange = (rowId, itemId) => {
        const selectedItem = items.find(
            (item) => String(getItemId(item)) === String(itemId)
        );

        let updatedEntries;

        if (!selectedItem) {
            updatedEntries = entries.map((entry) =>
                entry.rowId === rowId
                    ? {
                        ...entry,
                        itemId: "",
                        machineId: "",
                        departmentIds: [],
                        staffIds: [],
                        unitId: "",
                        displayQuantities: {},
                    }
                    : entry
            );
        } else {
            let matchedMachine = machines.find(
                (machine) =>
                    String(machine.id) === String(selectedItem.Machineid)
            );

            if (!matchedMachine) {
                matchedMachine = machines.find((machine) =>
                    machineHasItem(machine, selectedItem)
                );
            }

            const departmentIds = getMachineDepartmentIds(matchedMachine);
            const staffIds = getMachineStaffIds(matchedMachine);

            updatedEntries = entries.map((entry) =>
                entry.rowId === rowId
                    ? {
                        ...entry,
                        itemId: String(itemId),
                        unitId: getItemUnitId(selectedItem),
                        machineId: matchedMachine?.id
                            ? String(matchedMachine.id)
                            : "",
                        departmentIds,
                        staffIds,
                        displayQuantities: {},
                    }
                    : entry
            );
        }

        setEntries(updatedEntries);

        setErrors((prev) => ({
            ...prev,
            [rowId]: {
                ...(prev[rowId] || {}),
                itemId: "",
                machineId: "",
            },
        }));

        setSaveErrors((prev) => {
            const next = { ...prev };
            delete next[rowId];
            return next;
        });
    };

    // ======================================================
    // VALIDATION
    // Required fields + duplicate rows inside this batch
    // (same date + shift + item + machine).
    // Rows that duplicate an already saved record are rejected
    // by the server and shown against that row after saving.
    // ======================================================


    const getEntriesToSave = () => {
        const filledEntries = entries.filter(
            (entry) => !isPristineEntry(entry)
        );

        return filledEntries.length ? filledEntries : entries.slice(0, 1);
    };

    const validateEntries = (entriesToValidate) => {
        const newErrors = {};
        const submittedCombinations = new Map();

        let valid = true;
        let duplicateEntryFound = false;

        entriesToValidate.forEach((entry) => {
            const rowErrors = {};

            const selectedShift = shifts.find(
                (shift) => String(shift.id) === String(entry.shiftId)
            );

            const selectedMachine = machines.find(
                (machine) => String(machine.id) === String(entry.machineId)
            );

            const selectedItem = items.find(
                (item) => String(getItemId(item)) === String(entry.itemId)
            );

            // Required field validation
            if (!entry.productionDate) {
                rowErrors.productionDate = true;
            }

            if (!entry.shiftId || !selectedShift) {
                rowErrors.shiftId = true;
            }

            if (!entry.machineId || !selectedMachine) {
                rowErrors.machineId = true;
            }

            if (!entry.itemId || !selectedItem) {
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
                entry.customFields || {}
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
                "Duplicate entry: the same date, shift, item and machine appears more than once. Kindly correct it."
            );
        } else if (!valid) {
            showErrorToast(
                "Please complete the required production details in every entry."
            );
        }

        return valid;
    };


    // ======================================================
    // RESET AND CLOSE
    // ======================================================

    const resetForm = () => {
        setEntries([createEntry()]);
        setErrors({});
        setSaveErrors({});
        setStaffByEntry({});
        setLoadingStaffByEntry({});
    };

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
        const entriesToSave = entries;

        if (!validateEntries(entriesToSave)) {
            return;
        }

        // Convert entries into the flat API payload.
        const payloadEntries = entriesToSave.map((entry) => ({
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
                            value !== "" &&
                            value !== null &&
                            value !== undefined
                    )
                    .map(([unitId, value]) => [unitId, Number(value)])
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
            console.log("BULK PRODUCTION PAYLOAD:", payloadEntries);

            const response = await fetch(API.production, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    bulk: true,
                    entries: payloadEntries,
                }),
            });

            const contentType = response.headers.get("content-type") || "";

            if (!contentType.includes("application/json")) {
                throw new Error(
                    `Invalid server response. HTTP Status: ${response.status}`,
                );
            }

            const result = await response.json();

            if (!response.ok || result.success !== true) {
                throw new Error(
                    result.message || "Bulk production save failed.",
                );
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
                successfulRows
                    .map((row) => row.rowId)
                    .filter(Boolean)
                    .map(String),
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
                    errorMap[row.rowId] =
                        row.message || "Unable to save this entry.";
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

                setErrors((prev) => {
                    const next = { ...prev };
                    successfulIds.forEach((id) => delete next[id]);
                    return next;
                });

                setSaveErrors((prev) => {
                    const next = { ...prev };
                    successfulIds.forEach((id) => delete next[id]);
                    return next;
                });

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

    // Entries that will actually be saved (ignores the empty waiting tab).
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
                                    dropdownKey="all"
                                    loadFunction={loadAllDropdowns}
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
                                            Quantity <span className="text-destructive">*</span>
                                        </div>

                                        {selectedDisplayUnits.map((unit) => (
                                            <div
                                                key={unit.id}
                                                className="w-[180px] shrink-0 text-xs font-semibold"
                                            >
                                                Display Quantity
                                            </div>
                                        ))}

                                        <div className="w-[220px] shrink-0 text-xs font-semibold">
                                            Remarks
                                        </div>
                                        {customFieldDefinitions
                                            .filter((field) => field?.slug)
                                            .map((field) => (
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
                                    {entries.map((entry, index) => {
                                        const rowErrors = errors[entry.rowId] || {};

                                        const selectedItem = items.find(
                                            (item) =>
                                                String(getItemId(item)) === String(entry.itemId),
                                        );

                                        const unitLabel = selectedItem
                                            ? getItemUnitLabel(selectedItem, units)
                                            : "";
                                        const displayUnits = getItemDisplayUnits(selectedItem, units);
                                        const staffList = staffByEntry[entry.rowId] || [];

                                        const staffOptions = staffList.map((staff) => ({
                                            label: capitalizeWords(getStaffName(staff, positions)),
                                            value: String(staff.id),
                                        }));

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
                                                                                new Date(`${entry.productionDate.slice(0, 10)}T00:00:00`),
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
                                                                    selected={
                                                                        entry.productionDate
                                                                            ? new Date(`${entry.productionDate.slice(0, 10)}T00:00:00`)
                                                                            : undefined
                                                                    }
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
                                                            triggerClassName={
                                                                rowErrors.shiftId || rowErrors.duplicateEntry
                                                                    ? "!border-destructive"
                                                                    : ""
                                                            }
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
                                                            triggerClassName={
                                                                rowErrors.itemId || rowErrors.duplicateEntry
                                                                    ? "!border-destructive"
                                                                    : ""
                                                            }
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
                                                            triggerClassName={
                                                                rowErrors.machineId || rowErrors.duplicateEntry
                                                                    ? "!border-destructive"
                                                                    : ""
                                                            }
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
                                                                        entry.departmentIds.includes(String(department.value))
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
                                                    </div>

                                                    {/* STAFF */}
                                                    <div className="w-[200px] shrink-0">
                                                        <MultiSelect
                                                            options={staffOptions}
                                                            value={entry.staffIds}
                                                            title={staffOptions
                                                                .filter((staff) =>
                                                                    entry.staffIds.includes(String(staff.value))
                                                                )
                                                                .map((staff) => staff.label)
                                                                .join(", ") || "Select staff"}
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
                                                                className={`h-9 text-xs ${unitLabel ? "pr-24" : ""
                                                                    } ${rowErrors.productionQuantity
                                                                        ? "border-destructive"
                                                                        : ""
                                                                    }`}
                                                            />

                                                            {unitLabel && (
                                                                <span className="pointer-events-none absolute right-2 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-xs text-muted-foreground">
                                                                    {unitLabel}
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
                                                        const isAvailable = displayUnits.some(
                                                            (displayUnit) =>
                                                                String(displayUnit.id) === String(unit.id)
                                                        );

                                                        return (
                                                            <div
                                                                key={unit.id}
                                                                className="w-[180px] shrink-0"
                                                            >
                                                                {isAvailable ? (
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
                                                                                    event.target.value
                                                                                )
                                                                            }
                                                                            className="h-9 pr-24 text-xs"
                                                                        />

                                                                        <span className="pointer-events-none absolute right-2 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-xs text-muted-foreground">
                                                                            {getDisplayUnitLabel(unit)}
                                                                        </span>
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
                                <ScrollBar orientation="horizontal" className="h-2.5 bg-muted [&>div]:bg-gray-400" />
                                <ScrollBar orientation="vertical" className="w-2.5 [&>div]:bg-gray-400" />
                            </ScrollArea>

                            {/* FIXED ACTION COLUMN - OUTSIDE SCROLL AREA */}
                            <div className="z-10 w-[70px] shrink-0 border-l bg-card">

                                {/* ACTION HEADER */}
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
                                                <Minus className="size-3" />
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
        </Dialog >
    );
}