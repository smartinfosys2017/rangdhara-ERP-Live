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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { MultiSelect } from '@/components/ui/multi-select';

const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter(Boolean);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed === 'all') return [];

    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
};

const toDate = (value) => {
  if (!value) return undefined;
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const toDateRange = (from, to) => ({
  from: toDate(from),
  to: toDate(to),
});

const toDateString = (date) => (date ? format(date, 'yyyy-MM-dd') : '');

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
                {format(date.from, 'LLL dd, y')} - {format(date.to, 'LLL dd, y')}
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

const UserFilter = ({
  label,
  value = [],
  onChange,
  users = [],
  tooltip,
  disabled = false,
}) => {
  const options = users.map((user) => ({
    value: String(user.id),
    label: user.name || user.email || String(user.id),
  }));

  return (
    <div className="flex flex-col gap-2.5 px-5">
      <FilterLabel label={label} tooltip={tooltip} />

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
        disabled={disabled}
      />
    </div>
  );
};

const TextFilter = ({
  label,
  placeholder,
  value,
  onChange,
  tooltip,
  type = 'text',
  step,
  min,
}) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <Input
      type={type}
      step={step}
      min={min}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      autoComplete="off"
    />
  </div>
);

const OptionFilter = ({
  label,
  value,
  onChange,
  options,
  placeholder,
  tooltip,
}) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <Select value={value || 'all'} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder || `Select ${label}`} />
      </SelectTrigger>

      <SelectContent>
        <SelectItem value="all">All</SelectItem>

        {options.map((option) => (
          <SelectItem key={String(option.value)} value={String(option.value)}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

export function AttendanceEntryTypeFiltersSheet({
  trigger,

  descriptionFilter,
  setDescriptionFilter,

  effectOnSalaryFilter,
  setEffectOnSalaryFilter,

  approvedFilter,
  setApprovedFilter,

  unapprovedFilter,
  setUnapprovedFilter,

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

  const [draftDescription, setDraftDescription] = useState(
    descriptionFilter || '',
  );
  const [draftEffect, setDraftEffect] = useState(effectOnSalaryFilter || 'all');
  const [draftApproved, setDraftApproved] = useState(approvedFilter || '');
  const [draftUnapproved, setDraftUnapproved] = useState(
    unapprovedFilter || '',
  );
  const [draftStatus, setDraftStatus] = useState(statusFilter || 'all');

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
        console.error('ATTENDANCE ENTRY TYPE FILTER USERS ERROR:', error);
        if (!cancelled) setUsers([]);
      } finally {
        if (!cancelled) setUsersLoading(false);
      }
    };

    void fetchUsers();

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    setDraftDescription(descriptionFilter || '');
    setDraftEffect(effectOnSalaryFilter || 'all');
    setDraftApproved(approvedFilter || '');
    setDraftUnapproved(unapprovedFilter || '');
    setDraftStatus(statusFilter || 'all');

    setCreatedDate(toDateRange(createdFrom, createdTo));
    setUpdatedDate(toDateRange(updatedFrom, updatedTo));

    setDraftCreatedBy(normalizeMultiValues(createdByFilter));
    setDraftUpdatedBy(normalizeMultiValues(updatedByFilter));
  }, [
    open,
    descriptionFilter,
    effectOnSalaryFilter,
    approvedFilter,
    unapprovedFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const handleApply = () => {
    setDescriptionFilter(draftDescription.trim());
    setEffectOnSalaryFilter(draftEffect === 'all' ? '' : draftEffect);
    setApprovedFilter(draftApproved.trim());
    setUnapprovedFilter(draftUnapproved.trim());
    setStatusFilter(draftStatus || 'all');

    setCreatedFrom(toDateString(createdDate?.from));
    setCreatedTo(toDateString(createdDate?.to));

    setUpdatedFrom(toDateString(updatedDate?.from));
    setUpdatedTo(toDateString(updatedDate?.to));

    setCreatedByFilter(normalizeMultiValues(draftCreatedBy));
    setUpdatedByFilter(normalizeMultiValues(draftUpdatedBy));

    handleSearch?.(searchInput || '');
    onFiltersChange?.();
    setOpen(false);
  };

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
    setDraftDescription('');
    setDraftEffect('all');
    setDraftApproved('');
    setDraftUnapproved('');
    setDraftStatus('all');

    setDescriptionFilter('');
    setEffectOnSalaryFilter('');
    setApprovedFilter('');
    setUnapprovedFilter('');
    setStatusFilter('all');

    setCreatedDate({ from: undefined, to: undefined });
    setUpdatedDate({ from: undefined, to: undefined });

    setDraftCreatedBy([]);
    setDraftUpdatedBy([]);

    setCreatedFrom('');
    setCreatedTo('');
    setUpdatedFrom('');
    setUpdatedTo('');

    setCreatedByFilter([]);
    setUpdatedByFilter([]);

    setSearchInput('');
    handleSearch('');
    onFiltersChange?.();

    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="sm:w-[320px] sm:max-w-none inset-5 start-auto h-auto rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="border-b border-border px-5 py-3.5">
          <SheetTitle>Filter Entry Type</SheetTitle>
        </SheetHeader>

        <SheetBody className="py-0">
          <ScrollArea className="h-[calc(100dvh-11.5rem)]">
            {/* SEARCH */}
            <div className="px-5 pt-5">
              <label className="mb-2 block text-sm font-medium">
                Search Entry Type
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
                    placeholder="Search Entry Type"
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
                      aria-label="Search Entry Type info"
                    >
                      <Info className="size-4" />
                    </Button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>
                      Search by Entry Type, description, effect on salary,
                      approved/unapproved numbers, or custom fields.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            {/* STATUS */}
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

            {/* FIELD FILTERS */}
            <div className="space-y-5 pb-5">
              <OptionFilter
                label="Effect On Salary"
                value={draftEffect}
                onChange={setDraftEffect}
                options={[
                  { value: 'Addition', label: 'Addition' },
                  { value: 'Deduction', label: 'Deduction' },
                  { value: 'none', label: 'Not Set' },
                ]}
                placeholder="Select Effect On Salary"
              />

              <TextFilter
                label="Approved"
                type="number"
                step="any"
                min="0"
                placeholder="Filter by approved number"
                value={draftApproved}
                onChange={setDraftApproved}
              />

              <TextFilter
                label="Unapproved"
                type="number"
                step="any"
                min="0"
                placeholder="Filter by unapproved number"
                value={draftUnapproved}
                onChange={setDraftUnapproved}
              />

              <TextFilter
                label="Description"
                placeholder="Filter by description"
                value={draftDescription}
                onChange={setDraftDescription}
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
                disabled={usersLoading}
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
                disabled={usersLoading}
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

          <Button type="button" className="basis-1/2" onClick={handleApply}>
            Apply
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
