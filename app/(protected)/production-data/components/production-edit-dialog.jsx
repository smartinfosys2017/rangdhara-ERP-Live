"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiRefreshLine,
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";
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
import { Badge } from "@/components/ui/badge";
import { MultiSelect } from "@/components/ui/multi-select";
import { SelectSearch } from "@/components/ui/select-search";
import { Label } from "@/components/ui/label";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import ProductionCustomFields, {
  validateRequiredCustomFields,
} from "./production-custom-fields";

// ======================================================
// API
// Shifts, machines, items and units all come from the
// production dropdowns endpoint (same as the add dialog).
// ======================================================

const API = {
  dropdowns: "/api/production?type=dropdowns",
  production: "/api/production",
  departments: "/api/hr/departments",
  staff: "/api/production?type=staff",
  positions: "/api/hr/Position?page=1&limit=10000&sort=createdAt&dir=desc",
};

// Same date + shift + item + machine is a duplicate.
// The server performs the check against saved records.
const DUPLICATE_PRODUCTION_MESSAGE =
  "Production already exists for the same date, shift, item and machine.";

// ======================================================
// HELPERS
// ======================================================

const getDefaultForm = () => ({
  productionDate: "",
  shiftId: "",
  departmentIds: [],
  staffIds: [],
  machineId: "",
  itemId: "",
  productionQuantity: "",
  displayQuantities: {},
  remarks: "",
});

const toArray = (value) => (Array.isArray(value) ? value : []);

const getResponseList = (result) => {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.data)) return result.data.data;
  if (Array.isArray(result?.items)) return result.items;
  if (Array.isArray(result?.results)) return result.results;
  return [];
};

// customFields can arrive as an object or as a JSON string.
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

const getItemId = (item) =>
  item?.id || item?.ItemMasterid || item?.itemId || "";

const getItemName = (item) =>
  item?.ItemName || item?.itemName || item?.name || "";

const getItemUnitId = (item) =>
  item?.Unitid || item?.unitId || item?.unit?.id || item?.Unit?.id || "";

const normalizeText = (value = "") => String(value).trim().toLowerCase();

const getMachineDepartmentIds = (machine) =>
  Array.isArray(machine?.departmentIds)
    ? machine.departmentIds.map(String)
    : [];

const getMachineStaffIds = (machine) =>
  Array.isArray(machine?.staffIds) ? machine.staffIds.map(String) : [];

