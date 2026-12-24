"use client";

import { useMemo } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SelectSearch } from "@/components/ui/select-search";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { MultiSelect } from "@/components/ui/multi-select";
export const createEmptyItemRow = () => ({
  key: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  itemGroupId: "",
  itemGroupIds: [],
  itemMasterId: "",
  itemConditionId: "",
  itemConditionName: "",
  itemBrandId: "",
  qty: "",
  unitId: "",
  unitName: "",
  unitAbbreviation: "",
  displayQuantities: {},
  remarks: "",
});

const BLOCKED_NUMBER_KEYS = ["e", "E", "+", "-"];

// Exclude isProduction and isDocument groups (and all their descendants),
// except any group IDs already selected on existing rows (e.g. when editing).
const filterRegularItemGroups = (allGroups = [], keepIds = new Set()) => {
  const excludedIds = new Set(
    allGroups
      .filter((g) => g?.isProduction === true || g?.isDocument === true)
      .map((g) => String(g.id))
  );

  let changed = true;
  while (changed) {
    changed = false;
    for (const g of allGroups) {
      const id = String(g.id);
      const parentId = g?.parentId ? String(g.parentId) : null;
      if (parentId && excludedIds.has(parentId) && !excludedIds.has(id)) {
        excludedIds.add(id);
        changed = true;
      }
    }
  }

  return allGroups.filter(
    (g) => !excludedIds.has(String(g.id)) || keepIds.has(String(g.id))
  );
};

