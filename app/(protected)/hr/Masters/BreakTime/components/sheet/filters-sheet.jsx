'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { parseTime } from '@internationalized/date';
import { CalendarDays, Clock3, Info, Search, X } from 'lucide-react';

import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input, InputAddon, InputGroup } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Calendar } from '@/components/ui/calendar';
import { DateInput, TimeField } from '@/components/ui/datefield';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

// ======================================================
// HELPERS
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

const toDateString = (date) =>
  date ? format(date, 'yyyy-MM-dd') : '';

const safeParseTime = (value) => {
  if (!value || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(value)) {
    return null;
  }

  return parseTime(value);
};

// ======================================================
// SUB-COMPONENTS
// ======================================================

const FilterLabel = ({ label, tooltip }) => (
  <div className="flex items-center gap-1.5">
    <span className="text-sm font-medium text-mono">
      {label}
    </span>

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
                {format(date.from, 'LLL dd, y')} -{' '}
                {format(date.to, 'LLL dd, y')}
              </span>
            ) : (
              format(date.from, 'LLL dd, y')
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

    <Select
      value={value || 'all'}
      onValueChange={onChange}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder={`Select ${label}`} />
      </SelectTrigger>

      <SelectContent>
        <SelectItem value="all">
          All
        </SelectItem>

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

const TimeFilter = ({ label, value, onChange, tooltip }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <div className="relative flex items-center">
      <InputGroup className="w-full">
        <InputAddon mode="icon">
          <Clock3 />
        </InputAddon>

        <TimeField
          aria-label={label}
          value={safeParseTime(value)}
          onChange={(time) =>
            onChange(
              time
                ? `${String(time.hour).padStart(2, '0')}:${String(
                    time.minute,
                  ).padStart(2, '0')}`
                : '',
            )
          }
        >
          <DateInput className={value ? 'pr-8' : ''} />
        </TimeField>
      </InputGroup>

      {value && (
        <button
          type="button"
          aria-label={`Clear ${label}`}
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  </div>
);

const NumberFilter = ({ label, placeholder, value, onChange, tooltip }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <Input
      type="number"
      min="0"
      max="1440"
      step="1"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      autoComplete="off"
    />
  </div>
);

const OptionFilter = ({ label, value, onChange, options, placeholder, tooltip }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <Select
      value={value || 'all'}
      onValueChange={onChange}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder || `Select ${label}`} />
      </SelectTrigger>

      <SelectContent>
        <SelectItem value="all">
          All
        </SelectItem>

        {options.map((option) => (
          <SelectItem
            key={String(option.value)}
            value={String(option.value)}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

// ======================================================
// REST/BREAK TIME FILTER SHEET
// ======================================================

export function StoreClientFiltersSheet({
  trigger,

  fromTimeFilter,
  setFromTimeFilter,

  toTimeFilter,
  setToTimeFilter,

  breakTypeFilter,
  setBreakTypeFilter,

  durationMinutesFilter,
  setDurationMinutesFilter,

  isFlexibleFilter,
  setIsFlexibleFilter,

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

  searchInput,
  setSearchInput,
  handleSearch,
  onFiltersChange,
}) {
  const [open, setOpen] = useState(false);

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // Draft filter values
  const [draftFromTime, setDraftFromTime] = useState(fromTimeFilter || '');
  const [draftToTime, setDraftToTime] = useState(toTimeFilter || '');
  const [draftBreakType, setDraftBreakType] = useState(
    breakTypeFilter || 'all',
  );
  const [draftDurationMinutes, setDraftDurationMinutes] = useState(
    durationMinutesFilter || '',
  );
  const [draftIsFlexible, setDraftIsFlexible] = useState(
    isFlexibleFilter || 'all',
  );
  const [draftStatus, setDraftStatus] = useState(statusFilter || 'all');

  const [createdDate, setCreatedDate] = useState(
    () => toDateRange(createdFrom, createdTo),
  );

  const [updatedDate, setUpdatedDate] = useState(
    () => toDateRange(updatedFrom, updatedTo),
  );

  const [draftCreatedBy, setDraftCreatedBy] = useState(
    createdByFilter || 'all',
  );

  const [draftUpdatedBy, setDraftUpdatedBy] = useState(
    updatedByFilter || 'all',
  );

  // ==================================================
  // LOAD USERS
  // ==================================================

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const fetchUsers = async () => {
      try {
        setUsersLoading(true);

        const response = await apiFetch('/api/inventory/filter-users', {
          cache: 'no-store',
        });

        const result = await response.json().catch(() => ({}));

        if (!cancelled) {
          if (response.ok && result.success) {
            setUsers(
              (result.data || []).map((user) => ({
                ...user,
                id: String(user.id),
              })),
            );
          } else {
            setUsers([]);
          }
        }
      } catch (error) {
        console.error('FILTER OPTIONS ERROR:', error);

        if (!cancelled) {
          setUsers([]);
        }
      } finally {
        if (!cancelled) {
          setUsersLoading(false);
        }
      }
    };

    void fetchUsers();

    return () => {
      cancelled = true;
    };
  }, [open]);

  // ==================================================
  // REFRESH DRAFT VALUES WHEN OPENING
  // ==================================================

  useEffect(() => {
    if (!open) return;

    setDraftFromTime(fromTimeFilter || '');
    setDraftToTime(toTimeFilter || '');
    setDraftBreakType(breakTypeFilter || 'all');
    setDraftDurationMinutes(durationMinutesFilter || '');
    setDraftIsFlexible(isFlexibleFilter || 'all');
    setDraftStatus(statusFilter || 'all');

    setCreatedDate(toDateRange(createdFrom, createdTo));
    setUpdatedDate(toDateRange(updatedFrom, updatedTo));

    setDraftCreatedBy(createdByFilter || 'all');
    setDraftUpdatedBy(updatedByFilter || 'all');
  }, [
    open,
    fromTimeFilter,
    toTimeFilter,
    breakTypeFilter,
    durationMinutesFilter,
    isFlexibleFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  // ==================================================
  // APPLY FILTERS
  // ==================================================

  const handleApply = () => {
    setFromTimeFilter?.(draftFromTime.trim());
    setToTimeFilter?.(draftToTime.trim());
    setBreakTypeFilter?.(draftBreakType === 'all' ? '' : draftBreakType);
    setDurationMinutesFilter?.(draftDurationMinutes.trim());
    setIsFlexibleFilter?.(draftIsFlexible === 'all' ? '' : draftIsFlexible);
    setStatusFilter(draftStatus || 'all');

    setCreatedFrom(toDateString(createdDate?.from));
    setCreatedTo(toDateString(createdDate?.to));

    setUpdatedFrom(toDateString(updatedDate?.from));
    setUpdatedTo(toDateString(updatedDate?.to));

    setCreatedByFilter?.(draftCreatedBy === 'all' ? '' : draftCreatedBy);
    setUpdatedByFilter?.(draftUpdatedBy === 'all' ? '' : draftUpdatedBy);

    handleSearch?.(searchInput || '');
    onFiltersChange?.();
    setOpen(false);
  };

  // ==================================================
  // SEARCH
  // ==================================================

  const handleSearchSubmit = () => {
    handleSearch?.(searchInput || '');
    setOpen(false);
  };

  const handleClearSearch = () => {
    if (handleSearch) {
      handleSearch('');
    } else {
      setSearchInput?.('');
    }
  };

  // ==================================================
  // RESET ALL FILTERS
  // ==================================================

  const handleReset = () => {
    setDraftFromTime('');
    setDraftToTime('');
    setDraftBreakType('all');
    setDraftDurationMinutes('');
    setDraftIsFlexible('all');
    setDraftStatus('all');

    setFromTimeFilter?.('');
    setToTimeFilter?.('');
    setBreakTypeFilter?.('');
    setDurationMinutesFilter?.('');
    setIsFlexibleFilter?.('');
    setStatusFilter('all');

    setCreatedDate({
      from: undefined,
      to: undefined,
    });

    setUpdatedDate({
      from: undefined,
      to: undefined,
    });

    setDraftCreatedBy('all');
    setDraftUpdatedBy('all');

    setCreatedFrom('');
    setCreatedTo('');

    setUpdatedFrom('');
    setUpdatedTo('');

    setCreatedByFilter?.('');
    setUpdatedByFilter?.('');

    setSearchInput?.('');
    handleSearch?.('');
    onFiltersChange?.();

    setOpen(false);
  };

  // ==================================================
  // RENDER
  // ==================================================

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger}
      </SheetTrigger>

      <SheetContent className="sm:w-[320px] sm:max-w-none inset-5 start-auto h-auto rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="border-b border-border px-5 py-3.5">
          <SheetTitle>
            Filter Rest/Break Times
          </SheetTitle>
        </SheetHeader>

        <SheetBody className="py-0">
          <ScrollArea className="h-[calc(100dvh-11.5rem)]">
            {/* SEARCH */}
            <div className="px-5 pt-5">
              <label className="mb-2 block text-sm font-medium">
                Search Rest/Break Time
              </label>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <input
                    type="text"
                    value={searchInput || ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (handleSearch) {
                        handleSearch(value);
                      } else {
                        setSearchInput?.(value);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleSearchSubmit();
                      }
                    }}
                    placeholder="Search rest/break time"
                    className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    autoComplete="off"
                  />

                  {(searchInput || '').length > 0 && (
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
                      aria-label="Search rest/break time info"
                    >
                      <Info className="size-4" />
                    </Button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>
                      Search by rest/break time name, from time, to time, break type, duration, flexible break, or custom fields.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            {/* STATUS */}
            <div className="space-y-4 px-5 pt-5">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium">Status</span>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex items-center text-muted-foreground hover:text-foreground"
                      aria-label="Status info"
                    >
                      <Info className="size-4" />
                    </button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>Filter rest/break time by status.</p>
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

            {/* REST/BREAK TIME FIELD FILTERS */}
            <div className="space-y-5 pb-5">
              <TimeFilter
                label="From Time"
                value={draftFromTime}
                onChange={setDraftFromTime}
              />

              <TimeFilter
                label="To Time"
                value={draftToTime}
                onChange={setDraftToTime}
              />

              <OptionFilter
                label="Break Type"
                value={draftBreakType}
                onChange={setDraftBreakType}
                options={[
                  { value: 'paid', label: 'Paid' },
                  { value: 'unpaid', label: 'Unpaid' },
                ]}
                placeholder="Select break type"
              />

              <NumberFilter
                label="Duration (minutes)"
                placeholder="Filter by duration (minutes)"
                value={draftDurationMinutes}
                onChange={setDraftDurationMinutes}
              />

              <OptionFilter
                label="Flexible Break"
                value={draftIsFlexible}
                onChange={setDraftIsFlexible}
                options={[
                  { value: 'true', label: 'Yes' },
                  { value: 'false', label: 'No' },
                ]}
                placeholder="Select flexible break"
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

            {usersLoading && (
              <p className="px-5 pb-4 text-xs text-muted-foreground">
                Loading users...
              </p>
            )}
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
