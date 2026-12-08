'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { CalendarDays, Search, X } from 'lucide-react';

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

// ======================================================
// DATE RANGE FILTER
// ======================================================

const DateRangeFilter = ({ label, date, setDate }) => (
    <div className="flex flex-col gap-2.5 px-5">
        <span className="text-sm font-medium text-mono">
            {label}
        </span>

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

// ======================================================
// USER FILTER
// ======================================================

const UserFilter = ({ label, value, onChange, users }) => (
    <div className="flex flex-col gap-2.5 px-5">
        <span className="text-sm font-medium text-mono">
            {label}
        </span>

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

// ======================================================
// TEXT / BOOLEAN / OPTION FILTERS
// ======================================================

const TextFilter = ({ label, placeholder, value, onChange }) => (
    <div className="flex flex-col gap-2.5 px-5">
        <span className="text-sm font-medium text-mono">
            {label}
        </span>

        <Input
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            autoComplete="off"
        />
    </div>
);

const OptionFilter = ({ label, value, onChange, options, placeholder }) => (
    <div className="flex flex-col gap-2.5 px-5">
        <span className="text-sm font-medium text-mono">
            {label}
        </span>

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

    const [draftCreatedBy, setDraftCreatedBy] = useState(
        createdByFilter || 'all',
    );

    const [draftUpdatedBy, setDraftUpdatedBy] = useState(
        updatedByFilter || 'all',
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
                            roleList.map((role) => ({
                                value: String(role.id),
                                label: role.name || String(role.id),
                            })),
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
        setDraftIsDefault(isDefaultFilter || 'all');
        setDraftEnableTicketName(enableNameInTicketSectionFilter || 'all');

        setCreatedDate(toDateRange(createdFrom, createdTo));
        setUpdatedDate(toDateRange(updatedFrom, updatedTo));

        setDraftCreatedBy(createdByFilter || 'all');
        setDraftUpdatedBy(updatedByFilter || 'all');
    }, [
        open,
        descriptionFilter,
        departmentEmailFilter,
        departmentMobileFilter,
        departmentWhatsappFilter,
        roleIdFilter,
        staffIdFilter,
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
        setIsDefaultFilter(draftIsDefault === 'all' ? '' : draftIsDefault);
        setEnableNameInTicketSectionFilter(
            draftEnableTicketName === 'all' ? '' : draftEnableTicketName,
        );

        setCreatedFrom(toDateString(createdDate?.from));
        setCreatedTo(toDateString(createdDate?.to));

        setUpdatedFrom(toDateString(updatedDate?.from));
        setUpdatedTo(toDateString(updatedDate?.to));

        setCreatedByFilter(
            draftCreatedBy === 'all' ? '' : draftCreatedBy,
        );

        setUpdatedByFilter(
            draftUpdatedBy === 'all' ? '' : draftUpdatedBy,
        );

        onFiltersChange?.();
        setOpen(false);
    };

    // ==================================================
    // SEARCH
    // ==================================================

    const handleSearchSubmit = () => {
        // Parent handleSearch expects a string, not an event.
        handleSearch(searchInput || '');
        setOpen(false);
    };

    const handleClearSearch = () => {
        setSearchInput('');
        handleSearch('');
        setOpen(false);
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
        setDraftIsDefault('all');
        setDraftEnableTicketName('all');

        setDescriptionFilter('');
        setDepartmentEmailFilter('');
        setDepartmentMobileFilter('');
        setDepartmentWhatsappFilter('');
        setRoleIdFilter('');
        setStaffIdFilter('');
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

        setDraftCreatedBy('all');
        setDraftUpdatedBy('all');

        setCreatedFrom('');
        setCreatedTo('');

        setUpdatedFrom('');
        setUpdatedTo('');

        setCreatedByFilter('');
        setUpdatedByFilter('');

        setSearchInput('');
        handleSearch('');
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
                        Filter Department
                    </SheetTitle>
                </SheetHeader>

                <SheetBody className="py-0">
                    <ScrollArea className="h-[calc(100dvh-11.5rem)]">

                        {/* SEARCH */}
                        <div className="px-5 pt-5">
                            <label className="mb-2 block text-sm font-medium">
                                Search Department
                            </label>

                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                                <input
                                    type="text"
                                    value={searchInput}
                                    onChange={(event) =>
                                        setSearchInput(event.target.value)
                                    }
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

                                {searchInput.length > 0 && (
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