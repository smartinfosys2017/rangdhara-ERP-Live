"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronsUpDown,
  FileText,
  Paperclip,
  Search,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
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

import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import DocumentCustomFields, {
  validateRequiredCustomFields,
} from "./import-custom-fields";

const PAGE_SIZE = 100;

// Change these if your routes / field names are different.
const DOCUMENTS_API = "/api/documents";

const MAX_FILES = 10;
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_TAGS = 20;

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
    { position: "top-center" },
  );
};

const DEFAULT_FORM = {
  categoryId: null,
  documentTitle: "",
  documentNumber: "",
  documentDescription: "",
  issueDate: "",
  validUntil: "",
  status: "true",
  isDefault: "false",
};

const toDateInput = (value) => {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

const parseObject = (value) => {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value) ? value : {};
};

const formatFileSize = (bytes) => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Build recursive category tree.
const buildCategoryTree = (categories, parentId = null) => {
  return categories
    .filter((category) => (category.parentId || null) === parentId)
    .map((category) => ({
      ...category,
      children: buildCategoryTree(categories, category.id),
    }));
};

// Flatten recursive tree for dropdown.
const flattenCategoryTree = (categories, level = 0) => {
  return categories.flatMap((category) => [
    {
      id: category.id,
      categoryName: category.categoryName || category.groupName,
      level,
    },
    ...flattenCategoryTree(category.children || [], level + 1),
  ]);
};

// "yyyy-MM-dd" string -> local Date (avoids timezone shifts).
const parseDateValue = (value) =>
  value ? new Date(`${String(value).slice(0, 10)}T00:00:00`) : undefined;

