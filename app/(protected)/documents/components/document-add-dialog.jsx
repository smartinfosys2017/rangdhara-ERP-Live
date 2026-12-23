"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  Check,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { Button } from "@/components/ui/button";
import { SelectSearch } from "@/components/ui/select-search";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogBody,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { FileUpload } from "@/components/ui/file-upload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import DocumentCustomFields, {
  validateRequiredCustomFields,
} from "./import-custom-fields";
import {
  buildDocumentRelativePath,
  getDocumentUploadUrl,
} from "@/lib/document/document-files";
import DocumentReminderSection from "./document-reminder-section";
import { DEFAULT_REMINDER, validateReminder } from "@/lib/document/document-reminder";

const DOCUMENTS_API = "/api/documents";
// Item group API. Adjust the path to wherever your item-group route lives.
const ITEM_GROUPS_API = "/api/inventory/item-groups";
const MAX_FILES = 10;
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_TAGS = 20;
const MAX_URL_LENGTH = 2000;

const FILE_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png";

const DEFAULT_FORM = {
  categoryId: null,
  documentTitle: "",
  documentUrl: "",
  description: "",
  documentNumber: "",
  versionDocumentUrl: "",
  documentDescription: "",
  issueDate: "",
  validUntil: "",
  isLifetime: false,
  status: "true",
};

const isTrue = (value) =>
  value === true || value === 1 || value === "1" || value === "true";

// Reads a response safely. If the server returns HTML (error page, login
// redirect, missing route) we get a readable message instead of a JSON crash.
const readJson = async (response) => {
  const text = await response.text();

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {
      success: false,
      invalid: true,
      message: `Unexpected server response (HTTP ${response.status}${response.redirected ? ", redirected - please log in again" : ""}).`,
    };
  }
};

const showSuccessToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success">
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

const showErrorToast = (message, { closable = true } = {}) => {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={closable}
        onClose={closable ? () => toast.dismiss(t) : undefined}
      >
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

// Local date parser.
const parseDateValue = (value) =>
  value ? new Date(`${String(value).slice(0, 10)}T00:00:00`) : undefined;

// Returns an error message for an invalid URL, or "" when empty / valid.
// Shared with the edit dialog and the list page.
export const getUrlError = (value) => {
  const url = String(value || "").trim();

  if (!url) return "";

  if (url.length > MAX_URL_LENGTH) {
    return `URL must not exceed ${MAX_URL_LENGTH} characters.`;
  }

  try {
    const parsed = new URL(url);

    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      !parsed.hostname.includes(".")
    ) {
      return "Enter a valid URL, for example example.com";
    }
  } catch {
    return "Enter a valid URL, for example example.com";
  }

  return "";
};

