"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronsUpDown, Search } from "lucide-react";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Checkbox } from "@/components/ui/checkbox";

import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import ItemGroupCustomFields, {
  validateRequiredCustomFields,
} from "./import-custom-fields";
import { SelectSearch } from "@/components/ui/select-search";
const PAGE_SIZE = 100;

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
  groupName: "",
  description: "",
  parentId: null,
  isProduction: false,
  status: "true",
  isDefault: "false",
};

// Build recursive category tree.
// Build recursive category tree.
const buildCategoryTree = (categories, parentId = null) => {
  return categories
    .filter(
      (category) =>
        String(category.parentId || "") === String(parentId || "")
    )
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
      groupName: category.groupName,
      level,
    },
    ...flattenCategoryTree(category.children || [], level + 1),
  ]);
};

// Find all descendants of a category.
const getDescendantIds = (categories, parentId, visited = new Set()) => {
  const key = String(parentId);

  if (!parentId || visited.has(key)) return [];

  visited.add(key);

  const children = categories.filter(
    (category) => String(category.parentId) === key
  );

  return children.flatMap((child) => [
    child.id,
    ...getDescendantIds(categories, child.id, visited),
  ]);
};

// Include document parent categories and every descendant.
const getDocumentCategories = (categories) => {
  const categoryMap = new Map(
    categories.map((category) => [String(category.id), category])
  );

  return categories.filter((category) => {
    let current = category;
    const visited = new Set();

    while (current) {
      const currentId = String(current.id);

      if (visited.has(currentId)) break;
      visited.add(currentId);

      if (current.isDocument === true) return true;

      current = current.parentId
        ? categoryMap.get(String(current.parentId))
        : null;
    }

    return false;
  });
};