const machineHasItem = (machine, selectedItem) => {
  if (!machine || !selectedItem) return false;

  // Direct ItemMaster machine assignment.
  if (
    selectedItem.Machineid &&
    String(selectedItem.Machineid) === String(machine.id)
  ) {
    return true;
  }

  // Fallback: match the machine's assigned item details.
  const itemName = normalizeText(getItemName(selectedItem));
  const itemId = String(getItemId(selectedItem));

  return (
    Array.isArray(machine.itemDetails) &&
    machine.itemDetails.some((detail) => {
      const assignedItem = String(detail?.Selecteditem ?? "");

      return normalizeText(assignedItem) === itemName || assignedItem === itemId;
    })
  );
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

const getDisplayUnitLabel = (unit) => ({
  unitName: unit?.unitName || "",
  abbreviation: unit?.abbreviation || "",
});

const toDateTimeInput = (value) => {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "" : format(date, "yyyy-MM-dd'T'HH:mm");
};

const toLocalDate = (value) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00`) : undefined;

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

// Capitalizes the first letter of every word in data values
// (shift, machine, item). Keeps codes, hyphens and the rest
// of each word exactly as stored, so "MC-01" stays "MC-01".
const capitalizeWords = (value = "") =>
  String(value).replace(
    /(^|\s)([a-z])/g,
    (_, space, char) => `${space}${char.toUpperCase()}`,
  );

// "23:00" -> "11:00 PM"
const formatShiftTime = (value) => {
  if (!value) return "--";

  const match = String(value).match(/(\d{1,2}):(\d{2})/);

  if (!match) return String(value);

  const hours = Number(match[1]);
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12;

  return `${String(hour12).padStart(2, "0")}:${match[2]} ${period}`;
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
    (item) => String(item.id) === String(staff?.positionId),
  );

  const designation = position?.positionName || position?.name || "";

  return designation ? `${name} (${designation})` : name;
};

const errorBorder = (invalid) => (invalid ? "!border-destructive" : "");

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

// Defined once, outside the component, so it is not re-created every render.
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
      <RiRefreshLine className={`size-4 ${spinning ? "animate-spin" : ""}`} />
    </Button>
  );
}

// ======================================================
// COMPONENT
// ======================================================

export default function ProductionEditDialog({
  open,
  closeDialog,
  onSuccess,
  item,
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

  // ======================================================
  // DROPDOWN LOADING
  // ======================================================

  const applyDropdownData = useCallback((data = {}) => {
    setShifts(toArray(data.shifts));
    setMachines(toArray(data.machines));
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

  // Saved ids of the record being edited. A saved shift, machine or item
  // that is now inactive is not in the dropdown, so it is only validated
  // when the user changes it.
  const originalShiftId = String(item?.shiftId || item?.shift?.id || "");
  const originalMachineId = String(item?.machineId || item?.machine?.id || "");
  const originalItemId = String(
    item?.itemId || item?.item?.id || item?.ItemMasterid || "",
  );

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
          console.error("PRODUCTION POSITIONS ERROR:", positionResult.reason);
          setPositions([]);
        }

        if (dropdownResult.status === "fulfilled") {
          applyDropdownData(dropdownResult.value?.data);
        } else {
          console.error("PRODUCTION DROPDOWNS ERROR:", dropdownResult.reason);
          showErrorToast(
            dropdownResult.reason?.message || "Failed to load dropdowns.",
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
  // LOAD PRODUCTION DATA
  // ======================================================

  useEffect(() => {
    if (!open) return;

    if (item) {
      setForm({
        productionDate: toDateTimeInput(item?.productionDate),
        shiftId: originalShiftId,
        machineId: originalMachineId,
        itemId: originalItemId,
        productionQuantity: item?.productionQuantity ?? "",
        displayQuantities: item?.displayQuantities ?? {},
        remarks: item?.remarks || "",
        departmentIds: (
          item?.departmentIds ||
          item?.departments?.map((department) => department?.id) ||
          []
        ).map(String),
        staffIds: (
          item?.staffIds ||
          item?.staff?.map((member) => member?.id) ||
          []
        ).map(String),
      });

      // Only the values are reset here. The definitions belong to the
      // child component and are reported through onFieldsLoaded.
      setCustomFields(parseCustomFields(item?.customFields));
    } else {
      setForm(getDefaultForm());
      setCustomFields({});
    }

    setErrors({});
    // Keyed on the id so a list refresh doesn't wipe the user's edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);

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

        setForm((prev) => ({
          ...prev,
          staffIds: prev.staffIds.filter((id) => validIds.has(String(id))),
        }));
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

  // ======================================================
  // OPTIONS
  // ======================================================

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
    () =>
      shifts.map((shift) => {
        const label = getShiftLabel(shift);
        return { value: String(shift.id), label, title: label };
      }),
    [shifts],
  );

  const itemOptions = useMemo(
    () =>
      items.map((record) => {
        const label = getItemName(record);
        return { value: String(getItemId(record)), label, title: label };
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

  // Unit label is shown only when an item is selected.
  const unitLabel = useMemo(
    () =>
      selectedItem
        ? getItemUnitLabel(selectedItem, units)
        : { unitName: "", abbreviation: "" },
    [selectedItem, units],
  );

  const displayUnits = useMemo(
    () =>
      toArray(selectedItem?.DisplayUnitids)
        .map((id) => units.find((unit) => String(unit.id) === String(id)))
        .filter(Boolean),
    [selectedItem, units],
  );

  // ======================================================
  // CHANGE HANDLERS
  // ======================================================

  const patchForm = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const clearErrors = (fields) =>
    setErrors((prev) => ({
      ...prev,
      ...Object.fromEntries(fields.map((field) => [field, ""])),
    }));

  const handleChange = (field, value) => {
    patchForm({ [field]: value });
    clearErrors([field]);
  };

  const updateDisplayQuantity = (unitId, value) => {
    setForm((prev) => ({
      ...prev,
      displayQuantities: {
        ...(prev.displayQuantities || {}),
        [String(unitId)]: value,
      },
    }));
  };

  const handleItemChange = (value) => {
    const selected = items.find(
      (record) => String(getItemId(record)) === String(value),
    );

    if (!selected) {
      patchForm({
        itemId: "",
        machineId: "",
        departmentIds: [],
        displayQuantities: {},
        staffIds: [],
      });

      clearErrors(["itemId", "productionDate", "machineId"]);

      return;
    }

    // Find machines assigned to the selected item.
    const matchingMachines = machines.filter((machine) =>
      machineHasItem(machine, selected),
    );

    // Keep the current machine if it supports this item.
    // Otherwise select the first matching machine.
    const matchedMachine =
      matchingMachines.find(
        (machine) => String(machine.id) === String(form.machineId),
      ) ||
      matchingMachines[0] ||
      null;

    patchForm({
      itemId: String(getItemId(selected)),
      machineId: matchedMachine ? String(matchedMachine.id) : "",
      departmentIds: getMachineDepartmentIds(matchedMachine),
      staffIds: getMachineStaffIds(matchedMachine),
      displayQuantities: {},
    });

    clearErrors(["itemId", "productionDate", "machineId"]);
  };

  const handleMachineChange = (value) => {
    const machine = machines.find((record) => String(record.id) === String(value));

    patchForm(
      machine
        ? {
          machineId: String(machine.id),
          departmentIds: getMachineDepartmentIds(machine),
          staffIds: getMachineStaffIds(machine),
        }
        : { machineId: "", departmentIds: [], staffIds: [] },
    );

    clearErrors(["machineId"]);
  };

  const handleDepartmentsChange = (values) => {
    const selected = Array.isArray(values) ? values.map(String) : [];

    setForm((prev) => ({
      ...prev,
      departmentIds: selected,
      // Clear staff right away when every department is removed.
      staffIds: selected.length ? prev.staffIds : [],
    }));

    clearErrors(["departmentIds"]);
  };

  const handleStaffChange = (values) => {
    patchForm({ staffIds: Array.isArray(values) ? values.map(String) : [] });
    clearErrors(["staffIds"]);
  };

  // ======================================================
  // VALIDATION (required fields only)
  // Duplicate check (date + shift + item + machine) is done
  // by the server when updating.
  // ======================================================

  const validate = () => {
    const newErrors = {};

    if (!form.productionDate) {
      newErrors.productionDate = "Production date is required.";
    }

    if (!form.shiftId) {
      newErrors.shiftId = "Please select a shift.";
    } else if (!selectedShift && form.shiftId !== originalShiftId) {
      newErrors.shiftId = "Please select a valid shift.";
    }

    if (!form.machineId) {
      newErrors.machineId = "Please select a machine.";
    } else if (!selectedMachine && form.machineId !== originalMachineId) {
      newErrors.machineId = "Please select a valid machine.";
    }

    if (!form.itemId) {
      newErrors.itemId = "Please select an item.";
    } else if (!selectedItem && form.itemId !== originalItemId) {
      newErrors.itemId = "Please select a valid item.";
    }

    if (form.productionQuantity === "") {
      newErrors.productionQuantity = "Production quantity is required.";
    } else if (
      !Number.isFinite(Number(form.productionQuantity)) ||
      Number(form.productionQuantity) <= 0
    ) {
      newErrors.productionQuantity =
        "Production quantity must be greater than 0.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast("Please complete all required production fields.");
      return false;
    }

    return true;
  };

  // ======================================================
  // CLOSE
  // ======================================================

  const handleClose = () => {
    if (saving) return;

    setErrors({});
    closeDialog?.();
  };

  // ======================================================
  // UPDATE PRODUCTION
  // ======================================================

  const handleUpdate = async () => {
    if (saving || loadingDropdowns) return;

    if (!item?.id) {
      showErrorToast("Production ID is missing.");
      return;
    }

    if (!validate()) return;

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
      id: item.id,
      productionDate: form.productionDate.slice(0, 10),
      shiftId: form.shiftId,
      machineId: form.machineId,
      itemId: String(form.itemId),
      productionQuantity:
        form.productionQuantity === "" ? 0 : Number(form.productionQuantity),
      displayQuantities: Object.fromEntries(
        Object.entries(form.displayQuantities || {})
          .filter(
            ([, value]) => value !== "" && value !== null && value !== undefined,
          )
          .map(([unitId, value]) => [unitId, Number(value)]),
      ),
      remarks: form.remarks.trim(),
      departmentIds: form.departmentIds,
      staffIds: form.staffIds,
      customFields: customFields ?? {},
    };

    try {
      setSaving(true);

      const response = await fetch(API.production, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productionData),
      });

      const result = await response.json();

      // Same date + shift + item + machine already saved.
      if (response.status === 409 || result.duplicate) {
        const message = result.message || DUPLICATE_PRODUCTION_MESSAGE;

        setErrors((prev) => ({
          ...prev,
          shiftId: message,
          itemId: message,
          machineId: message,
        }));

        showErrorToast(message);
        return;
      }

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to update production.");
      }

      showSuccessToast("Production updated successfully.");

      onSuccess?.(result.data);

      setErrors({});
      closeDialog?.();
    } catch (error) {
      console.error("PRODUCTION UPDATE ERROR:", error);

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
          <DialogTitle>
            Edit Production
            <RefreshButton
              disabled={refreshDisabled}
              spinning={Boolean(refreshing.all)}
              onClick={() => refreshDropdown("all", loadAllDropdowns)}
            />
          </DialogTitle>
          <DialogDescription>Update production information.</DialogDescription>
        </DialogHeader>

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
                    className={`w-full justify-start text-left font-normal ${errorBorder(errors.productionDate)}`}
                  >
                    <CalendarDays className="mr-2 size-4" />
                    {form.productionDate
                      ? format(toLocalDate(form.productionDate), "dd MMM yyyy")
                      : "Select date"}
                  </Button>
                </PopoverTrigger>

                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={toLocalDate(form.productionDate)}
                    onSelect={(date) =>
                      handleChange(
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
                onValueChange={(value) => handleChange("shiftId", value)}
                placeholder="Select shift"
                searchPlaceholder="Search shift..."
                emptyMessage="No shifts found."
                disabled={loadingDropdowns}
                triggerClassName={errorBorder(errors.shiftId)}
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
                emptyMessage="No items found."
                disabled={loadingDropdowns || items.length === 0}
                triggerClassName={errorBorder(errors.itemId)}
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
                emptyMessage="No machines found."
                disabled={loadingDropdowns}
                triggerClassName={errorBorder(errors.machineId)}
              />

              {errors.machineId && (
                <p className="text-xs text-destructive">{errors.machineId}</p>
              )}
            </div>

            {/* DEPARTMENTS */}
            <div className="space-y-2">
              <label className="mb-2 block text-sm font-medium">
                Select Department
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

              {form.departmentIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {departmentOptions
                    .filter((option) =>
                      form.departmentIds.includes(String(option.value))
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
                Select Staff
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
                  loadingDropdowns || loadingStaff || !form.departmentIds.length
                }
              />

              {form.staffIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {staffOptions
                    .filter((option) =>
                      form.staffIds.includes(String(option.value))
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
                <p className="text-xs text-destructive">{errors.staffIds}</p>
              )}
            </div>

            {/* PRIMARY AND DISPLAY QUANTITIES */}
            <div className="col-span-1 space-y-3 sm:col-span-2">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-2">
                {/* PRIMARY QUANTITY */}
                <div>
                  <label className="mb-2 block text-sm font-medium">
                    {capitalizeWords(unitLabel.unitName) || "Quantity"}{" "}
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
                        handleChange("productionQuantity", event.target.value)
                      }
                      className={`${unitLabel.abbreviation ? "pr-18" : ""} ${errorBorder(errors.productionQuantity)}`}
                    />

                    {unitLabel.abbreviation && (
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
                  const label = getDisplayUnitLabel(unit);

                  return (
                    <div key={unit.id}>
                      <label className="mb-2 block text-sm font-medium">
                        {capitalizeWords(label.unitName) || "Display Quantity"}{" "}
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          Display Unit
                        </span>
                      </label>

                      <div className="relative">
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          value={form.displayQuantities?.[String(unit.id)] ?? ""}
                          placeholder="Enter display quantity"
                          onChange={(event) =>
                            updateDisplayQuantity(unit.id, event.target.value)
                          }
                          className={label.abbreviation ? "pr-18" : ""}
                        />

                        {label.abbreviation && (
                          <span className="pointer-events-none absolute right-3 top-1/2 max-w-[45%] -translate-y-1/2 truncate text-sm text-muted-foreground">
                            {label.abbreviation}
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
              <label className="mb-2 block text-sm font-medium">Remarks</label>

              <Textarea
                value={form.remarks}
                placeholder="Enter remarks"
                rows={3}
                onChange={(event) => handleChange("remarks", event.target.value)}
              />
            </div>

            {/* CUSTOM FIELDS */}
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
            onClick={handleUpdate}
            disabled={saving || loadingDropdowns}
          >
            {saving ? "Updating..." : loadingDropdowns ? "Loading..." : "Update"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}