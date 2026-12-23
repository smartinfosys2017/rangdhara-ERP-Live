
"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
  RiRefreshLine,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  RadioGroup,
  RadioGroupItem,
} from "@/components/ui/radio-group";

import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import ItemMasterCustomFields, {
  validateRequiredCustomFields,
} from "./import-custom-fields";
import { apiFetch } from "@/lib/api";

// ======================================================
// INITIAL FORM
// ======================================================

const initialForm = {
  ItemGroupid: "",
  ItemName: "",
  BrandManufacturerids: [],
  SKU: "",
  Barcode: "",
  Description: "",
  openingBalance: "0",
  Unitid: "",
  DisplayUnitids: [],
  rather: "0",
  Tax1: "",
  Tax2: "",
  Locationid: "",
  Machineid: "",
  ItemConditionid: "",

  RestockLevelType: "ITEM",
  ApplicableForRelocateLevel: false,
  RelocateLevel: "",
  BrandRestockLevels: {},

  status: true,
  isDefault: false,
};

const createInitialForm = () => ({
  ...initialForm,
  BrandManufacturerids: [],
  BrandRestockLevels: {},
});

const isTrue = (value) =>
  value === true || value === 1 || value === "1" || value === "true";

const sortOptionsAsc = (options, getLabel) =>
  [...options].sort((a, b) =>
    String(getLabel(a) || "").localeCompare(
      String(getLabel(b) || ""),
      undefined,
      { sensitivity: "base", numeric: true },
    ),
  );
// ======================================================
// MAIN COMPONENT
// ======================================================

