
"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MultiSelect } from "@/components/ui/multi-select";
import { apiFetch } from "@/lib/api";

import CustomFieldInput from "./custom-field-input";

const EMPTY_FIELDS = [];

const ALLOWED_MODULES = [
  "department",
  "shift",
  "break-time",
  "holiday",
  "position",
];

const DEFAULT_MODULE_FIELD = "human_resource";

// ============================================================
// Shared custom field definitions cache
// ============================================================

// Cache is shared by all instances of DepartmentCustomFields.
// The Promise is cached immediately to prevent duplicate requests.
const customFieldDefinitionsCache = new Map();

const getCustomFieldDefinitions = async (moduleField) => {
  const cacheKey = String(moduleField || "").trim().toLowerCase();

  if (!cacheKey) {
    throw new Error("Custom field module field is required.");
  }

  // Return existing cached request/result.
  if (customFieldDefinitionsCache.has(cacheKey)) {
    return customFieldDefinitionsCache.get(cacheKey);
  }

  const request = (async () => {
    const response = await apiFetch(
      `/api/custom_fields?fieldto=${encodeURIComponent(
        cacheKey,
      )}&disabled=false&limit=100`,
      {
        method: "GET",
      },
    );

    const result = await response.json();

    if (!response.ok || !result?.success) {
      throw new Error(
        result?.message || "Failed to load custom fields.",
      );
    }

    return Array.isArray(result.data) ? result.data : [];
  })();

  // Cache the Promise before awaiting it.
  customFieldDefinitionsCache.set(cacheKey, request);

  try {
    const fields = await request;

    // Replace Promise with resolved data.
    customFieldDefinitionsCache.set(cacheKey, fields);

    return fields;
  } catch (error) {
    // Remove failed request so it can be retried.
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
    value === null ||
    value === undefined ||
    String(value).trim() === ""
  );
};

// Validate required selected fields.
export const validateRequiredCustomFields = (
  fields = [],
  values = {},
) => {
  const savedValues = parseSavedValues(values);

  return fields
    .filter(
      (field) =>
        field?.slug &&
        isRequiredField(field) &&
        Object.prototype.hasOwnProperty.call(savedValues, field.slug),
    )
    .filter((field) =>
      isEmptyCustomFieldValue(
        savedValues[field.slug],
        field.type,
      ),
    )
    .map((field) => field.label || field.name || field.slug);
};

const getColumnClass = (bsColumn) => {
  const value = String(bsColumn || "12").trim();
  const match = value.match(/(?:col-md-)?(\d+)/);
  const column = Number(match?.[1] || 12);

  return `col-md-${column >= 1 && column <= 12 ? column : 12}`;
};

// ============================================================
// Department / HR Custom Fields Component
// ============================================================

