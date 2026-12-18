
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
const ALLOWED_MODULES = ["brand_manufacturer", "item_group", "location", "issue_receipt", "unit", "item_master", "item_rate", "machine-master", "transaction_type", "product_type", "production",];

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
 * Validate required custom fields.
 * Missing values are also treated as empty.
 */
export const validateRequiredCustomFields = (fields = [], values = {}) => {
  const savedValues = parseSavedValues(values);

  const fieldList = Array.isArray(fields)
    ? fields
    : Array.isArray(fields?.fields)
      ? fields.fields
      : [];

  return fieldList
    .filter(
      (field) => field?.slug && isRequiredField(field)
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

export default function LocationCustomFields({
  moduleKey,
  moduleKeys = [],
  fields: providedFields = EMPTY_FIELDS,
  values = {},
  onChange,
  onFieldsLoaded,
  disabled = false,
}) {

  // const normalizedModuleKey = String(moduleKey || "").trim().toLowerCase();
  const MODULE_FIELD_MAP = {
    item_master: "inventory",
    production: "production",
  };

  const normalizedModuleKeys = (
    moduleKeys.length ? moduleKeys : [moduleKey]
  )
    .map((key) => String(key || "").trim().toLowerCase())
    .filter((key) => MODULE_FIELD_MAP[key]);

  const [fields, setFields] = useState([]);
  const [moduleSelections, setModuleSelections] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingSelection, setSavingSelection] = useState(false);

  const normalizedValues = useMemo(
    () => parseSavedValues(values),
    [values]
  );

  // const moduleField = MODULE_FIELD_MAP[normalizedModuleKey];
  // --------------------------------------------------
  // SEND FIELD CONFIGURATION TO PARENT
  // --------------------------------------------------

  const configuredFields = useMemo(
    () =>
      fields.map((field) => ({
        ...field,
        required: (
          moduleSelections[field.moduleKey]?.requiredFields || []
        ).includes(field.slug),
      })),
    [fields, moduleSelections]
  );
  // --------------------------------------------------
  // SELECTED FIELDS AND MULTISELECT OPTIONS
  // --------------------------------------------------

  const selectedFieldKeys = useMemo(() => {
    return fields
      .filter((field) =>
        (moduleSelections[field.moduleKey]?.selectedFields || []).includes(
          field.slug
        )
      )
      .map((field) => field.selectionKey);
  }, [fields, moduleSelections]);

  const fieldOptions = useMemo(
    () =>
      fields
        .filter((field) => field?.slug)
        .map((field) => ({
          label: `${field.name || field.label || field.slug} (${field.moduleKey === "item_master" ? "Item Master" : "Production"
            })`,
          value: field.selectionKey,
          disabled: Boolean(field.disabled),
        })),
    [fields]
  );

  const selectedFields = useMemo(
    () =>
      fields.filter((field) =>
        selectedFieldKeys.includes(field.selectionKey)
      ),
    [fields, selectedFieldKeys]
  );
  useEffect(() => {
    if (!loading) {
      onFieldsLoaded?.("__combined__", configuredFields);
    }
  }, [loading, configuredFields, onFieldsLoaded]);

  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      try {
        setLoading(true);

        const moduleResults = await Promise.all(
          normalizedModuleKeys.map(async (key) => {
            const [fieldsResponse, selectionResponse] = await Promise.all([
              apiFetch(
                `/api/custom_fields?fieldto=${encodeURIComponent(
                  MODULE_FIELD_MAP[key]
                )}&disabled=false&limit=100`
              ),
              apiFetch(
                `/api/custom_fields/module-selection?moduleKey=${encodeURIComponent(key)}`
              ),
            ]);

            const fieldsResult = await fieldsResponse.json();
            const selectionResult = await selectionResponse.json();

            if (!fieldsResponse.ok || !fieldsResult?.success) {
              throw new Error(
                fieldsResult?.message || `Failed to load ${key} fields.`
              );
            }

            if (!selectionResponse.ok || !selectionResult?.success) {
              throw new Error(
                selectionResult?.message ||
                `Failed to load ${key} configuration.`
              );
            }

            const selection = selectionResult.data || {};
            const moduleFields = Array.isArray(fieldsResult.data)
              ? fieldsResult.data
              : [];

            const selectedFields = selection.selectedFields || [];
            const requiredFields = selection.requiredFields || [];

            const validSelected = selectedFields.filter((slug) =>
              moduleFields.some((field) => field.slug === slug)
            );

            return {
              key,
              fields: moduleFields.map((field) => ({
                ...field,
                moduleKey: key,
                selectionKey: `${key}::${field.slug}`,
              })),
              selection: {
                selectedFields: validSelected,
                requiredFields: requiredFields.filter((slug) =>
                  validSelected.includes(slug)
                ),
              },
            };
          })
        );

        if (!mounted) return;

        setFields(moduleResults.flatMap((item) => item.fields));

        setModuleSelections(
          Object.fromEntries(
            moduleResults.map((item) => [item.key, item.selection])
          )
        );
      } catch (error) {
        console.error("CUSTOM FIELD LOAD ERROR:", error);

        if (mounted) {
          setFields([]);
          setModuleSelections({});
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    if (!normalizedModuleKeys.length) {
      setFields([]);
      setModuleSelections({});
      setLoading(false);
      return;
    }

    loadData();

    return () => {
      mounted = false;
    };
  }, [normalizedModuleKeys.join("|")]);

  // --------------------------------------------------
  // ADD DEFAULT VALUES
  // --------------------------------------------------

  useEffect(() => {
    if (loading || !selectedFields.length) return;

    const updatedValues = { ...normalizedValues };
    let changed = false;

    selectedFields.forEach((field) => {
      if (
        !Object.prototype.hasOwnProperty.call(
          updatedValues,
          field.slug
        )
      ) {
        updatedValues[field.slug] = getDefaultValue(field);
        changed = true;
      }
    });

    if (changed) onChange?.(updatedValues);
  }, [loading, selectedFields, normalizedValues, onChange]);

  const handleValueChange = (slug, newValue) => {
    onChange?.({
      ...normalizedValues,
      [slug]: newValue,
    });
  };

  // --------------------------------------------------
  // SAVE SELECTION AND REQUIRED FIELDS
  // --------------------------------------------------

  const saveModuleConfiguration = async (
    key,
    selectedFields,
    requiredFields
  ) => {
    const response = await apiFetch(
      "/api/custom_fields/module-selection",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleKey: key,
          selectedFields,
          requiredFields,
        }),
      }
    );

    const result = await response.json();

    if (!response.ok || !result?.success) {
      console.error("CUSTOM FIELD SAVE ERROR:", result);

      throw new Error(
        result?.message || `Failed to save ${key} configuration.`
      );
    }

    return result.data;
  };

  const handleSelectionChange = async (selectedKeys) => {
    if (disabled || savingSelection) return;

    const nextKeys = [...new Set(selectedKeys || [])];

    const nextSelections = {};

    normalizedModuleKeys.forEach((key) => {
      const selectedFields = fields
        .filter(
          (field) =>
            field.moduleKey === key &&
            nextKeys.includes(field.selectionKey)
        )
        .map((field) => field.slug);

      const previousRequired =
        moduleSelections[key]?.requiredFields || [];

      nextSelections[key] = {
        selectedFields,
        requiredFields: previousRequired.filter((slug) =>
          selectedFields.includes(slug)
        ),
      };
    });

    try {
      setSavingSelection(true);

      for (const key of normalizedModuleKeys) {
        await saveModuleConfiguration(
          key,
          nextSelections[key].selectedFields,
          nextSelections[key].requiredFields
        );
      }

      setModuleSelections(nextSelections);

      const updatedValues = { ...normalizedValues };

      nextKeys.forEach((selectionKey) => {
        const field = fields.find(
          (item) => item.selectionKey === selectionKey
        );

        if (
          field &&
          !Object.prototype.hasOwnProperty.call(
            updatedValues,
            field.slug
          )
        ) {
          updatedValues[field.slug] = getDefaultValue(field);
        }
      });

      onChange?.(updatedValues);
    } catch (error) {
      console.error("CUSTOM FIELD CONFIGURATION SAVE ERROR:", error);
    } finally {
      setSavingSelection(false);
    }
  };

  const handleRequiredChange = async (field, checked) => {
    if (disabled || savingSelection) return;

    const key = field.moduleKey;
    const current = moduleSelections[key] || {
      selectedFields: [],
      requiredFields: [],
    };

    const nextRequiredFields = checked
      ? [...new Set([...current.requiredFields, field.slug])]
      : current.requiredFields.filter(
        (slug) => slug !== field.slug
      );

    try {
      setSavingSelection(true);

      await saveModuleConfiguration(
        key,
        current.selectedFields,
        nextRequiredFields
      );

      setModuleSelections((previous) => ({
        ...previous,
        [key]: {
          ...current,
          requiredFields: nextRequiredFields,
        },
      }));
    } catch (error) {
      console.error("CUSTOM FIELD REQUIRED UPDATE ERROR:", error);
    } finally {
      setSavingSelection(false);
    }
  };

  // --------------------------------------------------
  // LOADING
  // --------------------------------------------------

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

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <Card>
      <CardContent className="space-y-5 pt-5">
        <div className="space-y-2">
          <MultiSelect
            options={fieldOptions}
            value={selectedFieldKeys}
            onValueChange={handleSelectionChange}
            placeholder="Select Custom Fields"
            searchPlaceholder="Search Custom Fields..."
            disabled={disabled || savingSelection}
          />

          <p className="text-xs text-muted-foreground">
            {selectedFieldKeys.length} custom field(s) selected
            {savingSelection ? " — Saving..." : ""}
          </p>
        </div>

        <div className="row g-3">
          {selectedFields.map((field) => {
            const isRequired = (
              moduleSelections[field.moduleKey]?.requiredFields || []
            ).includes(field.slug);

            return (
              <div
                key={field.selectionKey}
                className={getColumnClass(field.bsColumn)}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">
                    {field.name || field.label || field.slug}
                  </span>

                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isRequired}
                      onChange={(event) =>
                        handleRequiredChange(field, event.target.checked)
                      }
                      disabled={disabled || savingSelection}
                      className="h-4 w-4 cursor-pointer"
                    />

                    <span>{isRequired ? "Required" : "Optional"}</span>
                  </label>
                </div>

                <CustomFieldInput
                  field={{ ...field, required: isRequired }}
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
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}