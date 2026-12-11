"use client";

import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays, Info, Search, X } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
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

const FilterLabel = ({ label, tooltip }) => (
  <div className="flex items-center gap-1.5">
    <span className="text-sm font-medium text-mono">{label}</span>

    {tooltip && (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex items-center text-muted-foreground hover:text-foreground"
            aria-label={`${label} info`}
          >
            <Info className="size-4" />
          </button>
        </TooltipTrigger>

        <TooltipContent>
          <p>{tooltip}</p>
        </TooltipContent>
      </Tooltip>
    )}
  </div>
);

const DateRangeFilter = ({ label, date, setDate, tooltip }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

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

const UserFilter = ({ label, value, onChange, users, tooltip }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <select
      value={value || "all"}
      onChange={(e) => onChange(e.target.value === "all" ? "" : e.target.value)}
      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
    >
      <option value="all">All Users</option>

      {users.map((user) => (
        <option key={user.id} value={user.id}>
          {user.name}
        </option>
      ))}
    </select>
  </div>
);

const DepartmentFilter = ({ value, onChange, departments, tooltip }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label="Department" tooltip={tooltip} />

    <select
      value={value || "all"}
      onChange={(e) => onChange(e.target.value === "all" ? "" : e.target.value)}
      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
    >
      <option value="all">All Departments</option>

      {departments.map((department) => (
        <option key={department.id} value={String(department.id)}>
          {department.name}
        </option>
      ))}
    </select>
  </div>
);

export function StoreClientFiltersSheet({
  trigger,
  statusFilter,
  setStatusFilter,
  departmentFilter,
  setDepartmentFilter,
  createdFrom,
  setCreatedFrom,
  createdTo,
  setCreatedTo,
  createdByFilter,
  setCreatedByFilter,
  updatedByFilter,
  setUpdatedByFilter,
  updatedFrom,
  setUpdatedFrom,
  updatedTo,
  setUpdatedTo,
  searchInput,
  setSearchInput,
  handleSearch,
}) {
  const [open, setOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);

  const [draftStatus, setDraftStatus] = useState(statusFilter || "all");
  const [draftDepartment, setDraftDepartment] = useState(
    departmentFilter || "",
  );
  const [draftCreatedBy, setDraftCreatedBy] = useState(createdByFilter || "");
  const [draftUpdatedBy, setDraftUpdatedBy] = useState(updatedByFilter || "");

  const [createdDate, setCreatedDate] = useState(() =>
    toDateRange(createdFrom, createdTo),
  );

  const [updatedDate, setUpdatedDate] = useState(() =>
    toDateRange(updatedFrom, updatedTo),
  );

  // Fetch users and departments when the sheet opens.
  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const fetchOptions = async () => {
      try {
        const [usersRes, deptRes] = await Promise.all([
          apiFetch("/api/inventory/filter-users", { cache: "no-store" }),
          apiFetch("/api/hr/departments?page=1&limit=100&sort=name&dir=asc", {
            cache: "no-store",
          }),
        ]);

        const usersResult = await usersRes.json().catch(() => ({}));
        const deptResult = await deptRes.json().catch(() => ({}));

        if (!cancelled && usersRes.ok && usersResult.success) {
          setUsers(usersResult.data || []);
        }

        if (!cancelled && deptRes.ok && deptResult.success) {
          setDepartments(deptResult.data || []);
        }
      } catch (error) {
        console.error("Failed to fetch filter options:", error);
      }
    };

    void fetchOptions();

    return () => {
      cancelled = true;
    };
  }, [open]);

  // Refresh draft values whenever the sheet opens.
  useEffect(() => {
    if (!open) return;

    setDraftStatus(statusFilter || "all");
    setDraftDepartment(departmentFilter || "");
    setDraftCreatedBy(createdByFilter || "");
    setDraftUpdatedBy(updatedByFilter || "");

    setCreatedDate(toDateRange(createdFrom, createdTo));
    setUpdatedDate(toDateRange(updatedFrom, updatedTo));
  }, [
    open,
    statusFilter,
    departmentFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const handleReset = () => {
    setDraftStatus("all");
    setDraftDepartment("");
    setDraftCreatedBy("");
    setDraftUpdatedBy("");

    setCreatedDate({ from: undefined, to: undefined });
    setUpdatedDate({ from: undefined, to: undefined });

    setStatusFilter("all");
    setDepartmentFilter?.("");
    setCreatedByFilter("");
    setUpdatedByFilter("");

    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    if (handleSearch) {
      handleSearch("");
    } else {
      setSearchInput?.("");
    }
    setOpen(false);
  };

  const handleApply = () => {
    setStatusFilter(draftStatus || "all");
    setDepartmentFilter?.(draftDepartment);

    setCreatedByFilter(draftCreatedBy);
    setUpdatedByFilter(draftUpdatedBy);

    setCreatedFrom(toDateString(createdDate?.from));
    setCreatedTo(toDateString(createdDate?.to));

    setUpdatedFrom(toDateString(updatedDate?.from));
    setUpdatedTo(toDateString(updatedDate?.to));

    handleSearch?.(searchInput || "");
    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="sm:w-[320px] sm:max-w-none inset-5 start-auto h-auto rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="border-b border-border px-5 py-3.5">
          <SheetTitle>Filter Job Position/Designation</SheetTitle>
        </SheetHeader>

        <SheetBody className="py-0">
          <ScrollArea className="h-[calc(100dvh-11.5rem)]">
            {/* SEARCH */}
            <div className="px-5 pt-5">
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
                        handleSearch?.(searchInput || "");
                        setOpen(false);
                      }
                    }}
                    placeholder="Search job position/designation"
                    className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    autoComplete="off"
                  />

                  {(searchInput || "").length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        if (handleSearch) {
                          handleSearch("");
                        } else {
                          setSearchInput?.("");
                        }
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
                      aria-label="Search job position/designation info"
                    >
                      <Info className="size-4" />
                    </Button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>
                      Search by job position/designation, department,
                      description, or custom fields.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            <div className="space-y-4 px-5 pt-5">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium">Status</span>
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

            <div className="space-y-5 pb-5">
              <DepartmentFilter
                value={draftDepartment}
                onChange={setDraftDepartment}
                departments={departments}
              />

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

          <Button type="button" className="basis-1/2" onClick={handleApply}>
            Apply
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
