"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  Check,
  X,
  ChevronDown,
} from "lucide-react";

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
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";

import {
  Alert,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";

import DocumentCustomFields, {
  validateRequiredCustomFields,
} from "./import-custom-fields";

const DOCUMENTS_API = "/api/documents";
// Item group API. Adjust the path to wherever your item-group route lives.
const ITEM_GROUPS_API = "/api/inventory/item-groups";
const MAX_FILES = 10;
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_TAGS = 20;
const MAX_URL_LENGTH = 2000;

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
  value === true ||
  value === 1 ||
  value === "1" ||
  value === "true";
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
    { position: "top-center" }
  );
};

const showErrorToast = (message) => {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={true}
        onClose={() => toast.dismiss(t)}
      >
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" }
  );
};

// Local date parser.
const parseDateValue = (value) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T00:00:00`)
    : undefined;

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

      {error && (
        <p className="mt-1 text-xs text-destructive">{error}</p>
      )}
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
}) {
  const selectedDate = parseDateValue(value);

  return (
    <div>
      <label className="mb-2 block text-sm font-medium">
        {label}
        {required && (
          <span className="text-destructive"> *</span>
        )}
      </label>

      <Popover>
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
              : "Select date"}

          </Button>
        </PopoverTrigger>

        <PopoverContent
          className="w-auto p-0"
          align="start"
        >
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={(date) =>
              onChange(
                date ? format(date, "yyyy-MM-dd") : ""
              )
            }
            disabled={disabled || disabledDates}
            initialFocus
          />
        </PopoverContent>
      </Popover>

      {error && (
        <p className="mt-1 text-xs text-destructive">
          {error}
        </p>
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
      walk(child, depth + 1)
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
            result?.message || "Failed to load document categories."
          );
        }

        if (cancelled) return;

        const list = Array.isArray(result.data) ? result.data : [];

        setRecords(list);

        if (selectDefault && !valueRef.current && list.length) {
          const { roots } = buildCategoryOptions(list);

          const defaultCategory =
            list.find((category) => isTrue(category.isDocument) && !category.parentId) ||
            list.find((category) => isTrue(category.isDefault)) ||
            roots[0];

          if (defaultCategory) {
            onChangeRef.current?.(String(defaultCategory.id));
          }
        }
      } catch (error) {
        if (!cancelled) {
          console.error("LOAD DOCUMENT CATEGORIES ERROR:", error);
          showErrorToast(
            error.message || "Failed to load document categories."
          );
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
    [endpoint, debouncedQuery]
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
          throw new Error(
            result?.message || "Failed to load options."
          );
        }

        if (cancelled) return;

        const records = Array.isArray(result.data)
          ? result.data
          : [];

        setOptions(records);
        setPage(Number(result.pagination?.page) || 1);
        setTotalPages(
          Number(result.pagination?.totalPages) || 1
        );

        // Select the item group where isDocument is true by default
        // Select the item group where isDocument is true by default.
        if (!value) {
          const defaultCategory = records.find(
            (category) => isTrue(category.isDocument)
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
  }, [open, buildUrl]);

  const loadMore = async () => {
    if (loading || loadingMore || page >= totalPages) return;

    const nextPage = page + 1;

    try {
      setLoadingMore(true);

      const response = await fetch(buildUrl(nextPage));
      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || "Failed to load more options."
        );
      }

      const records = Array.isArray(result.data)
        ? result.data
        : [];

      setOptions((previous) => {
        const existingIds = new Set(
          previous.map((option) => String(option.id))
        );

        return [
          ...previous,
          ...records.filter(
            (option) => !existingIds.has(String(option.id))
          ),
        ];
      });

      setPage(Number(result.pagination?.page) || nextPage);
      setTotalPages(
        Number(result.pagination?.totalPages) || totalPages
      );
    } catch (error) {
      console.error("DROPDOWN LOAD MORE ERROR:", error);
      toast.error(error.message || "Failed to load more options.");
    } finally {
      setLoadingMore(false);
    }
  };

  const selectedOption =
    options.find(
      (option) => String(option.id) === String(value)
    ) ||
    (chosen && String(chosen.id) === String(value)
      ? chosen
      : null);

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
                  const isSelected =
                    String(value) === String(option.id);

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

                      <span className="truncate">
                        {getLabel(option)}
                      </span>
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
              <CommandEmpty>
                No document categories found.
              </CommandEmpty>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// Add document dialog. Editing lives in document-edit-dialog.jsx.
export default function DocumentAddDialog({
  open,
  closeDialog,
  onSuccess,
}) {
  const [form, setForm] = useState({ ...DEFAULT_FORM });

  // Tags.
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState("");

  // Custom fields template.
  const [customFieldDefinitions, setCustomFieldDefinitions] =
    useState([]);

  const [customFields, setCustomFields] = useState({});

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Attachments.
  const [newFiles, setNewFiles] = useState([]);

  // Start with a clean form every time the dialog opens.
  useEffect(() => {
    if (!open) return;

    setForm({ ...DEFAULT_FORM });
    setTags([]);
    setTagInput("");
    setNewFiles([]);
    setCustomFields({});
    setErrors({});
  }, [open]);

  // Update form.
  const updateField = (field, value) => {
    setForm((previous) => {
      const updated = {
        ...previous,
        [field]: value,
      };

      if (field === "isLifetime" && value) {
        updated.validUntil = "";
      }

      return updated;
    });

    setErrors((previous) => ({
      ...previous,
      [field]: "",
      ...(field === "isLifetime"
        ? { validUntil: "" }
        : {}),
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
          (value) =>
            value.toLowerCase() === tag.toLowerCase()
        );

        if (
          !exists &&
          next.length < MAX_TAGS
        ) {
          next.push(tag.slice(0, 50));
        }
      });

      return next;
    });

    setTagInput("");
  };

  const removeTag = (tag) => {
    setTags((previous) =>
      previous.filter((value) => value !== tag)
    );
  };

  const handleTagKeyDown = (event) => {
    if (
      event.key === "Enter" ||
      event.key === ","
    ) {
      event.preventDefault();
      addTags(tagInput);
    } else if (
      event.key === "Backspace" &&
      !tagInput &&
      tags.length > 0
    ) {
      setTags((previous) => previous.slice(0, -1));
    }
  };

  // Validation.
  const validate = () => {
    const newErrors = {};

    const documentTitle =
      form.documentTitle?.trim() || "";

    const description =
      form.description?.trim() || "";

    const documentNumber =
      form.documentNumber?.trim() || "";

    if (!form.categoryId) {
      newErrors.categoryId =
        "Document category is required.";
    }

    if (!documentTitle) {
      newErrors.documentTitle =
        "Document title is required.";
    } else if (documentTitle.length > 255) {
      newErrors.documentTitle =
        "Document title must not exceed 255 characters.";
    }

    const documentUrlError = getUrlError(form.documentUrl);

    if (documentUrlError) {
      newErrors.documentUrl = documentUrlError;
    }

    if (!description) {
      newErrors.description =
        "Description is required.";
    }

    if (!documentNumber) {
      newErrors.documentNumber =
        "Document number is required.";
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
      newErrors.validUntil =
        "Valid until cannot be earlier than the issue date.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      toast.custom(
        () => (
          <Alert
            variant="mono"
            icon="destructive"
            close={false}
          >
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>
              Please check the required fields.
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" }
      );

      return false;
    }

    return true;
  };

  // Save document.
  const handleSave = async () => {
    if (saving || !validate()) return;

    const missingCustomFields =
      validateRequiredCustomFields(
        customFieldDefinitions,
        customFields
      );

    if (missingCustomFields.length > 0) {
      showErrorToast(
        `Please fill in required custom fields: ${missingCustomFields.join(", ")}`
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

      documentDescription: form.documentDescription.trim() || null,
      issueDate: form.issueDate || null,
      validUntil: form.isLifetime ? null : form.validUntil || null,
      isLifetime: form.isLifetime,
      tags,
      status: form.status === "true",
      customFields: customFields ?? {},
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
        throw new Error(
          result.message ||
          "Failed to save document."
        );
      }

      showSuccessToast("Document added successfully.");

      onSuccess?.(result.data);

      handleClose();
    } catch (error) {
      console.error(
        "DOCUMENT SAVE ERROR:",
        error
      );

      showErrorToast(
        error.message ||
        "Failed to save document."
      );
    } finally {
      setSaving(false);
    }
  };

  // Close and reset.
  const handleClose = () => {
    setErrors({});
    setCustomFields({});
    setCustomFieldDefinitions([]);

    setNewFiles([]);

    setTags([]);
    setTagInput("");

    setForm({ ...DEFAULT_FORM });

    closeDialog?.();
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

          <DialogDescription>
            Create a new document.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">

          {/* DOCUMENT DETAILS */}
          <div className="space-y-4">
            <div className="border-b pb-2">
              <h3 className="text-base font-semibold">
                Document Details
              </h3>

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
                />

                {errors.categoryId && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.categoryId}
                  </p>
                )}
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
                  onChange={(e) =>
                    updateField(
                      "documentTitle",
                      e.target.value
                    )
                  }
                />

                {errors.documentTitle && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.documentTitle}
                  </p>
                )}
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
                  onChange={(e) =>
                    updateField(
                      "description",
                      e.target.value
                    )
                  }
                />

                {errors.description && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.description}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* VERSIONING */}
          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">
                Versioning
              </h3>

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
                  onChange={(e) =>
                    updateField(
                      "documentNumber",
                      e.target.value
                    )
                  }
                />

                {errors.documentNumber && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.documentNumber}
                  </p>
                )}
              </div>

              {/* VERSION DOCUMENT URL */}
              <UrlField
                label="Document URL"
                value={form.versionDocumentUrl}
                onChange={(value) =>
                  updateField("versionDocumentUrl", value)
                }
                error={errors.versionDocumentUrl}
                disabled={saving}
              />

              {/* ISSUE DATE */}
              <DateField
                label="Issue Date"
                value={form.issueDate}
                onChange={(value) =>
                  updateField("issueDate", value)
                }
                error={errors.issueDate}
              />

              {/* VALID UNTIL */}
              <div>
                <DateField
                  label="Valid Until"
                  value={form.validUntil}
                  onChange={(value) => updateField("validUntil", value)}
                  error={errors.validUntil}
                  disabled={form.isLifetime}
                  disabledDates={
                    form.issueDate
                      ? {
                        before: new Date(
                          parseDateValue(form.issueDate).getTime() + 24 * 60 * 60 * 1000
                        ),
                      }
                      : undefined
                  }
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
                    updateField(
                      "documentDescription",
                      e.target.value
                    )
                  }
                />
              </div>

              {/* ATTACHMENTS */}
              <div className="md:col-span-2 xl:col-span-4">
                <FileUpload
                  value={newFiles}
                  onFilesChange={setNewFiles}
                  maxFiles={MAX_FILES}
                  maxSize={MAX_FILE_SIZE}
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                  multiple
                  label="Attachments"
                  description="Drag and drop files here or browse"
                />
              </div>
            </div>
          </div>

          {/* ADDITIONAL DETAILS */}
          <div className="space-y-4 border-t pt-5">
            <h3 className="text-base font-semibold">
              Additional Details
            </h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">

              {/* TAGS */}
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-medium">
                  Tags
                </label>

                <Input
                  value={tagInput}
                  placeholder="Type a tag and press Enter"
                  onChange={(e) =>
                    setTagInput(e.target.value)
                  }
                  onKeyDown={handleTagKeyDown}
                  onBlur={() => addTags(tagInput)}
                />

                {tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="secondary"
                        className="gap-1"
                      >
                        {tag}

                        <button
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
                  onValueChange={(value) =>
                    updateField("status", value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="true">
                      Active
                    </SelectItem>

                    <SelectItem value="false">
                      Inactive
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* CUSTOM FIELDS TEMPLATE */}
          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">
                Custom Fields
              </h3>

              <p className="text-sm text-muted-foreground">
                Additional document information.
              </p>
            </div>

            <DocumentCustomFields
              moduleKey="documents"
              values={customFields}
              onChange={setCustomFields}
              onFieldsLoaded={(loadedFields) => {
                setCustomFieldDefinitions(loadedFields);
              }}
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

          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}