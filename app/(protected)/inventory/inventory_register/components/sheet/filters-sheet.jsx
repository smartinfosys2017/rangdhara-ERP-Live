"use client";

import { useEffect, useState } from "react";
import {
  format,
  parseISO,
  startOfDay,
  subDays,
  startOfMonth,
  subMonths,
  endOfMonth,
} from "date-fns";
import { BookmarkPlus, CalendarDays, Search, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { SelectSearch } from "@/components/ui/select-search";

// ======================================================
// HELPERS
// ======================================================

// Works with the common API response shapes.
const getRows = (result) => {
  if (Array.isArray(result)) return result;

  const candidates = [
    result?.data,
    result?.items,
    result?.results,
    result?.records,
    result?.data?.items,
    result?.data?.results,
    result?.data?.records,
    result?.data?.data,
  ];

  return candidates.find(Array.isArray) || [];
};

async function fetchJson(url, fallbackMessage) {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
    },
  });

  const result = await response.json();

  if (!response.ok || result.success === false) {
    throw new Error(result.message || fallbackMessage);
  }

  return result;
}

const toDate = (value) => {
  if (!value) return undefined;

  const parsed = parseISO(value);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const toDateRange = (from, to) => ({
  from: toDate(from),
  to: toDate(to),
});

const toDateString = (date) => (date ? format(date, "yyyy-MM-dd") : "");

const EMPTY_RANGE = { from: undefined, to: undefined };

const getPresetDateRange = (presetKey) => {
  const today = startOfDay(new Date());

  switch (presetKey) {
    case "today":
      return { from: today, to: today };

    case "yesterday": {
      const yesterday = subDays(today, 1);
      return { from: yesterday, to: yesterday };
    }

    case "7d":
      return { from: subDays(today, 6), to: today };

    case "30d":
      return { from: subDays(today, 29), to: today };

    case "thisMonth":
      return { from: startOfMonth(today), to: today };

    case "previousMonth": {
      const previousMonth = subMonths(today, 1);

      return {
        from: startOfMonth(previousMonth),
        to: endOfMonth(previousMonth),
      };
    }

    case "12m":
      return { from: subMonths(today, 12), to: today };

    default:
      return EMPTY_RANGE;
  }
};

const detectDatePreset = (dateRange) => {
  const fromStr = toDateString(dateRange?.from);
  const toStr = toDateString(dateRange?.to);

  if (!fromStr && !toStr) return "any";

  const presets = [
    "today",
    "yesterday",
    "7d",
    "30d",
    "thisMonth",
    "previousMonth",
    "12m",
  ];

  for (const presetKey of presets) {
    const range = getPresetDateRange(presetKey);

    if (
      fromStr === toDateString(range.from) &&
      toStr === toDateString(range.to)
    ) {
      return presetKey;
    }
  }

  return "custom";
};

// ======================================================
// NUMBER RANGE (MIN / MAX)
// ======================================================

const BLOCKED_NUMBER_KEYS = ["e", "E", "+", "-"];

const NumberRangeFilter = ({
  label,
  minValue,
  maxValue,
  setMinValue,
  setMaxValue,
  minPlaceholder,
  maxPlaceholder,
}) => {
  const blockInvalidKeys = (event) => {
    if (BLOCKED_NUMBER_KEYS.includes(event.key)) event.preventDefault();
  };

  const hasRange = minValue !== "" || maxValue !== "";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">{label}</label>

        {hasRange && (
          <button
            type="button"
            onClick={() => {
              setMinValue("");
              setMaxValue("");
            }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder={minPlaceholder}
          value={minValue ?? ""}
          onKeyDown={blockInvalidKeys}
          onChange={(event) => setMinValue(event.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        />

        <input
          type="number"
          inputMode="decimal"
          min={minValue !== "" ? minValue : "0"}
          step="any"
          placeholder={maxPlaceholder}
          value={maxValue ?? ""}
          onKeyDown={blockInvalidKeys}
          onChange={(event) => setMaxValue(event.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        />
      </div>
    </div>
  );
};

// ======================================================
// DATE RANGE FILTER
// ======================================================

const DateRangeFilter = ({ label, date, setDate }) => {
  const [preset, setPreset] = useState(() => detectDatePreset(date));
  const [calendarOpen, setCalendarOpen] = useState(false);

  const today = startOfDay(new Date());
  const previousMonth = subMonths(today, 1);

  useEffect(() => {
    setPreset(detectDatePreset(date));
  }, [date?.from, date?.to]);

  const handlePresetChange = (nextPreset) => {
    if (!nextPreset) return;

    setPreset(nextPreset);

    if (nextPreset === "any") {
      setDate(EMPTY_RANGE);
      setCalendarOpen(false);
      return;
    }

    if (nextPreset === "custom") {
      setCalendarOpen(true);
      return;
    }

    setDate(getPresetDateRange(nextPreset));
    setCalendarOpen(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-mono">{label}</span>

        {(date?.from || date?.to) && (
          <button
            type="button"
            onClick={() => {
              setPreset("any");
              setDate(EMPTY_RANGE);
              setCalendarOpen(false);
            }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <Select value={preset || "any"} onValueChange={handlePresetChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Select date range" />
        </SelectTrigger>

        <SelectContent>
          <SelectItem value="any">Any Time</SelectItem>
          <SelectItem value="today">Today</SelectItem>
          <SelectItem value="yesterday">Yesterday</SelectItem>
          <SelectItem value="7d">Last 7 Days</SelectItem>
          <SelectItem value="30d">Last 30 Days</SelectItem>
          <SelectItem value="thisMonth">
            This Month - {format(today, "MMM")}
          </SelectItem>
          <SelectItem value="previousMonth">
            Previous Month - {format(previousMonth, "MMM")}
          </SelectItem>
          <SelectItem value="12m">Last 12 Months</SelectItem>
          <SelectItem value="custom">Custom</SelectItem>
        </SelectContent>
      </Select>

      <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start gap-2 font-normal"
          >
            <CalendarDays className="size-4 shrink-0" />

            {date?.from ? (
              date?.to ? (
                <span className="truncate">
                  {format(date.from, "LLL dd, y")} -{" "}
                  {format(date.to, "LLL dd, y")}
                </span>
              ) : (
                <span className="truncate">
                  {format(date.from, "LLL dd, y")}
                </span>
              )
            ) : (
              <span className="text-muted-foreground">
                Select custom date range
              </span>
            )}
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="range"
            defaultMonth={date?.from}
            selected={date}
            onSelect={(nextRange) => {
              setDate(nextRange || EMPTY_RANGE);

              setPreset(detectDatePreset(nextRange) || "custom");

              if (nextRange?.from && nextRange?.to) {
                setCalendarOpen(false);
              }
            }}
            numberOfMonths={2}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
};

// ======================================================
// USER FILTER
// ======================================================

const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter((item) => item && item !== "all");
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "all") return [];
    return trimmed
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item && item !== "all");
  }
  return [];
};

const MultiSelectFilter = ({
  label,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  options = [],
  selectedIds = [],
  setSelectedIds,
  getId,
  getLabel,
  disabled = false,
}) => {
  const mappedOptions = options
    .map((item) => {
      const rawId = getId ? getId(item) : item?.value ?? item?.id;
      const value = rawId !== undefined && rawId !== null ? String(rawId) : "";
      const optionLabel = getLabel
        ? getLabel(item)
        : item?.label ?? item?.name ?? "";

      return {
        value,
        label: String(optionLabel || "").trim(),
      };
    })
    .filter((option) => option.value !== "" && option.label !== "");

  const normalized = normalizeMultiValues(selectedIds);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">{label}</label>

        {normalized.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedIds?.([])}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <MultiSelect
        options={mappedOptions}
        value={normalized}
        onValueChange={(next) =>
          setSelectedIds?.(Array.isArray(next) ? next.map(String) : [])
        }
        placeholder={placeholder}
        searchPlaceholder={searchPlaceholder || `Search ${label.toLowerCase()}...`}
        emptyMessage={emptyMessage || `No ${label.toLowerCase()} found.`}
        className="w-full"
        disabled={disabled}
      />
    </div>
  );
};

const UserFilter = ({
  label,
  value = [],
  onChange,
  users = [],
  loading = false,
}) => {
  const options = users.map((user) => ({
    value: String(user.id),
    label: user.name || user.username || "Unknown user",
  }));

  const normalized = normalizeMultiValues(value);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">{label}</label>

        {normalized.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <MultiSelect
        options={options}
        value={normalized}
        onValueChange={(next) =>
          onChange?.(Array.isArray(next) ? next.map(String) : [])
        }
        placeholder={
          loading ? "Loading users..." : `Select ${label}`
        }
        searchPlaceholder="Search users..."
        emptyMessage="No users found."
        className="w-full"
        disabled={loading}
      />
    </div>
  );
};

// ======================================================
// STORE CLIENT FILTERS SHEET
// ======================================================

export function StoreClientFiltersSheet({
  trigger,
  setPagination,

  balanceMin = "",
  setBalanceMin,
  balanceMax = "",
  setBalanceMax,

  restockLevelMin = "",
  setRestockLevelMin,
  restockLevelMax = "",
  setRestockLevelMax,

  selectedGroupIds = [],
  setSelectedGroupIds,

  itemNameFilter = [],
  setItemNameFilter,

  unitIds = [],
  setUnitIds,

  groups: initialGroups = [],
  itemMasterList: initialItems = [],
  units: initialUnits = [],

  addedFrom = "",
  setAddedFrom,
  addedTo = "",
  setAddedTo,

  updatedFrom = "",
  setUpdatedFrom,
  updatedTo = "",
  setUpdatedTo,

  createdBy = "",
  setCreatedBy,
  updatedBy = "",
  setUpdatedBy,

  searchInput = "",
  setSearchInput,
  handleSearch,
  onSaveReportTemplate,
}) {
  const [open, setOpen] = useState(false);

  // ======================================================
  // DROPDOWN DATA
  // ======================================================

  const [groups, setGroups] = useState(initialGroups);
  const [itemMasterList, setItemMasterList] = useState(initialItems);
  const [units, setUnits] = useState(initialUnits);
  const [dropdownLoading, setDropdownLoading] = useState(false);

  // ======================================================
  // USER DATA
  // ======================================================

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // ======================================================
  // DRAFT FILTERS (applied only when "Apply" is pressed)
  // ======================================================

  const [draftGroupIds, setDraftGroupIds] = useState([...selectedGroupIds]);
  const [draftItemNames, setDraftItemNames] = useState([...itemNameFilter]);
  const [draftUnitIds, setDraftUnitIds] = useState([...unitIds]);

  const [draftAddedDate, setDraftAddedDate] = useState(() =>
    toDateRange(addedFrom, addedTo),
  );
  const [draftUpdatedDate, setDraftUpdatedDate] = useState(() =>
    toDateRange(updatedFrom, updatedTo),
  );

  const [draftBalanceMin, setDraftBalanceMin] = useState(balanceMin ?? "");
  const [draftBalanceMax, setDraftBalanceMax] = useState(balanceMax ?? "");

  const [draftRestockLevelMin, setDraftRestockLevelMin] = useState(
    restockLevelMin ?? "",
  );
  const [draftRestockLevelMax, setDraftRestockLevelMax] = useState(
    restockLevelMax ?? "",
  );

  const [draftCreatedBy, setDraftCreatedBy] = useState(() =>
    normalizeMultiValues(createdBy),
  );
  const [draftUpdatedBy, setDraftUpdatedBy] = useState(() =>
    normalizeMultiValues(updatedBy),
  );

  // ======================================================
  // LOAD DROPDOWN DATA
  // ======================================================

  useEffect(() => {
    if (!open) return;

    let active = true;

    const loadDropdowns = async () => {
      try {
        setDropdownLoading(true);

        const [groupResult, itemResult, unitResult] = await Promise.all([
          fetchJson(
            "/api/inventory/item-groups?limit=10000&sort=groupName&dir=asc",
            "Failed to load item groups.",
          ),
          fetchJson(
            "/api/inventory/item-master?limit=10000&sort=ItemName&dir=asc",
            "Failed to load items.",
          ),
          fetchJson(
            "/api/inventory/unit?limit=10000&sort=unitName&dir=asc&status=all",
            "Failed to load units.",
          ),
        ]);

        if (!active) return;

        setGroups(getRows(groupResult));
        setItemMasterList(getRows(itemResult));
        setUnits(getRows(unitResult));
      } catch (error) {
        console.error("STOCK REGISTER DROPDOWN ERROR:", error);
        toast.error(error.message || "Failed to load dropdowns.");
      } finally {
        if (active) setDropdownLoading(false);
      }
    };

    loadDropdowns();

    return () => {
      active = false;
    };
  }, [open]);

  // ======================================================
  // LOAD CREATED BY / UPDATED BY USERS
  // ======================================================

  useEffect(() => {
    if (!open) return;

    let active = true;

    const loadUsers = async () => {
      try {
        setUsersLoading(true);

        const result = await fetchJson(
          "/api/inventory/filter-users",
          "Failed to load users.",
        );

        if (active) setUsers(getRows(result));
      } catch (error) {
        console.error("FILTER USERS ERROR:", error);

        if (active) setUsers([]);
      } finally {
        if (active) setUsersLoading(false);
      }
    };

    loadUsers();

    return () => {
      active = false;
    };
  }, [open]);

  // ======================================================
  // SYNC DRAFTS WITH APPLIED FILTERS WHEN THE SHEET OPENS
  // ======================================================

  useEffect(() => {
    if (!open) return;

    setDraftGroupIds([...selectedGroupIds]);
    setDraftItemNames([...itemNameFilter]);
    setDraftUnitIds([...unitIds]);

    setDraftAddedDate(toDateRange(addedFrom, addedTo));
    setDraftUpdatedDate(toDateRange(updatedFrom, updatedTo));

    setDraftBalanceMin(balanceMin ?? "");
    setDraftBalanceMax(balanceMax ?? "");

    setDraftRestockLevelMin(restockLevelMin ?? "");
    setDraftRestockLevelMax(restockLevelMax ?? "");

    setDraftCreatedBy(normalizeMultiValues(createdBy));
    setDraftUpdatedBy(normalizeMultiValues(updatedBy));
    // Only re-sync when the sheet opens, so typing is never overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ======================================================
  // HELPERS
  // ======================================================

  const resetPagination = () => {
    setPagination?.((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  };

  // Returns an error message, or "" when every draft value is valid.
  const validateDrafts = () => {
    const numericRanges = [
      { min: draftBalanceMin, max: draftBalanceMax, label: "Balance" },
      {
        min: draftRestockLevelMin,
        max: draftRestockLevelMax,
        label: "Restock level",
      },
    ];

    for (const range of numericRanges) {
      const values = [range.min, range.max].filter((v) => v !== "");

      if (values.some((v) => !Number.isFinite(Number(v)))) {
        return `Please enter valid ${range.label.toLowerCase()} values.`;
      }

      if (values.some((v) => Number(v) < 0)) {
        return `${range.label} values cannot be negative.`;
      }

      if (
        range.min !== "" &&
        range.max !== "" &&
        Number(range.min) > Number(range.max)
      ) {
        return `${range.label} minimum cannot be greater than maximum.`;
      }
    }

    const dateRanges = [
      { date: draftAddedDate, label: "Created Date" },
      { date: draftUpdatedDate, label: "Updated Date" },
    ];

    for (const range of dateRanges) {
      if (
        range.date?.from &&
        range.date?.to &&
        range.date.from > range.date.to
      ) {
        return `${range.label}: From date cannot be after To date.`;
      }
    }

    return "";
  };

  // Everything currently selected in the sheet, in the shape the
  // list page and the saved report template both use.
  const buildFilterOptions = () => {
    const search = String(searchInput ?? "").trim();

    return {
      search,
      query: search,

      addedFrom: toDateString(draftAddedDate?.from),
      addedTo: toDateString(draftAddedDate?.to),
      updatedFrom: toDateString(draftUpdatedDate?.from),
      updatedTo: toDateString(draftUpdatedDate?.to),

      groupId: [...draftGroupIds],
      itemId: [...draftItemNames],
      unitId: [...draftUnitIds],

      balanceMin: draftBalanceMin,
      balanceMax: draftBalanceMax,
      restockLevelMin: draftRestockLevelMin,
      restockLevelMax: draftRestockLevelMax,

      createdBy: normalizeMultiValues(draftCreatedBy),
      updatedBy: normalizeMultiValues(draftUpdatedBy),
    };
  };

  // ======================================================
  // SAVE REPORT TEMPLATE
  // ======================================================

  const handleReportTemplate = () => {
    if (typeof onSaveReportTemplate !== "function") {
      console.error("onSaveReportTemplate callback was not provided.");
      return;
    }

    const error = validateDrafts();

    if (error) {
      toast.error(error);
      return;
    }

    onSaveReportTemplate(buildFilterOptions());
    setOpen(false);
  };

  // ======================================================
  // RESET FILTERS
  // ======================================================

  const handleReset = () => {
    setDraftGroupIds([]);
    setDraftItemNames([]);
    setDraftUnitIds([]);

    setDraftAddedDate(EMPTY_RANGE);
    setDraftUpdatedDate(EMPTY_RANGE);

    setDraftBalanceMin("");
    setDraftBalanceMax("");
    setDraftRestockLevelMin("");
    setDraftRestockLevelMax("");

    setDraftCreatedBy([]);
    setDraftUpdatedBy([]);

    setSelectedGroupIds?.([]);
    setItemNameFilter?.([]);
    setUnitIds?.([]);

    setBalanceMin?.("");
    setBalanceMax?.("");

    setRestockLevelMin?.("");
    setRestockLevelMax?.("");

    setAddedFrom?.("");
    setAddedTo?.("");

    setUpdatedFrom?.("");
    setUpdatedTo?.("");

    setCreatedBy?.([]);
    setUpdatedBy?.([]);

    setSearchInput?.("");

    resetPagination();
    setOpen(false);
  };

  // ======================================================
  // APPLY FILTERS
  // ======================================================

  const handleApply = () => {
    const error = validateDrafts();

    if (error) {
      toast.error(error);
      return;
    }

    setSelectedGroupIds?.([...draftGroupIds]);
    setItemNameFilter?.([...draftItemNames]);
    setUnitIds?.([...draftUnitIds]);

    setBalanceMin?.(draftBalanceMin);
    setBalanceMax?.(draftBalanceMax);

    setRestockLevelMin?.(draftRestockLevelMin);
    setRestockLevelMax?.(draftRestockLevelMax);

    setAddedFrom?.(toDateString(draftAddedDate?.from));
    setAddedTo?.(toDateString(draftAddedDate?.to));

    setUpdatedFrom?.(toDateString(draftUpdatedDate?.from));
    setUpdatedTo?.(toDateString(draftUpdatedDate?.to));

    setCreatedBy?.(normalizeMultiValues(draftCreatedBy));
    setUpdatedBy?.(normalizeMultiValues(draftUpdatedBy));

    // Apply the search text typed in the sheet as well.
    if (typeof handleSearch === "function") {
      handleSearch();
    } else {
      resetPagination();
    }

    setOpen(false);
  };

  // ======================================================
  // UI
  // ======================================================

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
          <SheetTitle>Stock Filters</SheetTitle>
        </SheetHeader>

        <SheetBody className="flex-1 min-h-0 overflow-hidden py-0">
          <ScrollArea className="h-full">
            {/* SEARCH */}
            <div className="px-5 pt-5">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                <input
                  type="text"
                  value={searchInput ?? ""}
                  onChange={(event) => setSearchInput?.(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      handleApply();
                    }
                  }}
                  placeholder="Search stock register"
                  className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  autoComplete="off"
                />

                {String(searchInput ?? "").length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchInput?.("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-5 p-5">
              {/* BALANCE RANGE */}
              <NumberRangeFilter
                label="Balance Range"
                minValue={draftBalanceMin}
                maxValue={draftBalanceMax}
                setMinValue={setDraftBalanceMin}
                setMaxValue={setDraftBalanceMax}
                minPlaceholder="Min balance"
                maxPlaceholder="Max balance"
              />

              {/* RESTOCK LEVEL RANGE */}
              <NumberRangeFilter
                label="Restock Level Range"
                minValue={draftRestockLevelMin}
                maxValue={draftRestockLevelMax}
                setMinValue={setDraftRestockLevelMin}
                setMaxValue={setDraftRestockLevelMax}
                minPlaceholder="Min restock"
                maxPlaceholder="Max restock"
              />

              {/* GROUP NAME */}
              <MultiSelectFilter
                label="Group Name"
                placeholder={
                  dropdownLoading ? "Loading groups..." : "All groups"
                }
                searchPlaceholder="Search groups..."
                emptyMessage="No groups found."
                options={groups}
                selectedIds={draftGroupIds}
                setSelectedIds={setDraftGroupIds}
                getId={(item) => String(item.id)}
                getLabel={(item) => item.groupName || "Unnamed group"}
                disabled={dropdownLoading}
              />

              {/* ITEM NAME */}
              <MultiSelectFilter
                label="Item Name"
                placeholder={
                  dropdownLoading ? "Loading items..." : "All items"
                }
                searchPlaceholder="Search items..."
                emptyMessage="No items found."
                options={itemMasterList}
                selectedIds={draftItemNames}
                setSelectedIds={setDraftItemNames}
                getId={(item) => item.id ?? item.ItemMasterid ?? item.itemId}
                getLabel={(item) =>
                  item.ItemName ??
                  item.ItemMasterName ??
                  item.itemName ??
                  item.name ??
                  "Unnamed item"
                }
                disabled={dropdownLoading}
              />

              {/* UNIT */}
              <MultiSelectFilter
                label="Unit"
                placeholder={
                  dropdownLoading ? "Loading units..." : "All units"
                }
                searchPlaceholder="Search units..."
                emptyMessage="No units found."
                options={units}
                selectedIds={draftUnitIds}
                setSelectedIds={setDraftUnitIds}
                getId={(item) => item.id ?? item.Unitid ?? item.unitId}
                getLabel={(item) =>
                  item.UnitName ?? item.unitName ?? item.name ?? "Unnamed unit"
                }
                disabled={dropdownLoading}
              />

              <div className="border-b border-border" />

              {/* CREATED BY */}
              <UserFilter
                label="Created By"
                value={draftCreatedBy}
                onChange={setDraftCreatedBy}
                users={users}
                loading={usersLoading}
              />

              {/* CREATED DATE */}
              <DateRangeFilter
                label="Created Date"
                date={draftAddedDate}
                setDate={setDraftAddedDate}
              />

              {/* UPDATED BY */}
              <UserFilter
                label="Updated By"
                value={draftUpdatedBy}
                onChange={setDraftUpdatedBy}
                users={users}
                loading={usersLoading}
              />

              {/* UPDATED DATE */}
              <DateRangeFilter
                label="Updated Date"
                date={draftUpdatedDate}
                setDate={setDraftUpdatedDate}
              />
            </div>
          </ScrollArea>
        </SheetBody>

        <SheetFooter className="shrink-0 !flex !flex-col !items-stretch !justify-start gap-2.5 border-t border-border bg-background px-5 py-4 !space-x-0">
          <div className="grid w-full grid-cols-2 gap-3">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleReset}
            >
              Reset
            </Button>

            <Button type="button" className="w-full" onClick={handleApply}>
              Apply
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full justify-center gap-2 border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary"
            onClick={handleReportTemplate}
            disabled={!onSaveReportTemplate}
          >
            <BookmarkPlus className="size-4" />
            <span>Save as Report Template</span>
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}