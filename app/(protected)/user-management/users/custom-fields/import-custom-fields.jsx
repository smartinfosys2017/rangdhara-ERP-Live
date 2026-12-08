
"use client";

import { useEffect, useMemo, useState } from "react";

import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import { MultiSelect } from "@/components/ui/multi-select";

import CustomFieldInput from "./custom-field-input";

const EMPTY_FIELDS = [];
const ALLOWED_MODULES = ["users"];

const normalizeFieldType = (type) =>
  String(type || "").toLowerCase().trim().replace(/-/g, "_");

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

  if (["multi_file", "multi_image", "multi_attachment", "multiselect", "checkbox"].includes(type)) {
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

  if (type === "colorpicker") return defaultValue || "#000000";

  return defaultValue ?? "";
};

const normalizeSavedValue = (field, value) => {
  const type = normalizeFieldType(field.type);

  if (["checkbox", "multi_file", "multi_image", "multi_attachment", "multiselect"].includes(type)) {
    if (Array.isArray(value)) return value;

    if (typeof value === "string") {
      if (!value.trim()) return [];

      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // Support comma-separated values.
      }

      return type === "checkbox" || type === "multiselect"
        ? value.split(",").map((item) => item.trim()).filter(Boolean)
        : [value];
    }

    return [];
  }

  return value ?? "";
};

const isEmptyCustomFieldValue = (value, type) => {
  const normalizedType = normalizeFieldType(type);

  if (["checkbox", "multiselect", "multi_file", "multi_image", "multi_attachment"].includes(normalizedType)) {
    return !Array.isArray(value) || value.length === 0;
  }

  if (Array.isArray(value)) return value.length === 0;

  return value === null || value === undefined || String(value).trim() === "";
};

/**
 * Validates required custom fields.
 * Only selected fields are checked.
 */
export const validateRequiredCustomFields = (fields = [], values = {}) => {
  const savedValues = parseSavedValues(values);

  return fields
    .filter((field) => field?.slug && isRequiredField(field))
    .filter((field) =>
      isEmptyCustomFieldValue(savedValues[field.slug], field.type)
    )
    .map((field) => field.label || field.name || field.slug);
};

const getColumnClass = (bsColumn) => {
  const value = String(bsColumn || "12").trim();
  const match = value.match(/(?:col-md-)?(\d+)/);
  const column = Number(match?.[1] || 12);

  return `col-md-${column >= 1 && column <= 12 ? column : 12}`;
};

