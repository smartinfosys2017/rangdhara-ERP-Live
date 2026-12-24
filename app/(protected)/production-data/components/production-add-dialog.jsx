"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RiRefreshLine } from "@remixicon/react";
import { toast } from "sonner";
import { format } from "date-fns";
import { CalendarDays } from "lucide-react";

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
import { SelectSearch } from "@/components/ui/select-search";
import { MultiSelect } from "@/components/ui/multi-select";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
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
    displayQuantities: {},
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

const fetchJson = async (url, key, signal) => {
    const response = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal,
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

// Same date + shift + item + machine is a duplicate.
// The server performs the check against saved records.
const DUPLICATE_PRODUCTION_MESSAGE =
    "Production already exists for the same date, shift, item and machine.";

// Keep this small control outside the dialog to avoid recreating its
// component type on every parent render.
function RefreshButton({ disabled, refreshing, onClick }) {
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
            <RiRefreshLine className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
        </Button>
    );
}

// ======================================================
// COMPONENT
// ======================================================

export default function ProductionAddDialog({
    open,
    closeDialog,
    onSuccess,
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
    const [refreshing, setRefreshing] = useState({});
    const isRefreshing = Object.values(refreshing).some(Boolean);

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

    const loadAllDropdowns = useCallback(async (signal) => {
        const [dropdownResult, departmentResult, positionResult] =
            await Promise.allSettled([
                fetchJson(API.dropdowns, "production dropdowns", signal),
                fetchJson(API.departments, "departments", signal),
                fetchJson(API.positions, "positions", signal),
            ]);

        if (signal?.aborted) return;

        if (dropdownResult.status === "fulfilled") {
            const data = dropdownResult.value?.data || {};
            setShifts(Array.isArray(data.shifts) ? data.shifts : []);
            setMachines(Array.isArray(data.machines) ? data.machines : []);
            setItems(Array.isArray(data.items) ? data.items : []);
            setUnits(Array.isArray(data.units) ? data.units : []);
        } else {
            setShifts([]);
            setMachines([]);
            setItems([]);
            setUnits([]);
        }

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

        if (dropdownResult.status === "rejected") {
            throw dropdownResult.reason;
        }
    }, []);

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

        const controller = new AbortController();

        const load = async () => {
            setLoadingDropdowns(true);
            try {
                await loadAllDropdowns(controller.signal);
            } catch (error) {
                if (!controller.signal.aborted) {
                    console.error("PRODUCTION DROPDOWNS ERROR:", error);
                    showErrorToast(error?.message || "Failed to load dropdowns.");
                }
            } finally {
                if (!controller.signal.aborted) setLoadingDropdowns(false);
            }
        };

        void load();

        return () => controller.abort();
    }, [open, loadAllDropdowns]);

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

    const shiftOptions = useMemo(
        () => shifts.map((shift) => {
            const label = getShiftLabel(shift);
            return { value: String(shift.id), label, title: label };
        }),
        [shifts],
    );

    const itemOptions = useMemo(
        () => items.map((item) => {
            const label = getItemName(item);
            return { value: String(getItemId(item)), label, title: label };
        }),
        [items],
    );

    const machineOptions = useMemo(
        () => machines.map((machine) => {
            const label = `${machine.machineName || ""} - ${machine.machineNumber || ""}`;
            return { value: String(machine.id), label, title: label };
        }),
        [machines],
    );

    const departmentTitle = useMemo(
        () => departmentOptions
            .filter(({ value }) => form.departmentIds.includes(value))
            .map(({ label }) => label)
            .join(", ") || "No departments",
        [departmentOptions, form.departmentIds],
    );

    const staffTitle = useMemo(
        () => staffOptions
            .filter(({ value }) => form.staffIds.includes(value))
            .map(({ label }) => label)
            .join(", ") || "No staff",
        [staffOptions, form.staffIds],
    );

    // ======================================================
    // SELECTED OPTIONS
    // ======================================================

    const shiftById = useMemo(
        () => new Map(shifts.map((shift) => [String(shift.id), shift])),
        [shifts],
    );

    const machineById = useMemo(
        () => new Map(machines.map((machine) => [String(machine.id), machine])),
        [machines],
    );

    const itemById = useMemo(
        () => new Map(items.map((item) => [String(getItemId(item)), item])),
        [items],
    );

    const unitById = useMemo(
        () => new Map(units.map((unit) => [String(unit.id), unit])),
        [units],
    );

    const selectedShift = shiftById.get(String(form.shiftId)) || null;
    const selectedMachine = machineById.get(String(form.machineId)) || null;
    const selectedItem = itemById.get(String(form.itemId)) || null;

    // Unit label is shown only after an item is selected.
    const unitLabel = selectedItem
        ? getItemUnitLabel(selectedItem, units)
        : { unitName: "", abbreviation: "" };

    const displayUnits = useMemo(() => {
        const displayUnitIds = Array.isArray(selectedItem?.DisplayUnitids)
            ? selectedItem.DisplayUnitids
            : [];

        return displayUnitIds
            .map((id) => unitById.get(String(id)))
            .filter(Boolean);
    }, [selectedItem, unitById]);

    const updateDisplayQuantity = (unitId, value) => {
        setForm((prev) => ({
            ...prev,
            displayQuantities: {
                ...(prev.displayQuantities || {}),
                [String(unitId)]: value,
            },
        }));
    };

    const getDisplayUnitLabel = (unit) => {
        const name = unit?.unitName || "";
        const abbreviation = unit?.abbreviation || "";

        if (name && abbreviation) return `(${abbreviation})`;

        return name || abbreviation;
    };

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
        const selected = itemById.get(String(value));

        if (!selected) {
            setForm((prev) => ({
                ...prev,
                itemId: "",
                unitId: "",
                machineId: "",
                departmentIds: [],
                displayQuantities: {},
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
            displayQuantities: {},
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
        const selectedMachine = machineById.get(String(value));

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
    // VALIDATION (required fields only)
    // Duplicate check (date + shift + item + machine) is done
    // by the server when saving.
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
        }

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
            displayQuantities: Object.fromEntries(
                Object.entries(form.displayQuantities || {})
                    .filter(([, value]) => value !== "" && value !== null && value !== undefined)
                    .map(([unitId, value]) => [unitId, Number(value)])
            ),
            remarks: form.remarks.trim(),
            departmentIds: form.departmentIds,
            staffIds: form.staffIds,
            customFields: customFields ?? {},
        };

        try {
            setSaving(true);

            const response = await fetch(API.production, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(productionData),
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                // Same date + shift + item + machine already saved.
                if (result.duplicate || response.status === 409) {
                    const message =
                        result.message || DUPLICATE_PRODUCTION_MESSAGE;

                    setErrors((prev) => ({
                        ...prev,
                        shiftId: message,
                        itemId: message,
                        machineId: message,
                    }));

                    showErrorToast(message);
                    return;
                }

                throw new Error(result.message || "Failed to add production.");
            }

            showSuccessToast("Production added successfully.");

            onSuccess?.(result.data);

            resetForm();
            // closeDialog?.();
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
                    <DialogTitle>Add Production
                        <RefreshButton
                            disabled={loadingDropdowns || isRefreshing}
                            refreshing={Boolean(refreshing.all)}
                            onClick={() => refreshDropdown("all", loadAllDropdowns)}
                        />
                    </DialogTitle>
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
                                        className={`w-full justify-start text-left font-normal ${errors.productionDate
                                            ? "!border-destructive"
                                            : ""
                                            }`}
                                    >
                                        <CalendarDays className="mr-2 size-4" />
                                        {form.productionDate
                                            ? format(
                                                new Date(`${form.productionDate.slice(0, 10)}T00:00:00`),
                                                "dd MMM yyyy",
                                            )
                                            : "Select date"}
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
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <Label>
                                    Select Shift <span className="text-destructive">*</span>
                                </Label>
                            </div>

                            <SelectSearch
                                options={shiftOptions}
                                value={form.shiftId}
                                onValueChange={(value) => updateField("shiftId", value)}
                                placeholder="Select shift"
                                searchPlaceholder="Search shift..."
                                emptyMessage="No shift found."
                                disabled={loadingDropdowns}
                                triggerClassName={errors.shiftId ? "border-destructive" : ""}
                            />

                            {errors.shiftId && (
                                <p className="text-xs text-destructive">{errors.shiftId}</p>
                            )}
                        </div>

                        {/* ITEM */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <Label>
                                    Item <span className="text-destructive">*</span>
                                </Label>
                            </div>

                            <SelectSearch
                                options={itemOptions}
                                value={form.itemId}
                                onValueChange={handleItemChange}
                                placeholder="Select item"
                                searchPlaceholder="Search item..."
                                emptyMessage="No item found."
                                disabled={loadingDropdowns || items.length === 0}
                                triggerClassName={errors.itemId ? "border-destructive" : ""}
                            />

                            {errors.itemId && (
                                <p className="text-xs text-destructive">{errors.itemId}</p>
                            )}
                        </div>

                        {/* MACHINE */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <Label>
                                    Select Machine <span className="text-destructive">*</span>
                                </Label>
                            </div>

                            <SelectSearch
                                options={machineOptions}
                                value={form.machineId}
                                onValueChange={handleMachineChange}
                                placeholder="Select machine"
                                searchPlaceholder="Search machine..."
                                emptyMessage="No machine found."
                                disabled={loadingDropdowns}
                                triggerClassName={errors.machineId ? "border-destructive" : ""}
                            />

                            {errors.machineId && (
                                <p className="text-xs text-destructive">{errors.machineId}</p>
                            )}
                        </div>

                        {/* DEPARTMENTS */}
                        <div className="space-y-2">
                            <label className="mb-2 block text-sm font-medium">
                                Select Department{" "}
                                {/* <span className="text-destructive">*</span> */}
                            </label>

                            <MultiSelect
                                options={departmentOptions}
                                value={form.departmentIds}
                                title={departmentTitle}
                                onValueChange={handleDepartmentsChange}
                                placeholder="Select departments"
                                searchPlaceholder="Search departments..."
                                className="w-full"
                                disabled={loadingDropdowns}
                            />

                            {form.departmentIds.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {departmentOptions
                                        .filter((option) =>
                                            form.departmentIds.includes(option.value)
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
                            )}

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
                                title={staffTitle}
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

                            {form.staffIds.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {staffOptions
                                        .filter((option) =>
                                            form.staffIds.includes(option.value)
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
                            )}

                            {errors.staffIds && (
                                <p className="text-xs text-destructive">
                                    {errors.staffIds}
                                </p>
                            )}
                        </div>


                        {/* PRIMARY AND DISPLAY QUANTITIES */}
                        <div className="col-span-1 space-y-3 sm:col-span-2">
                            <div className={`grid grid-cols-1 gap-4 ${displayUnits.length > 0
                                ? "sm:grid-cols-2 lg:grid-cols-2"
                                : "sm:grid-cols-2"
                                }`}>
                                {/* PRIMARY QUANTITY */}
                                <div>
                                    <label className="mb-2 block text-sm font-medium">
                                        {selectedItem ? capitalizeWords(unitLabel.unitName) : "Quantity"}{" "}
                                        <span className="text-destructive">*</span>  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                            Primary Unit
                                        </span>
                                    </label>

                                    <div className="relative">
                                        <Input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={form.productionQuantity}
                                            placeholder="Enter quantity"
                                            onChange={(event) =>
                                                updateField("productionQuantity", event.target.value)
                                            }
                                            className={`${unitLabel ? "pr-18" : ""} ${errors.productionQuantity ? "!border-destructive" : ""
                                                }`}
                                        />

                                        {unitLabel && (
                                            <span className="pointer-events-none absolute right-3 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-sm text-muted-foreground">
                                                {unitLabel.abbreviation}
                                            </span>
                                        )}
                                    </div>

                                    {errors.productionQuantity && (
                                        <p className="mt-1 text-xs text-destructive">
                                            {errors.productionQuantity}
                                        </p>
                                    )}
                                </div>

                                {/* OPTIONAL DISPLAY QUANTITIES */}
                                {displayUnits.map((unit) => {
                                    const unitLabel = getDisplayUnitLabel(unit);
                                    return (
                                        <div key={unit.id}>
                                            <label className="mb-2 block text-sm font-medium">
                                                {capitalizeWords(unit?.unitName)}{" "}
                                                <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                                    Display Unit
                                                </span>
                                            </label>

                                            <div className="relative">
                                                <Input
                                                    type="number"
                                                    min="0"
                                                    step="any"
                                                    value={
                                                        form.displayQuantities?.[String(unit.id)] ?? ""
                                                    }
                                                    placeholder="Enter display quantity"
                                                    onChange={(event) =>
                                                        updateDisplayQuantity(
                                                            unit.id,
                                                            event.target.value
                                                        )
                                                    }
                                                    className={unitLabel ? "pr-18" : ""}
                                                />

                                                {unitLabel && (
                                                    <span className="pointer-events-none absolute right-3 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-sm text-muted-foreground">
                                                        {unit?.abbreviation}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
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