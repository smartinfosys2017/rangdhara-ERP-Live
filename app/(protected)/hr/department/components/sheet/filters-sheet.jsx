'use client';

import { useEffect, useState } from 'react';
import {
    endOfMonth,
    format,
    parseISO,
    startOfDay,
    startOfMonth,
    subDays,
    subMonths,
} from 'date-fns';
import { BookmarkPlus, CalendarDays, Info, Search, X } from 'lucide-react';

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
import {
    ToggleGroup,
    ToggleGroupItem,
} from '@/components/ui/toggle-group';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { MultiSelect } from '@/components/ui/multi-select';

// ======================================================
// HELPERS
// ======================================================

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
            return { from: subDays(today, 7), to: today };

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

const sortByLabelAsc = (list) =>
    [...list].sort((a, b) =>
        String(a.label || '').localeCompare(String(b.label || ''), undefined, {
            sensitivity: 'base',
        }),
    );

// ======================================================
// DATE RANGE FILTER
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

// ======================================================
// DATE RANGE FILTER
// ======================================================

const DateRangeFilter = ({ label, date, setDate, tooltip }) => {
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
            setDate({ from: undefined, to: undefined });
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
        <div className="flex flex-col gap-2.5 px-5">
            <div className="flex items-center justify-between">
                <FilterLabel label={label} tooltip={tooltip} />

                {(date?.from || date?.to) && (
                    <button
                        type="button"
                        onClick={() => {
                            setPreset('any');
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
                            setDate(
                                nextRange || {
                                    from: undefined,
                                    to: undefined,
                                },
                            );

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
};

// ======================================================
// USER FILTER
// ======================================================

const UserFilter = ({
    label,
    value = [],
    onChange,
    users = [],
    tooltip,
    disabled = false,
}) => {
    const options = sortByLabelAsc(
        users.map((user) => ({
            value: String(user.id),
            label: user.name || user.email || String(user.id),
        })),
    );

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

// ======================================================
// TEXT / BOOLEAN / OPTION FILTERS
// ======================================================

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
// DEPARTMENT FILTER SHEET
// ======================================================

export function StoreClientFiltersSheet({
    trigger,

    descriptionFilter,
    setDescriptionFilter,

    departmentEmailFilter,
    setDepartmentEmailFilter,

    departmentMobileFilter,
    setDepartmentMobileFilter,

    departmentWhatsappFilter,
    setDepartmentWhatsappFilter,

    roleIdFilter,
    setRoleIdFilter,

    staffIdFilter,
    setStaffIdFilter,

    statusFilter,
    setStatusFilter,

    isDefaultFilter,
    setIsDefaultFilter,

    enableNameInTicketSectionFilter,
    setEnableNameInTicketSectionFilter,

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
    onSaveReportTemplate,
}) {
    const [open, setOpen] = useState(false);

    const [users, setUsers] = useState([]);
    const [usersLoading, setUsersLoading] = useState(false);
    const [roles, setRoles] = useState([]);
    const [staffMembers, setStaffMembers] = useState([]);

    // Draft filter values
    const [draftDescription, setDraftDescription] = useState(
        descriptionFilter || '',
    );
    const [draftDepartmentEmail, setDraftDepartmentEmail] = useState(
        departmentEmailFilter || '',
    );
    const [draftDepartmentMobile, setDraftDepartmentMobile] = useState(
        departmentMobileFilter || '',
    );
    const [draftDepartmentWhatsapp, setDraftDepartmentWhatsapp] = useState(
        departmentWhatsappFilter || '',
    );
    const [draftRoleId, setDraftRoleId] = useState(roleIdFilter || 'all');
    const [draftStaffId, setDraftStaffId] = useState(staffIdFilter || 'all');
    const [draftStatus, setDraftStatus] = useState(statusFilter || 'all');
    const [draftIsDefault, setDraftIsDefault] = useState(
        isDefaultFilter || 'all',
    );
    const [draftEnableTicketName, setDraftEnableTicketName] = useState(
        enableNameInTicketSectionFilter || 'all',
    );

    const [createdDate, setCreatedDate] = useState(
        () => toDateRange(createdFrom, createdTo),
    );

    const [updatedDate, setUpdatedDate] = useState(
        () => toDateRange(updatedFrom, updatedTo),
    );

    const [draftCreatedBy, setDraftCreatedBy] = useState(() =>
        normalizeMultiValues(createdByFilter),
    );

    const [draftUpdatedBy, setDraftUpdatedBy] = useState(() =>
        normalizeMultiValues(updatedByFilter),
    );

    // ==================================================
    // LOAD USERS, ROLES & STAFF
    // ==================================================

    useEffect(() => {
        if (!open) return;

        let cancelled = false;

        const fetchFilterOptions = async () => {
            try {
                setUsersLoading(true);

                const [usersRes, rolesRes, staffRes] = await Promise.all([
                    apiFetch('/api/inventory/filter-users', { cache: 'no-store' }),
                    apiFetch('/api/user-management/roles?limit=1000', { cache: 'no-store' }),
                    apiFetch('/api/staff?limit=10000', { cache: 'no-store' }),
                ]);

                const [usersResult, rolesResult, staffResult] = await Promise.all([
                    usersRes.json().catch(() => ({})),
                    rolesRes.json().catch(() => ({})),
                    staffRes.json().catch(() => ({})),
                ]);

                if (!cancelled) {
                    if (usersRes.ok && usersResult.success) {
                        setUsers(
                            (usersResult.data || []).map((user) => ({
                                ...user,
                                id: String(user.id),
                            })),
                        );
                    } else {
                        setUsers([]);
                    }

                    if (rolesRes.ok && rolesResult.success !== false) {
                        const roleList = Array.isArray(rolesResult)
                            ? rolesResult
                            : Array.isArray(rolesResult.data)
                              ? rolesResult.data
                              : [];
                        setRoles(
                            sortByLabelAsc(
                                roleList.map((role) => ({
                                    value: String(role.id),
                                    label: role.name || String(role.id),
                                })),
                            ),
                        );
                    } else {
                        setRoles([]);
                    }

                    if (staffRes.ok && staffResult.success !== false) {
                        const staffList = Array.isArray(staffResult)
                            ? staffResult
                            : Array.isArray(staffResult.data)
                              ? staffResult.data
                              : Array.isArray(staffResult.data?.staff)
                                ? staffResult.data.staff
                                : [];
                        setStaffMembers(
                            sortByLabelAsc(
                                staffList.map((person) => ({
                                    value: String(person.id),
                                    label:
                                        person.name ||
                                        person.fullName ||
                                        [person.firstName, person.lastName]
                                            .filter(Boolean)
                                            .join(' ') ||
                                        person.email ||
                                        String(person.id),
                                })),
                            ),
                        );
                    } else {
                        setStaffMembers([]);
                    }
                }
            } catch (error) {
                console.error('FILTER OPTIONS ERROR:', error);

                if (!cancelled) {
                    setUsers([]);
                    setRoles([]);
                    setStaffMembers([]);
                }
            } finally {
                if (!cancelled) {
                    setUsersLoading(false);
                }
            }
        };

        void fetchFilterOptions();

        return () => {
            cancelled = true;
        };
    }, [open]);

    // ==================================================
    // REFRESH DRAFT VALUES WHEN OPENING
    // ==================================================

    useEffect(() => {
        if (!open) return;

        setDraftDescription(descriptionFilter || '');
        setDraftDepartmentEmail(departmentEmailFilter || '');
        setDraftDepartmentMobile(departmentMobileFilter || '');
        setDraftDepartmentWhatsapp(departmentWhatsappFilter || '');
        setDraftRoleId(roleIdFilter || 'all');
        setDraftStaffId(staffIdFilter || 'all');
        setDraftStatus(statusFilter || 'all');
        setDraftIsDefault(isDefaultFilter || 'all');
        setDraftEnableTicketName(enableNameInTicketSectionFilter || 'all');

        setCreatedDate(toDateRange(createdFrom, createdTo));
        setUpdatedDate(toDateRange(updatedFrom, updatedTo));

        setDraftCreatedBy(normalizeMultiValues(createdByFilter));
        setDraftUpdatedBy(normalizeMultiValues(updatedByFilter));
    }, [
        open,
        descriptionFilter,
        departmentEmailFilter,
        departmentMobileFilter,
        departmentWhatsappFilter,
        roleIdFilter,
        staffIdFilter,
        statusFilter,
        isDefaultFilter,
        enableNameInTicketSectionFilter,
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
        setDescriptionFilter(draftDescription.trim());
        setDepartmentEmailFilter(draftDepartmentEmail.trim());
        setDepartmentMobileFilter(draftDepartmentMobile.trim());
        setDepartmentWhatsappFilter(draftDepartmentWhatsapp.trim());

        setRoleIdFilter(draftRoleId === 'all' ? '' : draftRoleId);
        setStaffIdFilter(draftStaffId === 'all' ? '' : draftStaffId);
        setStatusFilter(draftStatus || 'all');
        setIsDefaultFilter(draftIsDefault === 'all' ? '' : draftIsDefault);
        setEnableNameInTicketSectionFilter(
            draftEnableTicketName === 'all' ? '' : draftEnableTicketName,
        );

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

    // ==================================================
    // SEARCH
    // ==================================================

    const handleSearchSubmit = () => {
        // Parent handleSearch expects a string, not an event.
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
        setDraftDescription('');
        setDraftDepartmentEmail('');
        setDraftDepartmentMobile('');
        setDraftDepartmentWhatsapp('');
        setDraftRoleId('all');
        setDraftStaffId('all');
        setDraftStatus('all');
        setDraftIsDefault('all');
        setDraftEnableTicketName('all');

        setDescriptionFilter('');
        setDepartmentEmailFilter('');
        setDepartmentMobileFilter('');
        setDepartmentWhatsappFilter('');
        setRoleIdFilter('');
        setStaffIdFilter('');
        setStatusFilter('all');
        setIsDefaultFilter('');
        setEnableNameInTicketSectionFilter('');

        setCreatedDate({
            from: undefined,
            to: undefined,
        });

        setUpdatedDate({
            from: undefined,
            to: undefined,
        });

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

    // ==================================================
    // SAVE AS REPORT TEMPLATE
    // ==================================================

    const handleReportTemplate = () => {
        const draftFilters = {
            search: (searchInput || '').trim(),
            query: (searchInput || '').trim(),
            description: draftDescription.trim(),
            departmentEmail: draftDepartmentEmail.trim(),
            departmentMobile: draftDepartmentMobile.trim(),
            departmentWhatsapp: draftDepartmentWhatsapp.trim(),
            roleId: draftRoleId === 'all' ? '' : draftRoleId,
            staffId: draftStaffId === 'all' ? '' : draftStaffId,
            status: draftStatus || 'all',
            isDefault: draftIsDefault === 'all' ? '' : draftIsDefault,
            enableNameInTicketSection:
                draftEnableTicketName === 'all' ? '' : draftEnableTicketName,
            createdFrom: toDateString(createdDate?.from),
            createdTo: toDateString(createdDate?.to),
            updatedFrom: toDateString(updatedDate?.from),
            updatedTo: toDateString(updatedDate?.to),
            createdBy: normalizeMultiValues(draftCreatedBy),
            updatedBy: normalizeMultiValues(draftUpdatedBy),
        };

        setOpen(false);
        onSaveReportTemplate?.(draftFilters);
    };

    // ==================================================
    // RENDER
    // ==================================================

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                {trigger}
            </SheetTrigger>

            <SheetContent className="flex flex-col gap-0 overflow-hidden sm:w-[340px] sm:max-w-none inset-5 start-auto h-[calc(100dvh-2.5rem)] rounded-lg p-0 [&_[data-slot=sheet-close]]:top-4.5 [&_[data-slot=sheet-close]]:end-5">
                <SheetHeader className="shrink-0 border-b border-border px-5 py-3.5">
                    <SheetTitle>
                        Filter Department
                    </SheetTitle>
                </SheetHeader>

                <SheetBody className="flex-1 min-h-0 overflow-hidden py-0">
                    <ScrollArea className="h-full">

                        {/* SEARCH */}
                        <div className="px-5 pt-5">
                            <label className="mb-2 block text-sm font-medium">
                                Search Department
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
                                        placeholder="Search department"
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
                                            aria-label="Search department info"
                                        >
                                            <Info className="size-4" />
                                        </Button>
                                    </TooltipTrigger>

                                    <TooltipContent>
                                        <p>
                                            Search by department name, description, email, mobile, WhatsApp, or custom fields.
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

                        {/* DEPARTMENT FIELD FILTERS */}
                        <div className="space-y-5 pb-5">
                            <TextFilter
                                label="Description"
                                placeholder="Filter by description"
                                value={draftDescription}
                                onChange={setDraftDescription}
                            />

                            <TextFilter
                                label="Department Email"
                                placeholder="Filter by email"
                                value={draftDepartmentEmail}
                                onChange={setDraftDepartmentEmail}
                            />

                            <TextFilter
                                label="Department Mobile"
                                placeholder="Filter by mobile"
                                value={draftDepartmentMobile}
                                onChange={setDraftDepartmentMobile}
                            />

                            <TextFilter
                                label="Department WhatsApp"
                                placeholder="Filter by WhatsApp"
                                value={draftDepartmentWhatsapp}
                                onChange={setDraftDepartmentWhatsapp}
                            />

                            <OptionFilter
                                label="Role"
                                value={draftRoleId}
                                onChange={setDraftRoleId}
                                options={roles}
                                placeholder="Select role"
                            />

                            <OptionFilter
                                label="Staff"
                                value={draftStaffId}
                                onChange={setDraftStaffId}
                                options={staffMembers}
                                placeholder="Select staff"
                            />

                            <OptionFilter
                                label="Default"
                                value={draftIsDefault}
                                onChange={setDraftIsDefault}
                                options={[
                                    { value: 'true', label: 'Yes' },
                                    { value: 'false', label: 'No' },
                                ]}
                                placeholder="Select default"
                            />

                            <OptionFilter
                                label="Show in Ticket Section"
                                value={draftEnableTicketName}
                                onChange={setDraftEnableTicketName}
                                options={[
                                    { value: 'true', label: 'Yes' },
                                    { value: 'false', label: 'No' },
                                ]}
                                placeholder="Select option"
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
                    >
                        <BookmarkPlus className="size-4" />
                        <span>Save as Report Template</span>
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}