// URL input with a fixed scheme prefix. The value is "" when nothing is typed,
// otherwise a full URL such as https://example.com
// Shared with the edit dialog and the list page.
export function UrlField({
  label,
  value,
  onChange,
  error,
  disabled = false,
  placeholder = "example.com",
}) {
  const current = String(value || "");
  const scheme = /^http:\/\//i.test(current) ? "http://" : "https://";
  const rest = current.replace(/^https?:\/\//i, "");

  return (
    <div>
      <label className="mb-2 block text-sm font-medium">{label}</label>

      <div className="flex w-full">
        <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">
          {scheme}
        </span>

        <Input
          type="text"
          value={rest}
          placeholder={placeholder}
          maxLength={MAX_URL_LENGTH - 8}
          disabled={disabled}
          className="rounded-l-none"
          onChange={(event) => {
            const typed = event.target.value
              .trim()
              .replace(/^https?:\/\//i, "");

            onChange(typed ? `${scheme}${typed}` : "");
          }}
        />
      </div>

      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

// Reusable date field (also used by the edit dialog).
export function DateField({
  label,
  value,
  onChange,
  error,
  required = false,
  disabledDates,
  disabled = false,
  defaultMonth,
}) {
  const selectedDate = parseDateValue(value);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const toDateOnly = (value) => {
    if (!value) return undefined;

    const date =
      value instanceof Date
        ? new Date(value)
        : parseDateValue(value);

    if (!date || Number.isNaN(date.getTime())) return undefined;

    date.setHours(0, 0, 0, 0);
    return date;
  };

  const minDate = toDateOnly(disabledDates?.before);
  const maxDate = toDateOnly(disabledDates?.after);

  const getInitialCalendarMonth = () => {
    const selected = toDateOnly(selectedDate);
    const minimum = minDate;
    const fallback = toDateOnly(defaultMonth) || today;

    const date =
      selected && (!minimum || selected >= minimum)
        ? selected
        : minimum || fallback;

    return new Date(date.getFullYear(), date.getMonth(), 1);
  };

  const [calendarMonth, setCalendarMonth] = useState(
    getInitialCalendarMonth
  );

  const [view, setView] = useState("days");

  const [yearStart, setYearStart] = useState(() => {
    const year = getInitialCalendarMonth().getFullYear();
    return Math.floor(year / 12) * 12;
  });

  const currentYear = calendarMonth.getFullYear();
  const currentMonth = calendarMonth.getMonth();

  const months = Array.from({ length: 12 }, (_, index) =>
    format(new Date(2020, index, 1), "MMM")
  );

  const years = Array.from({ length: 12 }, (_, index) => yearStart + index);

  const firstDay = new Date(currentYear, currentMonth, 1);
  const lastDay = new Date(currentYear, currentMonth + 1, 0);

  const calendarStart = new Date(
    currentYear,
    currentMonth,
    1 - firstDay.getDay()
  );

  const calendarEnd = new Date(
    currentYear,
    currentMonth,
    lastDay.getDate() + (6 - lastDay.getDay())
  );

  const calendarDays = [];

  for (
    let date = new Date(calendarStart);
    date <= calendarEnd;
    date.setDate(date.getDate() + 1)
  ) {
    calendarDays.push(new Date(date));
  }

  const isDateDisabled = (date) => {
    const selected = toDateOnly(date);

    if (!selected) return true;
    if (minDate && selected < minDate) return true;
    if (maxDate && selected > maxDate) return true;

    return false;
  };

  const handleToday = () => {
    if (disabled || isDateDisabled(today)) return;

    setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setView("days");
    onChange(format(today, "yyyy-MM-dd"));
  };

  const handleDateSelect = (date) => {
    if (disabled || isDateDisabled(date)) return;

    onChange(format(date, "yyyy-MM-dd"));
  };

  const changeMonth = (month) => {
    setCalendarMonth(new Date(currentYear, month, 1));
    setView("days");
  };

  const changeYear = (year) => {
    setCalendarMonth(new Date(year, currentMonth, 1));
    setView("months");
  };

  const handlePrevious = () => {
    if (view === "years") {
      setYearStart((previous) => previous - 12);
    } else if (view === "months") {
      setCalendarMonth(new Date(currentYear - 1, currentMonth, 1));
    } else {
      setCalendarMonth(new Date(currentYear, currentMonth - 1, 1));
    }
  };

  const handleNext = () => {
    if (view === "years") {
      setYearStart((previous) => previous + 12);
    } else if (view === "months") {
      setCalendarMonth(new Date(currentYear + 1, currentMonth, 1));
    } else {
      setCalendarMonth(new Date(currentYear, currentMonth + 1, 1));
    }
  };

  const isSameDate = (date1, date2) =>
    date1 &&
    date2 &&
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate();

  const getHeaderLabel = () => {
    if (view === "years") {
      return `${yearStart} - ${yearStart + 11}`;
    }

    if (view === "months") {
      return currentYear;
    }

    return format(calendarMonth, "MMMM yyyy");
  };

  return (
    <div>
      <label className="mb-2 block text-sm font-medium">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </label>

      <Popover
        onOpenChange={(open) => {
          if (open) {
            const initialDate = getInitialCalendarMonth();

            setCalendarMonth(initialDate);
            setView("days");
            setYearStart(
              Math.floor(initialDate.getFullYear() / 12) * 12
            );
          }
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="w-full justify-start text-left font-normal"
          >
            <CalendarIcon className="size-4 text-muted-foreground" />
            {selectedDate
              ? format(selectedDate, "dd MMM yyyy")
              : "Select Date"}
          </Button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          className="w-[220px] rounded-sm border border-border bg-popover p-2 text-popover-foreground shadow-md"
        >
          <div className="mb-2 flex h-8 items-center justify-between">
            <button
              type="button"
              onClick={handlePrevious}
              className="flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="Previous"
            >
              <ChevronLeft className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (view === "days") setView("months");
                else if (view === "months") setView("years");
              }}
              className="rounded-sm px-2 py-1 text-sm font-semibold hover:bg-accent"
            >
              {getHeaderLabel()}
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              aria-label="Next"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          {view === "years" && (
            <div className="grid grid-cols-3 gap-1">
              {years.map((year) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => changeYear(year)}
                  className={`flex h-10 items-center justify-center rounded-sm text-sm transition-colors ${year === currentYear
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-accent"
                    }`}
                >
                  {year}
                </button>
              ))}
            </div>
          )}

          {view === "months" && (
            <div className="grid grid-cols-3 gap-1">
              {months.map((month, index) => (
                <button
                  key={month}
                  type="button"
                  onClick={() => changeMonth(index)}
                  className={`flex h-10 items-center justify-center rounded-sm text-sm transition-colors ${index === currentMonth
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-accent"
                    }`}
                >
                  {month}
                </button>
              ))}
            </div>
          )}

          {view === "days" && (
            <>
              <div className="mb-1 grid grid-cols-7">
                {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(
                  (day) => (
                    <div
                      key={day}
                      className="flex h-7 items-center justify-center text-[11px] font-semibold text-muted-foreground"
                    >
                      {day}
                    </div>
                  )
                )}
              </div>

              <div className="grid grid-cols-7 gap-y-0.5">
                {calendarDays.map((date) => {
                  const isCurrentMonth = date.getMonth() === currentMonth;
                  const isSelected = isSameDate(date, selectedDate);
                  const isToday = isSameDate(date, today);
                  const dateDisabled = isDateDisabled(date);

                  return (
                    <button
                      key={`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`}
                      type="button"
                      disabled={disabled || dateDisabled}
                      onClick={() => handleDateSelect(date)}
                      className={`flex size-7 items-center justify-center rounded-sm text-[13px] transition-colors ${isSelected
                        ? "bg-primary text-primary-foreground"
                        : "text-foreground hover:bg-accent"
                        } ${!isCurrentMonth && !isSelected
                          ? "text-muted-foreground/50"
                          : ""
                        } ${isToday && !isSelected ? "font-bold" : ""
                        } ${dateDisabled
                          ? "cursor-not-allowed opacity-30"
                          : ""
                        }`}
                    >
                      {date.getDate()}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="mt-1 border-t border-border pt-1">
            <button
              type="button"
              disabled={disabled || isDateDisabled(today)}
              onClick={handleToday}
              className="flex h-7 w-full items-center justify-center rounded-sm text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              Today
            </button>
          </div>
        </PopoverContent>
      </Popover>

      {error && (
        <p className="mt-1 text-sm text-destructive">{error}</p>
      )}
    </div>
  );
}

const buildCategoryOptions = (records) => {
  const ids = new Set(records.map((record) => String(record.id)));
  const childrenOf = new Map();
  const roots = [];

  records.forEach((record) => {
    const parentId = record.parentId ? String(record.parentId) : null;

    if (parentId && ids.has(parentId)) {
      childrenOf.set(parentId, [...(childrenOf.get(parentId) || []), record]);
    } else {
      roots.push(record);
    }
  });

  const options = [];

  const walk = (node, depth) => {
    options.push({
      value: String(node.id),
      label: `${depth > 0 ? "— ".repeat(depth) : ""}${node.groupName}`,
    });

    (childrenOf.get(String(node.id)) || []).forEach((child) =>
      walk(child, depth + 1),
    );
  };

  roots.forEach((root) => walk(root, 0));

  return { options, roots };
};

// Document category dropdown (shared by the add and edit dialogs).
// selectDefault: pick the category marked isDefault (else the first parent)
// when nothing is selected yet. Use it on the add dialog only.
export function DocumentCategorySelect({
  value,
  onChange,
  selectDefault = false,
  selectedLabel = "",
  disabled = false,
  error = false,
  onLabelChange,
}) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);

  // Keep the latest value / callback without re-running the fetch effect.
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    let cancelled = false;

    const loadCategories = async () => {
      try {
        setLoading(true);

        const params = new URLSearchParams({
          page: "1",
          limit: "1000",
          query: "",
          status: "active",
          module: "documents", // Documents root group and all its children
          sort: "groupName",
          dir: "asc",
        });

        const response = await fetch(`${ITEM_GROUPS_API}?${params.toString()}`);
        const result = await response.json();

        if (!response.ok || !result?.success) {
          throw new Error(
            result?.message || "Failed to load document categories.",
          );
        }

        if (cancelled) return;

        const list = Array.isArray(result.data) ? result.data : [];

        setRecords(list);

        if (selectDefault && !valueRef.current && list.length) {
          const { roots } = buildCategoryOptions(list);

          const defaultCategory =
            list.find(
              (category) => isTrue(category.isDocument) && !category.parentId,
            ) ||
            list.find((category) => isTrue(category.isDefault)) ||
            roots[0];

          if (defaultCategory) {
            onChangeRef.current?.(String(defaultCategory.id));
          }
        }
      } catch (error) {
        if (!cancelled) {
          console.error("LOAD DOCUMENT CATEGORIES ERROR:", error);
          showErrorToast(error.message || "Failed to load document categories.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadCategories();

    return () => {
      cancelled = true;
    };
  }, [selectDefault]);

  const options = useMemo(() => {
    const { options: built } = buildCategoryOptions(records);

    // Keep the current category visible even if it is now inactive.
    if (
      value &&
      selectedLabel &&
      !built.some((option) => option.value === String(value))
    ) {
      return [...built, { value: String(value), label: selectedLabel }];
    }

    return built;
  }, [records, value, selectedLabel]);

  useEffect(() => {
    const match = options.find((o) => o.value === String(value));
    // remove the "— " depth prefix so it equals groupName
    onLabelChange?.(match ? match.label.replace(/^[—\s]+/, "") : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, value]);

  return (
    <SelectSearch
      options={options}
      value={String(value || "")}
      onValueChange={(next) => onChange?.(next)}
      placeholder={loading ? "Loading categories..." : "Select Document Category"}
      searchPlaceholder="Search document category..."
      emptyMessage="No document categories found."
      disabled={disabled || loading}
      triggerClassName={error ? "border-destructive" : ""}
    />
  );
}

// Searchable, paginated dropdown (also used by the edit dialog).
export function PaginatedSearchSelect({
  endpoint,
  value,
  onChange,
  placeholder = "Select an option",
  searchPlaceholder = "Search...",
  getLabel,
  selectedLabel = "",
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState([]);
  const [chosen, setChosen] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  const buildUrl = useCallback(
    (pageNumber) => {
      const params = new URLSearchParams({
        page: String(pageNumber),
        limit: "100",
        query: debouncedQuery,
        status: "active",
        sort: "groupName",
        dir: "asc",
      });

      const separator = endpoint.includes("?") ? "&" : "?";

      return `${endpoint}${separator}${params.toString()}`;
    },
    [endpoint, debouncedQuery],
  );

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const fetchOptions = async () => {
      try {
        setLoading(true);
        setPage(1);
        setOptions([]);

        const response = await fetch(buildUrl(1));
        const result = await response.json();

        if (!response.ok || !result?.success) {
          throw new Error(result?.message || "Failed to load options.");
        }

        if (cancelled) return;

        const records = Array.isArray(result.data) ? result.data : [];

        setOptions(records);
        setPage(Number(result.pagination?.page) || 1);
        setTotalPages(Number(result.pagination?.totalPages) || 1);

        // Select the item group where isDocument is true by default.
        if (!value) {
          const defaultCategory = records.find((category) =>
            isTrue(category.isDocument),
          );

          if (defaultCategory) {
            setChosen(defaultCategory);
            onChange?.(String(defaultCategory.id));
          }
        }
      } catch (error) {
        if (!cancelled) {
          setOptions([]);
          setTotalPages(1);
          console.error("DROPDOWN FETCH ERROR:", error);
          toast.error(error.message || "Failed to load options.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchOptions();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, buildUrl]);

  const loadMore = async () => {
    if (loading || loadingMore || page >= totalPages) return;

    const nextPage = page + 1;

    try {
      setLoadingMore(true);

      const response = await fetch(buildUrl(nextPage));
      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(result?.message || "Failed to load more options.");
      }

      const records = Array.isArray(result.data) ? result.data : [];

      setOptions((previous) => {
        const existingIds = new Set(previous.map((option) => String(option.id)));

        return [
          ...previous,
          ...records.filter((option) => !existingIds.has(String(option.id))),
        ];
      });

      setPage(Number(result.pagination?.page) || nextPage);
      setTotalPages(Number(result.pagination?.totalPages) || totalPages);
    } catch (error) {
      console.error("DROPDOWN LOAD MORE ERROR:", error);
      toast.error(error.message || "Failed to load more options.");
    } finally {
      setLoadingMore(false);
    }
  };

  const selectedOption =
    options.find((option) => String(option.id) === String(value)) ||
    (chosen && String(chosen.id) === String(value) ? chosen : null);

  const handleSelect = (option) => {
    setChosen(option);
    onChange?.(String(option.id));
    setOpen(false);
    setQuery("");
  };

  const handleClear = () => {
    setChosen(null);
    onChange?.("");
    setOpen(false);
    setQuery("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {selectedOption
              ? getLabel(selectedOption)
              : value
                ? selectedLabel || placeholder
                : placeholder}
          </span>

          <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-0"
      >
        <Command shouldFilter={false}>
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-sm text-muted-foreground">
              {value ? "1 selected" : "0 selected"}
            </span>

            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-destructive"
                onClick={handleClear}
              >
                Clear
              </Button>
            )}
          </div>

          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={searchPlaceholder}
          />

          <CommandList
            className="max-h-56 overflow-y-auto"
            onScroll={(event) => {
              const element = event.currentTarget;

              if (
                element.scrollTop + element.clientHeight >=
                element.scrollHeight - 30
              ) {
                loadMore();
              }
            }}
          >
            {loading ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Loading...
              </div>
            ) : options.length > 0 ? (
              <>
                {options.map((option) => {
                  const isSelected = String(value) === String(option.id);

                  return (
                    <CommandItem
                      key={option.id}
                      value={`${option.id}-${getLabel(option)}`}
                      onSelect={() => handleSelect(option)}
                      className="cursor-pointer"
                    >
                      <Check
                        className={`mr-2 h-4 w-4 ${isSelected ? "opacity-100" : "opacity-0"
                          }`}
                      />

                      <span className="truncate">{getLabel(option)}</span>
                    </CommandItem>
                  );
                })}

                {loadingMore && (
                  <div className="py-2 text-center text-xs text-muted-foreground">
                    Loading more...
                  </div>
                )}
              </>
            ) : (
              <CommandEmpty>No document categories found.</CommandEmpty>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// Error text under a field
const FieldError = ({ message }) =>
  message ? <p className="mt-1 text-xs text-destructive">{message}</p> : null;

// Add document dialog. Editing lives in document-edit-dialog.jsx.
export default function DocumentAddDialog({ open, closeDialog, onSuccess }) {
  const [form, setForm] = useState({ ...DEFAULT_FORM });

  // Tags.
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState("");

  // Custom fields template.
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Attachments.
  const [newFiles, setNewFiles] = useState([]);
  const [reminder, setReminder] = useState({ ...DEFAULT_REMINDER });

  const [categoryName, setCategoryName] = useState("");
  const stampsRef = useRef(new Map()); // File -> timestamp, fixed once the file is selected

  const getStamp = useCallback((file) => {
    if (!stampsRef.current.has(file)) {
      stampsRef.current.set(file, Date.now() + stampsRef.current.size);
    }
    return stampsRef.current.get(file);
  }, []);

  const getFinalAttachmentPath = useCallback(
    (file) => {
      if (
        !categoryName ||
        !form.documentNumber.trim() ||
        !form.documentTitle.trim()
      ) {
        return "";
      }

      return getDocumentUploadUrl(
        buildDocumentRelativePath({
          categoryName,
          documentNumber: form.documentNumber.trim(),
          documentTitle: form.documentTitle.trim(),
          originalName: file.name,
          stamp: getStamp(file),
        }),
      );
    },
    [categoryName, form.documentNumber, form.documentTitle, getStamp],
  );

  // Clears the form, tags, files, custom field values and errors.
  const resetForm = useCallback(() => {
    stampsRef.current = new Map();
    setForm({ ...DEFAULT_FORM });
    setTags([]);
    setTagInput("");
    setNewFiles([]);
    setCustomFields({});
    setErrors({});
    setReminder({ ...DEFAULT_REMINDER });
  }, []);

  // Start with a clean form every time the dialog opens.
  useEffect(() => {
    if (open) resetForm();
  }, [open, resetForm]);

  // Update form.
  const updateField = (field, value) => {
    setForm((previous) => {
      const updated = { ...previous, [field]: value };

      if (field === "isLifetime" && value) {
        updated.validUntil = "";
      }

      return updated;
    });

    setErrors((previous) => ({
      ...previous,
      [field]: "",
      ...(field === "isLifetime" ? { validUntil: "" } : {}),
    }));
  };

  // Tags.
  const addTags = (rawValue) => {
    const incoming = String(rawValue)
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);

    if (!incoming.length) return;

    setTags((previous) => {
      const next = [...previous];

      incoming.forEach((tag) => {
        const exists = next.some(
          (value) => value.toLowerCase() === tag.toLowerCase(),
        );

        if (!exists && next.length < MAX_TAGS) {
          next.push(tag.slice(0, 50));
        }
      });

      return next;
    });

    setTagInput("");
  };

  const removeTag = (tag) => {
    setTags((previous) => previous.filter((value) => value !== tag));
  };

  const handleTagKeyDown = (event) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTags(tagInput);
    } else if (event.key === "Backspace" && !tagInput && tags.length > 0) {
      setTags((previous) => previous.slice(0, -1));
    }
  };

  // Valid-until calendar: dates up to and including the issue date are disabled.
  const validUntilMinDate = useMemo(() => {
    if (!form.issueDate) return undefined;

    const date = parseDateValue(form.issueDate);

    if (!date || Number.isNaN(date.getTime())) return undefined;

    // The Valid Until date must be after the Issue Date.
    date.setDate(date.getDate() + 1);

    return date;
  }, [form.issueDate]);

  // Validation.
  const validate = () => {
    const newErrors = {};

    const documentTitle = form.documentTitle?.trim() || "";
    const description = form.description?.trim() || "";
    const documentNumber = form.documentNumber?.trim() || "";

    if (!form.categoryId) {
      newErrors.categoryId = "Document category is required.";
    }

    if (!documentTitle) {
      newErrors.documentTitle = "Document title is required.";
    } else if (documentTitle.length > 255) {
      newErrors.documentTitle = "Document title must not exceed 255 characters.";
    }

    const documentUrlError = getUrlError(form.documentUrl);

    if (documentUrlError) {
      newErrors.documentUrl = documentUrlError;
    }

    if (!description) {
      newErrors.description = "Description is required.";
    }

    if (!documentNumber) {
      newErrors.documentNumber = "Document number is required.";
    } else if (documentNumber.length > 100) {
      newErrors.documentNumber =
        "Document number must not exceed 100 characters.";
    }

    const versionUrlError = getUrlError(form.versionDocumentUrl);

    if (versionUrlError) {
      newErrors.versionDocumentUrl = versionUrlError;
    }

    if (
      form.issueDate &&
      form.validUntil &&
      new Date(form.validUntil) < new Date(form.issueDate)
    ) {
      newErrors.validUntil = "Valid until cannot be earlier than the issue date.";
    }

    const reminderErrors = validateReminder(reminder, form);
    if (Object.keys(reminderErrors).length) newErrors.reminder = reminderErrors;

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast("Please check the required fields.", { closable: false });

      return false;
    }

    return true;
  };

  // Close and reset.
  const handleClose = () => {
    resetForm();
    setCustomFieldDefinitions([]);

    closeDialog?.();
  };

  // Save document.
  const handleSave = async () => {
    if (saving || !validate()) return;

    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields,
    );

    if (missingCustomFields.length > 0) {
      showErrorToast(
        `Please fill in required custom fields: ${missingCustomFields.join(", ")}`,
      );

      return;
    }

    const documentData = {
      categoryId: form.categoryId,
      documentTitle: form.documentTitle.trim(),
      documentUrl: form.documentUrl.trim() || null,
      description: form.description.trim(),

      documentNumber: form.documentNumber.trim(),
      versionDocumentUrl: form.versionDocumentUrl.trim() || null,
      attachmentStamps: newFiles.map(getStamp),
      documentDescription: form.documentDescription.trim() || null,
      issueDate: form.issueDate || null,
      validUntil: form.isLifetime ? null : form.validUntil || null,
      isLifetime: form.isLifetime,
      tags,
      status: form.status === "true",
      customFields: customFields ?? {},
      reminder,
    };

    const formData = new FormData();

    formData.append("data", JSON.stringify(documentData));

    newFiles.forEach((file) => {
      formData.append("attachments", file);
    });

    try {
      setSaving(true);

      const response = await fetch(DOCUMENTS_API, {
        method: "POST",
        body: formData,
      });

      const result = await readJson(response);

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to save document.");
      }

      showSuccessToast("Document added successfully.");

      onSuccess?.(result.data);

      // handleClose();
      resetForm();
    } catch (error) {
      console.error("DOCUMENT SAVE ERROR:", error);

      showErrorToast(error.message || "Failed to save document.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !saving) {
          handleClose();
        }
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-6xl max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 lg:px-8"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Add Document</DialogTitle>

          <DialogDescription>Create a new document.</DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          {/* DOCUMENT DETAILS */}
          <div className="space-y-4">
            <div className="border-b pb-2">
              <h3 className="text-base font-semibold">Document Details</h3>

              <p className="text-sm text-muted-foreground">
                Enter the basic document information.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {/* DOCUMENT CATEGORY */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Document Category
                  <span className="text-destructive"> *</span>
                </label>

                <DocumentCategorySelect
                  value={form.categoryId || ""}
                  onChange={(value) => updateField("categoryId", value)}
                  selectDefault
                  disabled={saving}
                  error={Boolean(errors.categoryId)}
                  onLabelChange={setCategoryName}
                />

                <FieldError message={errors.categoryId} />
              </div>

              {/* TITLE */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Title
                  <span className="text-destructive"> *</span>
                </label>

                <Input
                  value={form.documentTitle}
                  placeholder="Enter document title"
                  onChange={(e) => updateField("documentTitle", e.target.value)}
                />

                <FieldError message={errors.documentTitle} />
              </div>

              {/* DOCUMENT URL */}
              <UrlField
                label="Document URL"
                value={form.documentUrl}
                onChange={(value) => updateField("documentUrl", value)}
                error={errors.documentUrl}
                disabled={saving}
              />

              {/* DESCRIPTION */}
              <div className="md:col-span-2 xl:col-span-4">
                <label className="mb-2 block text-sm font-medium">
                  Description
                  <span className="text-destructive"> *</span>
                </label>

                <Textarea
                  rows={2}
                  placeholder="Enter description"
                  value={form.description}
                  onChange={(e) => updateField("description", e.target.value)}
                />

                <FieldError message={errors.description} />
              </div>
            </div>
          </div>

          {/* VERSIONING */}
          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">Versioning</h3>

              <p className="text-sm text-muted-foreground">
                New version with document number.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {/* DOCUMENT NUMBER */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Document Number
                  <span className="text-destructive"> *</span>
                </label>

                <Input
                  value={form.documentNumber}
                  placeholder="Enter document number"
                  onChange={(e) => updateField("documentNumber", e.target.value)}
                />

                <FieldError message={errors.documentNumber} />
              </div>

              {/* VERSION DOCUMENT URL */}
              <UrlField
                label="Document URL"
                value={form.versionDocumentUrl}
                onChange={(value) => updateField("versionDocumentUrl", value)}
                error={errors.versionDocumentUrl}
                disabled={saving}
              />

              {/* ISSUE DATE */}
              <DateField
                label="Issue Date"
                value={form.issueDate}
                onChange={(value) => updateField("issueDate", value)}
                error={errors.issueDate}
              />

              {/* VALID UNTIL */}
              <div>
                <DateField
                  label="Valid Until"
                  value={form.validUntil}
                  onChange={(value) => updateField("validUntil", value)}
                  error={errors.validUntil}
                  disabledDates={
                    validUntilMinDate
                      ? { before: validUntilMinDate }
                      : undefined
                  }
                  defaultMonth={validUntilMinDate}
                  disabled={form.isLifetime || saving}
                />

                {/* LIFETIME */}
                <div className="mt-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={form.isLifetime}
                      onCheckedChange={(checked) =>
                        updateField("isLifetime", checked === true)
                      }
                    />
                    Lifetime
                  </label>
                </div>
              </div>

              {/* DOCUMENT DESCRIPTION */}
              <div className="md:col-span-2 xl:col-span-4">
                <label className="mb-2 block text-sm font-medium">
                  Document Description
                </label>

                <Textarea
                  rows={3}
                  placeholder="Enter document description"
                  value={form.documentDescription}
                  onChange={(e) =>
                    updateField("documentDescription", e.target.value)
                  }
                />
              </div>

              {/* ATTACHMENTS */}
              <div className="md:col-span-2 xl:col-span-4">
                <FileUpload
                  value={newFiles}
                  onFilesChange={setNewFiles}
                  getFinalFilePath={getFinalAttachmentPath}
                  maxFiles={MAX_FILES}
                  maxSize={MAX_FILE_SIZE}
                  accept={FILE_ACCEPT}
                  multiple
                  label="Attachments"
                  description="Drag and drop files here or browse"
                />
              </div>
            </div>

            <div className="md:col-span-2 xl:col-span-4">
              <DocumentReminderSection
                value={reminder}
                onChange={(next) => {
                  setReminder(next);
                  setErrors((previous) => ({ ...previous, reminder: undefined }));
                }}
                errors={errors.reminder}
                validUntil={form.validUntil}
                isLifetime={form.isLifetime}
                disabled={saving}
              />
            </div>

          </div>

          {/* ADDITIONAL DETAILS */}
          <div className="space-y-4 border-t pt-5">
            <h3 className="text-base font-semibold">Additional Details</h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {/* TAGS */}
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-medium">Tags</label>

                <Input
                  value={tagInput}
                  placeholder="Type a tag and press Enter"
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleTagKeyDown}
                  onBlur={() => addTags(tagInput)}
                />

                {tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="gap-1">
                        {tag}

                        <button
                          title="Remove"
                          type="button"
                          aria-label={`Remove tag ${tag}`}
                          className="rounded-full hover:text-destructive"
                          onClick={() => removeTag(tag)}
                        >
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              {/* STATUS */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Status
                  <span className="text-destructive"> *</span>
                </label>

                <Select
                  value={form.status}
                  onValueChange={(value) => updateField("status", value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="true">Active</SelectItem>

                    <SelectItem value="false">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* CUSTOM FIELDS TEMPLATE */}
          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">Custom Fields</h3>

              <p className="text-sm text-muted-foreground">
                Additional document information.
              </p>
            </div>

            <DocumentCustomFields
              moduleKey="documents"
              values={customFields}
              onChange={setCustomFields}
              onFieldsLoaded={setCustomFieldDefinitions}
            />
          </div>
        </DialogBody>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={saving}
          >
            Close
          </Button>

          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}