export default function LocationCustomFields({
  moduleKey,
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

  const normalizedModuleKey = String(moduleKey || "").trim().toLowerCase();
  const [globalRequiredFields, setGlobalRequiredFields] = useState([]);
  const normalizedValues = useMemo(
    () => parseSavedValues(values),
    [values],
  );

  /*
   * Load field definitions and module-specific global selection.
   */
  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      if (!ALLOWED_MODULES.includes(normalizedModuleKey)) {
        console.error("Invalid custom field moduleKey:", normalizedModuleKey);
        setFields([]);
        setGlobalSelectedFields([]);
        setLoading(false);
        onFieldsLoaded?.([]);
        return;
      }

      try {
        setLoading(true);

        let customFieldList = [];

        if (Array.isArray(providedFields) && providedFields.length > 0) {
          customFieldList = providedFields;
        } else {
          const response = await apiFetch(
            "/api/custom_fields?fieldto=users&disabled=false&limit=100",
            { method: "GET" },
          );

          const result = await response.json();

          if (!response.ok || !result?.success) {
            throw new Error(result?.message || "Failed to load custom fields.");
          }

          customFieldList = Array.isArray(result.data) ? result.data : [];
        }

        const selectionResponse = await apiFetch(
          `/api/custom_fields/module-selection?moduleKey=${encodeURIComponent(normalizedModuleKey)}`,
          { method: "GET" },
        );

        const selectionResult = await selectionResponse.json();

        if (!selectionResponse.ok || !selectionResult?.success) {
          throw new Error(
            selectionResult?.message || "Failed to load selected custom fields.",
          );
        }

        if (!mounted) return;

        setFields(customFieldList);
        const selectionData = selectionResult.data || {};

        const selectedFields = Array.isArray(selectionData)
          ? selectionData
          : selectionData.selectedFields || [];

        const requiredFields = Array.isArray(selectionData)
          ? []
          : selectionData.requiredFields || [];

        setGlobalSelectedFields(selectedFields);

        setGlobalRequiredFields(
          requiredFields.filter((slug) => selectedFields.includes(slug))
        );

        const configuredFields = customFieldList.map((field) => ({
          ...field,
          required: requiredFields.includes(field.slug),
        }));

        onFieldsLoaded?.(configuredFields);

        onFieldsLoaded?.(customFieldList);
      } catch (error) {
        console.error("CUSTOM FIELD LOAD ERROR:", error);

        if (mounted) {
          setFields([]);
          setGlobalSelectedFields([]);
          onFieldsLoaded?.([]);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadData();

    return () => {
      mounted = false;
    };
  }, [normalizedModuleKey, providedFields]);

  /*
   * Preselect:
   * 1. Globally selected fields for this module.
   * 2. Fields already saved on this particular record.
   *
   * Existing record fields are retained even if they are no longer
   * globally selected.
   */
  const selectedFieldSlugs = useMemo(() => {
    return [...new Set(globalSelectedFields)].filter((slug) =>
      fields.some((field) => field.slug === slug),
    );
  }, [globalSelectedFields, fields]);

  const fieldOptions = useMemo(
    () =>
      fields
        .filter((field) => field?.slug)
        .map((field) => ({
          label: `${field.name || field.label || field.slug} (${field.type})${isRequiredField(field) ? " *" : ""}`,
          value: field.slug,
          disabled: Boolean(field.disabled),
        })),
    [fields],
  );

  /*
   * Add default values for globally selected fields.
   * Never overwrite values already entered or saved.
   */
  useEffect(() => {
    if (loading || !fields.length || !globalSelectedFields.length) return;

    const updatedValues = { ...normalizedValues };
    let changed = false;

    globalSelectedFields.forEach((slug) => {
      if (Object.prototype.hasOwnProperty.call(updatedValues, slug)) return;

      const field = fields.find((item) => item.slug === slug);
      if (!field) return;

      updatedValues[slug] = getDefaultValue(field);
      changed = true;
    });

    if (changed) onChange?.(updatedValues);
  }, [loading, fields, globalSelectedFields, normalizedValues, onChange]);

  const handleValueChange = (slug, newValue) => {
    onChange?.({
      ...normalizedValues,
      [slug]: newValue,
    });
  };

  /*
   * Update global selection for this module.
   * This does not delete values already saved on individual records.
   */
  const handleSelectionChange = async (selectedSlugs) => {
    if (disabled || savingSelection) return;

    const nextGlobalSelection = [...new Set(selectedSlugs || [])];

    // Keep required fields only if they are still selected.
    const nextRequiredFields = globalRequiredFields.filter((slug) =>
      nextGlobalSelection.includes(slug)
    );

    try {
      setSavingSelection(true);

      const response = await apiFetch(
        "/api/custom_fields/module-selection",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            moduleKey: normalizedModuleKey,
            selectedFields: nextGlobalSelection,
            requiredFields: nextRequiredFields,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || "Failed to save custom field selection."
        );
      }

      const savedData = result.data || {};

      setGlobalSelectedFields(
        Array.isArray(savedData)
          ? savedData
          : savedData.selectedFields || nextGlobalSelection
      );

      setGlobalRequiredFields(
        Array.isArray(savedData)
          ? nextRequiredFields
          : savedData.requiredFields || nextRequiredFields
      );

      const updatedValues = { ...normalizedValues };

      nextGlobalSelection.forEach((slug) => {
        if (Object.prototype.hasOwnProperty.call(updatedValues, slug)) return;

        const field = fields.find((item) => item.slug === slug);

        if (field) {
          updatedValues[slug] = getDefaultValue(field);
        }
      });

      onChange?.(updatedValues);
    } catch (error) {
      console.error("CUSTOM FIELD SELECTION SAVE ERROR:", error);
    } finally {
      setSavingSelection(false);
    }
  };
  const handleRequiredChange = async (slug, checked) => {
    if (disabled || savingSelection) return;

    const nextRequiredFields = checked
      ? [...new Set([...globalRequiredFields, slug])]
      : globalRequiredFields.filter((item) => item !== slug);

    try {
      setSavingSelection(true);

      const response = await apiFetch(
        "/api/custom_fields/module-selection",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            moduleKey: normalizedModuleKey,
            selectedFields: globalSelectedFields,
            requiredFields: nextRequiredFields,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || "Failed to update required fields."
        );
      }

      const savedData = result.data || {};

      setGlobalRequiredFields(
        Array.isArray(savedData)
          ? nextRequiredFields
          : savedData.requiredFields || nextRequiredFields
      );

    } catch (error) {
      console.error("REQUIRED FIELD UPDATE ERROR:", error);
    } finally {
      setSavingSelection(false);
    }
  };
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

        <div className="row g-3">
          {fields
            .filter(
              (field) =>
                field?.slug && selectedFieldSlugs.includes(field.slug),
            )
            .map((field) => (
              <div
                key={field.id}
                className={getColumnClass(field.bsColumn)}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">
                    {field.name || field.label || field.slug}
                  </span>

                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={globalRequiredFields.includes(field.slug)}
                      onChange={(e) =>
                        handleRequiredChange(field.slug, e.target.checked)
                      }
                      disabled={disabled || savingSelection}
                    />

                    Required
                  </label>
                </div>
                <CustomFieldInput
                  field={{
                    ...field,
                    required: globalRequiredFields.includes(field.slug),
                  }}
                  value={
                    Object.prototype.hasOwnProperty.call(
                      normalizedValues,
                      field.slug
                    )
                      ? normalizeSavedValue(field, normalizedValues[field.slug])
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