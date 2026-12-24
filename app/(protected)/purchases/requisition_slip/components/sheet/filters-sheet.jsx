"use client";

import { useEffect, useState } from "react";
import {
  endOfMonth,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from "date-fns";
import { CalendarDays, Search, X } from "lucide-react";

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

const EMPTY_RANGE = { from: undefined, to: undefined };

const toDate = (value) => {
  if (!value) return undefined;
  const parsed = parseISO(String(value).slice(0, 10));
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const toDateRange = (from, to) => ({ from: toDate(from), to: toDate(to) });
const toDateString = (date) => (date ? format(date, "yyyy-MM-dd") : "");

const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter((v) => v && v !== "all");
  }
  if (typeof value === "string" && value.trim() && value.trim() !== "all") {
    return value
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v && v !== "all");
  }
  return [];
};

const getPresetDateRange = (presetKey) => {
  const today = startOfDay(new Date());
  switch (presetKey) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = subDays(today, 1);
      return { from: y, to: y };
    }
    case "7d":
      return { from: subDays(today, 6), to: today };
    case "30d":
      return { from: subDays(today, 29), to: today };
    case "thisMonth":
      return { from: startOfMonth(today), to: today };
    case "previousMonth": {
      const prev = subMonths(today, 1);
      return { from: startOfMonth(prev), to: endOfMonth(prev) };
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
  for (const key of [
    "today",
    "yesterday",
    "7d",
    "30d",
    "thisMonth",
    "previousMonth",
    "12m",
  ]) {
    const r = getPresetDateRange(key);
    if (fromStr === toDateString(r.from) && toStr === toDateString(r.to)) {
      return key;
    }
  }
  return "custom";
};

function DateRangeFilter({ label, date, setDate }) {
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
        <span className="text-sm font-medium">{label}</span>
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
                  {format(date.from, "LLL dd, y")} - {format(date.to, "LLL dd, y")}
                </span>
              ) : (
                <span className="truncate">{format(date.from, "LLL dd, y")}</span>
              )
            ) : (
              <span className="text-muted-foreground">Select custom date range</span>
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
}

function MultiSelectFilter({
  label,
  placeholder,
  options = [],
  value = [],
  onChange,
  disabled = false,
}) {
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
          onChange(Array.isArray(next) ? next.map(String) : [])
        }
        placeholder={placeholder}
        searchPlaceholder={`Search ${label.toLowerCase()}...`}
        emptyMessage={`No ${label.toLowerCase()} found.`}
        className="w-full"
        disabled={disabled}
      />
    </div>
  );
}

const DEFAULT_APPROVAL_OPTIONS = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CLOSED", label: "Closed" },
];

