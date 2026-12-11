
"use client";

import { useEffect, useMemo, useState } from "react";

import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import { MultiSelect } from "@/components/ui/multi-select";

import CustomFieldInput from "./production-custom-field-input";

const EMPTY_FIELDS = [];
const ALLOWED_MODULES = ["production"];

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

export default function ProductionCustomFields({
  moduleKey,
  moduleField,
  fields: providedFields = EMPTY_FIELDS,
  values = {},
  onChange,
  onFieldsLoaded,
  disabled = false,
  layout = "default",
  allowFieldSelection = true,
  showLabels = true,
}) {
  const [fields, setFields] = useState([]);
  const [globalSelectedFields, setGlobalSelectedFields] = useState([]);
  const [globalRequiredFields, setGlobalRequiredFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingSelection, setSavingSelection] = useState(false);
  const [selectionLoaded, setSelectionLoaded] = useState(false);

  const normalizedModuleKey = String(moduleKey || "").trim().toLowerCase();
  // const normalizedModuleField = String(moduleField || "")
  //   .trim()
  //   .toLowerCase();

  const normalizedValues = useMemo(
    () => parseSavedValues(values),
    [values],
  );

  const configuredFields = useMemo(() => {
    return fields.map((field) => ({
      ...field,
      required: globalRequiredFields.includes(field.slug),
    }));
  }, [fields, globalRequiredFields]);

  const selectedFieldSlugs = useMemo(() => {
    return [...new Set(globalSelectedFields)].filter((slug) =>
      fields.some((field) => field.slug === slug)
    );
  }, [globalSelectedFields, fields]);

  useEffect(() => {
    if (!loading && selectionLoaded) {
      const selectedDefinitions = configuredFields.filter(
        (field) => selectedFieldSlugs.includes(field.slug)
      );

      onFieldsLoaded?.(selectedDefinitions);
    }
  }, [
    loading,
    selectionLoaded,
    configuredFields,
    selectedFieldSlugs,
    onFieldsLoaded,
  ]);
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
        // onFieldsLoaded?.([]);
        return;
      }

      try {
        setLoading(true);
        setSelectionLoaded(false);
        let customFieldList = [];

        if (Array.isArray(providedFields) && providedFields.length > 0) {
          customFieldList = providedFields;
        } else {
          const response = await apiFetch(
            "/api/custom_fields?fieldto=production&disabled=false&limit=100",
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

        const selectionData = selectionResult.data || {};

        const selectedFields = Array.isArray(selectionData)
          ? selectionData
          : selectionData.selectedFields || [];

        const requiredFields = Array.isArray(selectionData)
          ? []
          : selectionData.requiredFields || [];

        const validSelectedFields = selectedFields.filter((slug) =>
          customFieldList.some((field) => field.slug === slug)
        );

        const validRequiredFields = requiredFields.filter((slug) =>
          validSelectedFields.includes(slug)
        );

        setFields(customFieldList);
        setGlobalSelectedFields(validSelectedFields);
        setGlobalRequiredFields(validRequiredFields);
        setSelectionLoaded(true);
      } catch (error) {
        console.error("CUSTOM FIELD LOAD ERROR:", error);

        if (mounted) {
          setFields([]);
          setGlobalSelectedFields([]);
          setGlobalRequiredFields([]);
          // onFieldsLoaded?.([]);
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

  // Drop saved values for fields that are not selected for this module.
  useEffect(() => {
    if (loading || !selectionLoaded) return;

    const allowed = new Set(selectedFieldSlugs);
    const keys = Object.keys(normalizedValues);

    if (keys.every((key) => allowed.has(key))) return;

    onChange?.(
      Object.fromEntries(
        keys
          .filter((key) => allowed.has(key))
          .map((key) => [key, normalizedValues[key]]),
      ),
    );
  }, [loading, selectionLoaded, selectedFieldSlugs, normalizedValues, onChange]);

  const handleValueChange = (slug, newValue) => {
    onChange?.({
      ...normalizedValues,
      [slug]: newValue,
    });
  };
  const saveFieldConfiguration = async (
    nextSelectedFields,
    nextRequiredFields
  ) => {
    if (disabled || savingSelection) return false;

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
            selectedFields: nextSelectedFields,
            requiredFields: nextRequiredFields,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || "Failed to save custom field configuration."
        );
      }

      const savedData = result.data || {};

      const savedSelectedFields = Array.isArray(savedData)
        ? savedData
        : savedData.selectedFields || nextSelectedFields;

      const savedRequiredFields = Array.isArray(savedData)
        ? nextRequiredFields
        : savedData.requiredFields || nextRequiredFields;

      setGlobalSelectedFields(savedSelectedFields);
      setGlobalRequiredFields(savedRequiredFields);

      return true;
    } catch (error) {
      console.error("CUSTOM FIELD CONFIGURATION SAVE ERROR:", error);
      console.error(error.message);
      return false;
    } finally {
      setSavingSelection(false);
    }
  };
  // CHANGE SELECTED FIELDS
  // --------------------------------------------------
  const handleSelectionChange = async (selectedSlugs) => {
    if (disabled || savingSelection) return;

    const nextSelectedFields = [...new Set(selectedSlugs || [])];

    // Keep only required fields that remain selected.
    const nextRequiredFields = globalRequiredFields.filter((slug) =>
      nextSelectedFields.includes(slug)
    );

    const saved = await saveFieldConfiguration(
      nextSelectedFields,
      nextRequiredFields
    );

    if (!saved) return;

    // Add defaults for newly selected fields.
    const updatedValues = { ...normalizedValues };

    nextSelectedFields.forEach((slug) => {
      if (Object.prototype.hasOwnProperty.call(updatedValues, slug)) return;

      const field = fields.find((item) => item.slug === slug);

      if (field) {
        updatedValues[slug] = getDefaultValue(field);
      }
    });

    onChange?.(updatedValues);
  };

  // --------------------------------------------------
  // REQUIRED / OPTIONAL CHANGE
  // --------------------------------------------------

  const handleRequiredChange = async (slug, checked) => {
    if (disabled || savingSelection) return;

    const nextRequiredFields = checked
      ? [...new Set([...globalRequiredFields, slug])]
      : globalRequiredFields.filter((item) => item !== slug);

    await saveFieldConfiguration(
      globalSelectedFields,
      nextRequiredFields
    );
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

  const isBulkEntry = layout === "horizontal-6";

  return (
    <div className="min-w-0">
      {isBulkEntry ? (
        <>
          {allowFieldSelection && (
            <div className="mb-3 space-y-2">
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
          )}

          <div className="flex w-max min-w-max items-start gap-3">
            {fields
              .filter(
                (field) =>
                  field?.slug && selectedFieldSlugs.includes(field.slug),
              )
              .map((field) => (
                <div
                  key={field.id}
                  className="w-[180px] shrink-0 space-y-1.5"
                >
                  {showLabels && (
                    <label className="block text-xs font-medium">
                      {field.name || field.label || field.slug}
                      {globalRequiredFields.includes(field.slug) && (
                        <span className="ml-1 text-destructive">*</span>
                      )}
                    </label>
                  )}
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
                    showLabel={showLabels}
                  />
                </div>
              ))}
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="space-y-5 pt-5">
            {allowFieldSelection && (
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
            )}

            <div className="row g-3 space-y-6">
              {fields
                .filter(
                  (field) =>
                    field?.slug && selectedFieldSlugs.includes(field.slug)
                )
                .map((field) => {
                  const isRequired = globalRequiredFields.includes(field.slug);

                  const configuredField = {
                    ...field,
                    required: isRequired,
                  };

                  return (
                    <div
                      key={field.id}
                      className={getColumnClass(field.bsColumn)}
                    >
                      {/* REQUIRED / OPTIONAL CONTROL */}
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium">
                          {field.name || field.label || field.slug}
                        </span>

                        <label className="flex items-center gap-2 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isRequired}
                            onChange={(event) =>
                              handleRequiredChange(
                                field.slug,
                                event.target.checked
                              )
                            }
                            disabled={disabled || savingSelection}
                            className="h-4 w-4 cursor-pointer"
                          />

                          <span>
                            {isRequired ? "Required" : "Optional"}
                          </span>
                        </label>
                      </div>

                      <CustomFieldInput
                        field={configuredField}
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
                        showLabel={showLabels}
                      />
                    </div>
                  );
                })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}