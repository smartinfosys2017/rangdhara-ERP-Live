
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";

import {
  Alert,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogBody,
  DialogTitle,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

import { MultiSelect } from "@/components/ui/multi-select";
import { SelectSearch } from "@/components/ui/select-search";

import { ScrollArea } from "@/components/ui/scroll-area";
import { apiFetch } from "@/lib/api";

import ItemRateCustomFields, {
  validateRequiredCustomFields,
} from "../../custom-fields/import-custom-fields";

import { format } from "date-fns";
import { Calendar as CalendarIcon, X } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

// ======================================================
// INITIAL FORM
// ======================================================

const initialForm = {
  id: "",
  ItemGroupids: [],
  ItemMasterid: "",
  BrandManufacturerid: "",
  ItemConditionid: "",
  ApplicableFromDate: "",
  ApplicableToDate: "",
  Rate: "",
  Unitid: "",
  Comments: "",
};

const createInitialForm = () => ({
  ...initialForm,
  ItemGroupids: [],
});

// ======================================================
// HELPERS
// ======================================================

const getRecords = (result) => {
  return Array.isArray(result?.data) ? result.data : [];
};

const getBrandLabel = (brand) => {
  const brandName =
    brand?.brandName ||
    brand?.BrandName ||
    "";

  const manufacturerName =
    brand?.manufacturerName ||
    brand?.ManufacturerName ||
    "";

  if (
    brandName &&
    manufacturerName &&
    brandName.toLowerCase() !== manufacturerName.toLowerCase()
  ) {
    return `${brandName} - ${manufacturerName}`;
  }

  return (
    brandName ||
    manufacturerName ||
    brand?.name ||
    `Brand #${brand?.id}`
  );
};

const getUnitLabel = (unit) => {
  if (!unit) return "";

  const name = unit.unitName || unit.name || "";
  const abbreviation = unit.abbreviation || "";

  return abbreviation
    ? `${name} (${abbreviation})`
    : name;
};

const getItemGroupId = (item) => {
  return String(
    item?.ItemGroupid ??
    item?.ItemGroupId ??
    item?.itemGroupId ??
    item?.itemGroup?.id ??
    item?.ItemGroup?.id ??
    "",
  );
};

const getItemConditionId = (item) => {
  return String(
    item?.ItemConditionid ??
    item?.ItemConditionId ??
    item?.itemConditionId ??
    item?.itemCondition?.id ??
    item?.ItemCondition?.id ??
    "",
  );
};

const getItemUnitId = (item) => {
  return String(
    item?.Unitid ??
    item?.UnitId ??
    item?.unitId ??
    item?.unit?.id ??
    item?.Unit?.id ??
    "",
  );
};

// Get brand relationships from the selected Item.
const getItemBrandRelations = (item) => {
  return Array.isArray(item?.brands) ? item.brands : [];
};

const getItemConditionLabel = (item, itemConditions) => {
  const conditionId = getItemConditionId(item);

  const condition = itemConditions.find(
    (condition) => String(condition.id) === conditionId,
  );

  return (
    condition?.ProductType ||
    condition?.name ||
    item?.itemCondition?.ProductType ||
    item?.ItemCondition?.ProductType ||
    ""
  );
};

// ======================================================
// DATE PICKER HELPERS
// ======================================================

const formatDateForInput = (value) => {
  if (!value) return "";

  // Preserve date-only values without timezone conversion.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const parseDateValue = (value) => {
  if (!value) return undefined;

  const [year, month, day] = value.split("-").map(Number);

  return new Date(year, month - 1, day);
};

function ItemRateDatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  minDate,
  error = false,
}) {
  const selectedDate = parseDateValue(value);
  const minimumDate = minDate
    ? parseDateValue(minDate)
    : undefined;

  return (
    <div className="relative w-full">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className={`w-full justify-start text-left font-normal ${error ? "border-destructive" : ""
              } ${value ? "pr-10" : ""}`}
          >
            <CalendarIcon className="mr-2 size-4 shrink-0" />

            {selectedDate ? (
              format(selectedDate, "PPP")
            ) : (
              <span className="text-muted-foreground">
                {placeholder}
              </span>
            )}
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={(date) =>
              onChange(date ? format(date, "yyyy-MM-dd") : "")
            }
            disabled={
              minimumDate
                ? { before: minimumDate }
                : undefined
            }
            autoFocus
          />
        </PopoverContent>
      </Popover>

      {value && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="absolute right-1 top-1/2 z-10 size-7 -translate-y-1/2 p-0"
          onClick={() => onChange("")}
        >
          <X className="size-4" />
        </Button>
      )}
    </div>
  );
}

