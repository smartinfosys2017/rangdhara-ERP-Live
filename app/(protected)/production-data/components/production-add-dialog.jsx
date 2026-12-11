"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { CalendarIcon, Check, ChevronsUpDown, Search } from "lucide-react";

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
import { ScrollArea } from "@/components/ui/scroll-area";
import { MultiSelect } from "@/components/ui/multi-select";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import ProductionCustomFields, { validateRequiredCustomFields, } from "./production-custom-fields";

// ======================================================
// API
// Shifts, machines, items and units all come from the
// production dropdowns endpoint, so the HR module is not needed.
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
const getDateOnly = (value) => {
    if (!value) return "";
    return String(value).slice(0, 10);
};
const getToday = () => {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    return format(date, "yyyy-MM-dd");
};

const getDefaultForm = () => ({
    productionDate: getToday(),
    shiftId: "",
    departmentIds: [],
    staffIds: [],
    machineId: "",
    itemId: "",
    unitId: "",
    productionQuantity: "",
    remarks: "",
});

const getResponseList = (result) => {
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.data)) return result.data;
    if (Array.isArray(result?.data?.data)) return result.data.data;
    if (Array.isArray(result?.items)) return result.items;
    if (Array.isArray(result?.results)) return result.results;
    return [];
};

const getItemId = (item) =>
    item?.id || item?.ItemMasterid || item?.itemId || "";

const getItemName = (item) =>
    item?.ItemName || item?.itemName || item?.name || "";

const getItemUnitId = (item) =>
    item?.Unitid || item?.unitId || item?.unit?.id || item?.Unit?.id || "";
const normalizeText = (value = "") =>
    String(value).trim().toLowerCase();

const getMachineDepartmentIds = (machine) =>
    Array.isArray(machine?.departmentIds)
        ? machine.departmentIds.map(String)
        : [];

const getMachineStaffIds = (machine) =>
    Array.isArray(machine?.staffIds)
        ? machine.staffIds.map(String)
        : [];

const machineHasItem = (machine, item) => {
    if (!machine || !item) return false;

    // Direct machine assignment from ItemMaster
    if (
        item.Machineid &&
        String(item.Machineid) === String(machine.id)
    ) {
        return true;
    }

    // Fallback: match machine itemDetails
    const itemName = normalizeText(getItemName(item));
    const itemId = String(getItemId(item));

    return Array.isArray(machine.itemDetails) &&
        machine.itemDetails.some((detail) => {
            const selectedItem = String(detail?.Selecteditem ?? "");

            return (
                normalizeText(selectedItem) === itemName ||
                selectedItem === itemId
            );
        });
};
const getItemUnitLabel = (item, units = []) => {
    const unitId = getItemUnitId(item);

    const unit =
        units.find((record) => String(record.id) === String(unitId)) ||
        item?.unit ||
        item?.Unit ||
        null;

    const unitName = unit?.unitName || item?.unitName || item?.UnitName || "";

    const abbreviation =
        unit?.abbreviation ||
        item?.unitAbbreviation ||
        item?.abbreviation ||
        "";

    if (unitName && abbreviation) return `${unitName} (${abbreviation})`;

    return unitName || abbreviation || "";
};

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

// Title case for UI text (labels, placeholders).
const toTitleCase = (value = "") =>
    String(value)
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (char) => char.toUpperCase());

// Capitalizes the first letter of every word in data values
// (shift, machine, item). Keeps codes, hyphens and the rest
// of each word exactly as stored, so "MC-01" stays "MC-01".
const capitalizeWords = (value = "") =>
    String(value).replace(/(^|\s)([a-z])/g, (_, space, char) =>
        `${space}${char.toUpperCase()}`,
    );

// "23:00" -> "11:00 PM"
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