// Calendar popover date picker. Value is stored as "yyyy-MM-dd".
function DateField({
  label,
  value,
  onChange,
  error,
  required = false,
  disabledDates,
}) {
  const selectedDate = parseDateValue(value);

  return (
    <div>
      <label className="mb-2 block text-sm font-medium">
        {label} {required && <span className="text-destructive">*</span>}
      </label>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-between font-normal"
          >
            {selectedDate ? format(selectedDate, "dd MMM yyyy") : "Pick a Date"}

            <CalendarIcon className="size-4 text-muted-foreground" />
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={(date) => onChange(date ? format(date, "yyyy-MM-dd") : "")}
            disabled={disabledDates}
            initialFocus
          />
        </PopoverContent>
      </Popover>

      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

export default function DocumentAddDialog({
  open,
  closeDialog,
  onSuccess,
  item = null,
}) {
  const [form, setForm] = useState({ ...DEFAULT_FORM });

  // Category pagination states.
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [loadingMoreCategories, setLoadingMoreCategories] = useState(false);
  const [categoriesPage, setCategoriesPage] = useState(1);
  const [hasMoreCategories, setHasMoreCategories] = useState(true);

  // Category dropdown states.
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");

  // Attachments.
  const [existingAttachments, setExistingAttachments] = useState([]);
  const [newFiles, setNewFiles] = useState([]);
  const fileInputRef = useRef(null);

  // Tags.
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState("");

  // Custom fields.
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Refs prevent duplicate requests and stale pagination values.
  const loadingMoreRef = useRef(false);
  const currentPageRef = useRef(1);
  const hasMoreRef = useRef(true);
  const requestIdRef = useRef(0);

  // Fetch categories with pagination.
  const fetchCategories = useCallback(
    async (pageNumber = 1, append = false) => {
      if (append && (loadingMoreRef.current || !hasMoreRef.current)) {
        return;
      }

      if (append) {
        loadingMoreRef.current = true;
        setLoadingMoreCategories(true);
      } else {
        setCategoriesLoading(true);
      }

      const requestId = requestIdRef.current;

      try {
        const response = await fetch(
          `${DOCUMENTS_API}?type=categories&page=${pageNumber}&limit=${PAGE_SIZE}&sort=createdAt&dir=asc`,
        );

        const result = await response.json();

        // Ignore responses from a previous dialog session.
        if (requestId !== requestIdRef.current) return;

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load document categories.");
        }

        const newCategories = Array.isArray(result.data) ? result.data : [];

        setCategories((previous) => {
          if (!append) return newCategories;

          const existingIds = new Set(previous.map((category) => category.id));

          return [
            ...previous,
            ...newCategories.filter(
              (category) => !existingIds.has(category.id),
            ),
          ];
        });

        currentPageRef.current = pageNumber;
        setCategoriesPage(pageNumber);

        const totalPages = Number(result.pagination?.totalPages || 0);

        const moreAvailable =
          totalPages > 0
            ? pageNumber < totalPages
            : newCategories.length === PAGE_SIZE;

        hasMoreRef.current = moreAvailable;
        setHasMoreCategories(moreAvailable);
      } catch (error) {
        if (requestId === requestIdRef.current) {
          console.error("DOCUMENT CATEGORY FETCH ERROR:", error);
          showErrorToast(error.message || "Failed to load document categories.");
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setCategoriesLoading(false);
          setLoadingMoreCategories(false);
        }

        if (append) {
          loadingMoreRef.current = false;
        }
      }
    },
    [],
  );

  // Load first 100 categories when dialog opens.
  useEffect(() => {
    if (!open) return;

    requestIdRef.current += 1;

    currentPageRef.current = 1;
    hasMoreRef.current = true;
    loadingMoreRef.current = false;

    setCategories([]);
    setCategoriesPage(1);
    setHasMoreCategories(true);
    setCategoriesLoading(true);
    setLoadingMoreCategories(false);

    setCategorySearch("");
    setCategoryDropdownOpen(false);

    fetchCategories(1, false);

    return () => {
      requestIdRef.current += 1;
      loadingMoreRef.current = false;
    };
  }, [open, fetchCategories]);

  // Update form when selected item changes.
  useEffect(() => {
    if (!open) return;

    setForm({
      ...DEFAULT_FORM,
      ...(item && {
        categoryId: item.categoryId || null,
        documentTitle: item.documentTitle || "",
        documentNumber: item.documentNumber || "",
        documentDescription: item.documentDescription || "",
        issueDate: toDateInput(item.issueDate),
        validUntil: toDateInput(item.validUntil),
        status: item.status ? "true" : "false",
        isDefault: item.isDefault ? "true" : "false",
      }),
    });

    setTags(Array.isArray(item?.tags) ? item.tags : []);
    setTagInput("");
    setExistingAttachments(
      Array.isArray(item?.attachments) ? item.attachments : [],
    );
    setNewFiles([]);
    setCustomFields(item ? parseObject(item.customFields) : {});
    setErrors({});
  }, [item, open]);

  // Category tree flattened for the dropdown.
  const categoryOptions = useMemo(
    () => flattenCategoryTree(buildCategoryTree(categories)),
    [categories],
  );

  // Search loaded categories.
  const filteredCategoryOptions = useMemo(() => {
    const search = categorySearch.trim().toLowerCase();

    if (!search) return categoryOptions;

    return categoryOptions.filter((category) =>
      category.categoryName?.toLowerCase().includes(search),
    );
  }, [categoryOptions, categorySearch]);

  // Selected category.
  const selectedCategory = categoryOptions.find(
    (category) => category.id === form.categoryId,
  );

  // Update form field.
  const updateField = (field, value) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [field]: "",
    }));
  };

  // Select category.
  const handleCategorySelect = (categoryId) => {
    updateField("categoryId", categoryId);

    setCategoryDropdownOpen(false);
    setCategorySearch("");
  };

  // Load next page when scrolling near bottom.
  const handleCategoryScroll = (event) => {
    const element = event.currentTarget;

    const isNearBottom =
      element.scrollTop + element.clientHeight >= element.scrollHeight - 40;

    if (
      isNearBottom &&
      hasMoreRef.current &&
      !loadingMoreRef.current &&
      !categoriesLoading
    ) {
      fetchCategories(currentPageRef.current + 1, true);
    }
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

        if (!exists && next.length < MAX_TAGS) next.push(tag.slice(0, 50));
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

  // Attachments.
  const handleFilesSelected = (event) => {
    const selected = Array.from(event.target.files || []);

    // Allow selecting the same file again later.
    event.target.value = "";

    if (!selected.length) return;

    const accepted = [];
    const rejected = [];

    selected.forEach((file) => {
      if (file.size > MAX_FILE_SIZE) {
        rejected.push(`${file.name} (over ${MAX_FILE_SIZE_MB} MB)`);
        return;
      }

      const duplicate = newFiles.some(
        (value) =>
          value.name === file.name &&
          value.size === file.size &&
          value.lastModified === file.lastModified,
      );

      if (!duplicate) accepted.push(file);
    });

    const available = MAX_FILES - existingAttachments.length - newFiles.length;

    if (accepted.length > available) {
      showErrorToast(`You can attach up to ${MAX_FILES} files.`);
    }

    if (rejected.length > 0) {
      showErrorToast(`Skipped: ${rejected.join(", ")}`);
    }

    setNewFiles((previous) => [...previous, ...accepted.slice(0, Math.max(available, 0))]);
  };

  const removeNewFile = (index) => {
    setNewFiles((previous) => previous.filter((_, i) => i !== index));
  };

  const removeExistingAttachment = (index) => {
    setExistingAttachments((previous) => previous.filter((_, i) => i !== index));
  };

  // Form validation.
  const validate = () => {
    const newErrors = {};
    const documentTitle = form.documentTitle?.trim() || "";
    const documentNumber = form.documentNumber?.trim() || "";

    if (!documentTitle) {
      newErrors.documentTitle = "Document title is required.";
    } else if (documentTitle.length > 255) {
      newErrors.documentTitle = "Document title must not exceed 255 characters.";
    }

    if (documentNumber.length > 100) {
      newErrors.documentNumber = "Document number must not exceed 100 characters.";
    }

    if (
      form.issueDate &&
      form.validUntil &&
      new Date(form.validUntil) < new Date(form.issueDate)
    ) {
      newErrors.validUntil = "Valid until cannot be earlier than the issue date.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive" close={false}>
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>
              Please check the required fields and character limits.
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );

      return false;
    }

    return true;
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
      documentNumber: form.documentNumber.trim() || null,
      documentDescription: form.documentDescription.trim() || null,
      issueDate: form.issueDate || null,
      validUntil: form.validUntil || null,
      tags,
      status: form.status === "true",
      isDefault: form.isDefault === "true",
      customFields: customFields ?? {},
    };

    if (item) {
      documentData.id = item.id;
      // Existing files that were not removed.
      documentData.existingAttachments = existingAttachments;
    }

    // Multipart request so files and fields travel together.
    const formData = new FormData();
    formData.append("data", JSON.stringify(documentData));
    newFiles.forEach((file) => formData.append("attachments", file));

    try {
      setSaving(true);

      const response = await fetch(DOCUMENTS_API, {
        method: item ? "PUT" : "POST",
        body: formData,
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to save document.");
      }

      showSuccessToast(
        item
          ? "Document updated successfully."
          : "Document added successfully.",
      );

      onSuccess?.(result.data);
      handleClose();
    } catch (error) {
      console.error("DOCUMENT SAVE ERROR:", error);
      showErrorToast(error.message || "Failed to save document.");
    } finally {
      setSaving(false);
    }
  };

  // Close dialog and reset form.
  const handleClose = () => {
    requestIdRef.current += 1;
    loadingMoreRef.current = false;
    currentPageRef.current = 1;
    hasMoreRef.current = true;

    setErrors({});
    setCategories([]);
    setCategoriesPage(1);
    setHasMoreCategories(true);
    setCategoriesLoading(false);
    setLoadingMoreCategories(false);

    setCustomFields({});
    setCustomFieldDefinitions([]);
    setCustomFieldsReady(false);

    setCategorySearch("");
    setCategoryDropdownOpen(false);

    setExistingAttachments([]);
    setNewFiles([]);
    setTags([]);
    setTagInput("");

    setForm({ ...DEFAULT_FORM });

    closeDialog?.();
  };

  const totalFiles = existingAttachments.length + newFiles.length;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !saving) handleClose();
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>{item ? "Edit Document" : "Add Document"}</DialogTitle>

          <DialogDescription>
            {item ? "Update document information." : "Create a new document."}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          {/* DOCUMENT CATEGORY */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Document Category
            </label>

            <Popover
              open={categoryDropdownOpen}
              onOpenChange={(value) => {
                setCategoryDropdownOpen(value);

                if (!value) {
                  setCategorySearch("");
                }
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={categoryDropdownOpen}
                  disabled={categoriesLoading}
                  className="w-full justify-between font-normal"
                >
                  <span className="truncate">
                    {categoriesLoading
                      ? "Loading categories..."
                      : form.categoryId
                        ? selectedCategory?.categoryName ||
                          item?.categoryName ||
                          "Select document category"
                        : "Root (No Category)"}
                  </span>

                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>

              <PopoverContent
                align="start"
                className="w-[var(--radix-popover-trigger-width)] p-0"
              >
                {/* SEARCH */}
                <div className="flex items-center border-b px-3">
                  <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />

                  <Input
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Search category..."
                    className="h-10 border-0 shadow-none focus-visible:ring-0"
                  />
                </div>

                {/* SCROLLABLE CATEGORY LIST */}
                <div
                  className="max-h-56 overflow-y-auto overscroll-contain"
                  onScroll={handleCategoryScroll}
                >
                  <div className="p-1">
                    {/* ROOT (NO CATEGORY) */}
                    <button
                      type="button"
                      onClick={() => handleCategorySelect(null)}
                      className="flex w-full items-center justify-between rounded-sm px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                    >
                      <span>Root (No Category)</span>

                      {!form.categoryId && <Check className="h-4 w-4" />}
                    </button>

                    {/* CATEGORY OPTIONS */}
                    {filteredCategoryOptions.length > 0 ? (
                      filteredCategoryOptions.map((category) => (
                        <button
                          key={category.id}
                          type="button"
                          onClick={() => handleCategorySelect(category.id)}
                          className="flex w-full items-center justify-between rounded-sm px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                        >
                          <span
                            className="truncate"
                            style={{
                              paddingLeft: `${category.level * 16}px`,
                            }}
                          >
                            {category.level > 0 && (
                              <span className="mr-1 text-muted-foreground">
                                {Array(category.level).fill("—").join(" ")}
                              </span>
                            )}

                            {category.categoryName}
                          </span>

                          {form.categoryId === category.id && (
                            <Check className="ml-2 h-4 w-4 shrink-0" />
                          )}
                        </button>
                      ))
                    ) : (
                      <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                        {categoriesLoading
                          ? "Loading categories..."
                          : "No categories found."}
                      </p>
                    )}

                    {/* LOADING MORE */}
                    {loadingMoreCategories && (
                      <p className="py-3 text-center text-xs text-muted-foreground">
                        Loading more categories...
                      </p>
                    )}

                    {/* END OF LIST */}
                    {!hasMoreCategories && categories.length > 0 && (
                      <p className="py-3 text-center text-xs text-muted-foreground">
                        All categories loaded.
                      </p>
                    )}

                    {/* INITIAL EMPTY STATE */}
                    {!categoriesLoading && categories.length === 0 && (
                      <p className="px-3 py-4 text-center text-sm text-muted-foreground">
                        No categories available.
                      </p>
                    )}
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            {errors.categoryId && (
              <p className="mt-1 text-xs text-destructive">
                {errors.categoryId}
              </p>
            )}
          </div>

          {/* DOCUMENT TITLE */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Document Title <span className="text-destructive">*</span>
            </label>

            <Input
              value={form.documentTitle}
              placeholder="Enter document title"
              onChange={(e) => updateField("documentTitle", e.target.value)}
            />

            {errors.documentTitle && (
              <p className="mt-1 text-xs text-destructive">
                {errors.documentTitle}
              </p>
            )}
          </div>

          {/* DOCUMENT NUMBER */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Document Number
            </label>

            <Input
              value={form.documentNumber}
              placeholder="Enter document number"
              onChange={(e) => updateField("documentNumber", e.target.value)}
            />

            {errors.documentNumber && (
              <p className="mt-1 text-xs text-destructive">
                {errors.documentNumber}
              </p>
            )}
          </div>

          {/* DOCUMENT DESCRIPTION */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Document Description
            </label>

            <Textarea
              rows={4}
              placeholder="Enter description"
              value={form.documentDescription}
              onChange={(e) => updateField("documentDescription", e.target.value)}
            />
          </div>

          {/* ISSUE DATE + VALID UNTIL */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DateField
              label="Issue Date"
              value={form.issueDate}
              onChange={(value) => updateField("issueDate", value)}
              error={errors.issueDate}
            />

            <DateField
              label="Valid Until"
              value={form.validUntil}
              onChange={(value) => updateField("validUntil", value)}
              error={errors.validUntil}
              disabledDates={
                form.issueDate
                  ? { before: parseDateValue(form.issueDate) }
                  : undefined
              }
            />
          </div>

          {/* ATTACHMENTS */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="block text-sm font-medium">Attachments</label>

              <span className="text-xs text-muted-foreground">
                {totalFiles} of {MAX_FILES} files
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleFilesSelected}
            />

            <Button
              type="button"
              variant="outline"
              className="w-full justify-start font-normal"
              disabled={totalFiles >= MAX_FILES}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="mr-2 size-4" />
              Choose files
            </Button>

            <p className="mt-1 text-xs text-muted-foreground">
              Up to {MAX_FILES} files, {MAX_FILE_SIZE_MB} MB each.
            </p>

            {totalFiles > 0 && (
              <ul className="mt-3 space-y-2">
                {existingAttachments.map((file, index) => (
                  <li
                    key={`existing-${file.id || file.url || file.name}-${index}`}
                    className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                  >
                    <FileText className="size-4 shrink-0 text-muted-foreground" />

                    <span className="min-w-0 flex-1 truncate">
                      {file.name || file.fileName || "Attachment"}
                    </span>

                    <button
                      type="button"
                      aria-label={`Remove ${file.name || "attachment"}`}
                      className="rounded text-muted-foreground hover:text-destructive"
                      onClick={() => removeExistingAttachment(index)}
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}

                {newFiles.map((file, index) => (
                  <li
                    key={`new-${file.name}-${file.lastModified}-${index}`}
                    className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                  >
                    <FileText className="size-4 shrink-0 text-muted-foreground" />

                    <span className="min-w-0 flex-1 truncate">{file.name}</span>

                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatFileSize(file.size)}
                    </span>

                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      className="rounded text-muted-foreground hover:text-destructive"
                      onClick={() => removeNewFile(index)}
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* TAGS */}
          <div>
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
              Status <span className="text-destructive">*</span>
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

          {/* DEFAULT */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Default Document <span className="text-destructive">*</span>
            </label>

            <Select
              value={form.isDefault}
              onValueChange={(value) => updateField("isDefault", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="true">Yes</SelectItem>
                <SelectItem value="false">No</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* CUSTOM FIELDS */}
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
              onFieldsLoaded={(loadedFields) => {
                setCustomFieldDefinitions(loadedFields);
                setCustomFieldsReady(true);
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

          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}