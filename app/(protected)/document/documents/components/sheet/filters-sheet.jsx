
"use client";

import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { Info, CalendarDays, Search, X } from "lucide-react";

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
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const toDate = (value) => {
  if (!value) return undefined;

  const parsed = parseISO(value);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const toDateRange = (from, to) => ({
  from: toDate(from),
  to: toDate(to),
});

const toDateString = (date) =>
  date ? format(date, "yyyy-MM-dd") : "";

const DateRangeFilter = ({ label, date, setDate }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <span className="text-sm font-medium text-mono">{label}</span>

    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-start gap-2 font-normal"
        >
          <CalendarDays className="size-4 shrink-0" />

          {date?.from ? (
            date.to ? (
              <span>
                {format(date.from, "LLL dd, y")} -{" "}
                {format(date.to, "LLL dd, y")}
              </span>
            ) : (
              format(date.from, "LLL dd, y")
            )
          ) : (
            <span>Select date range</span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          defaultMonth={date?.from}
          selected={date}
          onSelect={setDate}
          numberOfMonths={2}
        />
      </PopoverContent>
    </Popover>
  </div>
);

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
          <SelectItem
            key={String(user.id)}
            value={String(user.id)}
          >
            {user.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

export function DocumentFiltersSheet({
  trigger,

  statusFilter,
  setStatusFilter,

  issueDateFrom,
  setIssueDateFrom,
  issueDateTo,
  setIssueDateTo,

  validUntilFrom,
  setValidUntilFrom,
  validUntilTo,
  setValidUntilTo,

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

  searchInput,
  setSearchInput,
  handleSearch,
  onFiltersChange,
}) {
  const [open, setOpen] = useState(false);
  const [users, setUsers] = useState([]);

  const [draftStatus, setDraftStatus] = useState(
    statusFilter || "all"
  );

  const [issueDateRange, setIssueDateRange] = useState(
    () => toDateRange(issueDateFrom, issueDateTo)
  );

  const [validUntilRange, setValidUntilRange] = useState(
    () => toDateRange(validUntilFrom, validUntilTo)
  );

  const [createdDate, setCreatedDate] = useState(
    () => toDateRange(createdFrom, createdTo)
  );

  const [updatedDate, setUpdatedDate] = useState(
    () => toDateRange(updatedFrom, updatedTo)
  );

  const [draftCreatedBy, setDraftCreatedBy] = useState(
    createdByFilter || "all"
  );

  const [draftUpdatedBy, setDraftUpdatedBy] = useState(
    updatedByFilter || "all"
  );

  // Fetch users when the filter sheet opens.
  useEffect(() => {
    if (!open) return;

    const fetchUsers = async () => {
      try {
        const response = await fetch(
          "/api/inventory/filter-users"
        );

        const result = await response.json();

        if (response.ok && result.success) {
          setUsers(
            (result.data || []).map((user) => ({
              ...user,
              id: String(user.id),
            }))
          );
        } else {
          console.error(
            "Failed to fetch filter users:",
            result.message
          );
        }
      } catch (error) {
        console.error(
          "Error fetching filter users:",
          error
        );
      }
    };

    fetchUsers();
  }, [open]);

  // Refresh draft values whenever the sheet opens.
  useEffect(() => {
    if (!open) return;

    setDraftStatus(statusFilter || "all");

    setIssueDateRange(
      toDateRange(issueDateFrom, issueDateTo)
    );

    setValidUntilRange(
      toDateRange(validUntilFrom, validUntilTo)
    );

    setCreatedDate(
      toDateRange(createdFrom, createdTo)
    );

    setUpdatedDate(
      toDateRange(updatedFrom, updatedTo)
    );

    setDraftCreatedBy(createdByFilter || "all");
    setDraftUpdatedBy(updatedByFilter || "all");
  }, [
    open,
    statusFilter,
    issueDateFrom,
    issueDateTo,
    validUntilFrom,
    validUntilTo,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const handleReset = () => {
    setDraftStatus("all");

    setIssueDateRange({
      from: undefined,
      to: undefined,
    });

    setValidUntilRange({
      from: undefined,
      to: undefined,
    });

    setCreatedDate({
      from: undefined,
      to: undefined,
    });

    setUpdatedDate({
      from: undefined,
      to: undefined,
    });

    setDraftCreatedBy("all");
    setDraftUpdatedBy("all");

    setStatusFilter("all");

    setIssueDateFrom?.("");
    setIssueDateTo?.("");

    setValidUntilFrom?.("");
    setValidUntilTo?.("");

    setCreatedFrom("");
    setCreatedTo("");

    setUpdatedFrom("");
    setUpdatedTo("");

    setCreatedByFilter("");
    setUpdatedByFilter("");

    if (handleSearch) {
      handleSearch("");
    } else {
      setSearchInput?.("");
    }

    onFiltersChange?.();
    setOpen(false);
  };

  const handleApply = () => {
    setStatusFilter(draftStatus || "all");

    setIssueDateFrom?.(
      toDateString(issueDateRange?.from)
    );

    setIssueDateTo?.(
      toDateString(issueDateRange?.to)
    );

    setValidUntilFrom?.(
      toDateString(validUntilRange?.from)
    );

    setValidUntilTo?.(
      toDateString(validUntilRange?.to)
    );

    setCreatedFrom(
      toDateString(createdDate?.from)
    );

    setCreatedTo(
      toDateString(createdDate?.to)
    );

    setUpdatedFrom(
      toDateString(updatedDate?.from)
    );

    setUpdatedTo(
      toDateString(updatedDate?.to)
    );

    setCreatedByFilter(
      draftCreatedBy === "all"
        ? ""
        : draftCreatedBy
    );

    setUpdatedByFilter(
      draftUpdatedBy === "all"
        ? ""
        : draftUpdatedBy
    );

    handleSearch?.(searchInput || "");
    onFiltersChange?.();

    setOpen(false);
  };

  const handleSearchSubmit = () => {
    handleSearch?.(searchInput || "");
    setOpen(false);
  };

  const handleClearSearch = () => {
    if (handleSearch) {
      handleSearch("");
    } else {
      setSearchInput?.("");
    }
    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger}
      </SheetTrigger>

      <SheetContent className="sm:w-[320px] sm:max-w-none inset-5 start-auto h-auto rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="border-b border-border px-5 py-3.5">
          <SheetTitle>Filter Documents</SheetTitle>
        </SheetHeader>

        <SheetBody className="py-0">
          <ScrollArea className="h-[calc(100dvh-11.5rem)]">

            {/* SEARCH */}
            <div className="px-5 pt-5">
              <label className="mb-2 block text-sm font-medium">
                Search Document
              </label>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <input
                    type="text"
                    value={searchInput || ""}
                    onChange={(event) => {
                      const value = event.target.value;

                      if (handleSearch) {
                        handleSearch(value);
                      } else {
                        setSearchInput?.(value);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleSearchSubmit();
                      }
                    }}
                    placeholder="Search document"
                    className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    autoComplete="off"
                  />

                  {(searchInput || "").length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={handleClearSearch}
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
                      aria-label="Search document info"
                    >
                      <Info className="size-4" />
                    </Button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>
                      Search by document title,
                      document number, category,
                      description, tags, or custom fields.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            {/* STATUS */}
            <div className="space-y-4 px-5 pt-5">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium">
                  Status
                </span>
              </div>

              <ToggleGroup
                type="single"
                variant="outline"
                value={draftStatus}
                onValueChange={(value) => {
                  if (value) {
                    setDraftStatus(value);
                  }
                }}
                className="grid grid-cols-3"
              >
                <ToggleGroupItem value="all">
                  All
                </ToggleGroupItem>

                <ToggleGroupItem value="active">
                  Active
                </ToggleGroupItem>

                <ToggleGroupItem value="inactive">
                  Inactive
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="my-5 border-b border-border" />

            {/* DOCUMENT DATE FILTERS */}
            {/* DOCUMENT DATE FILTERS */}
            <div className="space-y-5 pb-5">
              <DateRangeFilter
                label="Issue Date"
                date={issueDateRange}
                setDate={setIssueDateRange}
              />

              <DateRangeFilter
                label="Valid Until"
                date={validUntilRange}
                setDate={setValidUntilRange}
              />
            </div>

            <div className="my-5 border-b border-border" />

            {/* CREATED FILTERS */}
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
            </div>

            <div className="my-5 border-b border-border" />

            {/* UPDATED FILTERS */}
            <div className="space-y-5 pb-5">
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

        <SheetFooter className="flex flex-row gap-3 border-t border-border px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            className="basis-1/2"
            onClick={handleReset}
          >
            Reset
          </Button>

          <Button
            type="button"
            className="basis-1/2"
            onClick={handleApply}
          >
            Apply
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
