
'use client';

import { useEffect, useState } from 'react';
import {
  format,
  parseISO,
  startOfDay,
  subDays,
  startOfMonth,
  subMonths,
  endOfMonth,
} from 'date-fns';
import { CalendarDays } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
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

/* =========================================================
   HELPERS
========================================================= */

const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter((item) => item && item !== 'all');
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed === 'all') return [];
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && item !== 'all');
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

const EMPTY_RANGE = { from: undefined, to: undefined };

const getPresetDateRange = (presetKey) => {
  const today = startOfDay(new Date());

  switch (presetKey) {
    case 'today':
      return { from: today, to: today };

    case 'yesterday': {
      const yesterday = subDays(today, 1);
      return { from: yesterday, to: yesterday };
    }

    case '7d':
      return { from: subDays(today, 6), to: today };

    case '30d':
      return { from: subDays(today, 29), to: today };

    case 'thisMonth':
      return { from: startOfMonth(today), to: today };

    case 'previousMonth': {
      const previousMonth = subMonths(today, 1);

      return {
        from: startOfMonth(previousMonth),
        to: endOfMonth(previousMonth),
      };
    }

    case '12m':
      return { from: subMonths(today, 12), to: today };

    default:
      return EMPTY_RANGE;
  }
};

const detectDatePreset = (dateRange) => {
  const fromStr = toDateString(dateRange?.from);
  const toStr = toDateString(dateRange?.to);

  if (!fromStr && !toStr) return 'any';

  const presets = [
    'today',
    'yesterday',
    '7d',
    '30d',
    'thisMonth',
    'previousMonth',
    '12m',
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

  return 'custom';
};

/* =========================================================
   DATE RANGE FILTER
========================================================= */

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

    if (nextPreset === 'any') {
      setDate(EMPTY_RANGE);
      setCalendarOpen(false);
      return;
    }

    if (nextPreset === 'custom') {
      setCalendarOpen(true);
      return;
    }

    setDate(getPresetDateRange(nextPreset));
    setCalendarOpen(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-mono">{label}</span>

        {(date?.from || date?.to) && (
          <button
            type="button"
            onClick={() => {
              setPreset('any');
              setDate(EMPTY_RANGE);
              setCalendarOpen(false);
            }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <Select value={preset || 'any'} onValueChange={handlePresetChange}>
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
            This Month - {format(today, 'MMM')}
          </SelectItem>
          <SelectItem value="previousMonth">
            Previous Month - {format(previousMonth, 'MMM')}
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
                  {format(date.from, 'LLL dd, y')} -{' '}
                  {format(date.to, 'LLL dd, y')}
                </span>
              ) : (
                <span className="truncate">
                  {format(date.from, 'LLL dd, y')}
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
              setDate(nextRange || EMPTY_RANGE);

              setPreset(detectDatePreset(nextRange) || 'custom');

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

/* =========================================================
   MULTI SELECT FILTER
========================================================= */

function MultiSelectFilter({
  label,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  options = [],
  selectedIds = [],
  setSelectedIds,
  getId,
  getLabel,
  disabled = false,
}) {
  const mappedOptions = options
    .map((item) => {
      const rawId = getId ? getId(item) : item?.value ?? item?.id;
      const value = rawId !== undefined && rawId !== null ? String(rawId) : '';
      const optionLabel = getLabel
        ? getLabel(item)
        : item?.label ?? item?.name ?? '';

      return {
        value,
        label: String(optionLabel || '').trim(),
      };
    })
    .filter((option) => option.value !== '' && option.label !== '');

  const normalized = normalizeMultiValues(selectedIds);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">{label}</label>

        {normalized.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedIds?.([])}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <MultiSelect
        options={mappedOptions}
        value={normalized}
        onValueChange={(next) =>
          setSelectedIds?.(Array.isArray(next) ? next.map(String) : [])
        }
        placeholder={placeholder}
        searchPlaceholder={searchPlaceholder || `Search ${label.toLowerCase()}...`}
        emptyMessage={emptyMessage || `No ${label.toLowerCase()} found.`}
        className="w-full"
        disabled={disabled}
      />
    </div>
  );
}

/* =========================================================
   STORE CLIENT FILTERS SHEET
========================================================= */

export function StoreClientFiltersSheet({
  trigger,
  setPagination,
  optionsLoading = false,

  // User filter
  users = [],
  selectedUserIds = [],
  setSelectedUserIds,

  // Group filter
  groups = [],
  selectedGroupIds = [],
  setSelectedGroupIds,

  // Item filter
  itemMasterList = [],
  itemNameFilter = [],
  setItemNameFilter,

  // Item type filter
  productTypes = [],
  itemTypeFilter = [],
  setItemTypeFilter,

  // Action filter
  actions = ['Add', 'Edit'],
  actionFilter = [],
  setActionFilter,

  // Date filter
  dateFrom = '',
  setDateFrom,
  dateTo = '',
  setDateTo,
}) {
  const [open, setOpen] = useState(false);

  const [draftUserIds, setDraftUserIds] = useState([]);
  const [draftGroupIds, setDraftGroupIds] = useState([]);
  const [draftItemNames, setDraftItemNames] = useState([]);
  const [draftItemTypes, setDraftItemTypes] = useState([]);
  const [draftActions, setDraftActions] = useState([]);
  const [draftDateRange, setDraftDateRange] = useState(() =>
    toDateRange(dateFrom, dateTo)
  );

  useEffect(() => {
    if (!open) return;

    setDraftUserIds(normalizeMultiValues(selectedUserIds));
    setDraftGroupIds(normalizeMultiValues(selectedGroupIds));
    setDraftItemNames(normalizeMultiValues(itemNameFilter));
    setDraftItemTypes(normalizeMultiValues(itemTypeFilter));
    setDraftActions(normalizeMultiValues(actionFilter));
    setDraftDateRange(toDateRange(dateFrom, dateTo));
    // Only re-sync when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetPagination = () => {
    setPagination?.((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  };

  const handleReset = () => {
    setDraftUserIds([]);
    setDraftGroupIds([]);
    setDraftItemNames([]);
    setDraftItemTypes([]);
    setDraftActions([]);
    setDraftDateRange(EMPTY_RANGE);

    setSelectedUserIds?.([]);
    setSelectedGroupIds?.([]);
    setItemNameFilter?.([]);
    setItemTypeFilter?.([]);
    setActionFilter?.([]);
    setDateFrom?.('');
    setDateTo?.('');

    resetPagination();
    setOpen(false);
  };

  const handleApply = () => {
    setSelectedUserIds?.([...draftUserIds]);
    setSelectedGroupIds?.([...draftGroupIds]);
    setItemNameFilter?.([...draftItemNames]);
    setItemTypeFilter?.([...draftItemTypes]);
    setActionFilter?.([...draftActions]);
    setDateFrom?.(toDateString(draftDateRange?.from));
    setDateTo?.(toDateString(draftDateRange?.to));

    resetPagination();
    setOpen(false);
  };

  const actionOptions = actions.map((action) => ({
    value: String(action),
    label: String(action),
  }));

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
          <SheetTitle>Change Log Filters</SheetTitle>
        </SheetHeader>

        <SheetBody className="flex-1 min-h-0 overflow-hidden py-0">
          <ScrollArea className="h-full">
            <div className="space-y-5 p-5">
              {/* USER */}
              <MultiSelectFilter
                label="User"
                placeholder={optionsLoading ? 'Loading users...' : 'All users'}
                searchPlaceholder="Search users..."
                emptyMessage="No users found."
                options={users}
                selectedIds={draftUserIds}
                setSelectedIds={setDraftUserIds}
                getId={(item) =>
                  item.id ?? item.UserId ?? item.userId ?? item.user_id ?? item._id
                }
                getLabel={(item) =>
                  item.name ??
                  item.UserName ??
                  item.userName ??
                  item.username ??
                  item.fullName ??
                  item.email ??
                  'Unnamed user'
                }
                disabled={optionsLoading}
              />

              {/* GROUP NAME */}
              <MultiSelectFilter
                label="Group Name"
                placeholder={optionsLoading ? 'Loading groups...' : 'All groups'}
                searchPlaceholder="Search groups..."
                emptyMessage="No groups found."
                options={groups}
                selectedIds={draftGroupIds}
                setSelectedIds={setDraftGroupIds}
                getId={(item) =>
                  item.id ?? item._id ?? item.groupId ?? item.GroupId
                }
                getLabel={(item) =>
                  item.groupName ??
                  item.GroupName ??
                  item.name ??
                  'Unnamed group'
                }
                disabled={optionsLoading}
              />

              {/* ITEM NAME */}
              <MultiSelectFilter
                label="Item Name"
                placeholder={optionsLoading ? 'Loading items...' : 'All items'}
                searchPlaceholder="Search items..."
                emptyMessage="No items found."
                options={itemMasterList}
                selectedIds={draftItemNames}
                setSelectedIds={setDraftItemNames}
                getId={(item) =>
                  item.id ??
                  item.ItemMasterid ??
                  item.itemId ??
                  item.itemMasterId
                }
                getLabel={(item) =>
                  item.ItemName ??
                  item.ItemMasterName ??
                  item.itemName ??
                  item.name ??
                  'Unnamed item'
                }
                disabled={optionsLoading}
              />

              {/* ITEM TYPE */}
              <MultiSelectFilter
                label="Item Type"
                placeholder={
                  optionsLoading ? 'Loading item types...' : 'All item types'
                }
                searchPlaceholder="Search item types..."
                emptyMessage="No item types found."
                options={productTypes}
                selectedIds={draftItemTypes}
                setSelectedIds={setDraftItemTypes}
                getId={(item) =>
                  item.id ??
                  item.ItemTypeid ??
                  item.itemTypeId ??
                  item.productTypeId
                }
                getLabel={(item) =>
                  item.ProductType ??
                  item.ItemTypeName ??
                  item.itemTypeName ??
                  item.productType ??
                  item.name ??
                  'Unnamed item type'
                }
                disabled={optionsLoading}
              />

              {/* ACTION */}
              <MultiSelectFilter
                label="Action"
                placeholder="All actions"
                searchPlaceholder="Search actions..."
                emptyMessage="No actions found."
                options={actionOptions}
                selectedIds={draftActions}
                setSelectedIds={setDraftActions}
                getId={(item) => item.value}
                getLabel={(item) => item.label}
              />

              <div className="border-b border-border" />

              {/* DATE RANGE */}
              <DateRangeFilter
                label="Date Range"
                date={draftDateRange}
                setDate={setDraftDateRange}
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
