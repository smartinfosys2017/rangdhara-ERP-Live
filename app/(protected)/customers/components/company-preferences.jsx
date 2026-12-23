'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MultiSelect } from '@/components/ui/multi-select';
import { SelectSearch } from '@/components/ui/select-search';
import { CURRENCY_OPTIONS, LANGUAGE_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';
import { FormRow } from './form-row';

const CompanyPreferences = () => {
  const { values, setField } = useCustomerForm();
  const { currencyOptions, loading } = useFormOptions();

  const resolvedCurrencies = currencyOptions.length > 0 ? currencyOptions : CURRENCY_OPTIONS;

  return (
    <Card>
      <CardHeader id="company_preferences">
        <CardTitle>Preferences</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <FormRow label="Currency">
          <MultiSelect
            value={values.currencies || []}
            onValueChange={(v) => setField('currencies', v)}
            options={resolvedCurrencies}
            disabled={loading && currencyOptions.length === 0}
            placeholder={
              loading && currencyOptions.length === 0
                ? 'Loading currencies...'
                : 'Select currencies'
            }
            searchPlaceholder="Search currency..."
            showSelectedBelow
          />
        </FormRow>
        <FormRow label="Default Language">
          <SelectSearch
            value={values.defaultLanguage}
            onValueChange={(v) => setField('defaultLanguage', v)}
            options={LANGUAGE_OPTIONS}
            placeholder="Select language"
            searchPlaceholder="Search language..."
          />
        </FormRow>
      </CardContent>
    </Card>
  );
};

export { CompanyPreferences };