export default function DocumentGroupAddDialog({
  open,
  closeDialog,
  onSuccess,
  item = null,
}) {
  const [form, setForm] = useState({
    ...DEFAULT_FORM,
    ...(item && {
      groupName: item.groupName || "",
      description: item.description || "",
      isProduction: Boolean(item.isProduction),
      parentId: item.parentId || null,
      status: item.status ? "true" : "false",
      isDefault: item.isDefault ? "true" : "false",
    }),
  });

  // Category pagination states.
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [loadingMoreCategories, setLoadingMoreCategories] = useState(false);
  const [categoriesPage, setCategoriesPage] = useState(1);
  const [hasMoreCategories, setHasMoreCategories] = useState(true);

  // Parent dropdown states.
  const [parentDropdownOpen, setParentDropdownOpen] = useState(false);
  const [parentSearch, setParentSearch] = useState("");

  // Custom fields.
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  const handleCustomFieldsLoaded = useCallback((_moduleKey, loadedFields) => {
    setCustomFieldDefinitions(
      Array.isArray(loadedFields) ? loadedFields : []
    );
    setCustomFieldsReady(true);
  }, []);
  const [errors, setErrors] = useState({});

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
          `/api/inventory/item-groups?page=${pageNumber}&limit=${PAGE_SIZE}`,
        );

        const result = await response.json();

        // Ignore responses from a previous dialog session.
        if (requestId !== requestIdRef.current) return;

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load document groups.");
        }

        const allCategories = Array.isArray(result.data) ? result.data : [];

        const newCategories = getDocumentCategories(allCategories);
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
          console.error("DOCUMENT GROUP FETCH ERROR:", error);
          showErrorToast(error.message || "Failed to load parent categories.");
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

  const resetForm = () => {
    setForm({ ...DEFAULT_FORM });
    setErrors({});
    setCustomFields({});
    setParentSearch("");
    setParentDropdownOpen(false);
  };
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

    setParentSearch("");
    setParentDropdownOpen(false);

    fetchCategories(1, false);

    return () => {
      requestIdRef.current += 1;
      loadingMoreRef.current = false;
    };
  }, [open, fetchCategories]);

  useEffect(() => {
    if (!open || item || !categories.length || form.parentId) return;

    const documentParent = categories.find(
      (category) =>
        category.isDocument === true &&
        !category.parentId
    );

    if (documentParent) {
      setForm((previous) => ({
        ...previous,
        parentId: documentParent.id,
      }));
    }
  }, [open, item, categories, form.parentId]);

  // Update form when selected item changes.
  useEffect(() => {
    if (!open) return;

    setForm({
      ...DEFAULT_FORM,
      ...(item && {
        groupName: item.groupName || "",
        description: item.description || "",
        isProduction: Boolean(item.isProduction),
        parentId: item.parentId || null,
        status: item.status ? "true" : "false",
        isDefault: item.isDefault ? "true" : "false",
      }),
    });
  }, [item, open]);

  // Exclude current category and descendants while editing.
  const parentOptions = useMemo(() => {
    let availableCategories = getDocumentCategories(categories);

    if (item?.id) {
      const invalidIds = new Set([
        String(item.id),
        ...getDescendantIds(categories, item.id).map(String),
      ]);

      availableCategories = availableCategories.filter(
        (category) => !invalidIds.has(String(category.id))
      );
    }

    return flattenCategoryTree(buildCategoryTree(availableCategories));
  }, [categories, item]);

  // Search loaded categories.
  const filteredParentOptions = useMemo(() => {
    const search = parentSearch.trim().toLowerCase();

    if (!search) return parentOptions;

    return parentOptions.filter((category) =>
      category.groupName?.toLowerCase().includes(search),
    );
  }, [parentOptions, parentSearch]);

  // Selected parent category.
  const selectedParent = parentOptions.find(
    (category) => category.id === form.parentId,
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

  // Select parent category.
  const handleParentSelect = (parentId) => {
    updateField("parentId", parentId);

    setParentDropdownOpen(false);
    setParentSearch("");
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

  // Form validation.
  const validate = () => {
    const newErrors = {};
    const groupName = form.groupName?.trim() || "";

    if (!groupName) {
      newErrors.groupName = "Group name is required.";
    } else if (groupName.length > 255) {
      newErrors.groupName = "Group name must not exceed 255 characters.";
    }

    if (
      form.parentId &&
      item?.id &&
      (form.parentId === item.id ||
        getDescendantIds(categories, item.id).includes(form.parentId))
    ) {
      newErrors.parentId = "Invalid parent category selected.";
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

  // Save item group.
  const handleSave = async () => {
    if (!validate()) return;

    if (!customFieldsReady) {
      showErrorToast("Custom fields are still loading. Please try again.");
      return;
    }

    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields
    );

    if (missingCustomFields.length > 0) {
      showErrorToast(
        `Please fill in required custom fields: ${missingCustomFields.join(", ")}`
      );
      return;
    }

    const itemGroupData = {
      groupName: form.groupName.trim(),
      description: form.description.trim() || null,
      isProduction: form.isProduction,
      parentId: form.parentId || null,
      status: form.status === "true",
      isDefault: form.isDefault === "true",
      customFields: customFields ?? {},
    };

    try {
      const response = await fetch("/api/inventory/item-groups", {
        method: item ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          item ? { ...itemGroupData, id: item.id } : itemGroupData,
        ),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to save document group.");
      }

      showSuccessToast(
        item
          ? "Document group updated successfully."
          : "Document group added successfully.",
      );

      onSuccess?.(result.data);
      //handleClose();
      // Reset only after successful ADD
      if (!item) {
        resetForm();
      }
    } catch (error) {
      console.error("DOCUMENT GROUP SAVE ERROR:", error);
      showErrorToast(error.message || "Failed to save document group.");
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

    setParentSearch("");
    setParentDropdownOpen(false);

    setForm({ ...DEFAULT_FORM });

    closeDialog?.();
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) handleClose(); }} >
      <DialogContent className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0  overflow-y-auto  px-4 sm:px-6 md:px-10 " variant="fullscreen">

        <DialogHeader>
          <DialogTitle>
            {item ? "Edit Document Group" : "Add Document Group"}
          </DialogTitle>

          <DialogDescription>
            {item
              ? "Update document group information."
              : "Create a new document group."}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          {/* GROUP NAME */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Group Name <span className="text-destructive">*</span>
            </label>

            <Input
              value={form.groupName}
              placeholder="Enter group name"
              onChange={(e) => updateField("groupName", e.target.value)}
            />

            {errors.groupName && (
              <p className="mt-1 text-xs text-destructive">
                {errors.groupName}
              </p>
            )}
          </div>

          {/* PARENT CATEGORY */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Parent Category
            </label>

            <SelectSearch
              options={parentOptions.map((category) => ({
                value: String(category.id),
                label: `${"— ".repeat(category.level)}${category.groupName}`,
              }))}
              value={form.parentId ? String(form.parentId) : ""}
              onValueChange={(value) => {
                handleParentSelect(value || null);
              }}
              placeholder={
                categoriesLoading
                  ? "Loading categories..."
                  : "Select parent category"
              }
              searchPlaceholder="Search category..."
              emptyMessage="No document categories found."
              disabled={categoriesLoading}
            />

            {loadingMoreCategories && (
              <p className="mt-1 text-xs text-muted-foreground">
                Loading more categories...
              </p>
            )}

            {errors.parentId && (
              <p className="mt-1 text-xs text-destructive">
                {errors.parentId}
              </p>
            )}
          </div>

          {/* IS PRODUCTION */}
          {/* <div className="flex items-center gap-3">
              <Checkbox
                id="isProduction"
                checked={form.isProduction}
                onCheckedChange={(checked) =>
                  updateField("isProduction", checked === true)
                }
              />

              <label
                htmlFor="isProduction"
                className="cursor-pointer text-sm font-medium"
              >
                Is Production Item Group
              </label>
            </div> */}

          {/* DESCRIPTION */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Description
            </label>

            <Textarea
              rows={4}
              placeholder="Enter description"
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
            />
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
              Default <span className="text-destructive">*</span>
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
                Additional document group information.
              </p>
            </div>

            <ItemGroupCustomFields
              moduleKeys={["item_group", "documents"]}
              values={customFields}
              onChange={setCustomFields}
              onFieldsLoaded={handleCustomFieldsLoaded}
            />
          </div>
        </DialogBody>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={handleClose}>
            Close
          </Button>

          <Button type="button" onClick={handleSave}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}