'use client';

import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import CustomFieldInput from '@/app/(protected)/user-management/custom-fields/custom-field-input';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';

const getGridColClass = (bsColumn) => {
  const num = Number(String(bsColumn || 12).replace(/[^\d]/g, '')) || 12;
  if (num <= 4) return 'md:col-span-4';
  if (num <= 6) return 'md:col-span-6';
  return 'md:col-span-12';
};

const getDefaultValue = (field) => {
  const type = String(field?.type || '').toLowerCase().trim().replace(/-/g, '_');
  const def = field?.defaultValue;
  if (['checkbox', 'multiselect', 'multi_file', 'multi_image', 'multi_attachment'].includes(type)) {
    if (!def) return [];
    if (Array.isArray(def)) return def;
    try {
      const parsed = JSON.parse(def);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return String(def)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [];
  }
  if (type === 'colorpicker') return def || '#000000';
  return def ?? '';
};

const RoleBasedFields = () => {
  const { values, errors, setField, setRoleFieldDefs } = useCustomerForm();
  const { roleOptions } = useFormOptions();
  const [allRoleFields, setAllRoleFields] = useState([]);
  const [selectedSlugs, setSelectedSlugs] = useState([]);
  const [requiredSlugs, setRequiredSlugs] = useState([]);
  const [loadingDefs, setLoadingDefs] = useState(true);
  const [loadingSelection, setLoadingSelection] = useState(false);

  const roleIds = useMemo(
    () => (Array.isArray(values.roleIds) ? values.roleIds.map(String).filter(Boolean) : []),
    [values.roleIds]
  );

  const roleIdsKey = roleIds.join(',');

  // Load role custom field definitions once
  useEffect(() => {
    let cancelled = false;
    async function loadDefs() {
      try {
        setLoadingDefs(true);
        const res = await apiFetch('/api/custom_fields?fieldto=roles&disabled=false&limit=100');
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && json?.success && Array.isArray(json.data)) {
          setAllRoleFields(json.data);
        }
      } catch {
        if (!cancelled) setAllRoleFields([]);
      } finally {
        if (!cancelled) setLoadingDefs(false);
      }
    }
    loadDefs();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load selected/required fields for every selected role
  useEffect(() => {
    let cancelled = false;

    async function loadSelections() {
      if (roleIds.length === 0) {
        setSelectedSlugs([]);
        setRequiredSlugs([]);
        setLoadingSelection(false);
        return;
      }

      try {
        setLoadingSelection(true);
        const results = await Promise.all(
          roleIds.map(async (roleId) => {
            try {
              const res = await apiFetch(
                `/api/custom_fields/module-selection?moduleKey=roles&recordKey=&roleId=${encodeURIComponent(roleId)}`
              );
              const json = await res.json().catch(() => ({}));
              if (!res.ok || !json?.success) return { selectedFields: [], requiredFields: [] };
              const data = json.data || {};
              return {
                selectedFields: Array.isArray(data) ? data : data.selectedFields || [],
                requiredFields: Array.isArray(data) ? [] : data.requiredFields || [],
              };
            } catch {
              return { selectedFields: [], requiredFields: [] };
            }
          })
        );

        if (cancelled) return;

        const orderedSelected = [];
        const seen = new Set();
        const requiredSet = new Set();

        results.forEach(({ selectedFields, requiredFields }) => {
          selectedFields.forEach((slug) => {
            const s = String(slug || '').trim();
            if (s && !seen.has(s)) {
              seen.add(s);
              orderedSelected.push(s);
            }
          });
          requiredFields.forEach((slug) => {
            const s = String(slug || '').trim();
            if (s) requiredSet.add(s);
          });
        });

        setSelectedSlugs(orderedSelected);
        setRequiredSlugs([...requiredSet].filter((s) => seen.has(s)));
      } finally {
        if (!cancelled) setLoadingSelection(false);
      }
    }

    loadSelections();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleIdsKey]);

  const activeFields = useMemo(() => {
    if (selectedSlugs.length === 0 || allRoleFields.length === 0) return [];
    const bySlug = new Map(allRoleFields.map((f) => [f.slug, f]));
    const reqSet = new Set(requiredSlugs);
    return selectedSlugs
      .map((slug) => {
        const field = bySlug.get(slug);
        if (!field) return null;
        return {
          ...field,
          required: reqSet.has(slug) || Boolean(field.required),
        };
      })
      .filter(Boolean);
  }, [allRoleFields, selectedSlugs, requiredSlugs]);

  // Register active definitions for form validation
  useEffect(() => {
    setRoleFieldDefs(activeFields);
  }, [activeFields, setRoleFieldDefs]);

  const selectedRoleNames = useMemo(() => {
    const labelById = new Map(roleOptions.map((r) => [String(r.value), r.label]));
    return roleIds.map((id) => labelById.get(id)).filter(Boolean);
  }, [roleIds, roleOptions]);

  const handleFieldChange = (slug, val) => {
    setField('roleCustomFields', (prev) => ({
      ...(prev && typeof prev === 'object' ? prev : {}),
      [slug]: val,
    }));
  };

  const loading = loadingDefs || loadingSelection;

  return (
    <Card>
      <CardHeader id="role_based_fields" className="flex-wrap gap-2">
        <CardTitle>Role Based Fields</CardTitle>
        {selectedRoleNames.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {selectedRoleNames.join(', ')}
          </span>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : roleIds.length === 0 ? (
          <div className="rounded-lg border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
            Select one or more roles in Company Details to load role-based fields.
          </div>
        ) : activeFields.length === 0 ? (
          <div className="rounded-lg border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
            No role-based fields are configured for the selected role(s).
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-12">
            {activeFields.map((field) => {
              const currentValues = values.roleCustomFields || {};
              const hasValue = Object.prototype.hasOwnProperty.call(currentValues, field.slug);
              const val = hasValue ? currentValues[field.slug] : getDefaultValue(field);
              const fieldError = errors[`roleField:${field.slug}`];
              return (
                <div key={field.id || field.slug} className={getGridColClass(field.bsColumn)}>
                  <CustomFieldInput
                    field={field}
                    value={val}
                    onChange={(nextVal) => handleFieldChange(field.slug, nextVal)}
                    disabled={Boolean(field.disabled)}
                  />
                  {fieldError && <p className="mt-1.5 text-xs text-destructive">{fieldError}</p>}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export { RoleBasedFields };
