"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MultiSelect } from "@/components/ui/multi-select";
import { apiFetch } from "@/lib/api";

import CustomFieldInput from "./custom-field-input";

const EMPTY_FIELDS = [];

const ALLOWED_MODULES = ["roles"];

const DEFAULT_MODULE_FIELD = "roles";

// ============================================================
// Shared custom field definitions
// ============================================================

// Definitions are the same for every role, so they are cached once.
// The Promise is cached immediately to prevent duplicate requests.
const customFieldDefinitionsCache = new Map();

const getCustomFieldDefinitions = async (moduleField) => {
  const cacheKey = String(moduleField || "").trim().toLowerCase();

  if (!cacheKey) {
    throw new Error("Custom field module field is required.");
  }

  if (customFieldDefinitionsCache.has(cacheKey)) {
    return customFieldDefinitionsCache.get(cacheKey);
  }

  const request = (async () => {
    const response = await apiFetch(
      `/api/custom_fields?fieldto=${encodeURIComponent(
        cacheKey,
      )}&disabled=false&limit=100`,
      { method: "GET" },
    );

    const result = await response.json();

    if (!response.ok || !result?.success) {
      throw new Error(result?.message || "Failed to load custom fields.");
    }

    return Array.isArray(result.data) ? result.data : [];
  })();

  customFieldDefinitionsCache.set(cacheKey, request);

  try {
    const fields = await request;
    customFieldDefinitionsCache.set(cacheKey, fields);
    return fields;
  } catch (error) {
    customFieldDefinitionsCache.delete(cacheKey);
    throw error;
  }
};

// ============================================================
// Helpers
// ============================================================

const normalizeFieldType = (type) =>
  String(type || "")
    .toLowerCase()
    .trim()
    .replace(/-/g, "_");

const isRequiredField = (field) =>
  field?.required === true ||
  field?.required === 1 ||
  field?.required === "1" ||
  field?.required === "true";

const parseSavedValues = (values) => {
  if (!values) return {};

  if (typeof values === "object" && !Array.isArray(values)) {
    return values;
  }

  if (typeof values === "string") {
    try {
      const parsed = JSON.parse(values);

      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch (error) {
      console.error("CUSTOM FIELD JSON PARSE ERROR:", error);
    }
  }

  return {};
};

const getDefaultValue = (field) => {
  if (!field) return "";

  const type = normalizeFieldType(field.type);
  const defaultValue = field.defaultValue;

  if (
    [
      "multi_file",
      "multi_image",
      "multi_attachment",
      "multiselect",
      "checkbox",
    ].includes(type)
  ) {
    if (!defaultValue) return [];

    if (Array.isArray(defaultValue)) return defaultValue;

    try {
      const parsed = JSON.parse(defaultValue);

      if (Array.isArray(parsed)) return parsed;
    } catch {
      return String(defaultValue)
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }

    return [];
  }

  if (type === "colorpicker") {
    return defaultValue || "#000000";
  }

  return defaultValue ?? "";
};

const normalizeSavedValue = (field, value) => {
  const type = normalizeFieldType(field.type);

  if (
    [
      "checkbox",
      "multi_file",
      "multi_image",
      "multi_attachment",
      "multiselect",
    ].includes(type)
  ) {
    if (Array.isArray(value)) return value;

    if (typeof value === "string") {
      if (!value.trim()) return [];

      try {
        const parsed = JSON.parse(value);

        if (Array.isArray(parsed)) return parsed;
      } catch {
        // Support comma-separated values.
      }

      return ["checkbox", "multiselect"].includes(type)
        ? value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
        : [value];
    }

    return [];
  }

  return value ?? "";
};

const isEmptyCustomFieldValue = (value, type) => {
  const normalizedType = normalizeFieldType(type);

  if (
    [
      "checkbox",
      "multiselect",
      "multi_file",
      "multi_image",
      "multi_attachment",
    ].includes(normalizedType)
  ) {
    return !Array.isArray(value) || value.length === 0;
  }

  if (Array.isArray(value)) {
    return value.length === 0;
  }

  return (
    value === null || value === undefined || String(value).trim() === ""
  );
};

// Validate required selected fields.
export const validateRequiredCustomFields = (fields = [], values = {}) => {
  const savedValues = parseSavedValues(values);

  return fields
    .filter(
      (field) =>
        field?.slug &&
        isRequiredField(field)
    )
    .filter((field) =>
      isEmptyCustomFieldValue(
        savedValues[field.slug],
        field.type
      )
    )
    .map((field) => field.label || field.name || field.slug);
};

const getColumnClass = (bsColumn) => {
  const value = String(bsColumn || "12").trim();
  const match = value.match(/(?:col-md-)?(\d+)/);
  const column = Number(match?.[1] || 12);

  return `col-md-${column >= 1 && column <= 12 ? column : 12}`;
};

// Remove blanks and duplicates but KEEP the order.
const uniqueSlugs = (list) => [
  ...new Set(
    (Array.isArray(list) ? list : [])
      .map((slug) => String(slug).trim())
      .filter(Boolean),
  ),
];

const moveItem = (list, from, to) => {
  if (from === to || from < 0 || to < 0 || from >= list.length) {
    return list;
  }

  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);

  return next;
};

