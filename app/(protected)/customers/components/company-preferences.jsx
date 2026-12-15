'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CURRENCY_OPTIONS, LANGUAGE_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { FormRow } from './form-row';
import { SelectField } from './select-field';

const CompanyPreferences = () => {
  const { values, setField } = useCustomerForm();

  return (
    <Card>
      <CardHeader id="company_preferences">
        <CardTitle>Preferences</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <FormRow label="Currency">
          <SelectField
            value={values.defaultCurrency}
            onChange={(v) => setField('defaultCurrency', v)}
            options={CURRENCY_OPTIONS}
          />
        </FormRow>
        <FormRow label="Default Language">
          <SelectField
            value={values.defaultLanguage}
            onChange={(v) => setField('defaultLanguage', v)}
            options={LANGUAGE_OPTIONS}
          />
        </FormRow>
      </CardContent>
    </Card>
  );
};

export { CompanyPreferences };
