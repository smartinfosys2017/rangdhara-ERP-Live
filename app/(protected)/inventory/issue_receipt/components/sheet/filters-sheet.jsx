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
import {
  CalendarDays,
  Search,
  X,
  BookmarkPlus,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';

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
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

import { MultiSelect } from '@/components/ui/multi-select';
import { SelectSearch } from '@/components/ui/select-search';

// ======================================================
// HELPERS
// ======================================================

const normalizeIds = (values) => {
  if (Array.isArray(values)) {
    return values
      .filter((value) => value !== null && value !== undefined && value !== '' && value !== 'all')
      .map((value) => String(value));
  }
  if (typeof values === 'string') {
    const trimmed = values.trim();
    if (!trimmed || trimmed === 'all') return [];
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && item !== 'all');
  }
  return [];
};

const createOptions = (items = [], getId, getLabel) => {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      const id = getId(item);
      const label = getLabel(item);

      if (id === null || id === undefined || id === '') {
        return null;
      }

      return {
        value: String(id),
        label: String(label ?? ''),
        disabled: Boolean(item.disabled),
      };
    })
    .filter(Boolean);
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

const toDateString = (date) =>
  date ? format(date, 'yyyy-MM-dd') : '';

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
      return { from: undefined, to: undefined };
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

// ======================================================
// DATE PRESET OPTIONS
// ======================================================

const getDatePresetOptions = () => {
  const today = startOfDay(new Date());
  const previousMonth = subMonths(today, 1);

  return [
    { label: 'Any Time', value: 'any' },
    { label: 'Today', value: 'today' },
    { label: 'Yesterday', value: 'yesterday' },
    { label: 'Last 7 Days', value: '7d' },
    { label: 'Last 30 Days', value: '30d' },
    {
      label: `This Month - ${format(today, 'MMM')}`,
      value: 'thisMonth',
    },
    {
      label: `Previous Month - ${format(previousMonth, 'MMM')}`,
      value: 'previousMonth',
    },
    { label: 'Last 12 Months', value: '12m' },
    { label: 'Custom', value: 'custom' },
  ];
};

// ======================================================
// DATE RANGE FILTER
// ======================================================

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
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-mono">
          {label}
        </span>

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

      {/* Date Preset Dropdown */}
      <Select
        value={preset || "any"}
        onValueChange={handlePresetChange}
      >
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

      {/* Custom Calendar */}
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
              setDate(
                nextRange || {
                  from: undefined,
                  to: undefined,
                }
              );

              setPreset(
                detectDatePreset(nextRange) || "custom"
              );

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

// ======================================================
// USER FILTER - SINGLE SELECT
// ======================================================

const UserFilter = ({
  label,
  value = [],
  onChange,
  users = [],
  loading = false,
}) => {
  const options = [
    ...createOptions(
      users,
      (user) => user.id,
      (user) => user.name,
    ),
  ];

  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-sm font-medium text-mono">
        {label}
      </span>

      <MultiSelect
        options={options}
        value={normalizeIds(value)}
        onValueChange={(values) =>
          onChange?.(Array.isArray(values) ? values.map(String) : [])
        }
        placeholder={loading ? 'Loading users...' : `Select ${label}`}
        searchPlaceholder="Search users..."
        emptyMessage="No users found."
        className="w-full"
        disabled={loading}
      />
    </div>
  );
};

// ======================================================
// MAIN FILTER SHEET
// ======================================================

