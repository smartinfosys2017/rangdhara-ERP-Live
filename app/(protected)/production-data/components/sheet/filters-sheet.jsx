
'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Info, CalendarDays, Search, X } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { MultiSelect } from '@/components/ui/multi-select';

/* -------------------------------------------------------
   HELPERS
------------------------------------------------------- */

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

const capitalizeWords = (value = '') =>
  String(value).replace(/(^|\s)([a-z])/g, (_, space, char) =>
    `${space}${char.toUpperCase()}`
  );

const formatShiftTime = (value) => {
  if (!value) return '--';

  const match = String(value).match(/(\d{1,2}):(\d{2})/);

  if (!match) return String(value);

  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;

  return `${String(hour12).padStart(2, '0')}:${minutes} ${period}`;
};

const getShiftLabel = (shift) =>
  `${shift?.name || ''} (${formatShiftTime(shift?.inTime)} - ${formatShiftTime(shift?.outTime)})`;

const getStaffLabel = (staff, positions = []) => {
  const name =
    `${staff?.firstName || ''} ${staff?.lastName || ''}`.trim() ||
    staff?.email ||
    `Staff #${staff?.id}`;

  const position = positions.find(
    (item) => String(item.id) === String(staff?.positionId)
  );

  const designation =
    position?.positionName ||
    position?.name ||
    '';

  return capitalizeWords(
    designation ? `${name} (${designation})` : name
  );
};
const getOptionLabel = (option) =>
  option?.label ??
  option?.name ??
  option?.departmentName ??
  option?.fullName ??
  String(option?.id ?? option?.value ?? '');

const getOptionValue = (option) =>
  String(option?.value ?? option?.id ?? '');
/* -------------------------------------------------------
   COMMON LABEL
------------------------------------------------------- */

const FilterLabel = ({ children }) => (
  <label className="block text-sm font-medium leading-none text-foreground">
    {children}
  </label>
);

/* -------------------------------------------------------
   DATE RANGE FILTER
------------------------------------------------------- */

