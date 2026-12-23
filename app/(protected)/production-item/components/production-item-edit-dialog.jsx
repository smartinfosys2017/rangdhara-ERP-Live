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
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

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

import { MultiSelect } from "@/components/ui/multi-select";
import { SelectSearch } from "@/components/ui/select-search";
import ItemCustomFields, {
  validateRequiredCustomFields,
} from "./import-custom-fields";
import { apiFetch } from "@/lib/api";

// ======================================================
// INITIAL FORM
// ======================================================

const initialForm = {
  id: "",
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

// ======================================================
// HELPERS
// ======================================================

const isTrue = (value) =>
  value === true ||
  value === 1 ||
  value === "1" ||
  String(value).toLowerCase() === "true";

const sortOptionsAsc = (options, getLabel) =>
  [...options].sort((a, b) =>
    String(getLabel(a) || "").localeCompare(
      String(getLabel(b) || ""),
      undefined,
      { sensitivity: "base", numeric: true },
    ),
  );

const normalizeIds = (values = []) => [
  ...new Set(
    (Array.isArray(values) ? values : [])
      .map((value) => {
        if (value === null || value === undefined) return "";

        if (typeof value === "object") {
          return String(
            value.value ??
            value.id ??
            value.ItemBrandid ??
            value.BrandManufacturerid ??
            ""
          );
        }

        return String(value);
      })
      .filter(Boolean)
  ),
];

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

const getBrandRestockData = (itemMaster) => {
  // Support the different relation names that may be returned by the API.
  const relations =
    itemMaster?.ItemMasterBrand ||
    itemMaster?.ItemMasterBrands ||
    itemMaster?.brands ||
    [];

  const brandIds = [];
  const restockLevels = {};
  const brands = [];

  if (!Array.isArray(relations)) {
    return { brandIds, restockLevels, brands };
  }

  relations.forEach((relation) => {
    const brand =
      relation?.brand ||
      relation?.BrandManufacturer ||
      relation?.Brand ||
      relation;

    const rawBrandId =
      relation?.ItemBrandid ??
      relation?.BrandManufacturerid ??
      relation?.brandId ??
      relation?.Brandid ??
      brand?.id;

    if (
      rawBrandId === null ||
      rawBrandId === undefined ||
      rawBrandId === ""
    ) {
      return;
    }

    const brandId = String(rawBrandId);

    brandIds.push(brandId);

    const restockValue =
      relation?.RestockLevel ??
      relation?.restockLevel ??
      relation?.BrandRestockLevel ??
      relation?.restock_level ??
      "";

    restockLevels[brandId] =
      restockValue === null || restockValue === undefined
        ? ""
        : String(restockValue);

    if (brand && typeof brand === "object") {
      brands.push({
        ...brand,
        id: brandId,
      });
    }
  });

  return {
    brandIds: normalizeIds(brandIds),
    restockLevels,
    brands,
  };
};

// ======================================================
// MAIN COMPONENT
// ======================================================

export default function ProductionItemEditDialog({
  open,
  closeDialog,
  ItemMaster,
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
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  const [customFields, setCustomFields] = useState({});
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState(createInitialForm);
  const [itemGroupsReady, setItemGroupsReady] = useState(false);
  const [refreshing, setRefreshing] = useState({});
  // ====================================================
  // DROPDOWN OPTIONS
  // ====================================================

  const itemGroupOptions = itemGroups.map((item) => ({
    label: item.parentId
      ? `— ${item.groupName || item.name || "-"}`
      : item.groupName || item.name || "-",
    value: String(item.id),
  }));

  const locationOptions = locations.map((item) => ({
    label: `${item.locationName || "-"}${item.locationCode
      ? ` (${item.locationCode})`
      : ""
      }`,
    value: String(item.id),
  }));

  const brandSelectOptions = brandOptions.map((brand) => ({
    label: getBrandLabel(brand),
    value: String(brand.id),
  }));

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
      disabled={loading || refreshing[dropdownKey]}
      onClick={() => refreshDropdown(dropdownKey, loadFunction)}
      title="Refresh options"
    >
      <RiRefreshLine
        className={`size-4 ${refreshing[dropdownKey] ? "animate-spin" : ""
          }`}
      />
    </Button>
  );

  // ====================================================
  // RESET FORM
  // ====================================================

  const resetForm = useCallback(() => {
    setForm(createInitialForm());
    setErrors({});
    setBrandOptions([]);
  }, []);

  // ====================================================
  // LOAD ITEM GROUPS
  // ====================================================

  const loadItemGroups = async () => {
    try {
      const res = await apiFetch(
        "/api/inventory/item-groups?limit=100&status=active"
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
        (group) => group.groupName || group.name,
      );

      const productionParentIds = new Set(
        productionParents.map((group) => String(group.id))
      );

      const filteredGroups = productionParents.flatMap((parent) => {
        const childGroups = sortOptionsAsc(
          groups.filter(
            (group) => String(group.parentId) === String(parent.id)
          ),
          (group) => group.groupName || group.name,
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
      const res = await apiFetch(
        "/api/inventory/unit?limit=10000&sort=unitName&dir=asc&status=active",
      );

      const json = await res.json();

      setUnits(unitsData.data || []);
    } catch (error) {
      console.error("LOAD UNITS ERROR", error);
    }
  };

  // ====================================================
  // LOAD TAXES
  // ====================================================

  const loadTaxes = async () => {
    try {
      const res = await apiFetch(
        "/api/finance/tax_rates",
      );

      const json = await res.json();

      setTaxes(
        sortOptionsAsc(
          json.data || [],
          (tax) => tax.name || tax.taxName,
        )
      );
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
        "/api/inventory/location?limit=100&status=active",
      );

      const json = await res.json();

      setLocations(
        sortOptionsAsc(
          (json.data || []).filter(
            (location) =>
              isTrue(location.status) &&
              !location.deletedAt,
          ),
          (location) => location.locationName,
        )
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
        "/api/inventory/machine-master?limit=100&status=active",
      );

      const json = await res.json();

      setMachines(
        sortOptionsAsc(
          (json.data || []).filter(
            (machine) =>
              isTrue(machine.status) &&
              !machine.deletedAt,
          ),
          (machine) =>
            `${machine.machineName || ""} - ${machine.machineNumber || ""}`,
        )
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
        sortOptionsAsc(
          (json.data || []).filter(
            (item) =>
              isTrue(item.status) &&
              !item.deletedAt,
          ),
          (item) => item.ProductType,
        )
      );
    } catch (error) {
      console.error("LOAD ITEM CONDITION ERROR", error);
    }
  };

  const loadBrandOptions = useCallback(async () => {
    try {
      setBrandOptionsLoading(true);

      const firstParams = new URLSearchParams({
        page: "1",
        limit: "100",
        query: "",
        status: "all",
        sort: "brandName",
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

      setBrandOptions(
        sortOptionsAsc(uniqueRecords, getBrandLabel)
      );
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
  // PREFILL ITEM
  // ====================================================

  useEffect(() => {
    if (!open || !ItemMaster) return;

    const {
      brandIds,
      restockLevels,
      brands,
    } = getBrandRestockData(ItemMaster);

    const applicableForRestock = isTrue(
      ItemMaster.ApplicableForRelocateLevel
    );

    const hasBrandRestockLevels =
      Object.keys(restockLevels).length > 0;

    const restockLevelType =
      ItemMaster.RestockLevelType === "BRAND" ||
        ItemMaster.RestockLevelType === "ITEM"
        ? ItemMaster.RestockLevelType
        : hasBrandRestockLevels
          ? "BRAND"
          : "ITEM";

    setBrandOptions((previous) => {
      const optionsMap = new Map();

      previous.forEach((brand) => {
        optionsMap.set(String(brand.id), brand);
      });

      brands.forEach((brand) => {
        optionsMap.set(String(brand.id), brand);
      });

      return Array.from(optionsMap.values());
    });

    setCustomFields(ItemMaster?.customFields ?? {});
    setCustomFieldDefinitions([]);
    setCustomFieldsReady(false);

    setForm({
      id: ItemMaster.id || "",

      ItemGroupid: String(ItemMaster.ItemGroupid || ""),
      ItemName: ItemMaster.ItemName || "",

      BrandManufacturerids: brandIds,

      SKU: ItemMaster.SKU || "",
      Barcode: ItemMaster.Barcode || "",
      Description: ItemMaster.Description || "",

      openingBalance: String(ItemMaster.openingBalance ?? "0"),
      Unitid: String(ItemMaster.Unitid || ""),
      DisplayUnitids: normalizeIds(ItemMaster.DisplayUnitids || []),
      rather: String(ItemMaster.rather ?? "0"),
      Tax1: String(ItemMaster.Tax1 || ""),
      Tax2: String(ItemMaster.Tax2 || ""),

      Locationid: String(ItemMaster.Locationid || ""),
      Machineid: String(ItemMaster.Machineid || ""),
      ItemConditionid: String(ItemMaster.ItemConditionid || ""),

      RestockLevelType: restockLevelType,

      ApplicableForRelocateLevel: applicableForRestock,

      RelocateLevel: String(ItemMaster.RelocateLevel ?? ""),

      BrandRestockLevels: restockLevels,

      status: isTrue(ItemMaster.status),
      isDefault: isTrue(ItemMaster.isDefault),
    });

    setErrors({});
  }, [open, ItemMaster]);
  // ====================================================
  // LOAD STANDARD DROPDOWNS
  // ====================================================

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const loadDropdowns = async () => {
      setItemGroupsReady(false);
      try {
        const [
          groupRes,
          unitRes,
          taxRes,
          locationRes,
          machineRes,
          itemConditionRes,
        ] = await Promise.all([
          apiFetch(
            "/api/inventory/item-groups?limit=100&status=active",
          ),

          apiFetch(
            "/api/inventory/unit?limit=10000&sort=unitName&dir=asc&status=active",
          ),

          apiFetch(
            "/api/finance/tax_rates",
          ),

          apiFetch(
            "/api/inventory/location?limit=100&status=active",
          ),

          apiFetch(
            "/api/inventory/machine-master?limit=100&status=active",
          ),

          apiFetch(
            "/api/inventory/product-type?limit=10000&sort=ProductType&dir=asc&status=active",
          ),
        ]);

        const [
          groupsData,
          unitsData,
          taxData,
          locationsData,
          machinesData,
          itemConditionData,
        ] = await Promise.all([
          groupRes.json(),
          unitRes.json(),
          taxRes.json(),
          locationRes.json(),
          machineRes.json(),
          itemConditionRes.json(),
        ]);

        if (cancelled) return;

        const groups = Array.isArray(groupsData.data)
          ? groupsData.data
          : [];

        // Get Production parent groups only.
        const productionParents = sortOptionsAsc(
          groups.filter(
            (group) =>
              isTrue(group.isProduction) &&
              !group.parentId
          ),
          (group) => group.groupName || group.name,
        );

        const productionGroups = productionParents.flatMap((parent) => {
          const childGroups = sortOptionsAsc(
            groups.filter(
              (group) =>
                String(group.parentId) === String(parent.id)
            ),
            (group) => group.groupName || group.name,
          );

          return [parent, ...childGroups];
        });

        setItemGroups(productionGroups);
        setItemGroupsReady(true);

        setUnits(unitsData.data || []);

        setTaxes(taxData.data || []);

        setLocations(
          (locationsData.data || []).filter(
            (location) => isTrue(location.status) && !location.deletedAt
          )
        );

        setMachines(
          (machinesData.data || []).filter(
            (machine) => isTrue(machine.status) && !machine.deletedAt
          )
        );

        setItemCondition(
          (itemConditionData.data || []).filter(
            (item) => isTrue(item.status) && !item.deletedAt
          )
        );
      } catch (error) {
        if (!cancelled) {
          console.error(
            "LOAD ITEM DROPDOWNS ERROR:",
            error,
          );

          showErrorToast(
            "Failed to load dropdown data.",
          );
        }
      }
    };

    loadDropdowns();

    return () => {
      cancelled = true;
    };
  }, [open, showErrorToast]);

  // ====================================================
  // LOAD ALL BRAND OPTIONS
  // ====================================================

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const loadBrands = async () => {
      try {
        const response = await apiFetch(
          "/api/inventory/brand_manufacturer?limit=10000&status=all"
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load brands.");
        }

        if (cancelled) return;

        const apiBrands = Array.isArray(result.data) ? result.data : [];

        // Get existing brands assigned to this item.
        const { brandIds: existingBrandIds } =
          getBrandRestockData(ItemMaster);

        setBrandOptions((previous) => {
          const optionsMap = new Map();

          previous.forEach((brand) => {
            optionsMap.set(String(brand.id), brand);
          });

          apiBrands.forEach((brand) => {
            if (brand?.id !== undefined && brand?.id !== null) {
              optionsMap.set(String(brand.id), brand);
            }
          });

          return Array.from(optionsMap.values());
        });

        // Select Generic only when the item has no existing brand.
        if (!existingBrandIds.length) {
          const genericBrand = apiBrands.find((brand) =>
            [
              brand?.brandName,
              brand?.BrandName,
              brand?.manufacturerName,
              brand?.ManufacturerName,
              brand?.name,
            ].some(
              (value) =>
                String(value || "").trim().toLowerCase() === "generic"
            )
          );

          if (genericBrand) {
            setForm((previous) => ({
              ...previous,
              BrandManufacturerids: previous.BrandManufacturerids.length
                ? previous.BrandManufacturerids
                : [String(genericBrand.id)],
            }));
          }
        }
      } catch (error) {
        if (!cancelled) {
          console.error("LOAD BRANDS ERROR:", error);
          showErrorToast(error.message || "Failed to load brands.");
        }
      }
    };

    loadBrands();

    return () => {
      cancelled = true;
    };
  }, [open, ItemMaster, showErrorToast]);

  // ====================================================
  // UPDATE FIELD
  // ====================================================

  const updateField = (key, value) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [key]: "",
    }));
  };

  // ====================================================
  // BRAND SELECTION
  // ====================================================
  const handleBrandSelection = (selectedIds) => {
    const normalizedIds = normalizeIds(selectedIds);

    setForm((previous) => {
      const updatedLevels = {};

      normalizedIds.forEach((brandId) => {
        updatedLevels[brandId] =
          previous.BrandRestockLevels?.[brandId] ?? "";
      });

      return {
        ...previous,
        BrandManufacturerids: normalizedIds,
        BrandRestockLevels: updatedLevels,
        rather:
          normalizedIds.length === 1
            ? previous.rather
            : "0",
      };
    });

    setErrors((previous) => ({
      ...previous,
      BrandManufacturerids: "",
      BrandRestockLevels: "",
      rather: "",
    }));
  };

  // ====================================================
  // RESET RATE WHEN BRAND COUNT IS NOT ONE
  // ====================================================

  useEffect(() => {
    if (form.BrandManufacturerids.length !== 1) {
      setForm((previous) => {
        if (Number(previous.rather || 0) === 0) {
          return previous;
        }

        return {
          ...previous,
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
    const Description =
      form.Description?.trim() || "";

    const openingBalance = Number(
      form.openingBalance || 0,
    );

    // ITEM ID

    if (!form.id) {
      newErrors.id = "Item ID is missing.";
    }

    // ITEM GROUP

    if (!form.ItemGroupid) {
      newErrors.ItemGroupid = "Item Group is required.";
    } else if (!itemGroupsReady) {
      newErrors.ItemGroupid =
        "Production item groups are still loading. Please try again.";
    } else {
      const selectedGroup = itemGroups.find(
        (group) => String(group.id) === String(form.ItemGroupid)
      );

      if (!selectedGroup) {
        newErrors.ItemGroupid =
          "Please select a valid Production Item Group.";
      }
    }

    // ITEM CONDITION

    if (!form.ItemConditionid) {
      newErrors.ItemConditionid =
        "Item Condition is required.";
    }

    // Brand / Manufacturer validation
    if (!form.BrandManufacturerids.length) {
      newErrors.BrandManufacturerids =
        "Brand / Manufacturer is required.";
    }

    // ITEM NAME

    if (!ItemName) {
      newErrors.ItemName =
        "Item Name is required.";
    } else if (ItemName.length > 255) {
      newErrors.ItemName =
        "Item Name must not exceed 255 characters.";
    }

    // SKU

    if (SKU.length > 100) {
      newErrors.SKU =
        "SKU must not exceed 100 characters.";
    }

    // BARCODE

    if (Barcode.length > 100) {
      newErrors.Barcode =
        "Barcode must not exceed 100 characters.";
    }

    // UNIT

    if (!form.Unitid) {
      newErrors.Unitid = "Unit is required.";
    }

    // OPENING BALANCE

    if (
      !Number.isFinite(openingBalance) ||
      openingBalance < 0
    ) {
      newErrors.openingBalance =
        "Opening Balance must be a valid non-negative number.";
    }

    // LOCATION OR MACHINE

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

    // DESCRIPTION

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
      console.error(
        "ITEM MASTER VALIDATION ERRORS:",
        newErrors,
      );

      showErrorToast(
        "Please check the required fields and character limits.",
      );

      return false;
    }

    return true;
  };

  // ====================================================
  // UPDATE ITEM
  // ====================================================

  const handleSubmit = async () => {
    if (!validate()) return;

    if (!customFieldsReady) {
      showErrorToast("Custom fields are still loading. Please try again.");
      return;
    }

    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields
    );

    if (missingCustomFields.length > 0) {
      showErrorToast(
        `Please fill required custom fields: ${missingCustomFields.join(", ")}`
      );
      return;
    }

    try {
      setLoading(true);

      const payload = {
        ...form,

        id: form.id,

        ItemName: form.ItemName.trim(),

        BrandManufacturerids:
          form.BrandManufacturerids || [],

        SKU: form.SKU.trim() || null,

        Barcode: form.Barcode.trim() || null,

        Description: form.Description.trim(),

        openingBalance: String(
          form.openingBalance ?? "0",
        ),

        rather:
          form.BrandManufacturerids.length === 1
            ? Number(form.rather || 0)
            : 0,

        BrandRestockLevels:
          form.RestockLevelType === "BRAND"
            ? form.BrandRestockLevels
            : {},
        DisplayUnitids: normalizeIds(form.DisplayUnitids),
        Tax1: String(form.Tax1 || ""),
        Tax2: String(form.Tax2 || ""),

        Locationid: form.Locationid || null,
        Machineid: form.Machineid || null,

        ItemConditionid:
          form.ItemConditionid || null,
        customFields: customFields ?? {},
        status: form.status ?? true,
        isDefault: form.isDefault ?? false,
      };

      console.log(
        "UPDATE ITEM MASTER PAYLOAD:",
        payload,
      );

      const response = await apiFetch(
        "/api/inventory/item-master",
        {
          method: "PUT",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify(payload),
        },
      );

      const result = await response
        .json()
        .catch(() => ({}));

      console.log(
        "UPDATE ITEM MASTER RESPONSE:",
        result,
      );

      if (!response.ok || !result.success) {
        throw new Error(
          result?.message ||
          "Failed updating item.",
        );
      }

      // showSuccessToast(
      //   "Item updated successfully.",
      // );

      onSuccess?.(result.data);

      closeDialog?.();
    } catch (error) {
      console.error(
        "UPDATE ITEM ERROR:",
        error,
      );

      showErrorToast(
        error?.message ||
        "Something went wrong while updating the item.",
      );
    } finally {
      setLoading(false);
    }
  };

  // ====================================================
  // BRAND FIELD
  // ====================================================
  const renderBrandField = () => (
    <div className="space-y-2">
      <Label>Brand / Manufacturer <span className="text-destructive">*</span></Label>
      {/* <RefreshButton
        dropdownKey="brands"
        loadFunction={loadBrandOptions}
      /> */}
      <MultiSelect
        options={brandSelectOptions}
        value={normalizeIds(form.BrandManufacturerids)}
        onValueChange={handleBrandSelection}
        placeholder="Select brand/manufacturer"
        searchPlaceholder="Search brand or manufacturer..."
        className="w-full"
        disabled={loading}
      />

      {form.BrandManufacturerids.length > 0 && (
        <div className="rounded-md border bg-muted/30 p-2">
          <p className="text-xs font-medium">
            {form.BrandManufacturerids.length} brand(s) selected
          </p>

          <div className="mt-2 flex flex-wrap gap-1">
            {form.BrandManufacturerids.map((brandId) => {
              const brand = brandOptions.find(
                (item) => String(item.id) === String(brandId)
              );

              return (
                <span
                  key={brandId}
                  className="rounded-md border bg-background px-2 py-1 text-xs"
                >
                  {brand
                    ? getBrandLabel(brand)
                    : `Brand #${brandId}`}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {errors.BrandManufacturerids && (
        <p className="text-sm text-destructive">
          {errors.BrandManufacturerids}
        </p>
      )}
    </div>
  );
  // ====================================================
  // RENDER
  // ====================================================

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) { resetForm(); closeDialog?.(); } }} >
      <DialogContent className="mx-auto flex w-[calc(100%-2rem)] max-w-[700px] max-h-[90vh] flex-col gap-0  overflow-y-auto  px-4 sm:px-6 md:px-10 " variant="fullscreen">

        <DialogHeader>
          <DialogTitle>Edit Item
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

          <DialogDescription>
            Update Production item details.
          </DialogDescription>
        </DialogHeader>


        <DialogBody className="space-y-6">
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
                options={itemGroupOptions}
                value={form.ItemGroupid}
                onValueChange={(value) =>
                  updateField("ItemGroupid", value)
                }
                placeholder="Select item group"
                searchPlaceholder="Search item group..."
                emptyMessage="No Item Groups found."
                disabled={loading}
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
                  errors.Barcode
                    ? "border-destructive"
                    : ""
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
            {/* DISPLAY UNITS */}

            <div>
              <Label>Display Units</Label>
              <MultiSelect
                options={units.map((unit) => ({
                  value: String(unit.id),
                  label: `${unit.unitName} (${unit.abbreviation})`,
                }))}
                value={normalizeIds(form.DisplayUnitids)}
                onValueChange={(value) =>
                  updateField("DisplayUnitids", normalizeIds(value))
                }
                placeholder="Select display units"
                searchPlaceholder="Search display units..."
                className="w-full"
                disabled={loading || units.length === 0}
              />

              {normalizeIds(form.DisplayUnitids).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {units
                    .filter((unit) =>
                      normalizeIds(form.DisplayUnitids).includes(String(unit.id))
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

            {/* CLOSING BALANCE */}

            <div>
              <Label>Closing Balance</Label>

              <Input
                type="number"
                value={String(
                  ItemMaster?.openingBalance ??
                  ItemMaster?.openingBalance ??
                  "",
                )}
                readOnly
              />

              <p className="mt-1 text-xs text-muted-foreground">
                Closing balance is read-only.
              </p>
            </div>

            {/* WAREHOUSE */}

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
                options={locationOptions}
                value={form.Locationid}
                onValueChange={(value) => {
                  updateField("Locationid", value);

                  setErrors((previous) => ({
                    ...previous,
                    Locationid: "",
                    Machineid: "",
                  }));
                }}
                placeholder="Select warehouse"
                searchPlaceholder="Search warehouse..."
                emptyMessage="No Warehouses found."
                disabled={loading}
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
                value={form.Machineid}
                onValueChange={(value) => {
                  updateField("Machineid", value);

                  setErrors((previous) => ({
                    ...previous,
                    Locationid: "",
                    Machineid: "",
                  }));
                }}
                placeholder="Select machine"
                searchPlaceholder="Search machine..."
                emptyMessage="No Machines found."
                disabled={loading}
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
                triggerClassName={
                  errors.ItemConditionid ? "border-destructive" : ""
                }
              />

              {errors.ItemConditionid && (
                <p className="mt-1 text-sm text-destructive">
                  {errors.ItemConditionid}
                </p>
              )}
            </div>

            {/* BRAND / MANUFACTURER */}

            {renderBrandField()}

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
                options={[
                  { value: "none", label: "No Tax" },
                  ...sortOptionsAsc(
                    taxes.filter(
                      (tax) => String(tax.id) !== String(form.Tax1)
                    ),
                    (tax) => tax.name || tax.taxName,
                  ).map((tax) => ({
                    value: String(tax.id),
                    label: `${tax.name || tax.taxName} (${tax.taxrate ?? 0}${tax.type === "Percent" ? " %" : ""})`,
                  }))
                ]}
                value={form.Tax1 || "none"}
                onValueChange={(value) =>
                  updateField("Tax1", value === "none" ? "" : value)
                }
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
                options={[
                  { value: "none", label: "No Tax" },
                  ...sortOptionsAsc(
                    taxes.filter(
                      (tax) => String(tax.id) !== String(form.Tax2)
                    ),
                    (tax) => tax.name || tax.taxName,
                  ).map((tax) => ({
                    value: String(tax.id),
                    label: `${tax.name || tax.taxName} (${tax.taxrate ?? 0}${tax.type === "Percent" ? " %" : ""})`,
                  }))
                ]}
                value={form.Tax2 || "none"}
                onValueChange={(value) =>
                  updateField("Tax2", value === "none" ? "" : value)
                }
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
                  updateField(
                    "Description",
                    e.target.value,
                  )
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
                                    (item) => String(item.id) === String(brandId)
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

              <ItemCustomFields
                moduleKeys={["item_master", "production"]}
                values={customFields}
                onChange={setCustomFields}
                onFieldsLoaded={(moduleKey, loadedFields) => {
                  setCustomFieldDefinitions(
                    Array.isArray(loadedFields) ? loadedFields : []
                  );
                  setCustomFieldsReady(true);
                }}
              />
            </div>
          </div>
        </DialogBody>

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
            disabled={loading}
            onClick={handleSubmit}
          >
            {loading ? "Updating..." : "Update"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}