export default function DepartmentCustomFields({
  moduleKey,
  moduleField = DEFAULT_MODULE_FIELD,
  fields: providedFields = EMPTY_FIELDS,
  values = {},
  onChange,
  onFieldsLoaded,
  disabled = false,
}) {
  const [fields, setFields] = useState([]);
  const [globalSelectedFields, setGlobalSelectedFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingSelection, setSavingSelection] = useState(false);

  // Keep the latest callbacks without making the loading effect
  // execute again whenever the parent creates a new callback.
  const onFieldsLoadedRef = useRef(onFieldsLoaded);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onFieldsLoadedRef.current = onFieldsLoaded;
  }, [onFieldsLoaded]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const normalizedModuleKey = String(moduleKey || "")
    .trim()
    .toLowerCase();

  const normalizedModuleField = String(moduleField || "")
    .trim()
    .toLowerCase();

  const normalizedValues = useMemo(
    () => parseSavedValues(values),
    [values],
  );

  // ==========================================================
  // Load shared definitions + module-specific selection
  // ==========================================================

  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      if (!ALLOWED_MODULES.includes(normalizedModuleKey)) {
        console.error(
          "Invalid HR custom field moduleKey:",
          normalizedModuleKey,
        );

        setFields([]);
        setGlobalSelectedFields([]);
        setLoading(false);
        onFieldsLoadedRef.current?.([]);

        return;
      }

      try {
        setLoading(true);

        let customFieldList = [];

        // Use provided definitions if available.
        if (
          Array.isArray(providedFields) &&
          providedFields.length > 0
        ) {
          customFieldList = providedFields;
        } else {
          // Shared request: human_resource definitions are fetched once.
          customFieldList = await getCustomFieldDefinitions(
            normalizedModuleField,
          );
        }

        // Each module has its own selected field configuration.
        const selectionResponse = await apiFetch(
          `/api/custom_fields/module-selection?moduleKey=${encodeURIComponent(
            normalizedModuleKey,
          )}`,
          {
            method: "GET",
          },
        );

        const selectionResult = await selectionResponse.json();

        if (!selectionResponse.ok || !selectionResult?.success) {
          throw new Error(
            selectionResult?.message ||
              "Failed to load selected custom fields.",
          );
        }

        if (!mounted) return;

        setFields(customFieldList);

        setGlobalSelectedFields(
          Array.isArray(selectionResult.data)
            ? selectionResult.data
            : [],
        );

        onFieldsLoadedRef.current?.(customFieldList);
      } catch (error) {
        console.error("HR CUSTOM FIELD LOAD ERROR:", error);

        if (mounted) {
          setFields([]);
          setGlobalSelectedFields([]);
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
    providedFields,
  ]);

  // ==========================================================
  // Selected field slugs
  // ==========================================================

  const selectedFieldSlugs = useMemo(() => {
    return [...new Set(globalSelectedFields)].filter((slug) =>
      fields.some((field) => field.slug === slug),
    );
  }, [globalSelectedFields, fields]);

  // ==========================================================
  // MultiSelect options
  // ==========================================================

  const fieldOptions = useMemo(
    () =>
      fields
        .filter((field) => field?.slug)
        .map((field) => ({
          label: `${field.name || field.label || field.slug} (${field.type})${
            isRequiredField(field) ? " *" : ""
          }`,
          value: field.slug,
          disabled: Boolean(field.disabled),
        })),
    [fields],
  );

  // ==========================================================
  // Add defaults for selected fields
  // ==========================================================

  useEffect(() => {
    if (loading || !fields.length || !globalSelectedFields.length) {
      return;
    }

    const updatedValues = { ...normalizedValues };
    let changed = false;

    globalSelectedFields.forEach((slug) => {
      if (
        Object.prototype.hasOwnProperty.call(updatedValues, slug)
      ) {
        return;
      }

      const field = fields.find((item) => item.slug === slug);

      if (!field) return;

      updatedValues[slug] = getDefaultValue(field);
      changed = true;
    });

    if (changed) {
      onChangeRef.current?.(updatedValues);
    }
  }, [
    loading,
    fields,
    globalSelectedFields,
    normalizedValues,
  ]);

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
  // Save module-specific field selection
  // ==========================================================

  const handleSelectionChange = async (selectedSlugs) => {
    if (disabled || savingSelection) return;

    const nextGlobalSelection = [
      ...new Set(
        (selectedSlugs || [])
          .map((slug) => String(slug).trim())
          .filter(Boolean),
      ),
    ];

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
            selectedFields: nextGlobalSelection,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message ||
            "Failed to save custom field selection.",
        );
      }

      const savedSelection = Array.isArray(result.data)
        ? result.data
        : nextGlobalSelection;

      setGlobalSelectedFields(savedSelection);

      // Add defaults for newly selected fields without
      // overwriting values that the user already entered.
      const updatedValues = { ...normalizedValues };

      savedSelection.forEach((slug) => {
        if (
          Object.prototype.hasOwnProperty.call(updatedValues, slug)
        ) {
          return;
        }

        const field = fields.find((item) => item.slug === slug);

        if (field) {
          updatedValues[slug] = getDefaultValue(field);
        }
      });

      onChangeRef.current?.(updatedValues);
    } catch (error) {
      console.error(
        "HR CUSTOM FIELD SELECTION SAVE ERROR:",
        error,
      );
    } finally {
      setSavingSelection(false);
    }
  };

  // ==========================================================
  // Loading UI
  // ==========================================================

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

  // ==========================================================
  // Render
  // ==========================================================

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

        <div className="row g-3">
          {fields
            .filter(
              (field) =>
                field?.slug &&
                selectedFieldSlugs.includes(field.slug),
            )
            .map((field) => (
              <div
                key={field.id}
                className={getColumnClass(field.bsColumn)}
              >
                <CustomFieldInput
                  field={field}
                  value={
                    Object.prototype.hasOwnProperty.call(
                      normalizedValues,
                      field.slug,
                    )
                      ? normalizeSavedValue(
                          field,
                          normalizedValues[field.slug],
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