// ============================================================
// Department / HR Custom Fields Component
//
// Each role (roleId) has its OWN selected fields and its OWN order.
//   Administrator: inputtext, selected_deef, update_licence, photo ...
//   Customer:      photo, demode, selected_deef, update_licence ...
// ============================================================

export default function DepartmentCustomFields({
  moduleKey,
  moduleField = DEFAULT_MODULE_FIELD,
  roleId, // id (or slug) of the role being edited
  fields: providedFields = EMPTY_FIELDS,
  values = {},
  onChange,
  onFieldsLoaded,
  disabled = false,
}) {
  const [fields, setFields] = useState([]);
  // Ordered list of slugs for THIS role. Array order = display order.
  const [selectedOrder, setSelectedOrder] = useState([]);
  const [requiredFields, setRequiredFields] = useState([]);

  const [loading, setLoading] = useState(true);
  const [savingSelection, setSavingSelection] = useState(false);

  // Drag state
  const [draggingSlug, setDraggingSlug] = useState(null);
  const [overSlug, setOverSlug] = useState(null);

  const onFieldsLoadedRef = useRef(onFieldsLoaded);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onFieldsLoadedRef.current = onFieldsLoaded;
  }, [onFieldsLoaded]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const normalizedModuleKey = String(moduleKey || "").trim().toLowerCase();
  const normalizedModuleField = String(moduleField || "").trim().toLowerCase();
  const normalizedRoleId = String(roleId ?? "").trim();

  const normalizedValues = useMemo(() => parseSavedValues(values), [values]);

  // ==========================================================
  // Load shared definitions + this role's ordered selection
  // ==========================================================

  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      if (!ALLOWED_MODULES.includes(normalizedModuleKey)) {
        console.error("Invalid custom field moduleKey:", normalizedModuleKey);

        setFields([]);
        setSelectedOrder([]);
        setLoading(false);
        onFieldsLoadedRef.current?.([]);

        return;
      }

      // No role chosen yet (e.g. "add role" before save): nothing to load.
      if (!normalizedRoleId) {
        setSelectedOrder([]);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        // Clear the previous role's selection so it never flashes. 
        setSelectedOrder([]);

        let customFieldList = [];

        if (Array.isArray(providedFields) && providedFields.length > 0) {
          customFieldList = providedFields;
        } else {
          customFieldList = await getCustomFieldDefinitions(
            normalizedModuleField,
          );
        }

        // Load selection for the current role.
        const params = new URLSearchParams({
          moduleKey: normalizedModuleKey,
          recordKey: "",
          roleId: normalizedRoleId,
        });

        const selectionResponse = await apiFetch(
          `/api/custom_fields/module-selection?${params.toString()}`,
          { method: "GET" }
        );

        const selectionResult = await selectionResponse.json();

        if (!selectionResponse.ok || !selectionResult?.success) {
          throw new Error(
            selectionResult?.message ||
            "Failed to load selected custom fields."
          );
        }

        if (!mounted) return;

        const selectionData = selectionResult.data || {};

        // Support existing API responses that return only an array.
        const savedSelectedFields = Array.isArray(selectionData)
          ? selectionData
          : selectionData.selectedFields || [];

        const savedRequiredFields = Array.isArray(selectionData)
          ? []
          : selectionData.requiredFields || [];

        setFields(customFieldList);
        setSelectedOrder(uniqueSlugs(savedSelectedFields));
        setRequiredFields(uniqueSlugs(savedRequiredFields));

        onFieldsLoadedRef.current?.(customFieldList);
      } catch (error) {
        console.error("CUSTOM FIELD LOAD ERROR:", error);

        if (mounted) {
          setFields([]);
          setSelectedOrder([]);
          onFieldsLoadedRef.current?.([]);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    loadData();

    return () => {
      mounted = false;
    };
  }, [
    normalizedModuleKey,
    normalizedModuleField,
    normalizedRoleId,
    providedFields,
  ]);

  // ==========================================================
  // Derived data
  // ==========================================================

  const fieldsBySlug = useMemo(() => {
    const map = new Map();
    fields.forEach((field) => {
      if (field?.slug) map.set(field.slug, field);
    });
    return map;
  }, [fields]);

  // Selected slugs that still exist, in the saved order.
  const selectedFieldSlugs = useMemo(
    () => selectedOrder.filter((slug) => fieldsBySlug.has(slug)),
    [selectedOrder, fieldsBySlug],
  );

  // Selected fields as objects, in the saved order.
  const orderedFields = useMemo(
    () => selectedFieldSlugs.map((slug) => fieldsBySlug.get(slug)),
    [selectedFieldSlugs, fieldsBySlug],
  );
  // Apply role-wise required/optional configuration.
  const configuredFields = useMemo(
    () =>
      orderedFields.map((field) => ({
        ...field,
        required: requiredFields.includes(field.slug),
      })),
    [orderedFields, requiredFields]
  );
  const fieldOptions = useMemo(
    () =>
      fields
        .filter((field) => field?.slug)
        .map((field) => ({
          label: `${field.name || field.label || field.slug} (${field.type})`,
          value: field.slug,
          disabled: Boolean(field.disabled),
        })),
    [fields]
  );

  const getFieldTitle = (field) =>
    field.name || field.label || field.slug;

  // ==========================================================
  // Add defaults for selected fields
  // ==========================================================

  useEffect(() => {
    if (loading || !fields.length || !selectedOrder.length) return;

    const updatedValues = { ...normalizedValues };
    let changed = false;

    selectedOrder.forEach((slug) => {
      if (Object.prototype.hasOwnProperty.call(updatedValues, slug)) return;

      const field = fieldsBySlug.get(slug);
      if (!field) return;

      updatedValues[slug] = getDefaultValue(field);
      changed = true;
    });

    if (changed) {
      onChangeRef.current?.(updatedValues);
    }
  }, [loading, fields, fieldsBySlug, selectedOrder, normalizedValues]);

  // ==========================================================
  // Handle individual field value changes
  // ==========================================================

  const handleValueChange = (slug, newValue) => {
    onChangeRef.current?.({
      ...normalizedValues,
      [slug]: newValue,
    });
  };

  // ==========================================================
  // Save this role's selection + order
  // ==========================================================

  const persistSelection = async (
    nextOrder,
    nextRequired = requiredFields
  ) => {
    if (disabled || savingSelection || !normalizedRoleId) return;

    const previousOrder = selectedOrder;
    const previousRequired = requiredFields;

    const cleanOrder = uniqueSlugs(nextOrder);

    // Required fields must always be selected.
    const cleanRequired = uniqueSlugs(nextRequired).filter(
      (slug) => cleanOrder.includes(slug)
    );

    setSelectedOrder(cleanOrder);
    setRequiredFields(cleanRequired);

    try {
      setSavingSelection(true);

      const response = await apiFetch(
        "/api/custom_fields/module-selection",
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            moduleKey: normalizedModuleKey,
            moduleField: normalizedModuleField,
            recordKey: "",
            roleId: normalizedRoleId,
            selectedFields: cleanOrder,
            requiredFields: cleanRequired,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message ||
          "Failed to save custom field configuration."
        );
      }

      const savedOrder = Array.isArray(result.data)
        ? uniqueSlugs(result.data)
        : uniqueSlugs(result.data?.selectedFields ?? cleanOrder);

      const savedRequired = uniqueSlugs(
        result.data?.requiredFields ?? cleanRequired
      ).filter((slug) => savedOrder.includes(slug));

      setSelectedOrder(savedOrder);
      setRequiredFields(savedRequired);

      // Add defaults for newly selected fields.
      const updatedValues = { ...normalizedValues };
      let changed = false;

      savedOrder.forEach((slug) => {
        if (
          Object.prototype.hasOwnProperty.call(updatedValues, slug)
        ) {
          return;
        }

        const field = fieldsBySlug.get(slug);

        if (field) {
          updatedValues[slug] = getDefaultValue(field);
          changed = true;
        }
      });

      if (changed) {
        onChangeRef.current?.(updatedValues);
      }
    } catch (error) {
      console.error(
        "CUSTOM FIELD CONFIGURATION SAVE ERROR:",
        error
      );

      setSelectedOrder(previousOrder);
      setRequiredFields(previousRequired);

      showErrorToast(
        error.message || "Failed to save custom field configuration."
      );
    } finally {
      setSavingSelection(false);
    }
  };

  // MultiSelect gives an unordered list. Keep the existing order for
  // fields that stay selected and put newly picked fields at the end.
  const handleSelectionChange = (selectedSlugs) => {
    const picked = uniqueSlugs(selectedSlugs);

    const kept = selectedFieldSlugs.filter((slug) =>
      picked.includes(slug)
    );

    const added = picked.filter(
      (slug) => !kept.includes(slug)
    );

    const nextOrder = [...kept, ...added];

    // Remove required status from fields that were deselected.
    const nextRequired = requiredFields.filter((slug) =>
      nextOrder.includes(slug)
    );

    persistSelection(nextOrder, nextRequired);
  };
  const handleRequiredChange = (slug, isRequired) => {
    const nextRequired = isRequired
      ? [...requiredFields, slug]
      : requiredFields.filter((item) => item !== slug);

    persistSelection(selectedFieldSlugs, nextRequired);
  };
  // ==========================================================
  // Drag & drop sorting
  // ==========================================================

  const canSort =
    !disabled && !savingSelection && selectedFieldSlugs.length > 1;

  const handleMove = (fromSlug, toSlug) => {
    const from = selectedFieldSlugs.indexOf(fromSlug);
    const to = selectedFieldSlugs.indexOf(toSlug);

    if (from === -1 || to === -1 || from === to) return;

    persistSelection(moveItem(selectedFieldSlugs, from, to));
  };

  const handleStep = (slug, direction) => {
    const from = selectedFieldSlugs.indexOf(slug);
    const to = from + direction;

    if (to < 0 || to >= selectedFieldSlugs.length) return;

    persistSelection(moveItem(selectedFieldSlugs, from, to));
  };

  const resetDrag = () => {
    setDraggingSlug(null);
    setOverSlug(null);
  };

  // ==========================================================
  // UI
  // ==========================================================

  if (!normalizedRoleId) {
    return (
      <Card>
        <CardContent className="pt-5">
          <p className="text-sm text-muted-foreground">
            Save the role first, then choose its custom fields.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="grid gap-5 pt-5 md:grid-cols-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </CardContent>
      </Card>
    );
  }

  if (!fields.length) return null;

  return (
    <Card>
      <CardContent className="space-y-5 pt-5">
        <div className="space-y-2">
          <MultiSelect
            options={fieldOptions}
            value={selectedFieldSlugs}
            onValueChange={handleSelectionChange}
            placeholder="Select Custom Fields"
            searchPlaceholder="Search Custom Fields..."
            disabled={disabled || savingSelection}
          />

          <p className="text-xs text-muted-foreground">
            {selectedFieldSlugs.length} custom field(s) selected
            {savingSelection ? " — Saving..." : ""}
          </p>
        </div>

        {/* Sort order for this role */}
        {selectedFieldSlugs.length > 1 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Field order</p>
            <p className="text-xs text-muted-foreground">
              Drag a field by its handle, or use the arrows, to change the
              order shown for this role.
            </p>

            <ul className="space-y-1.5" onDragEnd={resetDrag}>
              {orderedFields.map((field, index) => {
                const slug = field.slug;
                const isDragging = draggingSlug === slug;
                const isOver =
                  overSlug === slug && draggingSlug && draggingSlug !== slug;

                return (
                  <li
                    key={slug}
                    draggable={canSort}
                    onDragStart={(event) => {
                      if (!canSort) return;
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", slug);
                      setDraggingSlug(slug);
                    }}
                    onDragOver={(event) => {
                      if (!draggingSlug) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      if (overSlug !== slug) setOverSlug(slug);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (draggingSlug) handleMove(draggingSlug, slug);
                      resetDrag();
                    }}
                    className={[
                      "flex items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-sm",
                      canSort ? "cursor-grab active:cursor-grabbing" : "",
                      isDragging ? "opacity-40" : "",
                      isOver ? "border-primary bg-muted" : "",
                    ].join(" ")}
                  >
                    <GripVertical
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />

                    <span className="w-5 shrink-0 text-xs text-muted-foreground">
                      {index + 1}
                    </span>

                    <span className="min-w-0 flex-1 truncate">
                      {getFieldTitle(field)}
                    </span>

                    <span className="shrink-0 text-xs text-muted-foreground">
                      {field.type}
                    </span>

                    <button
                      type="button"
                      disabled={disabled || savingSelection}
                      onClick={() =>
                        handleRequiredChange(
                          slug,
                          !requiredFields.includes(slug)
                        )
                      }
                      className={`shrink-0 rounded-md border px-2 py-1 text-xs font-medium ${requiredFields.includes(slug)
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : "border-border bg-muted text-muted-foreground"
                        }`}
                    >
                      {requiredFields.includes(slug)
                        ? "Required"
                        : "Optional"}
                    </button>

                    <button
                      type="button"
                      className="rounded p-1 hover:bg-muted disabled:opacity-30"
                      onClick={() => handleStep(slug, -1)}
                      disabled={!canSort || index === 0}
                      aria-label={`Move ${getFieldTitle(field)} up`}
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      className="rounded p-1 hover:bg-muted disabled:opacity-30"
                      onClick={() => handleStep(slug, 1)}
                      disabled={
                        !canSort || index === orderedFields.length - 1
                      }
                      aria-label={`Move ${getFieldTitle(field)} down`}
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Inputs render in the saved order */}
        <div className="row g-3">
          {configuredFields.map((field) => (
            <div
              key={field.id ?? field.slug}
              className={getColumnClass(field.bsColumn)}
            >
              <CustomFieldInput
                field={field}
                value={
                  Object.prototype.hasOwnProperty.call(
                    normalizedValues,
                    field.slug
                  )
                    ? normalizeSavedValue(
                      field,
                      normalizedValues[field.slug]
                    )
                    : getDefaultValue(field)
                }
                onChange={(newValue) =>
                  handleValueChange(field.slug, newValue)
                }
                disabled={disabled || field.disabled}
              />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}