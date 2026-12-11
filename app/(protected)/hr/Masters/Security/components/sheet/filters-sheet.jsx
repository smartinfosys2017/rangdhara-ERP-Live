
'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { CalendarDays, Info, Search, X } from 'lucide-react';

import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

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

    <Select value={value || 'all'} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder={`Select ${label}`} />
      </SelectTrigger>

      <SelectContent>
        <SelectItem value="all">All</SelectItem>

        {users.map((user) => (
          <SelectItem key={String(user.id)} value={String(user.id)}>
            {user.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

export function StoreClientFiltersSheet({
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
  searchInput,
  setSearchInput,
  handleSearch,
  onFiltersChange,
}) {
  const [open, setOpen] = useState(false);

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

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
        console.error('FILTER USERS ERROR:', error);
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

  // Refresh draft values whenever the sheet opens.
  useEffect(() => {
    if (!open) return;

    setDraftStatus(statusFilter || 'all');
    setCreatedDate(toDateRange(createdFrom, createdTo));
    setUpdatedDate(toDateRange(updatedFrom, updatedTo));
    setDraftCreatedBy(createdByFilter || 'all');
    setDraftUpdatedBy(updatedByFilter || 'all');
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

  const handleReset = () => {
    setDraftStatus('all');
    setCreatedDate({ from: undefined, to: undefined });
    setUpdatedDate({ from: undefined, to: undefined });
    setDraftCreatedBy('all');
    setDraftUpdatedBy('all');

    setStatusFilter('all');
    setCreatedFrom('');
    setCreatedTo('');
    setUpdatedFrom('');
    setUpdatedTo('');
    setCreatedByFilter('');
    setUpdatedByFilter('');

    if (handleSearch) {
      handleSearch('');
    } else {
      setSearchInput?.('');
    }
    onFiltersChange?.();

    setOpen(false);
  };

  const handleApply = () => {
    setStatusFilter(draftStatus || 'all');

    setCreatedFrom(toDateString(createdDate?.from));
    setCreatedTo(toDateString(createdDate?.to));

    setUpdatedFrom(toDateString(updatedDate?.from));
    setUpdatedTo(toDateString(updatedDate?.to));

    setCreatedByFilter(draftCreatedBy === 'all' ? '' : draftCreatedBy);
    setUpdatedByFilter(draftUpdatedBy === 'all' ? '' : draftUpdatedBy);

    handleSearch?.(searchInput || '');
    onFiltersChange?.();

    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="sm:w-[360px] sm:max-w-none inset-5 start-auto h-auto gap-0 overflow-hidden rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5 pe-12">
          <SheetTitle className="leading-snug">
            Filter Employment Bond/Security Deposit
          </SheetTitle>
        </SheetHeader>

        <SheetBody className="min-h-0 flex-1 overflow-hidden py-0">
          <ScrollArea className="h-full">
            {/* SEARCH */}
            <div className="px-5 pt-5">
              <label className="mb-2 block text-sm font-medium">
                Search Employment Bond/Security Deposit
              </label>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <Input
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
                    placeholder="Search name, description, custom fields"
                    className="w-full pl-9 pr-9"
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
                    <button
                      type="button"
                      className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="Search employment bond/security deposit info"
                    >
                      <Info className="size-4" />
                    </button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>
                      Search by employment bond/security deposit name,
                      description, or custom fields.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            {/* STATUS */}
            <div className="space-y-2.5 px-5 pt-5">
              <FilterLabel
                label="Status"
                tooltip="Filter employment bond/security deposit by status."
              />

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

            {/* CREATED FILTERS */}
            <div className="space-y-5">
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

        <SheetFooter className="shrink-0 flex flex-row gap-3 border-t border-border px-5 py-3.5">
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