// Build flattened parent -> child tree options with indentation levels.
const buildGroupTreeOptions = (groups = [], keepIds = new Set()) => {
  const filtered = filterRegularItemGroups(groups, keepIds);
  const validIds = new Set(filtered.map((g) => String(g.id)));

  const buildBranch = (parentId = null, level = 0, visited = new Set()) => {
    const children = filtered
      .filter((g) => {
        const pId = g?.parentId ? String(g.parentId) : null;
        if (parentId === null) {
          return !pId || !validIds.has(pId);
        }
        return pId === String(parentId);
      })
      .sort((a, b) =>
        String(a.groupName || a.name || "").localeCompare(
          String(b.groupName || b.name || "")
        )
      );

    return children.flatMap((g) => {
      const id = String(g.id);
      if (visited.has(id)) return [];
      const nextVisited = new Set(visited);
      nextVisited.add(id);
      const name = g.groupName || g.name || "Unnamed group";
      return [
        {
          value: id,
          label: `${"— ".repeat(level)}${name}`,
        },
        ...buildBranch(id, level + 1, nextVisited),
      ];
    });
  };

  return buildBranch(null, 0);
};
const getDateTimeLocalValue = (value) => {
  if (!value) return "";

  const normalized = String(value);

  return normalized.length === 10
    ? `${normalized}T00:00`
    : normalized.slice(0, 16);
};
export function RequisitionSlipFormFields({
  form,
  setForm,
  errors = {},
  departments = [],
  groups = [],
  items = [],
  units = [],
  brands = [],
  statusOptions = [],
  loadingOptions = false,
  isEdit = false,
}) {
  const effectiveStatusOptions =
    Array.isArray(statusOptions) && statusOptions.length > 0
      ? statusOptions
      : [
          { value: "PENDING", label: "Pending" },
          { value: "APPROVED", label: "Approved" },
          { value: "REJECTED", label: "Rejected" },
          { value: "CLOSED", label: "Closed" },
        ];
  const unitMap = new Map(units.map((u) => [String(u.id), u]));
  const brandMap = new Map(brands.map((b) => [String(b.id), b]));

  const deptOptions = departments.map((d) => ({
    value: String(d.id),
    label: d.name || "Unnamed department",
  }));

  const selectedGroupKey = (form.items || [])
    .flatMap((row) => {
      const ids = row.itemGroupIds?.length
        ? row.itemGroupIds
        : row.itemGroupId
          ? [row.itemGroupId]
          : [];

      return ids.map(String);
    })
    .filter(Boolean)
    .sort()
    .join(",");

  const groupOptions = useMemo(() => {
    const keepIds = new Set(
      selectedGroupKey ? selectedGroupKey.split(",").filter(Boolean) : []
    );

    return buildGroupTreeOptions(groups, keepIds);
  }, [groups, selectedGroupKey]);

  const updateRow = (rowKey, updater) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((row) =>
        row.key === rowKey
          ? typeof updater === "function"
            ? updater(row)
            : { ...row, ...updater }
          : row
      ),
    }));
  };

  const addRowAfter = (index) => {
    setForm((prev) => {
      const next = [...prev.items];
      const insertAt =
        typeof index === "number" ? index + 1 : prev.items.length;
      next.splice(insertAt, 0, createEmptyItemRow());
      return { ...prev, items: next };
    });
  };

  const removeRow = (rowKey) => {
    setForm((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((row) => row.key !== rowKey),
      };
    });
  };

  const handleGroupChange = (rowKey, nextGroupIds) => {
    updateRow(rowKey, {
      itemGroupIds: nextGroupIds || [],
      itemGroupId: "",
      itemMasterId: "",
      itemConditionId: "",
      itemConditionName: "",
      itemBrandId: "",
      unitId: "",
      unitName: "",
      unitAbbreviation: "",
      displayQuantities: {},
    });
  };

  const handleItemChange = (rowKey, nextItemId) => {
    const selectedItem = items.find(
      (item) => String(item.id) === String(nextItemId)
    );

    if (!selectedItem) {
      updateRow(rowKey, {
        itemMasterId: "",
        itemConditionId: "",
        itemConditionName: "",
        itemBrandId: "",
        unitId: "",
        unitName: "",
        unitAbbreviation: "",
        displayQuantities: {},
      });
      return;
    }

    const unit = unitMap.get(String(selectedItem.Unitid || ""));
    const itemBrands = Array.isArray(selectedItem.brands)
      ? selectedItem.brands
      : [];
    const defaultBrandId =
      itemBrands.length === 1
        ? String(itemBrands[0].ItemBrandid || itemBrands[0].brand?.id || "")
        : "";

    const displayQuantities = {};
    (selectedItem.DisplayUnitids || []).forEach((uId) => {
      displayQuantities[String(uId)] = "";
    });

    updateRow(rowKey, {
      itemGroupId: String(selectedItem.ItemGroupid || ""),
      itemMasterId: String(selectedItem.id),
      itemConditionId: selectedItem.ItemConditionid
        ? String(selectedItem.ItemConditionid)
        : "",
      itemConditionName:
        selectedItem.ItemConditionName &&
          selectedItem.ItemConditionName !== "-"
          ? selectedItem.ItemConditionName
          : "",
      itemBrandId: defaultBrandId,
      unitId: String(selectedItem.Unitid || ""),
      unitName: unit?.unitName || selectedItem.UnitName || "",
      unitAbbreviation: unit?.abbreviation || "",
      displayQuantities,
    });
  };

  const getItemBrandOptions = (itemMasterId) => {
    const selectedItem = items.find(
      (item) => String(item.id) === String(itemMasterId)
    );

    const configuredBrands = Array.isArray(selectedItem?.brands)
      ? selectedItem.brands
      : [];

    if (configuredBrands.length > 0) {
      return configuredBrands.map((b) => {
        const id = String(b.ItemBrandid || b.brand?.id || "");
        const masterBrand = b.brand || brandMap.get(id);
        const brandName = masterBrand?.brandName || "Unknown Brand";
        const mfr = '';//masterBrand?.manufacturerName || "";
        return {
          value: id,
          label: mfr ? `${brandName} / ${mfr}` : brandName,
        };
      });
    }

    return brands.map((b) => ({
      value: String(b.id),
      label: b.manufacturerName
        ? `${b.brandName} `
        : b.brandName || "Unnamed brand",
    }));
  };

  const getItemDisplayUnits = (itemMasterId) => {
    const selectedItem = items.find(
      (item) => String(item.id) === String(itemMasterId)
    );
    const ids = Array.isArray(selectedItem?.DisplayUnitids)
      ? selectedItem.DisplayUnitids.map(String)
      : [];

    return ids.map((id) => {
      const u = unitMap.get(id);
      return {
        unitId: id,
        unitName: u?.unitName || "Unit",
        abbreviation: u?.abbreviation || "",
      };
    });
  };

  // Unique display units across all selected rows (aligned columns like production-bulk-add-dialog).
  const selectedDisplayUnits = useMemo(() => {
    const map = new Map();

    (form.items || []).forEach((row) => {
      if (!row.itemMasterId) return;
      getItemDisplayUnits(row.itemMasterId).forEach((du) => {
        map.set(String(du.unitId), du);
      });
    });

    return [...map.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.items, items, units]);

  return (
    <div className="space-y-6">
      {/* HEADER FIELDS */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="rs-date">
            Requisition Date & Time <span className="text-destructive">*</span>
          </Label>
          <Input
            id="rs-date"
            type="datetime-local"
            value={getDateTimeLocalValue(form.requisitionDate)}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                requisitionDate: e.target.value,
              }))
            }
          />
          {errors.requisitionDate && (
            <p className="text-xs text-destructive">
              {errors.requisitionDate}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="rs-number">
            Requisition Number <span className="text-destructive">*</span>
          </Label>
          <Input
            id="rs-number"
            type="text"
            placeholder="RS-YYYYMMDD-001"
            value={form.requisitionNumber ?? ""}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                requisitionNumber: e.target.value,
              }))
            }
          />
          {errors.requisitionNumber && (
            <p className="text-xs text-destructive">{errors.requisitionNumber}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label>
            Department <span className="text-destructive">*</span>
          </Label>
          <SelectSearch
            value={form.departmentId ?? ""}
            onValueChange={(v) =>
              setForm((prev) => ({ ...prev, departmentId: v || "" }))
            }
            options={deptOptions}
            disabled={loadingOptions && deptOptions.length === 0}
            placeholder={
              loadingOptions && deptOptions.length === 0
                ? "Loading departments..."
                : "Select department"
            }
            searchPlaceholder="Search department..."
          />
          {errors.departmentId && (
            <p className="text-xs text-destructive">{errors.departmentId}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="rs-delivery-days">Delivery Within Days</Label>
          <Input
            id="rs-delivery-days"
            type="number"
            min="0"
            step="1"
            placeholder="0"
            value={form.deliveryWithinDays ?? ""}
            onKeyDown={(e) => {
              if ([...BLOCKED_NUMBER_KEYS, "."].includes(e.key)) {
                e.preventDefault();
              }
            }}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                deliveryWithinDays: e.target.value,
              }))
            }
          />
          {errors.deliveryWithinDays && (
            <p className="text-xs text-destructive">
              {errors.deliveryWithinDays}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label>Requisition Status</Label>
          <Select
            value={form.approvalStatus || effectiveStatusOptions[0]?.value || "PENDING"}
            onValueChange={(v) =>
              setForm((prev) => ({ ...prev, approvalStatus: v }))
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select requisition status" />
            </SelectTrigger>
            <SelectContent>
              {effectiveStatusOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 md:col-span-2 lg:col-span-3">
          <Label htmlFor="rs-purpose">Purpose</Label>
          <Input
            id="rs-purpose"
            type="text"
            placeholder="Enter requisition purpose"
            value={form.purpose ?? ""}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, purpose: e.target.value }))
            }
          />
        </div>
      </div>

      {/* MULTIPLE ITEM GRID (production-bulk-add-dialog layout) */}
      <div className="space-y-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            Requisition Items <span className="text-destructive">*</span>
          </h4>
          <p className="text-xs text-muted-foreground">
            Select an item group and item to auto-fill its condition, unit,
            brands, and dynamic display units.
          </p>
        </div>

        {errors.items && (
          <p className="text-xs text-destructive">{errors.items}</p>
        )}

        <div className="flex w-full min-w-0 overflow-hidden rounded-md border border-border bg-card shadow-xs">
          {/* SCROLLABLE HEADER + ALL INPUT ROWS */}
          <ScrollArea className="min-w-0 flex-1">
            <div className="w-max min-w-full">
              {/* COMMON HEADER */}
              <div className="flex h-[42px] items-center gap-3 border-b bg-muted/50 px-2">
                <div className="w-[200px] shrink-0 text-xs font-semibold">
                  Item Group <span className="text-destructive">*</span>
                </div>
                <div className="w-[220px] shrink-0 text-xs font-semibold">
                  Item Name <span className="text-destructive">*</span>
                </div>
                <div className="w-[160px] shrink-0 text-xs font-semibold">
                  Item Condition <span className="text-destructive">*</span>
                </div>
                <div className="w-[210px] shrink-0 text-xs font-semibold">
                  Brand / Manufacturer <span className="text-destructive">*</span>
                </div>
                <div className="w-[180px] shrink-0 text-xs font-semibold">
                  Quantity <span className="text-destructive">*</span>  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    Primary Unit
                  </span>
                </div>

                {selectedDisplayUnits.map((du) => (
                  <div
                    key={du.unitId}
                    className="w-[180px] shrink-0 text-xs font-semibold"
                    title={`${du.unitName}${du.abbreviation ? ` (${du.abbreviation})` : ""}`}
                  >
                    {du.unitName ? ` ${du.unitName}` : ""} <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      Display Unit
                    </span>
                  </div>
                ))}

                <div className="w-[220px] shrink-0 text-xs font-semibold">
                  Remarks
                </div>
              </div>

              {/* DYNAMIC INPUT ROWS */}
              {form.items.map((row, index) => {

                const selectedGroupIds = (
                  row.itemGroupIds?.length
                    ? row.itemGroupIds
                    : row.itemGroupId
                      ? [row.itemGroupId]
                      : []
                ).map(String);

                const filteredItemOptions = items
                  .filter((item) =>
                    selectedGroupIds.length
                      ? selectedGroupIds.includes(String(item.ItemGroupid))
                      : true
                  )
                  .map((item) => ({
                    value: String(item.id),
                    label: item.ItemName || "Unnamed item",
                  }));


                const brandOptions = row.itemMasterId
                  ? getItemBrandOptions(row.itemMasterId)
                  : [];

                const displayUnits = row.itemMasterId
                  ? getItemDisplayUnits(row.itemMasterId)
                  : [];

                const unitAbbr =
                  row.unitAbbreviation ||
                  unitMap.get(String(row.unitId || ""))?.abbreviation ||
                  "";

                return (
                  <div
                    key={row.key}
                    className="flex h-[70px] min-h-[70px] max-h-[70px] flex-col justify-center border-b last:border-b-0"
                  >
                    <div className="flex min-h-[36px] items-center gap-3 px-2">
                      {/* # */}
                      <div className="hidden">
                        {index + 1}
                      </div>

                      {/* ITEM GROUP - MULTIPLE SELECT */}
                      <div className="w-[200px] shrink-0">
                        <MultiSelect
                          options={groupOptions}
                          value={selectedGroupIds}
                          onValueChange={(values) =>
                            handleGroupChange(row.key, values)
                          }
                          placeholder="Select groups"
                          searchPlaceholder="Search groups..."
                          disabled={loadingOptions && groupOptions.length === 0}
                        />
                      </div>

                      {/* ITEM NAME */}
                      <div className="w-[220px] shrink-0">
                        <SelectSearch
                          value={row.itemMasterId ?? ""}
                          onValueChange={(v) => handleItemChange(row.key, v)}
                          options={filteredItemOptions}
                          disabled={selectedGroupIds.length === 0}
                          placeholder={
                            selectedGroupIds.length === 0
                              ? "Select groups first"
                              : "Select item"
                          }
                          searchPlaceholder="Search item..."
                        />
                      </div>

                      {/* ITEM CONDITION */}
                      <div className="w-[160px] shrink-0">
                        <Input
                          type="text"
                          value={
                            row.itemConditionName ||
                            (row.itemMasterId ? "None" : "")
                          }
                          placeholder="Auto-selected"
                          disabled
                          className="h-9 bg-muted/50 text-xs"
                        />
                      </div>

                      {/* BRAND / MANUFACTURER */}
                      <div className="w-[210px] shrink-0">
                        <SelectSearch
                          value={row.itemBrandId ?? ""}
                          onValueChange={(v) =>
                            updateRow(row.key, { itemBrandId: v || "" })
                          }
                          options={brandOptions}
                          disabled={
                            !row.itemMasterId || brandOptions.length === 0
                          }
                          placeholder={
                            !row.itemMasterId
                              ? "Select item first"
                              : brandOptions.length === 0
                                ? "No brands available"
                                : "Select brand"
                          }
                          searchPlaceholder="Search brand..."
                        />
                      </div>

                      {/* QUANTITY + UNIT ABBREVIATION */}
                      <div className="w-[180px] shrink-0">
                        <div className="flex h-9 w-full items-center rounded-md border border-input bg-background px-3 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="Enter quantity"
                            value={row.qty ?? ""}
                            onKeyDown={(e) => {
                              if (BLOCKED_NUMBER_KEYS.includes(e.key)) {
                                e.preventDefault();
                              }
                            }}
                            onChange={(e) =>
                              updateRow(row.key, { qty: e.target.value })
                            }
                            className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                          />

                          {unitAbbr && (
                            <span className="ml-2 w-auto shrink-0 whitespace-nowrap text-xs text-muted-foreground pointer-events-none">
                              {unitAbbr}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* DYNAMIC DISPLAY QUANTITIES (ALIGNED COLUMNS) */}
                      {selectedDisplayUnits.map((unit) => {
                        const isAvailable = displayUnits.some(
                          (du) => String(du.unitId) === String(unit.unitId)
                        );
                        const label = unit.abbreviation || unit.unitName;

                        return (
                          <div
                            key={unit.unitId}
                            className="w-[180px] shrink-0"
                          >
                            {isAvailable ? (
                              <div className="flex h-9 w-full items-center rounded-md border border-input bg-background px-3 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  placeholder="Enter quantity"
                                  value={
                                    row.displayQuantities?.[
                                    String(unit.unitId)
                                    ] ?? ""
                                  }
                                  onKeyDown={(e) => {
                                    if (BLOCKED_NUMBER_KEYS.includes(e.key)) {
                                      e.preventDefault();
                                    }
                                  }}
                                  onChange={(e) =>
                                    updateRow(row.key, (current) => ({
                                      ...current,
                                      displayQuantities: {
                                        ...(current.displayQuantities || {}),
                                        [String(unit.unitId)]: e.target.value,
                                      },
                                    }))
                                  }
                                  className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                                />

                                {label && (
                                  <span className="ml-2 w-auto shrink-0 whitespace-nowrap text-xs text-muted-foreground pointer-events-none">
                                    {label}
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
                          value={row.remarks ?? ""}
                          placeholder="Enter remarks..."
                          rows={1}
                          onChange={(e) =>
                            updateRow(row.key, { remarks: e.target.value })
                          }
                          className="min-h-9 resize-y text-xs"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ONE COMMON HORIZONTAL + VERTICAL SCROLLBAR */}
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
          <div className="z-10 w-[76px] shrink-0 border-l bg-card">
            {/* ACTION HEADER */}
            <div className="flex h-[42px] items-center justify-center border-b bg-muted/50 px-2 text-xs font-semibold">
              Action
            </div>

            {/* ACTION BUTTONS - MATCH EXACT INPUT ROW HEIGHT */}
            {form.items.map((row, index) => {
              const isFirst = index === 0;
              const isLast = index === form.items.length - 1;

              return (
                <div
                  key={row.key}
                  className="flex h-[70px] min-h-[70px] max-h-[70px] items-center justify-center gap-1 border-b px-1 last:border-b-0"
                >
                  {index > 0 && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      className="size-7 shrink-0"
                      title="Remove Item"
                      aria-label="Remove item row"
                      onClick={() => removeRow(row.key)}
                    >
                      <Minus className="size-3" />
                    </Button>
                  )}

                  {(isFirst || isLast) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-7 shrink-0"
                      title="Add Item"
                      aria-label="Add item row"
                      onClick={() => addRowAfter(index)}
                    >
                      <Plus className="size-3" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>


      {/* HEADER REMARKS */}
      <div className="space-y-1.5">
        <Label htmlFor="rs-remarks">Remarks</Label>
        <Textarea
          id="rs-remarks"
          rows={3}
          placeholder="Overall remarks or notes for this requisition slip..."
          value={form.remarks ?? ""}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, remarks: e.target.value }))
          }
        />
      </div>
    </div >
  );
}