// ======================================================
// MAIN COMPONENT
// ======================================================

export default function ItemRateEditDialog({
  open,
  closeDialog,
  ItemRate,
  onSuccess,
}) {
  const [loading, setLoading] = useState(false);
  const [dropdownLoading, setDropdownLoading] = useState(false);

  const [form, setForm] = useState(createInitialForm);
  const [errors, setErrors] = useState({});

  const [itemGroups, setItemGroups] = useState([]);
  const [itemConditions, setItemConditions] = useState([]);
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState([]);

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  // ====================================================
  // TOAST HELPERS
  // ====================================================

  const showSuccessToast = useCallback((message) => {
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
  }, []);

  const showErrorToast = useCallback((message) => {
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
  }, []);

  // ====================================================
  // RESET FORM
  // ====================================================

  const resetForm = useCallback(() => {
    setForm(createInitialForm());
    setErrors({});
    setCustomFields({});
    setCustomFieldDefinitions([]);
  }, []);

  // ====================================================
  // UPDATE FIELD
  // ====================================================

  const updateField = (key, value) => {
    setForm((prev) => ({
      ...prev,
      [key]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [key]: "",
    }));
  };

  // ====================================================
  // LOAD DROPDOWN DATA
  // ====================================================

  const loadDropdowns = useCallback(async () => {
    try {
      setDropdownLoading(true);

      const endpoints = [
        "/api/inventory/item-groups?limit=100&status=active",
        "/api/inventory/item-master?limit=100&status=active",
        "/api/inventory/unit?limit=100",
        "/api/inventory/product-type?limit=100&status=active",
      ];

      const responses = await Promise.all(
        endpoints.map((endpoint) => apiFetch(endpoint)),
      );

      const results = await Promise.all(
        responses.map(async (response) => {
          const result = await response.json();

          if (!response.ok || !result.success) {
            throw new Error(
              result.message || "Failed to load dropdown data.",
            );
          }

          return result;
        }),
      );

      setItemGroups(getRecords(results[0]));
      setItems(getRecords(results[1]));
      setUnits(getRecords(results[2]));

      setItemConditions(
        getRecords(results[3]).filter(
          (item) => !item.deletedAt && item.status === true,
        ),
      );
    } catch (error) {
      console.error("LOAD ITEM RATE DROPDOWNS ERROR:", error);

      showErrorToast(
        error.message || "Failed to load dropdown options.",
      );
    } finally {
      setDropdownLoading(false);
    }
  }, [showErrorToast]);

  // ====================================================
  // LOAD DROPDOWNS WHEN DIALOG OPENS
  // ====================================================

  useEffect(() => {
    if (open) {
      loadDropdowns();
    }
  }, [open, loadDropdowns]);

  // ====================================================
  // LOAD EXISTING ITEM RATE DATA
  // ====================================================

  useEffect(() => {
    if (!open || !ItemRate) return;

    const existingGroupId = String(
      ItemRate.ItemGroupid ??
      ItemRate.ItemGroupId ??
      ItemRate.itemGroupId ??
      "",
    );

    setForm({
      id: String(ItemRate.id || ""),
      ItemGroupids: existingGroupId ? [existingGroupId] : [],
      ItemMasterid: String(ItemRate.ItemMasterid || ""),
      BrandManufacturerid: String(
        ItemRate.BrandManufacturerid || "",
      ),
      ItemConditionid: String(
        ItemRate.ItemConditionid || "",
      ),
      ApplicableFromDate: formatDateForInput(
        ItemRate.ApplicableFromDate,
      ),
      ApplicableToDate: formatDateForInput(
        ItemRate.ApplicableToDate,
      ),
      Rate: ItemRate.Rate ?? "",
      Unitid: String(ItemRate.Unitid || ""),
      Comments: ItemRate.Comments || "",
    });

    setCustomFields(ItemRate?.customFields ?? {});
    setCustomFieldDefinitions([]);
    setErrors({});
  }, [open, ItemRate]);

  // ====================================================
  // ITEM GROUP OPTIONS
  // ====================================================

  const itemGroupOptions = useMemo(() => {
    return itemGroups.map((item) => ({
      label: item.groupName || item.name || `Group #${item.id}`,
      value: String(item.id),
    }));
  }, [itemGroups]);

  // ====================================================
  // FILTER ITEMS BY SELECTED GROUPS
  // ====================================================

  const filteredItems = useMemo(() => {
    if (!form.ItemGroupids.length) return [];

    return items.filter((item) =>
      form.ItemGroupids.includes(getItemGroupId(item)),
    );
  }, [items, form.ItemGroupids]);

  // ====================================================
  // ITEM OPTIONS
  // ====================================================

  const itemOptions = useMemo(() => {
    return filteredItems.map((item) => ({
      label: item.ItemName || `Item #${item.id}`,
      value: String(item.id),
    }));
  }, [filteredItems]);

  // ====================================================
  // SELECTED ITEM
  // ====================================================

  const selectedItem = useMemo(() => {
    return items.find(
      (item) => String(item.id) === String(form.ItemMasterid),
    ) || null;
  }, [items, form.ItemMasterid]);

  // ====================================================
  // FILTER BRANDS BY SELECTED ITEM
  // ====================================================

  const filteredBrands = useMemo(() => {
    if (!selectedItem) return [];

    const relations = getItemBrandRelations(selectedItem);

    const relatedBrands = relations
      .map((relation) => relation?.brand)
      .filter((brand) => brand?.id);

    return relatedBrands.filter(
      (brand, index, self) =>
        index === self.findIndex(
          (item) => String(item.id) === String(brand.id),
        ),
    );
  }, [selectedItem]);

  // ====================================================
  // BRAND OPTIONS
  // ====================================================

  const brandOptions = useMemo(() => {
    return filteredBrands.map((brand) => ({
      label: getBrandLabel(brand),
      value: String(brand.id),
    }));
  }, [filteredBrands]);

  // ====================================================
  // AUTOMATIC UNIT
  // ====================================================

  const automaticUnitId = useMemo(() => {
    return getItemUnitId(selectedItem);
  }, [selectedItem]);

  const selectedUnit = useMemo(() => {
    return units.find(
      (unit) => String(unit.id) === String(form.Unitid),
    ) || selectedItem?.unit || selectedItem?.Unit || null;
  }, [units, form.Unitid, selectedItem]);

  const unitLabel = useMemo(() => {
    return getUnitLabel(selectedUnit);
  }, [selectedUnit]);

  // ====================================================
  // ITEM GROUP CHANGE
  // ====================================================

  const handleItemGroupsChange = (values) => {
    const selectedGroups = Array.isArray(values)
      ? values.map(String)
      : [];

    setForm((prev) => ({
      ...prev,
      ItemGroupids: selectedGroups,
      ItemMasterid: "",
      BrandManufacturerid: "",
      ItemConditionid: "",
      Unitid: "",
    }));

    setErrors((prev) => ({
      ...prev,
      ItemGroupids: "",
      ItemMasterid: "",
      BrandManufacturerid: "",
      ItemConditionid: "",
      Unitid: "",
    }));
  };

  // ====================================================
  // ITEM CHANGE
  // ====================================================

  const handleItemChange = (itemId) => {
    const selected = items.find(
      (item) => String(item.id) === String(itemId),
    );

    if (!selected) return;

    const relatedBrands = getItemBrandRelations(selected)
      .map((relation) => relation?.brand)
      .filter((brand) => brand?.id)
      .filter(
        (brand, index, self) =>
          index ===
          self.findIndex(
            (item) => String(item.id) === String(brand.id),
          ),
      );

    const selectedUnitId = getItemUnitId(selected);
    const itemConditionId = getItemConditionId(selected);

    // Keep the existing brand if it is still assigned to this item.
    const existingBrandId = relatedBrands.some(
      (brand) =>
        String(brand.id) === String(form.BrandManufacturerid),
    )
      ? String(form.BrandManufacturerid)
      : "";

    const defaultBrandId =
      existingBrandId ||
      (relatedBrands.length === 1
        ? String(relatedBrands[0].id)
        : "");

    setForm((prev) => ({
      ...prev,
      ItemMasterid: String(itemId),
      BrandManufacturerid: defaultBrandId,
      ItemConditionid: itemConditionId,
      Unitid: selectedUnitId,
    }));

    setErrors((prev) => ({
      ...prev,
      ItemMasterid: "",
      BrandManufacturerid: "",
      ItemConditionid: "",
      Unitid: "",
    }));
  };

  // ====================================================
  // BRAND CHANGE
  // ====================================================

  const handleBrandChange = (brandId) => {
    setForm((prev) => ({
      ...prev,
      BrandManufacturerid: String(brandId),
    }));

    setErrors((prev) => ({
      ...prev,
      BrandManufacturerid: "",
    }));
  };

  // ====================================================
  // AUTOMATIC UNIT SYNC
  // ====================================================

  useEffect(() => {
    if (
      automaticUnitId &&
      form.Unitid !== automaticUnitId
    ) {
      setForm((prev) => ({
        ...prev,
        Unitid: automaticUnitId,
      }));
    }
  }, [automaticUnitId, form.Unitid]);

  // ====================================================
  // KEEP EXISTING ITEM SELECTION AFTER DROPDOWNS LOAD
  // ====================================================

  useEffect(() => {
    if (!open || dropdownLoading || !items.length || !form.ItemMasterid) {
      return;
    }

    const existingItem = items.find(
      (item) => String(item.id) === String(form.ItemMasterid),
    );

    if (!existingItem) return;

    const actualGroupId = getItemGroupId(existingItem);

    if (
      actualGroupId &&
      !form.ItemGroupids.includes(actualGroupId)
    ) {
      setForm((prev) => ({
        ...prev,
        ItemGroupids: [actualGroupId],
      }));
    }
  }, [
    open,
    dropdownLoading,
    items,
    form.ItemMasterid,
    form.ItemGroupids,
  ]);

  // ====================================================
  // VALIDATION
  // ====================================================

  const validate = () => {
    const newErrors = {};

    if (!form.ItemGroupids.length) {
      newErrors.ItemGroupids = "At least one Item Group is required.";
    }

    if (!form.ItemMasterid) {
      newErrors.ItemMasterid = "Item is required.";
    }

    if (!form.BrandManufacturerid) {
      newErrors.BrandManufacturerid =
        "Brand / Manufacturer is required.";
    }

    if (!form.ItemConditionid) {
      newErrors.ItemConditionid =
        "Item Condition could not be determined from the selected Item.";
    }

    if (!form.ApplicableFromDate) {
      newErrors.ApplicableFromDate =
        "Applicable From Date is required.";
    } else if (
      Number.isNaN(new Date(form.ApplicableFromDate).getTime())
    ) {
      newErrors.ApplicableFromDate =
        "Please enter a valid Applicable From Date.";
    }

    if (
      form.ApplicableToDate &&
      Number.isNaN(new Date(form.ApplicableToDate).getTime())
    ) {
      newErrors.ApplicableToDate =
        "Please enter a valid Applicable To Date.";
    }

    if (
      form.ApplicableFromDate &&
      form.ApplicableToDate &&
      form.ApplicableToDate < form.ApplicableFromDate
    ) {
      newErrors.ApplicableToDate =
        "Applicable To Date cannot be before Applicable From Date.";
    }

    if (
      form.Rate === "" ||
      !Number.isFinite(Number(form.Rate))
    ) {
      newErrors.Rate = "Rate is required.";
    } else if (Number(form.Rate) <= 0) {
      newErrors.Rate = "Rate must be greater than zero.";
    }

    if (!form.Unitid) {
      newErrors.Unitid =
        "Unit could not be determined from the selected Item.";
    }

    if ((form.Comments || "").trim().length > 255) {
      newErrors.Comments =
        "Comments must not exceed 255 characters.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast(
        "Please check the required fields and validation errors.",
      );

      return false;
    }

    return true;
  };

  // ====================================================
  // UPDATE ITEM RATE
  // ====================================================

  const handleSubmit = async () => {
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

    try {
      setLoading(true);

      // Existing API expects one ItemGroupid.
      // Use the selected Item's actual group.
      const selectedItemGroupId = getItemGroupId(selectedItem);

      if (!selectedItemGroupId) {
        throw new Error(
          "Item Group could not be determined from the selected Item.",
        );
      }

      const payload = {
        id: form.id,
        ItemGroupid: selectedItemGroupId,
        ItemMasterid: form.ItemMasterid,
        BrandManufacturerid: form.BrandManufacturerid,
        ItemConditionid: form.ItemConditionid,
        ApplicableFromDate: form.ApplicableFromDate,
        ApplicableToDate: form.ApplicableToDate || null,
        Rate: Number(form.Rate),
        Unitid: form.Unitid,
        Comments: form.Comments.trim() || null,
        customFields: customFields ?? {},
      };

      const response = await apiFetch(
        "/api/inventory/item-rate",
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to update Item Rate.",
        );
      }

      showSuccessToast("Item Rate updated successfully.");

      onSuccess?.(result.data);

      closeDialog?.();
    } catch (error) {
      console.error("UPDATE ITEM RATE ERROR:", error);

      showErrorToast(
        error.message ||
        "Something went wrong while updating Item Rate.",
      );
    } finally {
      setLoading(false);
    }
  };

  // ====================================================
  // RENDER
  // ====================================================

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value && !loading) { closeDialog?.(); } }} >

      <DialogContent className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden  px-4 sm:px-6 md:px-10 " variant="fullscreen">

        <DialogHeader>
          <DialogTitle>Edit Item Rate</DialogTitle>

          <DialogDescription>
            Update the item group, item, brand, and rate details.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody className="space-y-6">

            {/* ITEM GROUP MULTISELECT */}

            <div className="space-y-2">
              <Label>
                Item Group <span className="text-destructive">*</span>
              </Label>

              <MultiSelect
                options={itemGroupOptions}
                value={form.ItemGroupids}
                onValueChange={handleItemGroupsChange}
                placeholder="Select Item Groups"
                searchPlaceholder="Search Item Groups..."
                className="w-full"
                disabled={loading || dropdownLoading}
              />

              {errors.ItemGroupids && (
                <p className="text-sm text-destructive">
                  {errors.ItemGroupids}
                </p>
              )}
            </div>

            {/* ITEM */}

            <div className="space-y-2">
              <Label>
                Item <span className="text-destructive">*</span>
              </Label>

              <SelectSearch
                options={itemOptions}
                value={form.ItemMasterid}
                onValueChange={handleItemChange}
                placeholder={
                  form.ItemGroupids.length
                    ? "Select Item"
                    : "Select Item Group first"
                }
                searchPlaceholder="Search Items..."
                emptyMessage="No items found for selected groups."
                disabled={
                  loading ||
                  dropdownLoading ||
                  !form.ItemGroupids.length
                }
              />

              {errors.ItemMasterid && (
                <p className="text-sm text-destructive">
                  {errors.ItemMasterid}
                </p>
              )}
            </div>

            {/* BRAND / MANUFACTURER */}

            <div className="space-y-2">
              <Label>
                Brand / Manufacturer{" "}
                <span className="text-destructive">*</span>
              </Label>

              <SelectSearch
                options={brandOptions}
                value={form.BrandManufacturerid}
                onValueChange={handleBrandChange}
                placeholder={
                  form.ItemMasterid
                    ? "Select Brand / Manufacturer"
                    : "Select Item first"
                }
                searchPlaceholder="Search Brand / Manufacturer..."
                emptyMessage="No brands are assigned to this item."
                disabled={
                  loading ||
                  dropdownLoading ||
                  !form.ItemMasterid ||
                  !brandOptions.length
                }
              />

              {errors.BrandManufacturerid && (
                <p className="text-sm text-destructive">
                  {errors.BrandManufacturerid}
                </p>
              )}
            </div>

            {/* ITEM CONDITION - AUTOMATIC */}

            <div className="space-y-2">
              <Label>Item Condition</Label>

              <Input
                value={getItemConditionLabel(
                  selectedItem,
                  itemConditions,
                )}
                readOnly
                disabled
                placeholder="Automatically set from selected Item"
              />

              {errors.ItemConditionid && (
                <p className="text-sm text-destructive">
                  {errors.ItemConditionid}
                </p>
              )}
            </div>

            {/* APPLICABLE FROM DATE */}

            <div className="space-y-2">
              <Label>
                Applicable From Date{" "}
                <span className="text-destructive">*</span>
              </Label>

              <ItemRateDatePicker
                value={form.ApplicableFromDate}
                onChange={(value) =>
                  updateField("ApplicableFromDate", value)
                }
                placeholder="Select Applicable From Date"
                disabled={loading}
                error={!!errors.ApplicableFromDate}
              />

              {errors.ApplicableFromDate && (
                <p className="text-sm text-destructive">
                  {errors.ApplicableFromDate}
                </p>
              )}
            </div>

            {/* APPLICABLE TO DATE */}

            <div className="space-y-2">
              <Label>Applicable To Date</Label>

              <ItemRateDatePicker
                value={form.ApplicableToDate}
                onChange={(value) =>
                  updateField("ApplicableToDate", value)
                }
                placeholder="Select Applicable To Date"
                minDate={form.ApplicableFromDate}
                disabled={loading}
                error={!!errors.ApplicableToDate}
              />

              {errors.ApplicableToDate && (
                <p className="text-sm text-destructive">
                  {errors.ApplicableToDate}
                </p>
              )}

              <p className="text-xs text-muted-foreground">
                Leave empty if the rate has no end date.
              </p>
            </div>

            {/* RATE WITH AUTOMATIC UNIT LABEL */}

            <div className="space-y-2">
              <Label>
                Rate (₹) <span className="text-destructive">*</span>
              </Label>

              <div className="relative">
                <Input
                  type="number"
                  min="0.01"
                  step="any"
                  value={form.Rate}
                  onChange={(e) =>
                    updateField("Rate", e.target.value)
                  }
                  placeholder="Enter rate"
                  disabled={loading}
                  aria-invalid={!!errors.Rate}
                  className={`${errors.Rate ? "border-destructive" : ""
                    } ${unitLabel ? "pr-36" : ""}`}
                />

                {unitLabel && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none max-w-[45%] truncate">
                    {unitLabel}
                  </span>
                )}
              </div>

              {errors.Rate && (
                <p className="text-sm text-destructive">
                  {errors.Rate}
                </p>
              )}

              {errors.Unitid && (
                <p className="text-sm text-destructive">
                  {errors.Unitid}
                </p>
              )}
            </div>

            {/* COMMENTS */}

            <div className="space-y-2">
              <Label>Comments</Label>

              <Textarea
                value={form.Comments}
                maxLength={255}
                onChange={(e) =>
                  updateField("Comments", e.target.value)
                }
                placeholder="Enter comments"
                rows={4}
                disabled={loading}
                aria-invalid={!!errors.Comments}
                className={
                  errors.Comments ? "border-destructive" : ""
                }
              />

              {errors.Comments && (
                <p className="text-sm text-destructive">
                  {errors.Comments}
                </p>
              )}

              <p className="text-xs text-muted-foreground">
                {form.Comments.length}/255 characters
              </p>
            </div>

            {/* CUSTOM FIELDS */}

            <div className="space-y-4 border-t pt-5">
              <div>
                <h3 className="text-base font-semibold">
                  Custom Fields
                </h3>

                <p className="text-sm text-muted-foreground">
                  Additional Item information.
                </p>
              </div>

              <ItemRateCustomFields
                moduleKey="item_rate"
                values={customFields}
                onChange={setCustomFields}
                onFieldsLoaded={(loadedFields) => {
                  setCustomFieldDefinitions(loadedFields);
                }}
              />
            </div>

            {dropdownLoading && (
              <p className="text-center text-sm text-muted-foreground">
                Loading dropdown options...
              </p>
            )}

          </DialogBody>
        </ScrollArea>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              resetForm();
              closeDialog?.();
            }}
            disabled={loading}
          >
            Cancel
          </Button>

          <Button
            type="button"
            onClick={handleSubmit}
            disabled={loading || dropdownLoading}
          >
            {loading ? "Updating..." : "Update"}
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}
