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

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { MultiSelect } from '@/components/ui/multi-select';

const PAYHEAD_ENTRY_TYPE_OPTIONS = [
  'User Defined Value',
  'Flat Rate',
  'On Attendance',
  'On Production',
  'On Formula',
  'On Adjustment',
].map((value) => ({ value, label: value }));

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

const formatUnitOptionLabel = (unit) => {
  const name = unit?.unitName ? String(unit.unitName).trim() : '';
  const abbr = unit?.abbreviation ? String(unit.abbreviation).trim() : '';
  if (name && abbr) return `${name} (${abbr})`;
  return name || abbr || '-';
};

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

const MultiSelectFilter = ({
  label,
  value = [],
  onChange,
  options = [],
  placeholder,
  searchPlaceholder,
  emptyMessage,
  tooltip,
  disabled = false,
}) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <MultiSelect
      options={options}
      value={normalizeMultiValues(value)}
      onValueChange={(values) =>
        onChange?.(Array.isArray(values) ? values.map(String) : [])
      }
      placeholder={placeholder || `Select ${label}`}
      searchPlaceholder={searchPlaceholder || `Search ${label.toLowerCase()}...`}
      emptyMessage={emptyMessage || 'No options found.'}
      className="w-full"
      disabled={disabled}
    />
  </div>
);

const TextFilter = ({ label, placeholder, value, onChange, tooltip }) => (
  <div className="flex flex-col gap-2.5 px-5">
    <FilterLabel label={label} tooltip={tooltip} />

    <Input
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      autoComplete="off"
    />
  </div>
);