const DateRangeFilter = ({ label, date, setDate }) => (
  <div className="flex flex-col gap-2 px-5">
    <FilterLabel>{label}</FilterLabel>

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

/* -------------------------------------------------------
   USER FILTER
------------------------------------------------------- */

const UserFilter = ({
  label,
  value,
  onChange,
  users = [],
}) => (
  <div className="flex flex-col gap-2 px-5">
    <FilterLabel>{label}</FilterLabel>

    <Select
      value={value || 'all'}
      onValueChange={onChange}
    >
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

/* -------------------------------------------------------
   SINGLE SELECT FILTER
------------------------------------------------------- */

const FilterSelect = ({
  label,
  value,
  onChange,
  options = [],
}) => (
  <div className="flex flex-col gap-2 px-5">
    <FilterLabel>{label}</FilterLabel>

    <Select
      value={String(value || 'all')}
      onValueChange={onChange}
    >
      <SelectTrigger className="w-full">
        <SelectValue
          placeholder={`Select ${label.replace(/^Select /, '').toLowerCase()}`}
        />
      </SelectTrigger>

      <SelectContent>
        <SelectItem value="all">All</SelectItem>

        {options.map((option) => {
          const optionValue = getOptionValue(option);
          const optionLabel = getOptionLabel(option);

          if (!optionValue || optionValue === 'all') return null;

          return (
            <SelectItem
              key={optionValue}
              value={optionValue}
            >
              {optionLabel}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  </div>
);

/* -------------------------------------------------------
   MULTI SELECT FILTER
------------------------------------------------------- */

const MultiFilterSelect = ({
  label,
  value = [],
  onChange,
  options = [],
  placeholder,
  searchPlaceholder,
  emptyMessage,
  disabled = false,
}) => (
  <div className="flex flex-col gap-2 px-5">
    <FilterLabel>{label}</FilterLabel>

    <MultiSelect
      options={options}
      value={(value || []).map(String)}
      onValueChange={(values) =>
        onChange?.(values.map(String))
      }
      placeholder={placeholder || `Select ${label.toLowerCase()}`}
      searchPlaceholder={
        searchPlaceholder || `Search ${label.toLowerCase()}...`
      }
      emptyMessage={
        emptyMessage || `No ${label.toLowerCase()} found.`
      }
      className="w-full"
      disabled={disabled}
    />
  </div>
);

/* -------------------------------------------------------
   QUANTITY RANGE FILTER
------------------------------------------------------- */

const QuantityRangeFilter = ({
  min,
  max,
  onMinChange,
  onMaxChange,
}) => (
  <div className="flex flex-col gap-2 px-5">
    <FilterLabel>Production Quantity</FilterLabel>

    <div className="grid grid-cols-2 gap-2">
      <input
        type="number"
        min="0"
        placeholder="Min quantity"
        value={min}
        onChange={(e) => onMinChange(e.target.value)}
        className="h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <input
        type="number"
        min="0"
        placeholder="Max quantity"
        value={max}
        onChange={(e) => onMaxChange(e.target.value)}
        className="h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  </div>
);

/* -------------------------------------------------------
   PRODUCTION FILTER SHEET
------------------------------------------------------- */

export function ProductionClientFiltersSheet({
  trigger,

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

  searchInput = '',
  setSearchInput,
  handleSearch,

  shifts = [],
  items = [],
  machines = [],
  departments = [],
  staff = [],

  shiftFilter = 'all',
  setShiftFilter,

  itemFilter = 'all',
  setItemFilter,

  machineFilter = 'all',
  setMachineFilter,

  departmentFilters = [],
  setDepartmentFilters,

  staffFilters = [],
  setStaffFilters,

  productionFrom = '',
  setProductionFrom,

  productionTo = '',
  setProductionTo,

  quantityMin = '',
  setQuantityMin,

  quantityMax = '',
  setQuantityMax,
}) {
  const [open, setOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [positions, setPositions] = useState([]);

  const [createdDate, setCreatedDate] = useState(
    () => toDateRange(createdFrom, createdTo)
  );

  const [updatedDate, setUpdatedDate] = useState(
    () => toDateRange(updatedFrom, updatedTo)
  );

  const [productionDate, setProductionDate] = useState(
    () => toDateRange(productionFrom, productionTo)
  );

  const [draftCreatedBy, setDraftCreatedBy] = useState(
    createdByFilter || 'all'
  );

  const [draftUpdatedBy, setDraftUpdatedBy] = useState(
    updatedByFilter || 'all'
  );

  const [draftShift, setDraftShift] = useState(
    shiftFilter || 'all'
  );

  const [draftItem, setDraftItem] = useState(
    itemFilter || 'all'
  );

  const [draftMachine, setDraftMachine] = useState(
    machineFilter || 'all'
  );

  const [draftDepartments, setDraftDepartments] = useState(
    departmentFilters || []
  );

  const [draftStaff, setDraftStaff] = useState(
    staffFilters || []
  );

  const [draftQuantityMin, setDraftQuantityMin] = useState(
    quantityMin || ''
  );

  const [draftQuantityMax, setDraftQuantityMax] = useState(
    quantityMax || ''
  );

  const [staffList, setStaffList] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  const departmentKey = draftDepartments.map(String).join(',');

  /* FETCH CREATED/UPDATED USERS */

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const fetchUsers = async () => {
      try {
        const response = await fetch('/api/production/filter-users');

        const result = await response.json();

        if (cancelled) return;

        if (response.ok && result.success) {
          setUsers(
            (result.data || []).map((user) => ({
              ...user,
              id: String(user.id),
            }))
          );
        } else {
          setUsers([]);
          console.error(
            'Failed to fetch filter users:',
            result.message
          );
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Error fetching filter users:', error);
          setUsers([]);
        }
      }
    };

    fetchUsers();

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const loadPositions = async () => {
      try {
        const response = await fetch(
          '/api/hr/Position?page=1&limit=10000&sort=createdAt&dir=desc',
          {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
            },
            cache: 'no-store',
          }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to load positions.');
        }

        if (cancelled) return;

        const list = Array.isArray(result)
          ? result
          : Array.isArray(result.data)
            ? result.data
            : Array.isArray(result.data?.data)
              ? result.data.data
              : [];

        setPositions(list);

        console.log('PRODUCTION FILTER POSITIONS:', list);
      } catch (error) {
        if (cancelled) return;

        console.error('PRODUCTION FILTER POSITIONS ERROR:', error);
        setPositions([]);
      }
    };

    loadPositions();

    return () => {
      cancelled = true;
    };
  }, [open]);

  /* FETCH STAFF BY DEPARTMENT */

  useEffect(() => {
    if (!open) return;

    if (!departmentKey) {
      setStaffList([]);
      setDraftStaff([]);
      return;
    }

    let cancelled = false;

    const loadStaff = async () => {
      setLoadingStaff(true);

      try {
        const response = await fetch(
          `/api/production?type=staff&departmentIds=${encodeURIComponent(departmentKey)}`,
          {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
            },
            cache: 'no-store',
          }
        );

        const contentType =
          response.headers.get('content-type') || '';

        if (!contentType.includes('application/json')) {
          throw new Error('Invalid staff API response.');
        }

        const result = await response.json();

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || 'Failed to load staff.'
          );
        }

        if (cancelled) return;

        const list = Array.isArray(result.data)
          ? result.data
          : [];

        setStaffList(list);

        const validIds = new Set(
          list.map((person) => String(person.id))
        );

        setDraftStaff((previous) =>
          previous.filter((id) => validIds.has(String(id)))
        );
      } catch (error) {
        if (cancelled) return;

        console.error('PRODUCTION FILTER STAFF ERROR:', error);

        setStaffList([]);
        setDraftStaff([]);
      } finally {
        if (!cancelled) {
          setLoadingStaff(false);
        }
      }
    };

    loadStaff();

    return () => {
      cancelled = true;
    };
  }, [open, departmentKey]);

  /* REFRESH DRAFT VALUES WHEN OPENING */

  useEffect(() => {
    if (!open) return;

    setCreatedDate(toDateRange(createdFrom, createdTo));
    setUpdatedDate(toDateRange(updatedFrom, updatedTo));
    setProductionDate(toDateRange(productionFrom, productionTo));

    setDraftCreatedBy(createdByFilter || 'all');
    setDraftUpdatedBy(updatedByFilter || 'all');

    setDraftShift(shiftFilter || 'all');
    setDraftItem(itemFilter || 'all');
    setDraftMachine(machineFilter || 'all');

    setDraftDepartments(departmentFilters || []);
    setDraftStaff(staffFilters || []);

    setDraftQuantityMin(quantityMin || '');
    setDraftQuantityMax(quantityMax || '');
  }, [
    open,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    productionFrom,
    productionTo,
    createdByFilter,
    updatedByFilter,
    shiftFilter,
    itemFilter,
    machineFilter,
    departmentFilters,
    staffFilters,
    quantityMin,
    quantityMax,
  ]);

  /* RESET FILTERS */

  const handleReset = () => {
    setCreatedDate({ from: undefined, to: undefined });
    setUpdatedDate({ from: undefined, to: undefined });
    setProductionDate({ from: undefined, to: undefined });

    setDraftCreatedBy('all');
    setDraftUpdatedBy('all');

    setDraftShift('all');
    setDraftItem('all');
    setDraftMachine('all');

    setDraftDepartments([]);
    setDraftStaff([]);

    setDraftQuantityMin('');
    setDraftQuantityMax('');

    setCreatedFrom?.('');
    setCreatedTo?.('');

    setUpdatedFrom?.('');
    setUpdatedTo?.('');

    setProductionFrom?.('');
    setProductionTo?.('');

    setCreatedByFilter?.('');
    setUpdatedByFilter?.('');

    setShiftFilter?.('all');
    setItemFilter?.('all');
    setMachineFilter?.('all');

    setDepartmentFilters?.([]);
    setStaffFilters?.([]);

    setQuantityMin?.('');
    setQuantityMax?.('');

    setStaffList([]);

    setSearchInput?.('');
    handleSearch?.('');

    setOpen(false);
  };

  /* APPLY FILTERS */

  const handleApply = () => {
    setCreatedFrom?.(toDateString(createdDate?.from));
    setCreatedTo?.(toDateString(createdDate?.to));

    setUpdatedFrom?.(toDateString(updatedDate?.from));
    setUpdatedTo?.(toDateString(updatedDate?.to));

    setProductionFrom?.(toDateString(productionDate?.from));
    setProductionTo?.(toDateString(productionDate?.to));

    setCreatedByFilter?.(
      draftCreatedBy === 'all' ? '' : draftCreatedBy
    );

    setUpdatedByFilter?.(
      draftUpdatedBy === 'all' ? '' : draftUpdatedBy
    );

    setShiftFilter?.(draftShift);
    setItemFilter?.(draftItem);
    setMachineFilter?.(draftMachine);

    setDepartmentFilters?.(draftDepartments);
    setStaffFilters?.(draftStaff);

    setQuantityMin?.(draftQuantityMin);
    setQuantityMax?.(draftQuantityMax);

    setOpen(false);
  };

  /* -------------------------------------------------------
     RENDER
  ------------------------------------------------------- */

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger}
      </SheetTrigger>

      <SheetContent
        className="inset-5 start-auto h-auto rounded-lg p-0 sm:w-[360px] sm:max-w-none [&_[data-slot=sheet-close]]:top-4 [&_[data-slot=sheet-close]]:end-5"
      >
        <SheetHeader className="border-b border-border px-5 py-3.5">
          <SheetTitle>Filter Production</SheetTitle>
        </SheetHeader>

        <SheetBody className="py-0">
          <ScrollArea className="h-[calc(100dvh-11.5rem)]">
            {/* SEARCH */}

            <div className="px-5 pt-5">
              <div className="flex items-center gap-2">
                <form
                  className="relative flex w-full"
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleSearch?.(searchInput);
                    setOpen(false);
                  }}
                >
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                  <Input
                    placeholder="Search production"
                    value={searchInput}
                    onChange={(event) =>
                      setSearchInput?.(event.target.value)
                    }
                    className="w-full pl-9 pr-9"
                    autoComplete="off"
                  />

                  {searchInput.length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setSearchInput?.('');
                        handleSearch?.('');
                        setOpen(false);
                      }}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </form>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                    >
                      <Info className="size-4" />
                    </Button>
                  </TooltipTrigger>

                  <TooltipContent>
                    Search by remarks or custom fields.
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            <div className="my-5 border-b border-border" />

            {/* PRODUCTION FILTERS */}

            <div className="space-y-5 pb-5">
              <DateRangeFilter
                label="Production Date"
                date={productionDate}
                setDate={setProductionDate}
              />

              <FilterSelect
                label="Select Shift"
                value={draftShift}
                onChange={setDraftShift}
                options={shifts.map((shift) => ({
                  value: String(shift.id),
                  label: getShiftLabel(shift),
                }))}
              />

              <FilterSelect
                label="Item"
                value={draftItem}
                onChange={setDraftItem}
                options={items}
              />

              <FilterSelect
                label="Machine"
                value={draftMachine}
                onChange={setDraftMachine}
                options={machines}
              />

              <MultiFilterSelect
                label="Department"
                value={draftDepartments}
                onChange={(values) => {
                  setDraftDepartments(values);
                  setDraftStaff([]);
                }}
                options={departments.map((department) => ({
                  label:
                    department.name ||
                    department.departmentName ||
                    `Department #${department.id}`,
                  value: String(department.id),
                }))}
                placeholder="All"
                searchPlaceholder="Search departments..."
                emptyMessage="No departments found."
              />

              <MultiFilterSelect
                label="Select Staff"
                value={draftStaff}
                onChange={setDraftStaff}
                options={staffList.map((person) => ({
                  label: getStaffLabel(person, positions),
                  value: String(person.id),
                }))}
                placeholder={
                  !draftDepartments.length
                    ? 'Select department first'
                    : loadingStaff
                      ? 'Loading staff...'
                      : 'Select staff'
                }
                searchPlaceholder="Search staff..."
                emptyMessage="No staff found in selected departments."
                disabled={!draftDepartments.length || loadingStaff}
              />

              <QuantityRangeFilter
                min={draftQuantityMin}
                max={draftQuantityMax}
                onMinChange={setDraftQuantityMin}
                onMaxChange={setDraftQuantityMax}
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
