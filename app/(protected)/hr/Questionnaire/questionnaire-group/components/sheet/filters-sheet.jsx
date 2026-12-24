"use client";

import { useEffect, useMemo, useState } from "react";
import {
  endOfMonth,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from "date-fns";
import { CalendarDays, Info, Search, X } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { MultiSelect } from "@/components/ui/multi-select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { normalizeMultiValues } from "../questionnaire-group-utils";

// ======================================================
// DATE PRESET HELPERS (matching /hr/setup/holiday)
// ======================================================

const DATE_PRESETS = [
  "today",
  "yesterday",
  "7d",
  "30d",
  "thisMonth",
  "previousMonth",
  "12m",
];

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

  for (const presetKey of DATE_PRESETS) {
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
// SUB-COMPONENTS
// ======================================================

/**
 * Date range filter with preset dropdown and custom calendar picker.
 */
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
        <span className="text-sm font-medium text-mono">{label}</span>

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

      {/* Preset Dropdown */}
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

      {/* Custom Date Range Calendar */}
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
              setDate(nextRange || { from: undefined, to: undefined });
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

/**
 * Multi-select user filter with options sorted alphabetically.
 */
const UserFilter = ({ label, value = [], onChange, users = [] }) => {
  const options = useMemo(
    () =>
      users
        .map((user) => ({
          value: String(user.id),
          label: user.name || user.email || String(user.id),
        }))
        .sort((a, b) =>
          a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
        ),
    [users],
  );

  return (
    <div className="flex flex-col gap-2.5 px-5">
      <span className="text-sm font-medium text-mono">{label}</span>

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
// MAIN FILTER SHEET
// ======================================================

export function QuestionnaireGroupFiltersSheet({
  trigger,
  statusFilter,
  setStatusFilter,
  createdFrom,
  setCreatedFrom,
  createdTo,
  setCreatedTo,
  updatedFrom,
  setUpdatedFrom,
  updatedTo,
  setUpdatedTo,
  createdByFilter,
  setCreatedByFilter,
  updatedByFilter,
  setUpdatedByFilter,
  searchInput = "",
  setSearchInput,
  setSearchQuery,
  handleSearch,
  onFiltersChange,
}) {
  const [open, setOpen] = useState(false);
  const [users, setUsers] = useState([]);

  const [draftStatus, setDraftStatus] = useState(statusFilter || "all");
  const [createdDate, setCreatedDate] = useState(() =>
    toDateRange(createdFrom, createdTo),
  );
  const [updatedDate, setUpdatedDate] = useState(() =>
    toDateRange(updatedFrom, updatedTo),
  );
  const [draftCreatedBy, setDraftCreatedBy] = useState(() =>
    normalizeMultiValues(createdByFilter),
  );
  const [draftUpdatedBy, setDraftUpdatedBy] = useState(() =>
    normalizeMultiValues(updatedByFilter),
  );

  // Load filter users when sheet opens
  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const fetchUsers = async () => {
      try {
        const response = await apiFetch("/api/inventory/filter-users", {
          cache: "no-store",
        });
        const result = await response.json();

        if (!cancelled && response.ok && result.success) {
          setUsers(
            (result.data || [])
              .map((user) => ({ ...user, id: String(user.id) }))
              .sort((a, b) =>
                String(a.name || a.email || "").localeCompare(
                  String(b.name || b.email || ""),
                  undefined,
                  { sensitivity: "base" },
                ),
              ),
          );
        }
      } catch (error) {
        console.error(
          "Error fetching questionnaire group filter users:",
          error,
        );
      }
    };

    void fetchUsers();

    return () => {
      cancelled = true;
    };
  }, [open]);

  // Synchronize draft values whenever sheet opens or filters change externally
  useEffect(() => {
    if (!open) return;

    setDraftStatus(statusFilter || "all");
    setCreatedDate(toDateRange(createdFrom, createdTo));
    setUpdatedDate(toDateRange(updatedFrom, updatedTo));
    setDraftCreatedBy(normalizeMultiValues(createdByFilter));
    setDraftUpdatedBy(normalizeMultiValues(updatedByFilter));
  }, [
    open,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const handleReset = () => {
    setDraftStatus("all");
    setCreatedDate({ from: undefined, to: undefined });
    setUpdatedDate({ from: undefined, to: undefined });
    setDraftCreatedBy([]);
    setDraftUpdatedBy([]);

    setStatusFilter("all");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setCreatedByFilter([]);
    setUpdatedByFilter([]);
    setSearchInput?.("");
    setSearchQuery?.("");
    handleSearch?.("");
    onFiltersChange?.();
    setOpen(false);
  };

  const handleApply = () => {
    setStatusFilter(draftStatus || "all");
    setCreatedFrom(toDateString(createdDate?.from));
    setCreatedTo(toDateString(createdDate?.to));
    setUpdatedFrom(toDateString(updatedDate?.from));
    setUpdatedTo(toDateString(updatedDate?.to));
    setCreatedByFilter(normalizeMultiValues(draftCreatedBy));
    setUpdatedByFilter(normalizeMultiValues(draftUpdatedBy));
    setSearchQuery?.((searchInput || "").trim());
    handleSearch?.(searchInput || "");
    onFiltersChange?.();
    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
          <SheetTitle>Filter Questionnaire Groups</SheetTitle>
        </SheetHeader>

        <SheetBody className="flex-1 min-h-0 overflow-hidden py-0">
          <ScrollArea className="h-full">
            {/* Search */}
            <div className="px-5 pt-5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <input
                    type="text"
                    value={searchInput ?? ""}
                    onChange={(event) => setSearchInput?.(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleApply();
                      }
                    }}
                    placeholder="Search questionnaire group"
                    className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    autoComplete="off"
                  />

                  {(searchInput ?? "").length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setSearchInput?.("");
                        setSearchQuery?.("");
                        handleSearch?.("");
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      aria-label="Search questionnaire group info"
                    >
                      <Info className="size-4" />
                    </Button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>Search by group name or description.</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            {/* Status Filter */}
            <div className="space-y-4 px-5 pt-5">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium">Status</span>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="size-4 text-muted-foreground" />
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>Filter questionnaire groups by status.</p>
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

            {/* Created & Updated Audit Filters */}
            <div className="space-y-5 pb-5">
              <DateRangeFilter
                label="Created Date"
                date={createdDate}
                setDate={setCreatedDate}
              />

              <UserFilter
                label="Created By"
                value={draftCreatedBy}
                onChange={setDraftCreatedBy}
                users={users}
              />

              <div className="my-5 border-b border-border" />

              <DateRangeFilter
                label="Updated Date"
                date={updatedDate}
                setDate={setUpdatedDate}
              />

              <UserFilter
                label="Updated By"
                value={draftUpdatedBy}
                onChange={setDraftUpdatedBy}
                users={users}
              />
            </div>
          </ScrollArea>
        </SheetBody>

        <SheetFooter className="shrink-0 flex flex-row gap-3 border-t border-border bg-background px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            className="basis-1/2"
            onClick={handleReset}
          >
            Reset
          </Button>

          <Button type="button" className="basis-1/2" onClick={handleApply}>
            Apply
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