export function PayHeadFiltersSheet({
  trigger,

  payHeadTypeFilter,
  setPayHeadTypeFilter,

  unitFilter,
  setUnitFilter,

  payHeadEntryTypeFilter,
  setPayHeadEntryTypeFilter,

  descriptionFilter,
  setDescriptionFilter,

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
  const [payHeadTypes, setPayHeadTypes] = useState([]);
  const [units, setUnits] = useState([]);
  const [dropdownsLoading, setDropdownsLoading] = useState(false);

  const [draftPayHeadTypes, setDraftPayHeadTypes] = useState(() =>
    normalizeMultiValues(payHeadTypeFilter),
  );
  const [draftUnits, setDraftUnits] = useState(() =>
    normalizeMultiValues(unitFilter),
  );
  const [draftEntryTypes, setDraftEntryTypes] = useState(() =>
    normalizeMultiValues(payHeadEntryTypeFilter),
  );
  const [draftDescription, setDraftDescription] = useState(
    descriptionFilter || '',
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

    const fetchOptions = async () => {
      try {
        setUsersLoading(true);
        setDropdownsLoading(true);

        const [usersResponse, dropdownsResponse] = await Promise.all([
          apiFetch('/api/inventory/filter-users', { cache: 'no-store' }),
          apiFetch('/api/hr/payheads?type=dropdowns', { cache: 'no-store' }),
        ]);

        const [usersResult, dropdownsResult] = await Promise.all([
          usersResponse.json().catch(() => ({})),
          dropdownsResponse.json().catch(() => ({})),
        ]);

        if (!cancelled) {
          if (usersResponse.ok && usersResult.success) {
            setUsers(
              (usersResult.data || []).map((user) => ({
                ...user,
                id: String(user.id),
              })),
            );
          } else {
            setUsers([]);
          }

          if (dropdownsResponse.ok && dropdownsResult.success) {
            setPayHeadTypes(
              Array.isArray(dropdownsResult.data?.payHeadTypes)
                ? dropdownsResult.data.payHeadTypes
                : [],
            );
            setUnits(
              Array.isArray(dropdownsResult.data?.units)
                ? dropdownsResult.data.units
                : [],
            );
          } else {
            setPayHeadTypes([]);
            setUnits([]);
          }
        }
      } catch (error) {
        console.error('PAYHEAD FILTER OPTIONS ERROR:', error);
        if (!cancelled) {
          setUsers([]);
          setPayHeadTypes([]);
          setUnits([]);
        }
      } finally {
        if (!cancelled) {
          setUsersLoading(false);
          setDropdownsLoading(false);
        }
      }
    };

    void fetchOptions();

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    setDraftPayHeadTypes(normalizeMultiValues(payHeadTypeFilter));
    setDraftUnits(normalizeMultiValues(unitFilter));
    setDraftEntryTypes(normalizeMultiValues(payHeadEntryTypeFilter));
    setDraftDescription(descriptionFilter || '');
    setDraftStatus(statusFilter || 'all');

    setCreatedDate(toDateRange(createdFrom, createdTo));
    setUpdatedDate(toDateRange(updatedFrom, updatedTo));

    setDraftCreatedBy(normalizeMultiValues(createdByFilter));
    setDraftUpdatedBy(normalizeMultiValues(updatedByFilter));
  }, [
    open,
    payHeadTypeFilter,
    unitFilter,
    payHeadEntryTypeFilter,
    descriptionFilter,
    statusFilter,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    createdByFilter,
    updatedByFilter,
  ]);

  const userOptions = users.map((user) => ({
    value: String(user.id),
    label: user.name || user.email || String(user.id),
  }));

  const payHeadTypeOptions = payHeadTypes.map((type) => ({
    value: String(type.id),
    label: type.status === false ? `${type.name} [Inactive]` : type.name,
  }));

  const unitOptions = units.map((unit) => ({
    value: String(unit.id),
    label: `${formatUnitOptionLabel(unit)}${unit.status === false ? ' [Inactive]' : ''}`,
  }));

  const handleApply = () => {
    setPayHeadTypeFilter(normalizeMultiValues(draftPayHeadTypes));
    setUnitFilter(normalizeMultiValues(draftUnits));
    setPayHeadEntryTypeFilter(normalizeMultiValues(draftEntryTypes));
    setDescriptionFilter(draftDescription.trim());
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
    setDraftPayHeadTypes([]);
    setDraftUnits([]);
    setDraftEntryTypes([]);
    setDraftDescription('');
    setDraftStatus('all');

    setPayHeadTypeFilter([]);
    setUnitFilter([]);
    setPayHeadEntryTypeFilter([]);
    setDescriptionFilter('');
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
          <SheetTitle>Filter PayHead</SheetTitle>
        </SheetHeader>

        <SheetBody className="py-0">
          <ScrollArea className="h-[calc(100dvh-11.5rem)]">
            {/* SEARCH */}
            <div className="px-5 pt-5">
              <label className="mb-2 block text-sm font-medium">
                Search PayHead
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
                    placeholder="Search PayHead"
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
                      aria-label="Search PayHead info"
                    >
                      <Info className="size-4" />
                    </Button>
                  </TooltipTrigger>

                  <TooltipContent>
                    <p>
                      Search by PayHead Name, PayHead Type, Unit, Entry Type,
                      description, or custom fields.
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
              <MultiSelectFilter
                label="PayHead Type"
                value={draftPayHeadTypes}
                onChange={setDraftPayHeadTypes}
                options={payHeadTypeOptions}
                placeholder="Select PayHead Type"
                searchPlaceholder="Search PayHead Type..."
                emptyMessage="No PayHead Types found."
                disabled={dropdownsLoading}
              />

              <MultiSelectFilter
                label="Unit Of Measure"
                value={draftUnits}
                onChange={setDraftUnits}
                options={unitOptions}
                placeholder="Select Unit Of Measure"
                searchPlaceholder="Search unit..."
                emptyMessage="No units found."
                disabled={dropdownsLoading}
              />

              <MultiSelectFilter
                label="PayHead Entry Type"
                value={draftEntryTypes}
                onChange={setDraftEntryTypes}
                options={PAYHEAD_ENTRY_TYPE_OPTIONS}
                placeholder="Select Entry Type"
                searchPlaceholder="Search entry type..."
                emptyMessage="No entry types found."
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

              <MultiSelectFilter
                label="Created By"
                value={draftCreatedBy}
                onChange={setDraftCreatedBy}
                options={userOptions}
                emptyMessage="No users found."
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

              <MultiSelectFilter
                label="Updated By"
                value={draftUpdatedBy}
                onChange={setDraftUpdatedBy}
                options={userOptions}
                emptyMessage="No users found."
                disabled={usersLoading}
              />
            </div>

            {(usersLoading || dropdownsLoading) && (
              <p className="px-5 pb-4 text-xs text-muted-foreground">
                Loading filter options...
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