export function StoreClientFiltersSheet({
  trigger,
  setPagination,

  quantityMin = '',
  setQuantityMin,
  quantityMax = '',
  setQuantityMax,

  priceMin = '',
  setPriceMin,
  priceMax = '',
  setPriceMax,

  issueByFilter = [],
  setIssueByFilter,

  receivedByFilter = [],
  setReceivedByFilter,

  transactionTypeFilter = [],
  setTransactionTypeFilter,

  selectedGroupIds = [],
  setSelectedGroupIds,

  itemTypeFilter = [],
  setItemTypeFilter,

  itemNameFilter = [],
  setItemNameFilter,

  staffFilterList = [],
  transactionTypes = [],
  groups: initialGroups = [],
  productTypes = [],
  itemMasterList = [],

  addedFrom = '',
  setAddedFrom,
  addedTo = '',
  setAddedTo,

  issueFrom = '',
  setIssueFrom,
  issueTo = '',
  setIssueTo,

  updatedFrom = '',
  setUpdatedFrom,
  updatedTo = '',
  setUpdatedTo,

  createdBy = '',
  setCreatedBy,
  updatedBy = '',
  setUpdatedBy,

  searchInput = '',
  setSearchInput,
  handleSearch,

  onSaveReportTemplate,
}) {
  const [open, setOpen] = useState(false);

  // ======================================================
  // USERS
  // ======================================================

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // ======================================================
  // GROUPS
  // ======================================================

  const [groups, setGroups] = useState(initialGroups);
  const [groupsLoading, setGroupsLoading] = useState(false);

  // ======================================================
  // DRAFT NUMERIC FILTERS
  // ======================================================

  const [draftQuantityMin, setDraftQuantityMin] = useState(quantityMin ?? '');
  const [draftQuantityMax, setDraftQuantityMax] = useState(quantityMax ?? '');
  const [draftPriceMin, setDraftPriceMin] = useState(priceMin ?? '');
  const [draftPriceMax, setDraftPriceMax] = useState(priceMax ?? '');

  // ======================================================
  // DRAFT MULTI-SELECT FILTERS
  // ======================================================

  const [draftIssueBy, setDraftIssueBy] = useState(
    () => normalizeIds(issueByFilter),
  );

  const [draftReceivedBy, setDraftReceivedBy] = useState(
    () => normalizeIds(receivedByFilter),
  );

  const [draftTransactionTypes, setDraftTransactionTypes] = useState(
    () => normalizeIds(transactionTypeFilter),
  );

  const [draftGroupIds, setDraftGroupIds] = useState(
    () => normalizeIds(selectedGroupIds),
  );

  const [draftItemTypes, setDraftItemTypes] = useState(
    () => normalizeIds(itemTypeFilter),
  );

  const [draftItemNames, setDraftItemNames] = useState(
    () => normalizeIds(itemNameFilter),
  );

  // ======================================================
  // DRAFT USER FILTERS
  // ======================================================

  const [draftCreatedBy, setDraftCreatedBy] = useState(() =>
    normalizeIds(createdBy),
  );
  const [draftUpdatedBy, setDraftUpdatedBy] = useState(() =>
    normalizeIds(updatedBy),
  );

  // ======================================================
  // DRAFT DATE FILTERS
  // ======================================================

  const [draftAddedDate, setDraftAddedDate] = useState(
    () => toDateRange(addedFrom, addedTo),
  );

  const [draftIssueDate, setDraftIssueDate] = useState(
    () => toDateRange(issueFrom, issueTo),
  );

  const [draftUpdatedDate, setDraftUpdatedDate] = useState(
    () => toDateRange(updatedFrom, updatedTo),
  );

  // ======================================================
  // FETCH USERS
  // ======================================================

  useEffect(() => {
    let isMounted = true;

    const fetchUsers = async () => {
      setUsersLoading(true);

      try {
        const response = await fetch('/api/inventory/filter-users', {
          method: 'GET',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
          },
        });

        const result = await response.json();

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to fetch users.');
        }

        const userList = Array.isArray(result.data)
          ? result.data
          : [];

        if (isMounted) {
          setUsers(userList);
        }
      } catch (error) {
        console.error('Failed to fetch filter users:', error);

        if (isMounted) {
          setUsers([]);
        }
      } finally {
        if (isMounted) {
          setUsersLoading(false);
        }
      }
    };

    fetchUsers();

    return () => {
      isMounted = false;
    };
  }, []);

  // ======================================================
  // FETCH GROUPS
  // ======================================================

  useEffect(() => {
    let cancelled = false;

    const loadGroups = async () => {
      setGroupsLoading(true);

      try {
        const response = await fetch(
          '/api/inventory/item-groups?limit=10000&sort=GroupName&dir=asc&status=active',
          {
            credentials: 'same-origin',
            headers: {
              Accept: 'application/json',
            },
          },
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
          throw new Error(result.message || 'Failed to load groups');
        }

        const list = Array.isArray(result.data)
          ? result.data
          : Array.isArray(result.data?.groups)
            ? result.data.groups
            : Array.isArray(result.groups)
              ? result.groups
              : [];

        const uniqueGroups = [
          ...new Map(
            list
              .filter((group) => {
                const id = group.id ?? group._id ?? group.groupId;

                return (
                  id != null &&
                  typeof group.groupName === 'string' &&
                  group.groupName.trim()
                );
              })
              .map((group) => {
                const id = group.id ?? group._id ?? group.groupId;

                return [
                  String(id),
                  {
                    id: String(id),
                    groupName: group.groupName.trim(),
                  },
                ];
              }),
          ).values(),
        ].sort((a, b) =>
          a.groupName.localeCompare(b.groupName),
        );

        if (!cancelled) {
          setGroups(uniqueGroups);
        }
      } catch (error) {
        console.error('LOAD GROUP NAMES ERROR:', error);

        if (!cancelled) {
          setGroups([]);
        }
      } finally {
        if (!cancelled) {
          setGroupsLoading(false);
        }
      }
    };

    loadGroups();

    return () => {
      cancelled = true;
    };
  }, []);

  // ======================================================
  // RESET PAGINATION
  // ======================================================

  const resetPagination = () => {
    setPagination?.((previous) => ({
      ...previous,
      pageIndex: 0,
    }));
  };

  // ======================================================
  // SYNC DRAFT VALUES WHEN SHEET OPENS
  // ======================================================

  useEffect(() => {
    if (!open) return;

    setDraftQuantityMin(quantityMin ?? '');
    setDraftQuantityMax(quantityMax ?? '');
    setDraftPriceMin(priceMin ?? '');
    setDraftPriceMax(priceMax ?? '');

    setDraftIssueBy(normalizeIds(issueByFilter));
    setDraftReceivedBy(normalizeIds(receivedByFilter));
    setDraftTransactionTypes(normalizeIds(transactionTypeFilter));
    setDraftGroupIds(normalizeIds(selectedGroupIds));
    setDraftItemTypes(normalizeIds(itemTypeFilter));
    setDraftItemNames(normalizeIds(itemNameFilter));

    setDraftAddedDate(toDateRange(addedFrom, addedTo));
    setDraftIssueDate(toDateRange(issueFrom, issueTo));
    setDraftUpdatedDate(toDateRange(updatedFrom, updatedTo));

    setDraftCreatedBy(normalizeIds(createdBy));
    setDraftUpdatedBy(normalizeIds(updatedBy));
  }, [
    open,
    quantityMin,
    quantityMax,
    priceMin,
    priceMax,
    issueByFilter,
    receivedByFilter,
    transactionTypeFilter,
    selectedGroupIds,
    itemTypeFilter,
    itemNameFilter,
    addedFrom,
    addedTo,
    issueFrom,
    issueTo,
    updatedFrom,
    updatedTo,
    createdBy,
    updatedBy,
  ]);

  // ======================================================
  // DROPDOWN OPTIONS
  // ======================================================

  const issueByOptions = createOptions(
    staffFilterList,
    (item) => item.id,
    (item) => item.name,
  );

  const receivedByOptions = issueByOptions;

  const transactionTypeOptions = createOptions(
    transactionTypes,
    (item) => item.id ?? item.TransactionTypeid,
    (item) =>
      item.TransactionTypeName ??
      item.transactionTypeName ??
      item.name ??
      item.TransactionType ??
      'Unnamed transaction type',
  );

  const groupOptions = createOptions(
    groups,
    (item) => item.id ?? item._id ?? item.groupId,
    (item) => item.groupName,
  );

  const itemTypeOptions = createOptions(
    productTypes,
    (item) => item.id ?? item.ItemTypeid,
    (item) =>
      item.ItemTypeName ??
      item.itemTypeName ??
      item.name ??
      item.ProductType ??
      'Unnamed item type',
  );

  const itemNameOptions = createOptions(
    itemMasterList,
    (item) => item.id ?? item.ItemMasterid,
    (item) =>
      item.ItemName ??
      item.ItemMasterName ??
      item.itemName ??
      item.name ??
      'Unnamed item',
  );

  // ======================================================
  // BUILD REPORT FILTER OPTIONS
  // ======================================================

  const buildFilterOptions = () => {
    const searchValue = String(searchInput ?? '').trim();

    return {
      search: searchValue,
      query: searchValue,

      quantityMin: draftQuantityMin ?? '',
      quantityMax: draftQuantityMax ?? '',

      priceMin: draftPriceMin ?? '',
      priceMax: draftPriceMax ?? '',

      issueById: [...draftIssueBy],
      receivedById: [...draftReceivedBy],

      transactionTypeId: [...draftTransactionTypes],
      groupId: [...draftGroupIds],
      itemTypeId: [...draftItemTypes],
      itemId: [...draftItemNames],

      createdFrom: toDateString(draftAddedDate?.from),
      createdTo: toDateString(draftAddedDate?.to),

      issueFrom: toDateString(draftIssueDate?.from),
      issueTo: toDateString(draftIssueDate?.to),

      updatedFrom: toDateString(draftUpdatedDate?.from),
      updatedTo: toDateString(draftUpdatedDate?.to),

      createdBy: normalizeIds(draftCreatedBy),
      updatedBy: normalizeIds(draftUpdatedBy),
    };
  };

  // ======================================================
  // SAVE REPORT TEMPLATE
  // ======================================================

  const handleReportTemplate = () => {
    if (typeof onSaveReportTemplate !== 'function') {
      console.error('onSaveReportTemplate callback was not provided.');
      return;
    }

    const filterOptions = buildFilterOptions();

    onSaveReportTemplate(filterOptions);
    setOpen(false);
  };

  // ======================================================
  // RESET ALL FILTERS
  // ======================================================

  const handleReset = () => {
    setDraftQuantityMin('');
    setDraftQuantityMax('');
    setDraftPriceMin('');
    setDraftPriceMax('');

    setDraftIssueBy([]);
    setDraftReceivedBy([]);
    setDraftTransactionTypes([]);
    setDraftGroupIds([]);
    setDraftItemTypes([]);
    setDraftItemNames([]);

    setDraftAddedDate({
      from: undefined,
      to: undefined,
    });

    setDraftIssueDate({
      from: undefined,
      to: undefined,
    });

    setDraftUpdatedDate({
      from: undefined,
      to: undefined,
    });

    setDraftCreatedBy([]);
    setDraftUpdatedBy([]);

    setQuantityMin?.('');
    setQuantityMax?.('');
    setPriceMin?.('');
    setPriceMax?.('');

    setIssueByFilter?.([]);
    setReceivedByFilter?.([]);
    setTransactionTypeFilter?.([]);
    setSelectedGroupIds?.([]);
    setItemTypeFilter?.([]);
    setItemNameFilter?.([]);

    setAddedFrom?.('');
    setAddedTo?.('');

    setIssueFrom?.('');
    setIssueTo?.('');

    setUpdatedFrom?.('');
    setUpdatedTo?.('');

    setCreatedBy?.([]);
    setUpdatedBy?.([]);

    setSearchInput?.('');

    resetPagination();
    setOpen(false);
  };

  // ======================================================
  // APPLY FILTERS
  // ======================================================

  const handleApply = () => {
    const numericRanges = [
      {
        min: draftQuantityMin,
        max: draftQuantityMax,
        label: 'Quantity',
      },
      {
        min: draftPriceMin,
        max: draftPriceMax,
        label: 'Price',
      },
    ];

    for (const range of numericRanges) {
      if (
        range.min !== '' &&
        range.max !== '' &&
        Number(range.min) > Number(range.max)
      ) {
        alert(
          `${range.label} minimum cannot be greater than maximum.`,
        );
        return;
      }

      if (
        (range.min !== '' && !Number.isFinite(Number(range.min))) ||
        (range.max !== '' && !Number.isFinite(Number(range.max)))
      ) {
        alert(
          `Please enter valid ${range.label.toLowerCase()} values.`,
        );
        return;
      }

      if (
        (range.min !== '' && Number(range.min) < 0) ||
        (range.max !== '' && Number(range.max) < 0)
      ) {
        alert(`${range.label} values cannot be negative.`);
        return;
      }
    }

    const dateRanges = [
      {
        date: draftAddedDate,
        label: 'Created Date',
      },
      {
        date: draftIssueDate,
        label: 'Issue Date',
      },
      {
        date: draftUpdatedDate,
        label: 'Updated Date',
      },
    ];

    for (const range of dateRanges) {
      if (
        range.date?.from &&
        range.date?.to &&
        range.date.from > range.date.to
      ) {
        alert(
          `${range.label}: From date cannot be after To date.`,
        );
        return;
      }
    }

    setQuantityMin?.(draftQuantityMin);
    setQuantityMax?.(draftQuantityMax);

    setPriceMin?.(draftPriceMin);
    setPriceMax?.(draftPriceMax);

    setIssueByFilter?.([...draftIssueBy]);
    setReceivedByFilter?.([...draftReceivedBy]);

    setTransactionTypeFilter?.([...draftTransactionTypes]);
    setSelectedGroupIds?.([...draftGroupIds]);

    setItemTypeFilter?.([...draftItemTypes]);
    setItemNameFilter?.([...draftItemNames]);

    setAddedFrom?.(toDateString(draftAddedDate?.from));
    setAddedTo?.(toDateString(draftAddedDate?.to));

    setIssueFrom?.(toDateString(draftIssueDate?.from));
    setIssueTo?.(toDateString(draftIssueDate?.to));

    setUpdatedFrom?.(toDateString(draftUpdatedDate?.from));
    setUpdatedTo?.(toDateString(draftUpdatedDate?.to));

    setCreatedBy?.(normalizeIds(draftCreatedBy));
    setUpdatedBy?.(normalizeIds(draftUpdatedBy));

    resetPagination();
    setOpen(false);
  };

  // ======================================================
  // RENDER
  // ======================================================

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
        <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
          <SheetTitle>Stock Movement Filters</SheetTitle>
        </SheetHeader>

        <SheetBody className="flex-1 min-h-0 overflow-hidden py-0">
          <ScrollArea className="h-full">
            {/* SEARCH */}
            <div className="px-5 pt-5">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                <input
                  type="text"
                  value={searchInput ?? ''}
                  onChange={(event) =>
                    setSearchInput?.(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      handleSearch?.(event);
                      setOpen(false);
                    }
                  }}
                  placeholder="Search stock movement"
                  className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-9 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  autoComplete="off"
                />

                {String(searchInput ?? '').length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchInput?.('');
                      handleSearch?.();
                      setOpen(false);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-5 p-5">
              {/* QUANTITY RANGE */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Quantity range
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    type="number"
                    min="0"
                    placeholder="Min quantity"
                    value={draftQuantityMin ?? ''}
                    onChange={(event) =>
                      setDraftQuantityMin(event.target.value)
                    }
                  />

                  <Input
                    type="number"
                    min="0"
                    placeholder="Max quantity"
                    value={draftQuantityMax ?? ''}
                    onChange={(event) =>
                      setDraftQuantityMax(event.target.value)
                    }
                  />
                </div>
              </div>

              {/* PRICE RANGE */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Price range
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Min price"
                    value={draftPriceMin ?? ''}
                    onChange={(event) =>
                      setDraftPriceMin(event.target.value)
                    }
                  />

                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Max price"
                    value={draftPriceMax ?? ''}
                    onChange={(event) =>
                      setDraftPriceMax(event.target.value)
                    }
                  />
                </div>
              </div>

              {/* ISSUE BY */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Issue By
                </label>

                <MultiSelect
                  options={issueByOptions}
                  value={draftIssueBy}
                  onValueChange={setDraftIssueBy}
                  placeholder="All staff"
                  searchPlaceholder="Search staff..."
                  emptyMessage="No staff found."
                />
              </div>

              {/* RECEIVED BY */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Received By
                </label>

                <MultiSelect
                  options={receivedByOptions}
                  value={draftReceivedBy}
                  onValueChange={setDraftReceivedBy}
                  placeholder="All staff"
                  searchPlaceholder="Search staff..."
                  emptyMessage="No staff found."
                />
              </div>

              {/* TRANSACTION TYPE */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Transaction Type
                </label>

                <MultiSelect
                  options={transactionTypeOptions}
                  value={draftTransactionTypes}
                  onValueChange={setDraftTransactionTypes}
                  placeholder="All transaction types"
                  searchPlaceholder="Search transaction types..."
                  emptyMessage="No transaction types found."
                />
              </div>

              {/* GROUP NAME */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Group Name
                </label>

                <MultiSelect
                  options={groupOptions}
                  value={draftGroupIds}
                  onValueChange={setDraftGroupIds}
                  placeholder={
                    groupsLoading ? 'Loading groups...' : 'All groups'
                  }
                  searchPlaceholder="Search groups..."
                  emptyMessage="No groups found."
                  disabled={groupsLoading}
                />
              </div>

              {/* ITEM TYPE */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Item Type
                </label>

                <MultiSelect
                  options={itemTypeOptions}
                  value={draftItemTypes}
                  onValueChange={setDraftItemTypes}
                  placeholder="All item types"
                  searchPlaceholder="Search item types..."
                  emptyMessage="No item types found."
                />
              </div>

              {/* ITEM NAME */}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Item Name
                </label>

                <MultiSelect
                  options={itemNameOptions}
                  value={draftItemNames}
                  onValueChange={setDraftItemNames}
                  placeholder="All items"
                  searchPlaceholder="Search items..."
                  emptyMessage="No items found."
                />
              </div>

              <div className="border-b border-border" />

              <DateRangeFilter
                label="Issue Date"
                date={draftIssueDate}
                setDate={setDraftIssueDate}
              />

              <div className="border-b border-border" />
              {/* DATE FILTERS */}
              <DateRangeFilter
                label="Created Date"
                date={draftAddedDate}
                setDate={setDraftAddedDate}
              />
              {/* CREATED BY */}
              <UserFilter
                label="Created By"
                value={draftCreatedBy}
                onChange={setDraftCreatedBy}
                users={users}
                loading={usersLoading}
              />
              <div className="border-b border-border" />
              <DateRangeFilter
                label="Updated Date"
                date={draftUpdatedDate}
                setDate={setDraftUpdatedDate}
              />
              {/* UPDATED BY */}
              <UserFilter
                label="Updated By"
                value={draftUpdatedBy}
                onChange={setDraftUpdatedBy}
                users={users}
                loading={usersLoading}
              />
            </div>
          </ScrollArea>
        </SheetBody>

        {/* FOOTER */}
        <SheetFooter className="shrink-0 !flex !flex-col !items-stretch !justify-start gap-2.5 border-t border-border bg-background px-5 py-4 !space-x-0">
          <div className="grid w-full grid-cols-2 gap-3">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleReset}
            >
              Reset
            </Button>

            <Button
              type="button"
              className="w-full"
              onClick={handleApply}
            >
              Apply
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full justify-center gap-2 border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary"
            onClick={handleReportTemplate}
            disabled={!onSaveReportTemplate}
          >
            <BookmarkPlus className="size-4" />
            <span>Save as Report Template</span>
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}