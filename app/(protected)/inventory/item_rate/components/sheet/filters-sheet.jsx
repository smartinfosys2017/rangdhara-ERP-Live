"use client";

import { useEffect, useState } from "react";
import {
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  endOfMonth,
  subDays,
  subMonths,
} from "date-fns";
import {
  BookmarkPlus,
  CalendarDays,
  ChevronDown,
  Info,
  Search,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { MultiSelect } from "@/components/ui/multi-select";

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

// ======================================================
// DATE HELPERS
// ======================================================

const toDate = (value) => {
  if (!value) return undefined;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value;
  }

  const parsed = parseISO(String(value));

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const toDateRange = (from, to) => ({
  from: toDate(from),
  to: toDate(to),
});

const toDateString = (date) =>
  date ? format(date, "yyyy-MM-dd") : "";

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
      return {
        from: startOfMonth(subMonths(today, 11)),
        to: today,
      };

    default:
      return {
        from: undefined,
        to: undefined,
      };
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
// DATE RANGE FILTER
// ======================================================

const DateRangeFilter = ({ label, date, setDate }) => {
  const [preset, setPreset] = useState(() =>
    detectDatePreset(date)
  );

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
      setDate({
        from: undefined,
        to: undefined,
      });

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
    <div className="flex flex-col gap-2.5 px-5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-mono">
          {label}
        </span>

        {(date?.from || date?.to) && (
          <button
            type="button"
            onClick={() => {
              setPreset("any");
              setDate({
                from: undefined,
                to: undefined,
              });
              setCalendarOpen(false);
            }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <Select
        value={preset || "any"}
        onValueChange={handlePresetChange}
      >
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

      <Popover
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
      >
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

        <PopoverContent
          className="w-auto p-0"
          align="start"
        >
          <Calendar
            mode="range"
            defaultMonth={date?.from}
            selected={date}
            onSelect={(nextRange) => {
              setDate(
                nextRange || {
                  from: undefined,
                  to: undefined,
                }
              );

              setPreset(
                detectDatePreset(nextRange) || "custom"
              );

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
// NUMBER RANGE FILTER
// ======================================================

const NumberRangeFilter = ({
  label,
  fromLabel,
  toLabel,
  fromValue,
  toValue,
  setFromValue,
  setToValue,
}) => {
  return (
    <div className="space-y-3 px-5">
      <Label>{label}</Label>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">
            {fromLabel}
          </Label>

          <Input
            type="number"
            min="0"
            step="any"
            placeholder={fromLabel}
            value={fromValue ?? ""}
            onChange={(event) =>
              setFromValue(event.target.value)
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">
            {toLabel}
          </Label>

          <Input
            type="number"
            min="0"
            step="any"
            placeholder={toLabel}
            value={toValue ?? ""}
            onChange={(event) =>
              setToValue(event.target.value)
            }
          />
        </div>
      </div>
    </div>
  );
};

// ======================================================
// USER FILTER
// ======================================================

const UserFilter = ({
  label,
  value = [],
  onChange,
  users = [],
}) => {
  const options = users.map((user) => ({
    value: String(user.id),
    label: user.name || user.email || String(user.id),
  }));

  return (
    <div className="flex flex-col gap-2.5 px-5">
      <span className="text-sm font-medium text-mono">
        {label}
      </span>

      <MultiSelect
        options={options}
        value={normalizeMultiValues(value)}
        onValueChange={(values) =>
          onChange?.(Array.isArray(values) ? values.map(String) : [])
        }
        placeholder={`Select ${label}`}
        searchPlaceholder={`Search ${label.toLowerCase()}...`}
        emptyMessage="No users found."
        className="w-full"
      />
    </div>
  );
};

// ======================================================
// MAIN ITEM RATE FILTER SHEET
// ======================================================

export function StoreClientFiltersSheet({
  trigger,

  // Item Group
  selectedGroupIds = [],
  setSelectedGroupIds,

  // Rate range
  rateMin = "",
  setRateMin,
  rateMax = "",
  setRateMax,

  // Applicable From Date
  applicableFromDate = "",
  setApplicableFromDate,
  applicableFromDateTo = "",
  setApplicableFromDateTo,

  // Applicable To Date
  applicableToDate = "",
  setApplicableToDate,
  applicableToDateTo = "",
  setApplicableToDateTo,

  // Created Date
  createdFrom = "",
  setCreatedFrom,
  createdTo = "",
  setCreatedTo,

  // Updated Date
  updatedFrom = "",
  setUpdatedFrom,
  updatedTo = "",
  setUpdatedTo,

  // Users
  createdBy = "",
  setCreatedBy,
  updatedBy = "",
  setUpdatedBy,

  // Search
  searchInput = "",
  setSearchInput,
  handleSearch,
  setPagination,
  setSearchQuery,

  // Report template
  onSaveReportTemplate,
}) {
  const [open, setOpen] = useState(false);

  // ======================================================
  // USERS
  // ======================================================

  const [users, setUsers] = useState([]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const fetchUsers = async () => {
      try {
        const response = await fetch(
          "/api/inventory/filter-users",
          {
            method: "GET",
            credentials: "same-origin",
            headers: {
              Accept: "application/json",
            },
          }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Failed to fetch users"
          );
        }

        if (!cancelled) {
          setUsers(
            Array.isArray(result.data) ? result.data : []
          );
        }
      } catch (error) {
        console.error("Failed to fetch filter users:", error);

        if (!cancelled) {
          setUsers([]);
        }
      }
    };

    fetchUsers();

    return () => {
      cancelled = true;
    };
  }, [open]);

  // ======================================================
  // ITEM GROUPS
  // ======================================================

  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadGroups = async () => {
      setGroupsLoading(true);

      try {
        const response = await fetch(
          "/api/inventory/item-groups?limit=10000&sort=GroupName&dir=asc&status=active",
          {
            method: "GET",
            credentials: "same-origin",
            headers: {
              Accept: "application/json",
            },
          }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || "Failed to load item groups"
          );
        }

        const groupList = Array.isArray(result.data)
          ? result.data
          : Array.isArray(result.data?.groups)
            ? result.data.groups
            : Array.isArray(result.groups)
              ? result.groups
              : [];

        const uniqueGroups = [
          ...new Map(
            groupList
              .filter((group) => {
                const id =
                  group.id ??
                  group._id ??
                  group.groupId;

                const name =
                  typeof group.groupName === "string"
                    ? group.groupName.trim()
                    : "";

                return id != null && name.length > 0;
              })
              .map((group) => {
                const id =
                  group.id ??
                  group._id ??
                  group.groupId;

                return [
                  String(id),
                  {
                    id: String(id),
                    groupName: group.groupName.trim(),
                  },
                ];
              })
          ).values(),
        ].sort((a, b) =>
          a.groupName.localeCompare(b.groupName)
        );

        if (!cancelled) {
          setGroups(uniqueGroups);
        }
      } catch (error) {
        console.error("LOAD ITEM GROUPS ERROR:", error);

        if (!cancelled) {
          setGroups([]);
        }
      } finally {
        if (!cancelled) {
          setGroupsLoading(false);
        }
      }
    };

    loadGroups();

    return () => {
      cancelled = true;
    };
  }, []);

  // ======================================================
  // DRAFT FILTER STATES
  // ======================================================

  const [draftGroupIds, setDraftGroupIds] = useState(
    selectedGroupIds
  );

  const [draftRateMin, setDraftRateMin] = useState(rateMin ?? "");
  const [draftRateMax, setDraftRateMax] = useState(rateMax ?? "");

  const [draftApplicableFromDate, setDraftApplicableFromDate] =
    useState(() =>
      toDateRange(
        applicableFromDate,
        applicableFromDateTo
      )
    );

  const [draftApplicableToDate, setDraftApplicableToDate] =
    useState(() =>
      toDateRange(
        applicableToDate,
        applicableToDateTo
      )
    );

  const [draftCreatedDate, setDraftCreatedDate] = useState(
    () => toDateRange(createdFrom, createdTo)
  );

  const [draftUpdatedDate, setDraftUpdatedDate] = useState(
    () => toDateRange(updatedFrom, updatedTo)
  );

  const [draftCreatedBy, setDraftCreatedBy] = useState(() =>
    normalizeMultiValues(createdBy),
  );

  const [draftUpdatedBy, setDraftUpdatedBy] = useState(() =>
    normalizeMultiValues(updatedBy),
  );

  const [groupDropdownOpen, setGroupDropdownOpen] =
    useState(false);

  // ======================================================
  // REFRESH DRAFT FILTERS WHEN SHEET OPENS
  // ======================================================

  useEffect(() => {
    if (!open) return;

    setDraftGroupIds(
      Array.isArray(selectedGroupIds)
        ? [...selectedGroupIds]
        : []
    );

    setDraftRateMin(rateMin ?? "");
    setDraftRateMax(rateMax ?? "");

    setDraftApplicableFromDate(
      toDateRange(
        applicableFromDate,
        applicableFromDateTo
      )
    );

    setDraftApplicableToDate(
      toDateRange(
        applicableToDate,
        applicableToDateTo
      )
    );

    setDraftCreatedDate(
      toDateRange(createdFrom, createdTo)
    );

    setDraftUpdatedDate(
      toDateRange(updatedFrom, updatedTo)
    );

    setDraftCreatedBy(normalizeMultiValues(createdBy));
    setDraftUpdatedBy(normalizeMultiValues(updatedBy));

    setGroupDropdownOpen(false);
  }, [open]);

  // ======================================================
  // RESET PAGINATION
  // ======================================================

  const resetPagination = () => {
    setPagination?.((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  };

  // ======================================================
  // SEARCH
  // ======================================================

  const handleSearchChange = (value) => {
    setSearchInput?.(value);
  };

  const clearSearch = () => {
    setSearchInput?.("");
    setSearchQuery?.("");
    resetPagination();
  };

  // ======================================================
  // GROUP SELECTION
  // ======================================================

  const toggleGroup = (groupId, checked) => {
    setDraftGroupIds((previous) => {
      const exists = previous.some(
        (id) => String(id) === String(groupId)
      );

      if (checked) {
        return exists
          ? previous
          : [...previous, groupId];
      }

      return previous.filter(
        (id) => String(id) !== String(groupId)
      );
    });
  };

  // ======================================================
  // RESET FILTERS
  // ======================================================

  const handleReset = () => {
    setDraftGroupIds([]);
    setSelectedGroupIds?.([]);

    setDraftRateMin("");
    setDraftRateMax("");
    setRateMin?.("");
    setRateMax?.("");

    setDraftApplicableFromDate({
      from: undefined,
      to: undefined,
    });

    setDraftApplicableToDate({
      from: undefined,
      to: undefined,
    });

    setApplicableFromDate?.("");
    setApplicableFromDateTo?.("");
    setApplicableToDate?.("");
    setApplicableToDateTo?.("");

    setDraftCreatedDate({
      from: undefined,
      to: undefined,
    });

    setDraftUpdatedDate({
      from: undefined,
      to: undefined,
    });

    setCreatedFrom?.("");
    setCreatedTo?.("");
    setUpdatedFrom?.("");
    setUpdatedTo?.("");

    setDraftCreatedBy([]);
    setDraftUpdatedBy([]);

    setCreatedBy?.([]);
    setUpdatedBy?.([]);

    setSearchInput?.("");
    setSearchQuery?.("");

    setGroupDropdownOpen(false);
    resetPagination();
    setOpen(false);
  };

  // ======================================================
  // APPLY FILTERS
  // ======================================================

  const handleApply = () => {
    if (
      draftRateMin !== "" &&
      draftRateMax !== "" &&
      Number(draftRateMin) > Number(draftRateMax)
    ) {
      return;
    }

    setSelectedGroupIds?.(draftGroupIds);

    setRateMin?.(draftRateMin);
    setRateMax?.(draftRateMax);

    setApplicableFromDate?.(
      toDateString(draftApplicableFromDate?.from)
    );

    setApplicableFromDateTo?.(
      toDateString(draftApplicableFromDate?.to)
    );

    setApplicableToDate?.(
      toDateString(draftApplicableToDate?.from)
    );

    setApplicableToDateTo?.(
      toDateString(draftApplicableToDate?.to)
    );

    setCreatedFrom?.(
      toDateString(draftCreatedDate?.from)
    );

    setCreatedTo?.(
      toDateString(draftCreatedDate?.to)
    );

    setUpdatedFrom?.(
      toDateString(draftUpdatedDate?.from)
    );

    setUpdatedTo?.(
      toDateString(draftUpdatedDate?.to)
    );

    setCreatedBy?.(normalizeMultiValues(draftCreatedBy));

    setUpdatedBy?.(normalizeMultiValues(draftUpdatedBy));

    resetPagination();
    setOpen(false);
  };

  // ======================================================
  // SAVE REPORT TEMPLATE
  // ======================================================

  const handleReportTemplate = () => {
    const draftFilters = {
      search: String(searchInput ?? "").trim(),

      groupIds: draftGroupIds,

      rateMin: draftRateMin,
      rateMax: draftRateMax,

      applicableFromDate: toDateString(
        draftApplicableFromDate?.from
      ),

      applicableFromDateTo: toDateString(
        draftApplicableFromDate?.to
      ),

      applicableToDate: toDateString(
        draftApplicableToDate?.from
      ),

      applicableToDateTo: toDateString(
        draftApplicableToDate?.to
      ),

      createdFrom: toDateString(
        draftCreatedDate?.from
      ),

      createdTo: toDateString(
        draftCreatedDate?.to
      ),

      updatedFrom: toDateString(
        draftUpdatedDate?.from
      ),

      updatedTo: toDateString(
        draftUpdatedDate?.to
      ),

      createdBy: normalizeMultiValues(draftCreatedBy),

      updatedBy: normalizeMultiValues(draftUpdatedBy),
    };

    setOpen(false);
    onSaveReportTemplate?.(draftFilters);
  };

  // ======================================================
  // RENDER
  // ======================================================

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger}
      </SheetTrigger>

      <SheetContent
        className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5"
      >
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
          <SheetTitle>Filter Item Rate</SheetTitle>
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
                  onChange={(event) =>
                    handleSearchChange(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      handleSearch?.(event);
                      resetPagination();
                      setOpen(false);
                    }
                  }}
                  placeholder="Search item rate"
                  className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  autoComplete="off"
                />

                {Boolean(String(searchInput ?? "").length) && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={clearSearch}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="my-5 border-b border-border" />

            {/* ITEM GROUP */}
            <div className="space-y-2 px-5">
              <div className="flex items-center gap-1">
                <Label>Item Group</Label>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="Item group filter information"
                      className="inline-flex"
                    >
                      <Info className="size-4 text-muted-foreground" />
                    </button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>Filter item rates by item group.</p>
                  </TooltipContent>
                </Tooltip>
              </div>

              <div className="relative">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-between font-normal"
                  onClick={() =>
                    setGroupDropdownOpen((previous) => !previous)
                  }
                  aria-expanded={groupDropdownOpen}
                >
                  <span className="truncate">
                    {draftGroupIds.length > 0
                      ? `${draftGroupIds.length} group(s) selected`
                      : "All item groups"}
                  </span>

                  <ChevronDown
                    className={`ml-2 size-4 shrink-0 transition-transform ${
                      groupDropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </Button>

                {groupDropdownOpen && (
                  <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-border bg-background p-2 shadow-md">
                    {groupsLoading ? (
                      <p className="p-2 text-sm text-muted-foreground">
                        Loading item groups...
                      </p>
                    ) : groups.length === 0 ? (
                      <p className="p-2 text-sm text-muted-foreground">
                        No item groups available.
                      </p>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="mb-1 w-full justify-start"
                          onClick={() => setDraftGroupIds([])}
                        >
                          Clear selection
                        </Button>

                        {groups.map((group) => (
                          <label
                            key={group.id}
                            className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm hover:bg-muted"
                          >
                            <Checkbox
                              checked={draftGroupIds.some(
                                (id) =>
                                  String(id) === String(group.id)
                              )}
                              onCheckedChange={(checked) =>
                                toggleGroup(
                                  group.id,
                                  checked === true
                                )
                              }
                            />

                            <span className="min-w-0 break-words">
                              {group.groupName}
                            </span>
                          </label>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="my-5 border-b border-border" />

            {/* RATE RANGE */}
            <NumberRangeFilter
              label="Rate Range"
              fromLabel="Minimum Rate"
              toLabel="Maximum Rate"
              fromValue={draftRateMin}
              toValue={draftRateMax}
              setFromValue={setDraftRateMin}
              setToValue={setDraftRateMax}
            />

            <div className="my-5 border-b border-border" />

            {/* APPLICABLE FROM DATE */}
            <DateRangeFilter
              label="Applicable From Date"
              date={draftApplicableFromDate}
              setDate={setDraftApplicableFromDate}
            />

            <div className="my-5 border-b border-border" />

            {/* APPLICABLE TO DATE */}
            <DateRangeFilter
              label="Applicable To Date"
              date={draftApplicableToDate}
              setDate={setDraftApplicableToDate}
            />

            <div className="my-5 border-b border-border" />

            {/* CREATED DATE */}
            <DateRangeFilter
              label="Created Date"
              date={draftCreatedDate}
              setDate={setDraftCreatedDate}
            />

            <div className="my-5 border-b border-border" />

            {/* CREATED BY */}
            <UserFilter
              label="Created By"
              value={draftCreatedBy}
              onChange={setDraftCreatedBy}
              users={users}
            />

            <div className="my-5 border-b border-border" />

            {/* UPDATED DATE */}
            <DateRangeFilter
              label="Updated Date"
              date={draftUpdatedDate}
              setDate={setDraftUpdatedDate}
            />

            <div className="my-5 border-b border-border" />

            {/* UPDATED BY */}
            <UserFilter
              label="Updated By"
              value={draftUpdatedBy}
              onChange={setDraftUpdatedBy}
              users={users}
            />

            <div className="h-5" />
          </ScrollArea>
        </SheetBody>

        {/* FOOTER */}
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

            <Button
              type="button"
              className="w-full"
              onClick={handleApply}
            >
              Apply
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full justify-center gap-2 border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary"
            onClick={handleReportTemplate}
          >
            <BookmarkPlus className="size-4" />
            <span>Save as Report Template</span>
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}