export default function ProductionItemAddDialog({
  open,
  closeDialog,
  onSuccess,
}) {
  const [loading, setLoading] = useState(false);

  const [itemGroups, setItemGroups] = useState([]);
  const [units, setUnits] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [locations, setLocations] = useState([]);
  const [machines, setMachines] = useState([]);
  const [itemCondition, setItemCondition] = useState([]);

  const [brandOptions, setBrandOptions] = useState([]);
  const [brandOptionsLoading, setBrandOptionsLoading] = useState(false);
  // const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [errors, setErrors] = useState({});
  const [refreshing, setRefreshing] = useState({});
  const [form, setForm] = useState(createInitialForm);
  const [unitsLoading, setUnitsLoading] = useState(false);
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
  }, [showErrorToast]);

  const RefreshButton = ({ dropdownKey, loadFunction }) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8 shrink-0"
      disabled={loading || refreshing.all || refreshing[dropdownKey]}
      onClick={() => refreshDropdown(dropdownKey, loadFunction)}
      title="Refresh options"
    >
      <RiRefreshLine
        className={`size-4 ${refreshing[dropdownKey] || refreshing.all
          ? "animate-spin"
          : ""
          }`}
      />
    </Button>
  );
  // ====================================================
  // BRAND LABEL
  // ====================================================

  const getBrandLabel = useCallback((brand) => {
    const brandName =
      brand.brandName ||
      brand.BrandName ||
      "";

    const manufacturerName =
      brand.manufacturerName ||
      brand.ManufacturerName ||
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
      brand.name ||
      `Brand #${brand.id}`
    );
  }, []);

  // ====================================================
  // LOAD BRAND / MANUFACTURER OPTIONS FOR LIB MULTISELECT
  // ====================================================

  const loadBrandOptions = useCallback(async () => {
    try {
      setBrandOptionsLoading(true);

      const firstParams = new URLSearchParams({
        page: "1",
        limit: "100",
        query: "",
        status: "all",
        sort: "brandName",
        dir: "asc",
      });

      const firstResponse = await apiFetch(
        `/api/inventory/brand_manufacturer?${firstParams.toString()}`
      );
      const firstResult = await firstResponse.json();

      if (!firstResponse.ok || !firstResult.success) {
        throw new Error(
          firstResult.message || "Failed to load brands / manufacturers."
        );
      }

      let records = Array.isArray(firstResult.data)
        ? [...firstResult.data]
        : [];

      const totalPages = Number(firstResult.pagination?.totalPages) || 1;

      for (let page = 2; page <= totalPages; page += 1) {
        const params = new URLSearchParams({
          page: String(page),
          limit: "100",
          query: "",
          status: "all",
          sort: "brandName",
          dir: "asc",
        });

        const response = await apiFetch(
          `/api/inventory/brand_manufacturer?${params.toString()}`
        );
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || `Failed to load brand page ${page}.`
          );
        }

        if (Array.isArray(result.data)) {
          records = records.concat(result.data);
        }
      }

      const uniqueRecords = Array.from(
        new Map(records.map((brand) => [String(brand.id), brand])).values()
      );

      const options = sortOptionsAsc(uniqueRecords, getBrandLabel).map((brand) => ({
        value: String(brand.id),
        label: getBrandLabel(brand),
      }));

      setBrandOptions(options);

      const genericBrand = options.find(
        (option) => option.label.toLowerCase().includes("generic")
      );

      if (genericBrand) {
        setForm((prev) => ({
          ...prev,
          BrandManufacturerids:
            prev.BrandManufacturerids.length > 0
              ? prev.BrandManufacturerids
              : [genericBrand.value],
        }));
      }
    } catch (error) {
      console.error("LOAD BRAND / MANUFACTURER ERROR:", error);
      showErrorToast(
        error?.message || "Failed to load brands / manufacturers."
      );
      setBrandOptions([]);
    } finally {
      setBrandOptionsLoading(false);
    }
  }, [getBrandLabel, showErrorToast]);

  // ====================================================
  // RESET FORM
  // ====================================================

  const resetForm = useCallback(() => {
    setForm(createInitialForm());
    setErrors({});
    setBrandOptions([]);
    setBrandOptionsLoading(false);
  }, []);

  // ====================================================
  // LOAD DROPDOWNS
  // ====================================================

  useEffect(() => {
    if (!open) return;

    loadItemGroups();
    loadBrandOptions();
    loadUnits();
    loadTaxes();
    loadLocations();
    loadMachines();
    loadItemCondition();
  }, [open, loadBrandOptions]);

  // ====================================================
  // LOAD ITEM GROUPS
  // ====================================================

  const loadItemGroups = async () => {
    try {
      const res = await apiFetch(
        "/api/inventory/item-groups?limit=100&sort=groupName&dir=asc&status=active"
      );

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to load production categories.");
      }

      const groups = Array.isArray(json.data) ? json.data : [];

      // Production parent categories.
      const productionParents = sortOptionsAsc(
        groups.filter(
          (group) => isTrue(group.isProduction) && !group.parentId
        ),
        (group) => group.groupName,
      );

      const productionParentIds = new Set(
        productionParents.map((group) => String(group.id))
      );

      // Include production parents and only their direct children.
      // Display each production parent followed by its child categories.
      const filteredGroups = productionParents.flatMap((parent) => {
        const childGroups = sortOptionsAsc(
          groups.filter(
            (group) => String(group.parentId) === String(parent.id)
          ),
          (group) => group.groupName,
        );

        return [parent, ...childGroups];
      });

      setItemGroups(filteredGroups);

      // Select production parent by default.
      setForm((prev) => {
        if (prev.ItemGroupid) return prev;

        const defaultProductionParent = productionParents.find(
          (group) => isTrue(group.isDefault)
        );

        const selectedParent =
          defaultProductionParent || productionParents[0];

        return {
          ...prev,
          ItemGroupid: selectedParent
            ? String(selectedParent.id)
            : "",
        };
      });
    } catch (error) {
      console.error("LOAD PRODUCTION ITEM GROUPS ERROR:", error);
      showErrorToast(
        error.message || "Failed to load production categories."
      );
    }
  };

  // ====================================================
  // LOAD UNITS
  // ====================================================

  const loadUnits = async () => {
    try {
      setUnitsLoading(true);

      const res = await apiFetch("/api/inventory/unit?limit=10000&sort=unitName&dir=asc&status=active");
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to load units.");
      }

      setUnits(json.data || []);
    } catch (error) {
      console.error("LOAD UNITS ERROR", error);
      showErrorToast(error.message || "Failed to load units.");
      setUnits([]);
    } finally {
      setUnitsLoading(false);
    }
  };

  // ====================================================
  // LOAD TAXES
  // ====================================================

  const loadTaxes = async () => {
    try {
      const res = await apiFetch(
        "/api/finance/tax_rates?sort=name&dir=asc",
      );

      const json = await res.json();

      setTaxes(json.data || []);
    } catch (error) {
      console.error("LOAD TAXES ERROR", error);
    }
  };

  // ====================================================
  // LOAD LOCATIONS
  // ====================================================

  const loadLocations = async () => {
    try {
      const res = await apiFetch(
        "/api/inventory/location?limit=100&sort=locationName&dir=asc&status=active",
      );

      const json = await res.json();

      setLocations(
        (json.data || []).filter(
          (location) =>
            location.status === true &&
            !location.deletedAt,
        ),
      );
    } catch (error) {
      console.error("LOAD LOCATIONS ERROR", error);
    }
  };

  // ====================================================
  // LOAD MACHINES
  // ====================================================

  const loadMachines = async () => {
    try {
      const res = await apiFetch(
        "/api/inventory/machine-master?limit=100&sort=machineName&dir=asc&status=active",
      );

      const json = await res.json();

      setMachines(
        (json.data || []).filter(
          (machine) =>
            machine.status === true &&
            !machine.deletedAt,
        ),
      );
    } catch (error) {
      console.error("LOAD MACHINES ERROR", error);
    }
  };

  // ====================================================
  // LOAD ITEM CONDITION
  // ====================================================

  const loadItemCondition = async () => {
    try {
      const res = await apiFetch(
        "/api/inventory/product-type?limit=10000&sort=ProductType&dir=asc&status=active",
      );

      const json = await res.json();

      setItemCondition(
        (json.data || []).filter(
          (item) =>
            item.status === true &&
            !item.deletedAt,
        ),
      );
    } catch (error) {
      console.error("LOAD ITEM CONDITION ERROR", error);
    }
  };

  const refreshAllDropdowns = async () => {
    const dropdowns = [
      ["itemGroups", loadItemGroups],
      ["brands", loadBrandOptions],
      ["units", loadUnits],
      ["taxes", loadTaxes],
      ["locations", loadLocations],
      ["machines", loadMachines],
      ["itemCondition", loadItemCondition],
    ];

    try {
      setRefreshing((prev) => ({
        ...prev,
        all: true,
        ...Object.fromEntries(
          dropdowns.map(([key]) => [key, true])
        ),
      }));

      await Promise.all(
        dropdowns.map(([, loadFunction]) => loadFunction())
      );

      showSuccessToast("All dropdowns refreshed successfully.");
    } catch (error) {
      console.error("REFRESH ALL DROPDOWNS ERROR:", error);
      showErrorToast("Failed to refresh dropdowns.");
    } finally {
      setRefreshing((prev) => ({
        ...prev,
        all: false,
        ...Object.fromEntries(
          dropdowns.map(([key]) => [key, false])
        ),
      }));
    }
  };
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
  // BRAND SELECTION
  // ====================================================

  const handleBrandSelection = (selectedIds) => {
    setForm((prev) => {
      const updatedLevels = {};

      selectedIds.forEach((brandId) => {
        updatedLevels[brandId] =
          prev.BrandRestockLevels?.[brandId] ?? "";
      });

      return {
        ...prev,
        BrandManufacturerids: selectedIds,
        BrandRestockLevels: updatedLevels,
      };
    });

    setErrors((prev) => ({
      ...prev,
      BrandManufacturerids: "",
      BrandRestockLevels: "",
    }));
  };

  // ====================================================
  // RESET RATE WHEN BRAND COUNT IS NOT ONE
  // ====================================================

  useEffect(() => {
    if (form.BrandManufacturerids.length !== 1) {
      setForm((prev) => {
        if (Number(prev.rather || 0) === 0) {
          return prev;
        }

        return {
          ...prev,
          rather: "0",
        };
      });
    }
  }, [form.BrandManufacturerids.length]);

  // ====================================================
  // VALIDATION
  // ====================================================

  const validate = () => {
    const newErrors = {};

    const ItemName = form.ItemName?.trim() || "";
    const SKU = form.SKU?.trim() || "";
    const Barcode = form.Barcode?.trim() || "";
    const Description = form.Description?.trim() || "";

    const openingBalance = Number(
      form.openingBalance || 0,
    );

    if (!form.ItemGroupid) {
      newErrors.ItemGroupid =
        "Item Group is required.";
    }

    if (!form.ItemConditionid) {
      newErrors.ItemConditionid =
        "Item Condition is required.";
    }

    if (!form.BrandManufacturerids.length) {
      newErrors.BrandManufacturerids =
        "Brand / Manufacturer is required.";
    }

    if (!ItemName) {
      newErrors.ItemName =
        "Item Name is required.";
    } else if (ItemName.length > 255) {
      newErrors.ItemName =
        "Item Name must not exceed 255 characters.";
    }

    if (SKU.length > 100) {
      newErrors.SKU =
        "SKU must not exceed 100 characters.";
    }

    if (Barcode.length > 100) {
      newErrors.Barcode =
        "Barcode must not exceed 100 characters.";
    }

    if (!form.Unitid) {
      newErrors.Unitid = "Unit is required.";
    }

    if (
      !Number.isFinite(openingBalance) ||
      openingBalance < 0
    ) {
      newErrors.openingBalance =
        "Opening Balance must be a valid non-negative number.";
    }

    if (
      openingBalance > 0 &&
      !form.Locationid &&
      !form.Machineid
    ) {
      newErrors.Locationid =
        "Please select either Location or Machine.";

      newErrors.Machineid =
        "Please select either Location or Machine.";
    }

    if (Description.length > 255) {
      newErrors.Description =
        "Description must not exceed 255 characters.";
    }

    // RESTOCK VALIDATION
    if (form.ApplicableForRelocateLevel) {
      if (form.RestockLevelType === "ITEM") {
        const restockLevel = String(form.RelocateLevel ?? "").trim();

        if (!restockLevel) {
          newErrors.RelocateLevel = "Restock Level is required.";
        } else if (
          !Number.isFinite(Number(restockLevel)) ||
          Number(restockLevel) < 0
        ) {
          newErrors.RelocateLevel =
            "Restock Level must be a valid non-negative number.";
        }
      }

      if (form.RestockLevelType === "BRAND") {
        if (!form.BrandManufacturerids.length) {
          newErrors.BrandManufacturerids =
            "Please select at least one brand for brand-wise restock.";
        } else {
          const invalidBrand = form.BrandManufacturerids.some((brandId) => {
            const level = String(
              form.BrandRestockLevels?.[brandId] ?? ""
            ).trim();

            return (
              level === "" ||
              !Number.isFinite(Number(level)) ||
              Number(level) < 0
            );
          });

          if (invalidBrand) {
            newErrors.BrandRestockLevels =
              "Enter a valid non-negative restock level for every selected brand.";
          }
        }
      }
    }

    // RATE VALIDATION

    if (
      form.BrandManufacturerids.length === 1 &&
      (
        !Number.isFinite(Number(form.rather)) ||
        Number(form.rather) <= 0
      )
    ) {
      newErrors.rather =
        "Rate must be greater than zero.";
    }

    if (
      form.BrandManufacturerids.length !== 1 &&
      Number(form.rather || 0) !== 0
    ) {
      newErrors.rather =
        "Rate is only allowed when exactly one brand is selected.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast(
        "Please check the required fields and character limits.",
      );

      return false;
    }

    return true;
  };

  // ====================================================
  // SAVE ITEM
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

      const response = await apiFetch(
        "/api/inventory/item-master",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            ...form,

            ItemName: form.ItemName.trim(),

            BrandManufacturerids:
              form.BrandManufacturerids || [],

            SKU: form.SKU.trim() || null,

            Barcode: form.Barcode.trim() || null,

            Description: form.Description.trim(),
            DisplayUnitids: form.DisplayUnitids || [],
            openingBalance: String(
              form.openingBalance ?? "0",
            ),

            rather:
              form.BrandManufacturerids?.length === 1
                ? Number(form.rather || 0)
                : 0,

            BrandRestockLevels:
              form.RestockLevelType === "BRAND"
                ? form.BrandRestockLevels
                : {},

            Tax1: String(form.Tax1 || ""),

            Tax2: String(form.Tax2 || ""),

            Locationid: form.Locationid || null,

            Machineid: form.Machineid || null,

            ItemConditionid:
              form.ItemConditionid || null,

            status: form.status ?? true,
            customFields: customFields ?? {},
            isDefault: form.isDefault ?? false,
          }),
        },
      );

      const result = await response
        .json()
        .catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(
          result?.message || "Failed creating item.",
        );
      }

      // showSuccessToast("Item created successfully.");

      onSuccess?.(result.data);

      //closeDialog?.();

      resetForm();
    } catch (error) {
      console.error("CREATE ITEM ERROR", error);

      showErrorToast(
        error?.message ||
        "Something went wrong while creating the item.",
      );
    } finally {
      setLoading(false);
    }
  };
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);

  const handleCustomFieldsLoaded = useCallback(
    (moduleKey, loadedFields) => {
      setCustomFieldDefinitions(
        Array.isArray(loadedFields) ? loadedFields : []
      );
    },
    []
  );
  // ====================================================
  // RENDER
  // ====================================================

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) closeDialog?.(); }} >
      <DialogContent className="mx-auto flex w-[calc(100%-2rem)] max-w-[700px] max-h-[90vh] flex-col gap-0  overflow-y-auto  px-4 sm:px-6 md:px-10 " variant="fullscreen">

        <DialogHeader>
          <div className="flex items-center justify-between gap-3">
            <DialogTitle>Add Item
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                disabled={loading || refreshing.all}
                onClick={refreshAllDropdowns}
                title="Refresh all dropdowns"
              >
                <RiRefreshLine
                  className={`size-4 ${refreshing.all ? "animate-spin" : ""}`}
                />
              </Button>
            </DialogTitle>
          </div>

          <DialogDescription>
            Create new Production item.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6 ">
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
            {/* ITEM GROUP */}

            <div>
              <Label>
                Item Group{" "}
                <span className="text-destructive">*</span>
              </Label>
              {/* <RefreshButton
                dropdownKey="itemGroups"
                loadFunction={loadItemGroups}
              /> */}
              <SelectSearch
                options={itemGroups.map((item) => ({
                  value: String(item.id),
                  label: item.parentId
                    ? `— ${item.groupName}`
                    : item.groupName,
                }))}
                value={form.ItemGroupid}
                onValueChange={(value) =>
                  updateField("ItemGroupid", value)
                }
                placeholder="Select production category"
                searchPlaceholder="Search production category..."
                emptyMessage="No production category found."
                disabled={loading}
                triggerClassName={
                  errors.ItemGroupid ? "border-destructive" : ""
                }
              />

              {errors.ItemGroupid && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.ItemGroupid}
                </p>
              )}
            </div>

            {/* ITEM NAME */}

            <div>
              <Label>
                Item Name{" "}
                <span className="text-destructive">*</span>
              </Label>

              <Input
                value={form.ItemName}
                maxLength={255}
                onChange={(e) =>
                  updateField("ItemName", e.target.value)
                }
              />

              {errors.ItemName && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.ItemName}
                </p>
              )}

              <p className="mt-1 text-xs text-muted-foreground">
                {form.ItemName.length}/255 characters
              </p>
            </div>

            {/* SKU */}

            <div>
              <Label>SKU</Label>

              <Input
                value={form.SKU}
                maxLength={100}
                onChange={(e) =>
                  updateField("SKU", e.target.value)
                }
                placeholder="Enter SKU"
                aria-invalid={!!errors.SKU}
                className={
                  errors.SKU ? "border-destructive" : ""
                }
              />

              {errors.SKU && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.SKU}
                </p>
              )}

              <p className="mt-1 text-xs text-muted-foreground">
                {form.SKU.length}/100 characters
              </p>
            </div>

            {/* BARCODE */}

            <div>
              <Label>Barcode</Label>

              <Input
                value={form.Barcode}
                maxLength={100}
                onChange={(e) =>
                  updateField("Barcode", e.target.value)
                }
                placeholder="Enter Barcode"
                aria-invalid={!!errors.Barcode}
                className={
                  errors.Barcode ? "border-destructive" : ""
                }
              />

              {errors.Barcode && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.Barcode}
                </p>
              )}

              <p className="mt-1 text-xs text-muted-foreground">
                {form.Barcode.length}/100 characters
              </p>
            </div>

            {/* UNIT */}

            <div>
              <Label>
                Unit{" "}
                <span className="text-destructive">*</span>
              </Label>
              {/* <RefreshButton
                dropdownKey="units"
                loadFunction={loadUnits}
              /> */}
              <SelectSearch
                options={units.map((unit) => ({
                  value: String(unit.id),
                  label: `${unit.unitName} (${unit.abbreviation})`,
                }))}
                value={String(form.Unitid || "")}
                onValueChange={(value) => updateField("Unitid", value)}
                placeholder="Select unit"
                searchPlaceholder="Search unit..."
                emptyMessage="No units found."
              />

              {errors.Unitid && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.Unitid}
                </p>
              )}
            </div>

            {/* DISPLAY UNIT */}

            <div>
              <Label>
                Display Units
              </Label>

              {/* <RefreshButton
                dropdownKey="units"
                loadFunction={loadUnits}
              /> */}

              <MultiSelect
                options={units.map((unit) => ({
                  value: String(unit.id),
                  label: `${unit.unitName} (${unit.abbreviation})`,
                }))}
                value={form.DisplayUnitids}
                onValueChange={(value) => updateField("DisplayUnitids", value)}
                disabled={loading || unitsLoading || units.length === 0}
                placeholder="Select display units"
                searchPlaceholder="Search display units..."
                emptyMessage="No display units found."
                maxDisplay={2}
              />

              {form.DisplayUnitids.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {units
                    .filter((unit) =>
                      form.DisplayUnitids.includes(String(unit.id))
                    )
                    .map((unit) => (
                      <span
                        key={unit.id}
                        className="rounded-md border bg-muted px-2 py-1 text-xs"
                      >
                        {unit.unitName} ({unit.abbreviation})
                      </span>
                    ))}
                </div>
              )}

              {errors.DisplayUnitids && (
                <p className="text-sm text-destructive">
                  {errors.DisplayUnitids}
                </p>
              )}

            </div>

            {/* OPENING BALANCE */}

            <div>
              <Label>
                Opening Balance{" "}
                <span className="text-destructive">*</span>
              </Label>

              <Input
                type="number"
                min="0"
                value={form.openingBalance ?? "0"}
                onChange={(e) =>
                  updateField(
                    "openingBalance",
                    e.target.value,
                  )
                }
              />

              {errors.openingBalance && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.openingBalance}
                </p>
              )}
            </div>

            {/* LOCATION */}

            <div>
              <Label>
                Warehouse
                {Number(form.openingBalance || 0) > 0 && (
                  <span className="text-destructive"> *</span>
                )}
              </Label>
              {/* <RefreshButton
                dropdownKey="locations"
                loadFunction={loadLocations}
              /> */}
              <SelectSearch
                options={[
                  { value: "none", label: "No Location" },
                  ...locations.map((location) => ({
                    value: String(location.id),
                    label: `${location.locationName} (${location.locationCode})`,
                  })),
                ]}
                value={form.Locationid || "none"}
                onValueChange={(value) => {
                  updateField("Locationid", value === "none" ? "" : value);

                  setErrors((prev) => ({
                    ...prev,
                    Locationid: "",
                    Machineid: "",
                  }));
                }}
                placeholder="Select warehouse"
                searchPlaceholder="Search warehouse..."
                emptyMessage="No warehouse found."
                disabled={loading}
                triggerClassName={
                  errors.Locationid ? "border-destructive" : ""
                }
              />

              {errors.Locationid && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.Locationid}
                </p>
              )}
            </div>

            {/* MACHINE */}

            <div>
              <Label>
                Machine
                {Number(form.openingBalance || 0) > 0 && (
                  <span className="text-destructive"> *</span>
                )}
              </Label>
              {/* <RefreshButton
                dropdownKey="machines"
                loadFunction={loadMachines}
              /> */}
              <SelectSearch
                options={[
                  { value: "none", label: "No Machine" },
                  ...machines.map((machine) => ({
                    value: String(machine.id),
                    label: `${machine.machineName} - ${machine.machineNumber}`,
                  })),
                ]}
                value={form.Machineid || "none"}
                onValueChange={(value) => {
                  updateField("Machineid", value === "none" ? "" : value);

                  setErrors((prev) => ({
                    ...prev,
                    Locationid: "",
                    Machineid: "",
                  }));
                }}
                placeholder="Select machine"
                searchPlaceholder="Search machine..."
                emptyMessage="No machine found."
                disabled={loading}
                triggerClassName={
                  errors.Machineid ? "border-destructive" : ""
                }
              />

              {errors.Machineid && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.Machineid}
                </p>
              )}
            </div>

            {/* ITEM CONDITION */}

            <div>
              <Label>
                Item Condition{" "}
                <span className="text-destructive">*</span>
              </Label>
              {/* <RefreshButton
                dropdownKey="itemCondition"
                loadFunction={loadItemCondition}
              /> */}
              <SelectSearch
                options={itemCondition.map((item) => ({
                  value: String(item.id),
                  label: item.ProductType,
                }))}
                value={String(form.ItemConditionid || "")}
                onValueChange={(value) =>
                  updateField("ItemConditionid", value)
                }
                placeholder="Select item condition"
                searchPlaceholder="Search item condition..."
                emptyMessage="No item condition found."
              />

              {errors.ItemConditionid && (
                <p className="text-sm text-destructive">
                  {errors.ItemConditionid}
                </p>
              )}
            </div>

            {/* BRAND / MANUFACTURER */}

            <div className="">
              <Label>
                Brand / Manufacturer{" "}
                <span className="text-destructive">*</span>
              </Label>
              {/* <RefreshButton
                dropdownKey="brands"
                loadFunction={loadBrandOptions}
              /> */}
              <MultiSelect
                options={brandOptions}
                value={form.BrandManufacturerids}
                onValueChange={handleBrandSelection}
                disabled={loading || brandOptionsLoading || brandOptions.length === 0}
                placeholder="Select brand/manufacturer"
                searchPlaceholder="Search brand/manufacturer..."
                emptyMessage="No brand/manufacturer found."
                maxDisplay={2}
              />

              {brandOptionsLoading && (
                <p className="text-xs text-muted-foreground">
                  Loading brands / manufacturers...
                </p>
              )}

              {!brandOptionsLoading && brandOptions.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No brand / manufacturer options available.
                </p>
              )}

              {form.BrandManufacturerids.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {brandOptions
                    .filter((option) =>
                      form.BrandManufacturerids.includes(option.value)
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

              {errors.BrandManufacturerids && (
                <p className="text-sm text-destructive">
                  {errors.BrandManufacturerids}
                </p>
              )}
            </div>

            {/* RATE */}

            <div className="space-y-2">
              <Label>
                Rate (₹)
                {form.BrandManufacturerids.length === 1 && (
                  <span className="text-destructive"> *</span>
                )}
              </Label>

              <Input
                type="number"
                min="0"
                step="any"
                value={form.rather ?? "0"}
                disabled={
                  form.BrandManufacturerids.length !== 1 ||
                  loading
                }
                onChange={(e) =>
                  updateField("rather", e.target.value)
                }
                placeholder={
                  form.BrandManufacturerids.length > 1
                    ? "Rate managed in Item Rates module"
                    : form.BrandManufacturerids.length === 0
                      ? "Select one brand to enter rate"
                      : "Enter rate"
                }
              />

              {errors.rather && (
                <p className="text-sm text-destructive">
                  {errors.rather}
                </p>
              )}

              {form.BrandManufacturerids.length > 1 && (
                <p className="text-xs text-muted-foreground">
                  Multiple brands selected. Manage individual
                  brand rates in the Item Rates module.
                </p>
              )}
            </div>

            {/* TAX 1 */}

            <div>
              <Label>Tax 1</Label>
              {/* <RefreshButton
                dropdownKey="taxes"
                loadFunction={loadTaxes}
              /> */}
              <SelectSearch
                options={taxes
                  .filter(
                    (tax) =>
                      String(tax.id) !== String(form.Tax2),
                  )
                  .map((tax) => ({
                    value: String(tax.id),
                    label: `${tax.name || tax.taxName} (${tax.taxrate ?? 0}${tax.type === 'Percent' ? ' %' : ''})`,
                  }))}
                value={String(form.Tax1 || "")}
                onValueChange={(value) => updateField("Tax1", value)}
                placeholder="Select tax 1"
                searchPlaceholder="Search tax..."
                emptyMessage="No tax found."
              />
            </div>

            {/* TAX 2 */}

            <div>
              <Label>Tax 2</Label>
              {/* <RefreshButton
                dropdownKey="taxes"
                loadFunction={loadTaxes}
              /> */}
              <SelectSearch
                options={taxes
                  .filter(
                    (tax) =>
                      String(tax.id) !== String(form.Tax1),
                  )
                  .map((tax) => ({
                    value: String(tax.id),
                    label: `${tax.name || tax.taxName} (${tax.taxrate ?? 0}${tax.type === 'Percent' ? ' %' : ''})`,
                  }))}
                value={String(form.Tax2 || "")}
                onValueChange={(value) => updateField("Tax2", value)}
                placeholder="Select tax 2"
                searchPlaceholder="Search tax..."
                emptyMessage="No tax found."
              />
            </div>

            {/* DESCRIPTION */}

            <div className="col-span-1 sm:col-span-2">
              <Label>Description</Label>

              <Textarea
                value={form.Description}
                maxLength={255}
                onChange={(e) =>
                  updateField("Description", e.target.value)
                }
                placeholder="Enter description"
                rows={4}
                aria-invalid={!!errors.Description}
                className={
                  errors.Description
                    ? "border-destructive"
                    : ""
                }
              />

              {errors.Description && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.Description}
                </p>
              )}

              <p className="mt-1 text-xs text-muted-foreground">
                {form.Description.length}/255 characters
              </p>
            </div>

            {/* RESTOCK LEVEL CHECKBOX */}
            <div className="col-span-1 space-y-4 rounded-md border p-4 sm:col-span-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={form.ApplicableForRelocateLevel}
                  onCheckedChange={(value) => {
                    const checked = value === true;

                    setForm((prev) => ({
                      ...prev,
                      ApplicableForRelocateLevel: checked,
                      RestockLevelType: "ITEM",
                      RelocateLevel: checked ? prev.RelocateLevel : "",
                      BrandRestockLevels: checked
                        ? prev.BrandRestockLevels
                        : {},
                    }));

                    setErrors((prev) => ({
                      ...prev,
                      RelocateLevel: "",
                      BrandManufacturerids: "",
                      BrandRestockLevels: "",
                    }));
                  }}
                  disabled={loading}
                />

                <Label className="cursor-pointer">
                  Applicable For Restock Level
                </Label>
              </div>

              {/* SHOW ONLY WHEN CHECKED */}
              {form.ApplicableForRelocateLevel && (
                <div className="space-y-4 border-t pt-4">
                  <div>
                    <Label className="text-base font-semibold">
                      Restock Level Type
                    </Label>

                    <p className="mt-1 text-xs text-muted-foreground">
                      Choose whether the restock level applies to the entire item
                      or individually to each selected brand.
                    </p>
                  </div>

                  <RadioGroup
                    value={form.RestockLevelType}
                    onValueChange={(value) => {
                      updateField("RestockLevelType", value);

                      setErrors((prev) => ({
                        ...prev,
                        RelocateLevel: "",
                        BrandManufacturerids: "",
                        BrandRestockLevels: "",
                      }));
                    }}
                    className="flex flex-col gap-3 sm:flex-row"
                    disabled={loading}
                  >
                    <div className="flex items-center gap-2">
                      <RadioGroupItem
                        value="ITEM"
                        id="restock-item"
                      />
                      <Label
                        htmlFor="restock-item"
                        className="cursor-pointer"
                      >
                        Item Level Restock
                      </Label>
                    </div>

                    <div className="flex items-center gap-2">
                      <RadioGroupItem
                        value="BRAND"
                        id="restock-brand"
                      />
                      <Label
                        htmlFor="restock-brand"
                        className="cursor-pointer"
                      >
                        Brand Level Restock
                      </Label>
                    </div>
                  </RadioGroup>

                  {/* ITEM LEVEL RESTOCK */}
                  {form.RestockLevelType === "ITEM" && (
                    <div className="space-y-2">
                      <Label>
                        Restock Level <span className="text-destructive">*</span>
                      </Label>

                      <Input
                        type="number"
                        min="0"
                        value={form.RelocateLevel}
                        onChange={(e) =>
                          updateField("RelocateLevel", e.target.value)
                        }
                        placeholder="Enter restock level"
                        aria-invalid={!!errors.RelocateLevel}
                        className={
                          errors.RelocateLevel ? "border-destructive" : ""
                        }
                        disabled={loading}
                      />

                      {errors.RelocateLevel && (
                        <p className="text-sm text-destructive">
                          {errors.RelocateLevel}
                        </p>
                      )}
                    </div>
                  )}

                  {/* BRAND LEVEL RESTOCK */}
                  {form.RestockLevelType === "BRAND" && (
                    <div className="space-y-3">
                      <div>
                        <Label className="text-base font-semibold">
                          Brand Wise Restock Level
                        </Label>

                        <p className="mt-1 text-xs text-muted-foreground">
                          Set a separate restock quantity for each selected brand.
                        </p>
                      </div>

                      {form.BrandManufacturerids.length === 0 ? (
                        <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                          Please select brands first using the Brand / Manufacturer
                          multiselect.
                        </p>
                      ) : (
                        <div className="overflow-hidden rounded-md border">
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[450px] text-sm">
                              <thead className="bg-muted">
                                <tr>
                                  <th className="w-16 p-3 text-left">No.</th>
                                  <th className="p-3 text-left">
                                    Brand / Manufacturer
                                  </th>
                                  <th className="p-3 text-left">Restock Level</th>
                                </tr>
                              </thead>

                              <tbody>
                                {form.BrandManufacturerids.map((brandId, index) => {
                                  const brand = brandOptions.find(
                                    (item) =>
                                      String(item.value) === String(brandId)
                                  );

                                  return (
                                    <tr key={brandId} className="border-t">
                                      <td className="p-3">{index + 1}</td>

                                      <td className="p-3 font-medium">
                                        {brand?.label || `Brand #${brandId}`}
                                      </td>

                                      <td className="p-3">
                                        <Input
                                          type="number"
                                          min="0"
                                          placeholder="Enter quantity"
                                          value={
                                            form.BrandRestockLevels?.[brandId] ?? ""
                                          }
                                          aria-invalid={!!errors.BrandRestockLevels}
                                          className={
                                            errors.BrandRestockLevels
                                              ? "border-destructive"
                                              : ""
                                          }
                                          disabled={loading}
                                          onChange={(e) => {
                                            setForm((prev) => ({
                                              ...prev,
                                              BrandRestockLevels: {
                                                ...prev.BrandRestockLevels,
                                                [brandId]: e.target.value,
                                              },
                                            }));

                                            setErrors((prev) => ({
                                              ...prev,
                                              BrandRestockLevels: "",
                                            }));
                                          }}
                                        />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {errors.BrandManufacturerids && (
                        <p className="text-sm text-destructive">
                          {errors.BrandManufacturerids}
                        </p>
                      )}

                      {errors.BrandRestockLevels && (
                        <p className="text-sm text-destructive">
                          {errors.BrandRestockLevels}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* STATUS */}

            <div>
              <Label>
                Status{" "}
                <span className="text-destructive">*</span>
              </Label>

              <Select
                value={String(form.status)}
                onValueChange={(value) =>
                  updateField("status", value === "true")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>

                <SelectContent>
                  <SelectItem value="true">
                    Active
                  </SelectItem>

                  <SelectItem value="false">
                    Inactive
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* DEFAULT */}

            <div>
              <Label>
                Default <span className="text-destructive">*</span>
              </Label>

              <Select
                value={String(form.isDefault)}
                onValueChange={(value) =>
                  updateField("isDefault", value === "true")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>

                <SelectContent>
                  <SelectItem value="true">
                    Yes
                  </SelectItem>

                  <SelectItem value="false">
                    No
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* CUSTOM FIELDS */}

            <div className="col-span-1 space-y-4 border-t pt-5 sm:col-span-2">
              <div>
                <h3 className="text-base font-semibold">
                  Custom Fields
                </h3>

                <p className="text-sm text-muted-foreground">
                  Additional Item information.
                </p>
              </div>

              <ItemMasterCustomFields
                moduleKeys={["item_master", "production"]}
                values={customFields}
                onChange={setCustomFields}
                onFieldsLoaded={handleCustomFieldsLoaded}
              />
            </div>
          </div>
        </DialogBody>

        <DialogFooter className="gap-2">
          <Button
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
            disabled={loading}
            onClick={handleSubmit}
          >
            {loading ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}