// "Day (11:00 PM - 12:00 PM)"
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
        (item) => String(item.id) === String(staff?.positionId)
    );

    const designation =
        position?.positionName ||
        position?.name ||
        "";

    return designation ? `${name} (${designation})` : name;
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

    const getDisplayLabel = (option) =>
        capitalizeWords(getOptionLabel(option) || "");

    const filteredOptions = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) return options;

        return options.filter((option) => {
            const optionLabel = String(getOptionLabel(option) || "");
            const optionDescription = String(
                getOptionDescription?.(option) || "",
            );

            return `${optionLabel} ${optionDescription}`
                .toLowerCase()
                .includes(query);
        });
    }, [options, search, getOptionLabel, getOptionDescription]);

    const selected = options.find(
        (option) => String(getOptionId(option)) === String(value),
    );

    return (
        <div className="space-y-2">
            <label className="mb-2 block text-sm font-medium">
                {toTitleCase(label)}{" "}
                <span className="text-destructive">*</span>
            </label>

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
                        aria-expanded={open}
                        aria-invalid={invalid}
                        disabled={disabled || loading}
                        className={`h-auto min-h-10 w-full justify-between py-2 font-normal ${invalid ? "!border-destructive" : ""
                            }`}
                    >
                        <div className="min-w-0 flex-1 text-left">
                            {loading ? (
                                "Loading..."
                            ) : selected ? (
                                <>
                                    <span className="block truncate font-medium">
                                        {getDisplayLabel(selected)}
                                    </span>

                                    {getOptionDescription?.(selected) && (
                                        <span className="block text-xs text-muted-foreground">
                                            {getOptionDescription(selected)}
                                        </span>
                                    )}
                                </>
                            ) : (
                                <span className="text-muted-foreground">
                                    {placeholder}
                                </span>
                            )}
                        </div>

                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                </PopoverTrigger>

                <PopoverContent
                    align="start"
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                >
                    <div className="flex items-center border-b px-3">
                        <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />

                        <Input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder={searchPlaceholder}
                            className="h-10 border-0 shadow-none focus-visible:ring-0"
                        />
                    </div>

                    <div className="max-h-56 overflow-y-auto overscroll-contain">
                        <div className="p-1">
                            {/* Placeholder / Clear Selection */}
                            <button
                                type="button"
                                onClick={() => {
                                    onChange("");
                                    setOpen(false);
                                    setSearch("");
                                }}
                                className="flex w-full items-center justify-between rounded-sm px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                            >
                                <span className="text-muted-foreground">
                                    {placeholder}
                                </span>

                                <Check
                                    className={`ml-2 h-4 w-4 ${!value ? "opacity-100" : "opacity-0"
                                        }`}
                                />
                            </button>

                            {filteredOptions.length > 0 ? (
                                filteredOptions.map((option) => {
                                    const optionId = getOptionId(option);
                                    const description =
                                        getOptionDescription?.(option);

                                    return (
                                        <button
                                            key={optionId}
                                            type="button"
                                            onClick={() => {
                                                onChange(String(optionId));
                                                setOpen(false);
                                                setSearch("");
                                            }}
                                            className="flex w-full items-center justify-between gap-2 rounded-sm px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <span className="block truncate font-medium">
                                                    {getDisplayLabel(option)}
                                                </span>

                                                {description && (
                                                    <span className="mt-1 block text-xs text-muted-foreground">
                                                        {description}
                                                    </span>
                                                )}
                                            </div>

                                            <Check
                                                className={`ml-2 h-4 w-4 shrink-0 ${String(value) ===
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

// ======================================================
// COMPONENT
// ======================================================

export default function ProductionAddDialog({
    open,
    closeDialog,
    onSuccess,
    productions = [],
}) {
    const [form, setForm] = useState(getDefaultForm);
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const [loadingDropdowns, setLoadingDropdowns] = useState(false);

    const [shifts, setShifts] = useState([]);
    const [machines, setMachines] = useState([]);
    const [items, setItems] = useState([]);
    const [units, setUnits] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [staffList, setStaffList] = useState([]);
    const [loadingStaff, setLoadingStaff] = useState(false);
    const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
    const [customFields, setCustomFields] = useState({});
    const [positions, setPositions] = useState([]);
    const DUPLICATE_PRODUCTION_MESSAGE =
        "The same item cannot be selected more than once for the same production date. Kindly correct the entries.";
    // ======================================================
    // INITIALIZE FORM
    // ======================================================

    useEffect(() => {
        if (!open) return;

        setForm(getDefaultForm());
        setErrors({});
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
                    setDepartments(getResponseList(departmentResult.value));
                } else {
                    console.error("PRODUCTION DEPARTMENTS ERROR:", departmentResult.reason);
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

                    setShifts(Array.isArray(data.shifts) ? data.shifts : []);
                    setMachines(Array.isArray(data.machines) ? data.machines : []);
                    setItems(Array.isArray(data.items) ? data.items : []);
                    setUnits(Array.isArray(data.units) ? data.units : []);
                } else {
                    console.error("PRODUCTION DROPDOWNS ERROR:", dropdownResult.reason);
                    showErrorToast(
                        dropdownResult.reason?.message || "Failed to load dropdowns.",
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
    // LOAD STAFF BASED ON SELECTED DEPARTMENTS
    // ======================================================

    const departmentKey = form.departmentIds.join(",");

    useEffect(() => {
        if (!open) return;

        if (!departmentKey) {
            setStaffList([]);
            return;
        }

        let cancelled = false;

        const loadStaff = async () => {
            setLoadingStaff(true);

            try {
                const result = await fetchJson(
                    `${API.staff}&departmentIds=${encodeURIComponent(departmentKey)}`,
                    "staff",
                );

                if (cancelled) return;

                const list = getResponseList(result);

                setStaffList(list);

                // Remove selected staff who are not in the selected departments.
                const validIds = new Set(list.map((staff) => String(staff.id)));

                setForm((prev) => {
                    const staffIds = prev.staffIds.filter((id) =>
                        validIds.has(String(id)),
                    );

                    return staffIds.length === prev.staffIds.length
                        ? prev
                        : { ...prev, staffIds };
                });
            } catch (error) {
                if (cancelled) return;

                console.error("PRODUCTION STAFF ERROR:", error);
                showErrorToast(error.message || "Failed to load staff.");
                setStaffList([]);
            } finally {
                if (!cancelled) setLoadingStaff(false);
            }
        };

        void loadStaff();

        return () => {
            cancelled = true;
        };
    }, [open, departmentKey]);

    const departmentOptions = useMemo(
        () =>
            departments.map((department) => ({
                label: capitalizeWords(getDepartmentName(department)),
                value: String(department.id),
            })),
        [departments],
    );

    const staffOptions = useMemo(
        () =>
            staffList.map((staff) => ({
                label: capitalizeWords(getStaffName(staff, positions)),
                value: String(staff.id),
            })),
        [staffList, positions],
    );

    // ======================================================
    // SELECTED OPTIONS
    // ======================================================

    const selectedShift = useMemo(
        () => shifts.find((shift) => String(shift.id) === String(form.shiftId)) || null,
        [shifts, form.shiftId],
    );

    const selectedMachine = useMemo(
        () =>
            machines.find((machine) => String(machine.id) === String(form.machineId)) ||
            null,
        [machines, form.machineId],
    );

    const selectedItem = useMemo(
        () =>
            items.find((record) => String(getItemId(record)) === String(form.itemId)) ||
            null,
        [items, form.itemId],
    );

    // Unit label is shown only after an item is selected.
    const unitLabel = selectedItem
        ? getItemUnitLabel(selectedItem, units)
        : "";

    // ======================================================
    // UPDATE FIELD
    // ======================================================

    const updateField = (field, value) => {
        setForm((prev) => ({
            ...prev,
            [field]: value,
        }));

        setErrors((prev) => ({
            ...prev,
            [field]: "",
        }));
    };

    const handleDepartmentsChange = (values) => {
        const selected = Array.isArray(values) ? values.map(String) : [];

        setForm((prev) => ({
            ...prev,
            departmentIds: selected,
            // Clear staff right away when every department is removed.
            staffIds: selected.length ? prev.staffIds : [],
        }));

        setErrors((prev) => ({
            ...prev,
            departmentIds: "",
        }));
    };

    const handleStaffChange = (values) => {
        setForm((prev) => ({
            ...prev,
            staffIds: Array.isArray(values) ? values.map(String) : [],
        }));

        setErrors((prev) => ({
            ...prev,
            staffIds: "",
        }));
    };

    const handleItemChange = (value) => {
        const selected = items.find(
            (record) => String(getItemId(record)) === String(value)
        );

        if (!selected) {
            setForm((prev) => ({
                ...prev,
                itemId: "",
                unitId: "",
                machineId: "",
                departmentIds: [],
                staffIds: [],
            }));

            setErrors((prev) => ({
                ...prev,
                itemId: "",
            }));

            return;
        }

        // Find all machines assigned to the selected item.
        const matchingMachines = machines.filter((machine) =>
            machineHasItem(machine, selected)
        );

        // Prefer the currently selected machine if it supports this item.
        const matchedMachine =
            matchingMachines.find(
                (machine) =>
                    String(machine.id) === String(form.machineId)
            ) || matchingMachines[0] || null;

        setForm((prev) => ({
            ...prev,
            itemId: String(getItemId(selected)),
            unitId: String(getItemUnitId(selected) || ""),
            machineId: matchedMachine?.id
                ? String(matchedMachine.id)
                : "",
            departmentIds: getMachineDepartmentIds(matchedMachine),
            staffIds: getMachineStaffIds(matchedMachine),
        }));

        setErrors((prev) => ({
            ...prev,
            itemId: "",
            productionDate: "",
            machineId: "",
        }));
    };

    const handleMachineChange = (value) => {
        const selectedMachine = machines.find(
            (machine) => String(machine.id) === String(value)
        );

        if (!selectedMachine) {
            setForm((prev) => ({
                ...prev,
                machineId: "",
                departmentIds: [],
                staffIds: [],
            }));

            setErrors((prev) => ({
                ...prev,
                machineId: "",
            }));

            return;
        }

        setForm((prev) => ({
            ...prev,
            machineId: String(selectedMachine.id),
            departmentIds: getMachineDepartmentIds(selectedMachine),
            staffIds: getMachineStaffIds(selectedMachine),
        }));

        setErrors((prev) => ({
            ...prev,
            machineId: "",
        }));
    };

    // ======================================================
    // VALIDATION
    // ======================================================

    const validate = () => {
        const newErrors = {};

        if (!form.productionDate) {
            newErrors.productionDate = "Production date is required.";
        }

        if (!form.shiftId) {
            newErrors.shiftId = "Please select a shift.";
        } else if (!selectedShift) {
            newErrors.shiftId = "Please select a valid shift.";
        } else if (form.productionDate) {
            const duplicateProduction = productions.find(
                (record) =>
                    getDateOnly(record.productionDate) ===
                    getDateOnly(form.productionDate) &&
                    String(record.shiftId || record.shift?.id) ===
                    String(form.shiftId)
            );

            if (duplicateProduction) {
                newErrors.shiftId =
                    "The data for the date-shift combination given below is incorrect. Kindly correct it.";
            }
        }

        // if (!form.departmentIds.length) {
        //     newErrors.departmentIds = "Please select at least one department.";
        // }

        // if (!form.staffIds.length) {
        //     newErrors.staffIds = "Please select at least one staff member.";
        // }

        if (!form.machineId) {
            newErrors.machineId = "Please select a machine.";
        } else if (!selectedMachine) {
            newErrors.machineId = "Please select a valid machine.";
        }

        if (!form.itemId) {
            newErrors.itemId = "Please select an item.";
        } else if (!selectedItem) {
            newErrors.itemId = "Please select a valid item.";
        }

        if (form.productionQuantity === "") {
            newErrors.productionQuantity = "Production quantity is required.";
        } else if (
            !Number.isFinite(Number(form.productionQuantity)) ||
            Number(form.productionQuantity) <= 0
        ) {
            newErrors.productionQuantity = "Production quantity must be greater than 0.";
        }

        setErrors(newErrors);

        if (Object.keys(newErrors).length > 0) {
            showErrorToast("Please complete all required production fields.");
            return false;
        }

        return true;
    };

    // ======================================================
    // RESET AND CLOSE
    // ======================================================

    const resetForm = () => {
        setErrors({});
        setForm(getDefaultForm());
    };

    const handleClose = () => {
        if (saving) return;

        resetForm();
        closeDialog?.();
    };

    // ======================================================
    // SAVE PRODUCTION
    // ======================================================

    const handleSave = async () => {
        if (saving || !validate()) return;

        const missingCustomFields = validateRequiredCustomFields(
            customFieldDefinitions,
            customFields,
        );

        if (missingCustomFields.length > 0) {
            showErrorToast(
                `Please fill in required custom fields: ${missingCustomFields.join(", ")}`,
            );
            return;
        }

        const productionData = {
            productionDate: form.productionDate.slice(0, 10),
            shiftId: form.shiftId,
            machineId: form.machineId,
            itemId: String(getItemId(selectedItem)),
            productionQuantity:
                form.productionQuantity === ""
                    ? 0
                    : Number(form.productionQuantity),
            remarks: form.remarks.trim(),
            departmentIds: form.departmentIds,
            staffIds: form.staffIds,
            customFields: customFields ?? {},
        };

        try {
            setSaving(true);
            const duplicateParams = new URLSearchParams({
                type: "check-duplicate",
                productionDate: form.productionDate.slice(0, 10),
                itemId: String(getItemId(selectedItem)),
            });

            const duplicateResponse = await fetch(
                `${API.production}?${duplicateParams.toString()}`,
                {
                    method: "GET",
                    cache: "no-store",
                },
            );

            const duplicateResult = await duplicateResponse.json();

            if (!duplicateResponse.ok || duplicateResult.isDuplicate) {
                const message =
                    duplicateResult.message || DUPLICATE_PRODUCTION_MESSAGE;

                setErrors((prev) => ({
                    ...prev,
                    productionDate: message,
                    itemId: message,
                }));

                showErrorToast(message);
                return;
            }
            const response = await fetch(API.production, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(productionData),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to add production.");
            }

            showSuccessToast("Production added successfully.");

            onSuccess?.(result.data);

            resetForm();
            closeDialog?.();
        } catch (error) {
            console.error("PRODUCTION ADD ERROR:", error);

            showErrorToast(error.message || "Something went wrong.");
        } finally {
            setSaving(false);
        }
    };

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
                className="mx-auto flex w-[calc(100%-2rem)] max-w-[700px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
                variant="fullscreen"
            >
                <DialogHeader>
                    <DialogTitle>Add Production</DialogTitle>
                    <DialogDescription>Create a new production record.</DialogDescription>
                </DialogHeader>

                {/* <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7"> */}
                <DialogBody className="space-y-6">
                    <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
                        {/* PRODUCTION DATE */}
                        <div>
                            <label className="mb-2 block text-sm font-medium">
                                Select Date <span className="text-destructive">*</span>
                            </label>

                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className={`w-full justify-between font-normal ${errors.productionDate
                                            ? "!border-destructive"
                                            : ""
                                            }`}
                                    >
                                        {form.productionDate
                                            ? format(
                                                new Date(`${form.productionDate.slice(0, 10)}T00:00:00`),
                                                "dd MMM yyyy",
                                            )
                                            : "Pick a Date"}

                                        <CalendarIcon className="size-4 text-muted-foreground" />
                                    </Button>
                                </PopoverTrigger>

                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar
                                        mode="single"
                                        selected={
                                            form.productionDate
                                                ? new Date(`${form.productionDate.slice(0, 10)}T00:00:00`)
                                                : undefined
                                        }
                                        onSelect={(date) =>
                                            updateField(
                                                "productionDate",
                                                date
                                                    ? `${format(date, "yyyy-MM-dd")}T${form.productionDate?.slice(11, 16) ||
                                                    format(new Date(), "HH:mm")
                                                    }`
                                                    : "",
                                            )
                                        }
                                        initialFocus
                                    />
                                </PopoverContent>
                            </Popover>

                            {errors.productionDate && (
                                <p className="mt-1 text-xs text-destructive">
                                    {errors.productionDate}
                                </p>
                            )}
                        </div>

                        {/* SHIFT */}
                        <SearchableDropdown
                            label="Select Shift"
                            placeholder="Select shift"
                            searchPlaceholder="Search shift..."
                            value={form.shiftId}
                            options={shifts}
                            getOptionId={(option) => option.id}
                            getOptionLabel={getShiftLabel}
                            onChange={(value) => updateField("shiftId", value)}
                            loading={loadingDropdowns}
                            error={errors.shiftId}
                            invalid={!!errors.shiftId}
                        />
                        {/* ITEM */}
                        <SearchableDropdown
                            label="Item"
                            placeholder="Select item"
                            searchPlaceholder="Search item..."
                            value={form.itemId}
                            options={items}
                            getOptionId={getItemId}
                            getOptionLabel={getItemName}
                            onChange={handleItemChange}
                            loading={loadingDropdowns}
                            disabled={items.length === 0}
                            error={errors.itemId}
                            invalid={!!errors.itemId}
                        />

                        {/* MACHINE */}
                        <SearchableDropdown
                            label="Select Machine"
                            placeholder="Select machine"
                            searchPlaceholder="Search machine..."
                            value={form.machineId}
                            options={machines}
                            getOptionId={(option) => option.id}
                            getOptionLabel={(option) =>
                                `${option.machineName || ""} (${option.machineCode || ""})`
                            }
                            onChange={handleMachineChange}
                            loading={loadingDropdowns}
                            error={errors.machineId}
                            invalid={!!errors.machineId}
                        />

                        {/* DEPARTMENTS */}
                        <div className="space-y-2">
                            <label className="mb-2 block text-sm font-medium">
                                Select Department{" "}
                                {/* <span className="text-destructive">*</span> */}
                            </label>

                            <MultiSelect
                                options={departmentOptions}
                                value={form.departmentIds}
                                onValueChange={handleDepartmentsChange}
                                placeholder="Select departments"
                                searchPlaceholder="Search departments..."
                                className="w-full"
                                disabled={loadingDropdowns}
                            />

                            {errors.departmentIds && (
                                <p className="text-xs text-destructive">
                                    {errors.departmentIds}
                                </p>
                            )}
                        </div>

                        {/* STAFF (BASED ON SELECTED DEPARTMENTS) */}
                        <div className="space-y-2">
                            <label className="mb-2 block text-sm font-medium">
                                Select Staff{" "}
                                {/* <span className="text-destructive">*</span> */}
                            </label>

                            <MultiSelect
                                options={staffOptions}
                                value={form.staffIds}
                                onValueChange={handleStaffChange}
                                placeholder={
                                    form.departmentIds.length
                                        ? "Select staff"
                                        : "Select department first"
                                }
                                searchPlaceholder="Search staff..."
                                emptyMessage="No staff found in selected departments."
                                className="w-full"
                                disabled={
                                    loadingDropdowns ||
                                    loadingStaff ||
                                    !form.departmentIds.length
                                }
                            />

                            {errors.staffIds && (
                                <p className="text-xs text-destructive">
                                    {errors.staffIds}
                                </p>
                            )}
                        </div>


                        {/* PRODUCTION QUANTITY WITH UNIT LABEL INSIDE INPUT */}
                        <div>
                            <label className="mb-2 block text-sm font-medium">
                                Production Quantity{" "}
                                <span className="text-destructive">*</span>
                            </label>

                            <div className="relative">
                                <Input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={form.productionQuantity}
                                    placeholder="Enter production quantity"
                                    onChange={(event) =>
                                        updateField("productionQuantity", event.target.value)
                                    }
                                    className={`${unitLabel ? "pr-36" : ""
                                        } ${errors.productionQuantity
                                            ? "!border-destructive"
                                            : ""
                                        }`}
                                />

                                {unitLabel && (
                                    <span className="pointer-events-none absolute right-3 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-sm text-muted-foreground">
                                        {unitLabel}
                                    </span>
                                )}
                            </div>

                            {errors.productionQuantity && (
                                <p className="text-xs text-destructive">
                                    {errors.productionQuantity}
                                </p>
                            )}
                        </div>

                        {/* REMARKS */}
                        <div className="col-span-1 sm:col-span-2">
                            <label className="mb-2 block text-sm font-medium">
                                Remarks
                            </label>

                            <Textarea
                                value={form.remarks}
                                placeholder="Enter remarks"
                                rows={3}
                                onChange={(event) =>
                                    updateField("remarks", event.target.value)
                                }
                            />
                        </div>

                        {/* CUSTOM FIELDS - FULL WIDTH */}
                        <div className="col-span-1 space-y-4 border-t pt-5 sm:col-span-2">
                            <div>
                                <h3 className="text-base font-semibold">Custom Fields</h3>
                                <p className="text-sm text-muted-foreground">
                                    Additional production information.
                                </p>
                            </div>

                            <ProductionCustomFields
                                moduleKey="production"
                                moduleField="production"
                                layout="default"
                                values={customFields}
                                onChange={setCustomFields}
                                onFieldsLoaded={setCustomFieldDefinitions}
                            />
                        </div>

                    </div>
                </DialogBody>
                {/* </ScrollArea> */}

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleClose}
                        disabled={saving}
                    >
                        Close
                    </Button>

                    <Button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || loadingDropdowns}
                    >
                        {saving ? "Saving..." : loadingDropdowns ? "Loading..." : "Save"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}