export function RequisitionSlipFiltersSheet({
  trigger,
  setPagination,
  searchInput = "",
  setSearchInput,
  handleSearch,
  statusFilter = "all",
  setStatusFilter,
  approvalFilter = [],
  setApprovalFilter,
  departmentFilter = [],
  setDepartmentFilter,
  groupFilter = [],
  setGroupFilter,
  itemFilter = [],
  setItemFilter,
  createdBy = [],
  setCreatedBy,
  updatedBy = [],
  setUpdatedBy,
  dateFrom = "",
  setDateFrom,
  dateTo = "",
  setDateTo,
  addedFrom = "",
  setAddedFrom,
  addedTo = "",
  setAddedTo,
  updatedFrom = "",
  setUpdatedFrom,
  updatedTo = "",
  setUpdatedTo,
  departments = [],
  groups = [],
  items = [],
  users = [],
  statusOptions = [],
  optionsLoading = false,
}) {
  const effectiveApprovalOptions =
    Array.isArray(statusOptions) && statusOptions.length > 0
      ? statusOptions
      : DEFAULT_APPROVAL_OPTIONS;
  const [open, setOpen] = useState(false);

  const [draftStatus, setDraftStatus] = useState(statusFilter || "all");
  const [draftApproval, setDraftApproval] = useState([]);
  const [draftDepartments, setDraftDepartments] = useState([]);
  const [draftGroups, setDraftGroups] = useState([]);
  const [draftItems, setDraftItems] = useState([]);
  const [draftCreatedBy, setDraftCreatedBy] = useState([]);
  const [draftUpdatedBy, setDraftUpdatedBy] = useState([]);
  const [draftReqDate, setDraftReqDate] = useState(EMPTY_RANGE);
  const [draftAddedDate, setDraftAddedDate] = useState(EMPTY_RANGE);
  const [draftUpdatedDate, setDraftUpdatedDate] = useState(EMPTY_RANGE);

  useEffect(() => {
    if (!open) return;
    setDraftStatus(statusFilter || "all");
    setDraftApproval(normalizeMultiValues(approvalFilter));
    setDraftDepartments(normalizeMultiValues(departmentFilter));
    setDraftGroups(normalizeMultiValues(groupFilter));
    setDraftItems(normalizeMultiValues(itemFilter));
    setDraftCreatedBy(normalizeMultiValues(createdBy));
    setDraftUpdatedBy(normalizeMultiValues(updatedBy));
    setDraftReqDate(toDateRange(dateFrom, dateTo));
    setDraftAddedDate(toDateRange(addedFrom, addedTo));
    setDraftUpdatedDate(toDateRange(updatedFrom, updatedTo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const deptOptions = departments.map((d) => ({
    value: String(d.id),
    label: d.name || "Unnamed department",
  }));

  const groupOptions = groups.map((g) => ({
    value: String(g.id),
    label: g.groupName || g.name || "Unnamed group",
  }));

  const itemOptions = items.map((i) => ({
    value: String(i.id),
    label: i.ItemName || i.name || "Unnamed item",
  }));

  const userOptions = users.map((u) => ({
    value: String(u.id),
    label: u.name || u.email || "Unnamed user",
  }));

  const handleReset = () => {
    setDraftStatus("all");
    setDraftApproval([]);
    setDraftDepartments([]);
    setDraftGroups([]);
    setDraftItems([]);
    setDraftCreatedBy([]);
    setDraftUpdatedBy([]);
    setDraftReqDate(EMPTY_RANGE);
    setDraftAddedDate(EMPTY_RANGE);
    setDraftUpdatedDate(EMPTY_RANGE);

    setSearchInput?.("");
    setStatusFilter?.("all");
    setApprovalFilter?.([]);
    setDepartmentFilter?.([]);
    setGroupFilter?.([]);
    setItemFilter?.([]);
    setCreatedBy?.([]);
    setUpdatedBy?.([]);
    setDateFrom?.("");
    setDateTo?.("");
    setAddedFrom?.("");
    setAddedTo?.("");
    setUpdatedFrom?.("");
    setUpdatedTo?.("");

    setPagination?.((prev) => ({ ...prev, pageIndex: 0 }));
    setOpen(false);
  };

  const handleApply = () => {
    setStatusFilter?.(draftStatus || "all");
    setApprovalFilter?.([...draftApproval]);
    setDepartmentFilter?.([...draftDepartments]);
    setGroupFilter?.([...draftGroups]);
    setItemFilter?.([...draftItems]);
    setCreatedBy?.([...draftCreatedBy]);
    setUpdatedBy?.([...draftUpdatedBy]);
    setDateFrom?.(toDateString(draftReqDate?.from));
    setDateTo?.(toDateString(draftReqDate?.to));
    setAddedFrom?.(toDateString(draftAddedDate?.from));
    setAddedTo?.(toDateString(draftAddedDate?.to));
    setUpdatedFrom?.(toDateString(draftUpdatedDate?.from));
    setUpdatedTo?.(toDateString(draftUpdatedDate?.to));

    if (typeof handleSearch === "function") {
      handleSearch();
    } else {
      setPagination?.((prev) => ({ ...prev, pageIndex: 0 }));
    }
    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
          <SheetTitle>Requisition Slip Filters</SheetTitle>
        </SheetHeader>

        <SheetBody className="flex-1 min-h-0 overflow-hidden py-0">
          <ScrollArea className="h-full">
            <div className="px-5 pt-5">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={searchInput ?? ""}
                  onChange={(e) => setSearchInput?.(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleApply();
                  }}
                  placeholder="Search requisition slips"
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
              <div className="flex flex-col gap-2">
                <label className="text-sm font-medium">Status</label>
                <Select
                  value={draftStatus || "all"}
                  onValueChange={(v) => setDraftStatus(v || "all")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <MultiSelectFilter
                label="Approval Status"
                placeholder="All approval statuses"
                options={effectiveApprovalOptions}
                value={draftApproval}
                onChange={setDraftApproval}
              />

              <DateRangeFilter
                label="Requisition Date"
                date={draftReqDate}
                setDate={setDraftReqDate}
              />

              <MultiSelectFilter
                label="Department"
                placeholder={optionsLoading ? "Loading..." : "All departments"}
                options={deptOptions}
                value={draftDepartments}
                onChange={setDraftDepartments}
                disabled={optionsLoading}
              />

              <MultiSelectFilter
                label="Item Group"
                placeholder={optionsLoading ? "Loading..." : "All groups"}
                options={groupOptions}
                value={draftGroups}
                onChange={setDraftGroups}
                disabled={optionsLoading}
              />

              <MultiSelectFilter
                label="Item Name"
                placeholder={optionsLoading ? "Loading..." : "All items"}
                options={itemOptions}
                value={draftItems}
                onChange={setDraftItems}
                disabled={optionsLoading}
              />

              <div className="border-b border-border" />

              <DateRangeFilter
                label="Created Date"
                date={draftAddedDate}
                setDate={setDraftAddedDate}
              />

              <MultiSelectFilter
                label="Created By"
                placeholder={optionsLoading ? "Loading..." : "All users"}
                options={userOptions}
                value={draftCreatedBy}
                onChange={setDraftCreatedBy}
                disabled={optionsLoading}
              />

              <DateRangeFilter
                label="Updated Date"
                date={draftUpdatedDate}
                setDate={setDraftUpdatedDate}
              />

              <MultiSelectFilter
                label="Updated By"
                placeholder={optionsLoading ? "Loading..." : "All users"}
                options={userOptions}
                value={draftUpdatedBy}
                onChange={setDraftUpdatedBy}
                disabled={optionsLoading}
              />
            </div>
          </ScrollArea>
        </SheetBody>

        <SheetFooter className="shrink-0 flex flex-row gap-3 border-t border-border bg-background px-5 py-4">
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
