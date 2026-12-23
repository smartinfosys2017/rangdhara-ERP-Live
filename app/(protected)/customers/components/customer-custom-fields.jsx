'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import CustomFieldInput from '@/app/(protected)/user-management/custom-fields/custom-field-input';
import { useCustomerForm } from '../use-customer-form';
import { getEntityConfig } from '../entity-config';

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

const CustomerCustomFields = ({ entityType = 'customer' }) => {
  const entityConfig = getEntityConfig(entityType);
  const { values, errors, setField, setCustomerFieldDefs } = useCustomerForm();
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadFields() {
      try {
        setLoading(true);
        const res = await apiFetch('/api/custom_fields?fieldto=customers&disabled=false&limit=100');
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && json?.success && Array.isArray(json.data)) {
          setFields(json.data);
          setCustomerFieldDefs(json.data);
        }
      } catch {
        if (!cancelled) {
          setFields([]);
          setCustomerFieldDefs([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadFields();
    return () => {
      cancelled = true;
    };
  }, [setCustomerFieldDefs]);

  const handleFieldChange = (slug, val) => {
    setField('customFields', (prev) => ({
      ...(prev && typeof prev === 'object' ? prev : {}),
      [slug]: val,
    }));
  };

  return (
    <Card>
      <CardHeader id="custom_fields">
        <CardTitle>Custom Fields</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : fields.length === 0 ? (
          <div className="rounded-lg border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
            No custom fields configured for {entityConfig.pluralLower}.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-12">
            {fields.map((field) => {
              const currentValues = values.customFields || {};
              const hasValue = Object.prototype.hasOwnProperty.call(currentValues, field.slug);
              const val = hasValue ? currentValues[field.slug] : getDefaultValue(field);
              const fieldError = errors[`customField:${field.slug}`];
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

export { CustomerCustomFields };
