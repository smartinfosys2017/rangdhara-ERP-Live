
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
import { BookmarkPlus, CalendarDays, Info, Search, X, ChevronDown } from 'lucide-react';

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

// ======================================================
// DATE HELPERS
// ======================================================

const toDate = (value) => {
  if (!value) return undefined;

  const parsed = parseISO(value);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const toDateRange = (from, to) => ({
  from: toDate(from),
  to: toDate(to),
});

const toDateString = (date) => date ? format(date, "yyyy-MM-dd") : "";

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
      return { from: subDays(today, 7), to: today };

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
      return { from: undefined, to: undefined };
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
      setDate({ from: undefined, to: undefined });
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
              setDate({ from: undefined, to: undefined });
              setCalendarOpen(false);
            }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      {/* Date Preset Dropdown */}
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

      {/* Custom Calendar */}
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

function NumberRangeFilter({
  label,
  fromLabel,
  toLabel,
  fromValue,
  toValue,
  setFromValue,
  setToValue,
}) {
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
            value={fromValue}
            onChange={(e) => setFromValue(e.target.value)}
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
            value={toValue}
            onChange={(e) => setToValue(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
const UserFilter = ({ label, value, onChange, users }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <span className="text-sm font-medium text-mono">{label}</span>

    <Select value={value || "all"} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder={`Select ${label}`} />
      </SelectTrigger>

      <SelectContent>
        <SelectItem value="all">All</SelectItem>

        {users.map((user) => (
          <SelectItem key={user.id} value={user.id}>
            {user.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

// ======================================================
// MAIN FILTER SHEET
// ======================================================

export function ProductionItemClientFiltersSheet({
  trigger,

  statusFilter = "all",
  setStatusFilter,

  createdFrom = "",
  setCreatedFrom,
  createdTo = "",
  setCreatedTo,

  updatedFrom = "",
  setUpdatedFrom,
  updatedTo = "",
  setUpdatedTo,

  selectedGroupIds = [],
  setSelectedGroupIds,

  restockFilter = "all",
  setRestockFilter,

  createdBy = "",
  setCreatedBy,

  updatedBy = "",
  setUpdatedBy,

  restockLevelMin = "",
  setRestockLevelMin,

  restockLevelMax = "",
  setRestockLevelMax,

  closingBalanceFrom = "",
  setClosingBalanceFrom,

  closingBalanceTo = "",
  setClosingBalanceTo,

  setPagination,
  searchInput,
  setSearchInput,
  handleSearch,
  setSearchQuery,
  onSaveReportTemplate,
}) {
  const [open, setOpen] = useState(false);

  // ======================================================
  // USERS
  // ======================================================

  const [users, setUsers] = useState([]);

  useEffect(() => {
    if (!open) return;

    const fetchUsers = async () => {
      try {
        const response = await fetch("/api/inventory/filter-users");
        const result = await response.json();

        if (response.ok && result.success) {
          setUsers(result.data || []);
        } else {
          console.error("Failed to fetch filter users:", result.message);
        }
      } catch (error) {
        console.error("Error fetching filter users:", error);
      }
    };

    fetchUsers();
  }, [open]);

  // ======================================================
  // GROUP DATA
  // ======================================================

  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);

  // ======================================================
  // DRAFT FILTER STATES
  // ======================================================

  const [draftStatus, setDraftStatus] = useState(statusFilter);

  const [draftCreatedDate, setDraftCreatedDate] = useState(() =>
    toDateRange(createdFrom, createdTo)
  );

  const [draftUpdatedDate, setDraftUpdatedDate] = useState(() =>
    toDateRange(updatedFrom, updatedTo)
  );

  const [draftGroupIds, setDraftGroupIds] = useState(
    selectedGroupIds
  );

  const [draftRestockFilter, setDraftRestockFilter] = useState(
    restockFilter || "all"
  );

  const [draftCreatedBy, setDraftCreatedBy] = useState(createdBy);
  const [draftUpdatedBy, setDraftUpdatedBy] = useState(updatedBy);

  const [draftRestockLevelMin, setDraftRestockLevelMin] = useState(
    restockLevelMin
  );

  const [draftRestockLevelMax, setDraftRestockLevelMax] = useState(
    restockLevelMax
  );

  const [draftClosingBalanceFrom, setDraftClosingBalanceFrom] = useState(
    closingBalanceFrom
  );

  const [draftClosingBalanceTo, setDraftClosingBalanceTo] = useState(
    closingBalanceTo
  );

  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false);

  // ======================================================
  // LOAD GROUP NAMES
  // ======================================================

  useEffect(() => {
    let cancelled = false;

    const loadGroupNames = async () => {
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

        const cleanGroups = groupList.filter((group) => {
          const id = group.id ?? group._id ?? group.groupId;
          const name =
            typeof group.groupName === "string" ? group.groupName.trim() : "";
          return id != null && name.length > 0;
        });

        // Production groups + all of their descendants
        const productionIds = new Set(
          cleanGroups
            .filter((group) => group.isProduction)
            .map((group) => String(group.id ?? group._id ?? group.groupId))
        );

        let foundMore = true;
        while (foundMore) {
          foundMore = false;
          for (const group of cleanGroups) {
            const id = String(group.id ?? group._id ?? group.groupId);
            if (
              group.parentId &&
              productionIds.has(String(group.parentId)) &&
              !productionIds.has(id)
            ) {
              productionIds.add(id);
              foundMore = true;
            }
          }
        }

        const uniqueGroups = [
          ...new Map(
            cleanGroups
              .filter((group) =>
                productionIds.has(String(group.id ?? group._id ?? group.groupId))
              )
              .map((group) => {
                const id = group.id ?? group._id ?? group.groupId;
                return [String(id), { id, groupName: group.groupName.trim() }];
              })
          ).values(),
        ].sort((a, b) => a.groupName.localeCompare(b.groupName));

        if (!cancelled) setGroups(uniqueGroups);

        if (!cancelled) {
          setGroups(uniqueGroups);
        }
      } catch (error) {
        console.error("LOAD GROUP NAMES ERROR:", error);

        if (!cancelled) {
          setGroups([]);
        }
      } finally {
        if (!cancelled) {
          setGroupsLoading(false);
        }
      }
    };

    loadGroupNames();

    return () => {
      cancelled = true;
    };
  }, []);

  // ======================================================
  // REFRESH DRAFT FILTERS WHEN SHEET OPENS
  // ======================================================

  useEffect(() => {
    if (!open) return;

    setDraftStatus(statusFilter || "all");

    setDraftCreatedDate(
      toDateRange(createdFrom, createdTo)
    );

    setDraftUpdatedDate(
      toDateRange(updatedFrom, updatedTo)
    );

    setDraftGroupIds(
      Array.isArray(selectedGroupIds)
        ? [...selectedGroupIds]
        : []
    );

    setDraftRestockFilter(restockFilter || "all");

    setDraftCreatedBy(createdBy || "");
    setDraftUpdatedBy(updatedBy || "");

    setDraftRestockLevelMin(restockLevelMin ?? "");
    setDraftRestockLevelMax(restockLevelMax ?? "");

    setDraftClosingBalanceFrom(closingBalanceFrom ?? "");
    setDraftClosingBalanceTo(closingBalanceTo ?? "");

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
  // RESET FILTERS
  // ======================================================

  const handleReset = () => {
    setDraftStatus("all");
    setStatusFilter?.("all");

    setDraftCreatedDate({
      from: undefined,
      to: undefined,
    });

    setCreatedFrom?.("");
    setCreatedTo?.("");

    setDraftUpdatedDate({
      from: undefined,
      to: undefined,
    });

    setUpdatedFrom?.("");
    setUpdatedTo?.("");

    setDraftGroupIds([]);
    setSelectedGroupIds?.([]);

    setDraftRestockFilter("all");
    setRestockFilter?.("all");

    setDraftCreatedBy("");
    setCreatedBy?.("");

    setDraftUpdatedBy("");
    setUpdatedBy?.("");

    setDraftRestockLevelMin("");
    setDraftRestockLevelMax("");
    setRestockLevelMin?.("");
    setRestockLevelMax?.("");

    setDraftClosingBalanceFrom("");
    setDraftClosingBalanceTo("");
    setClosingBalanceFrom?.("");
    setClosingBalanceTo?.("");

    setGroupDropdownOpen(false);
    setSearchInput("");
    resetPagination();
    setOpen(false);
  };

  // ======================================================
  // APPLY FILTERS
  // ======================================================

  const handleApply = () => {
    if (
      draftRestockLevelMin !== "" &&
      draftRestockLevelMax !== "" &&
      Number(draftRestockLevelMin) > Number(draftRestockLevelMax)
    ) {
      return;
    }

    if (
      draftClosingBalanceFrom !== "" &&
      draftClosingBalanceTo !== "" &&
      Number(draftClosingBalanceFrom) >
      Number(draftClosingBalanceTo)
    ) {
      return;
    }

    setStatusFilter?.(draftStatus || "all");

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

    setSelectedGroupIds?.(draftGroupIds);

    setRestockFilter?.(draftRestockFilter || "all");

    setCreatedBy?.(draftCreatedBy);
    setUpdatedBy?.(draftUpdatedBy);

    setRestockLevelMin?.(draftRestockLevelMin);
    setRestockLevelMax?.(draftRestockLevelMax);

    setClosingBalanceFrom?.(draftClosingBalanceFrom);
    setClosingBalanceTo?.(draftClosingBalanceTo);

    resetPagination();
    setOpen(false);
  };
  const handleReportTemplate = () => {
    const draftFilters = {
      search: searchInput?.trim() || "",
      query: searchInput?.trim() || "",
      status: draftStatus || "all",
      createdFrom: toDateString(draftCreatedDate?.from),
      createdTo: toDateString(draftCreatedDate?.to),
      updatedFrom: toDateString(draftUpdatedDate?.from),
      updatedTo: toDateString(draftUpdatedDate?.to),
      createdBy: draftCreatedBy === "all" ? "" : draftCreatedBy,
      updatedBy: draftUpdatedBy === "all" ? "" : draftUpdatedBy,
      groupIds: draftGroupIds,
      restockFilter: draftRestockFilter || "all",
      restockLevelMin: draftRestockLevelMin,
      restockLevelMax: draftRestockLevelMax,
      closingBalanceFrom: draftClosingBalanceFrom,
      closingBalanceTo: draftClosingBalanceTo,
    };

    setOpen(false);
    onSaveReportTemplate?.(draftFilters);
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
        return exists ? previous : [...previous, groupId];
      }

      return previous.filter(
        (id) => String(id) !== String(groupId)
      );
    });
  };

  // ======================================================
  // RENDER
  // ======================================================

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
          <SheetTitle>Filter Production Item </SheetTitle>
        </SheetHeader>

        <SheetBody className="flex-1 min-h-0 overflow-hidden py-0">
          <ScrollArea className="h-full">
            {/* SEARCH */}
            <div className="px-5 pt-5">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                <input
                  type="text"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      handleSearch(event);
                      setOpen(false);
                    }
                  }}
                  placeholder="Search production item"
                  className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  autoComplete="off"
                />

                {searchInput.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchInput("");
                      setOpen(false);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>
            {/* STATUS */}
            <div className="space-y-3 px-5 pt-5">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium">Status</span>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="Status filter information"
                      className="inline-flex"
                    >
                      <Info className="size-4 text-muted-foreground" />
                    </button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>Filter production item by status.</p>
                  </TooltipContent>
                </Tooltip>
              </div>

              <ToggleGroup
                type="single"
                variant="outline"
                value={draftStatus}
                onValueChange={(value) => {
                  if (value) setDraftStatus(value);
                }}
                className="grid grid-cols-3"
              >
                <ToggleGroupItem value="all">All</ToggleGroupItem>
                <ToggleGroupItem value="active">Active</ToggleGroupItem>
                <ToggleGroupItem value="inactive">Inactive</ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="my-5 border-b border-border" />

            {/* APPLICABLE FOR RESTOCK LEVEL */}
            <div className="space-y-3 px-5">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium">
                  Applicable for Restock Level
                </span>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="Restock level filter information"
                      className="inline-flex"
                    >
                      <Info className="size-4 text-muted-foreground" />
                    </button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>
                      Filter production item by restock level applicability.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>

              <ToggleGroup
                type="single"
                variant="outline"
                value={draftRestockFilter}
                onValueChange={(value) => {
                  if (value) setDraftRestockFilter(value);
                }}
                className="grid grid-cols-3"
              >
                <ToggleGroupItem value="all">All</ToggleGroupItem>
                <ToggleGroupItem value="true">Yes</ToggleGroupItem>
                <ToggleGroupItem value="false">No</ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="my-5 border-b border-border" />

            {/* GROUP NAME */}
            <div className="space-y-2 px-5">
              <Label>Group Name</Label>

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
                  <span>
                    {draftGroupIds.length > 0
                      ? `${draftGroupIds.length} group(s) selected`
                      : "All groups"}
                  </span>

                  <ChevronDown
                    className={`ml-2 size-4 transition-transform ${groupDropdownOpen ? "rotate-180" : ""
                      }`}
                  />
                </Button>

                {groupDropdownOpen && (
                  <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-border bg-background p-2 shadow-md">
                    {groupsLoading ? (
                      <p className="p-2 text-sm text-muted-foreground">
                        Loading groups...
                      </p>
                    ) : groups.length === 0 ? (
                      <p className="p-2 text-sm text-muted-foreground">
                        No groups available. Check the API response.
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
                            key={String(group.id)}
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

            {/* RESTOCK LEVEL RANGE */}
            <NumberRangeFilter
              label="Restock Level Range"
              fromLabel="Minimum"
              toLabel="Maximum"
              fromValue={draftRestockLevelMin}
              toValue={draftRestockLevelMax}
              setFromValue={setDraftRestockLevelMin}
              setToValue={setDraftRestockLevelMax}
            />

            <div className="my-5 border-b border-border" />

            {/* CLOSING BALANCE RANGE */}
            <NumberRangeFilter
              label="Closing Balance"
              fromLabel="From"
              toLabel="To"
              fromValue={draftClosingBalanceFrom}
              toValue={draftClosingBalanceTo}
              setFromValue={setDraftClosingBalanceFrom}
              setToValue={setDraftClosingBalanceTo}
            />

            <div className="my-5 border-b border-border" />

            {/* DATE FILTERS */}
            <div className="space-y-5 pb-5">
              <DateRangeFilter
                label="Created Date"
                date={draftCreatedDate}
                setDate={setDraftCreatedDate}
              />
              {/* CREATED BY */}
              <UserFilter
                id="createdByFilter"
                label="Created By"
                placeholder="Select creator"
                value={draftCreatedBy}
                onChange={setDraftCreatedBy}
                users={users}
              />

            </div>

            <div className="my-5 border-b border-border" />

            <DateRangeFilter
              label="Updated Date"
              date={draftUpdatedDate}
              setDate={setDraftUpdatedDate}
            />

            {/* UPDATED BY */}
            <UserFilter
              id="updatedByFilter"
              label="Updated By"
              placeholder="Select updater"
              value={draftUpdatedBy}
              onChange={setDraftUpdatedBy}
              users={users}
            />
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

            <Button type="button" className="w-full" onClick={handleApply}>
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