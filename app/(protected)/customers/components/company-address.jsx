'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SelectSearch } from '@/components/ui/select-search';
import { COUNTRY_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';
import { FormRow } from './form-row';

const CompanyAddress = () => {
  const { values, bind, setField, setCompanyCountry } = useCustomerForm();
  const { countryOptions, getStateOptions, isStatesLoading, loading } = useFormOptions();

  const resolvedCountries = countryOptions.length > 0 ? countryOptions : COUNTRY_OPTIONS;
  const stateOptions = getStateOptions(values.country);
  const statesLoading = isStatesLoading(values.country);

  return (
    <Card>
      <CardHeader id="company_address">
        <CardTitle>Company Address</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <FormRow label="Address">
          <Input type="text" placeholder="Street, building, area" {...bind('address')} />
        </FormRow>
        <FormRow label="Country">
          <SelectSearch
            value={values.country}
            onValueChange={(v) => setCompanyCountry(v)}
            options={resolvedCountries}
            disabled={loading && countryOptions.length === 0}
            placeholder={
              loading && countryOptions.length === 0 ? 'Loading countries...' : 'Select country'
            }
            searchPlaceholder="Search country..."
          />
        </FormRow>
        <FormRow label="State">
          <SelectSearch
            value={values.state}
            onValueChange={(v) => setField('state', v)}
            options={stateOptions}
            disabled={!values.country || statesLoading}
            placeholder={
              !values.country
                ? 'Select country first'
                : statesLoading
                  ? 'Loading states...'
                  : stateOptions.length === 0
                    ? 'No states found'
                    : 'Select state'
            }
            searchPlaceholder="Search state..."
            emptyMessage="No state found for selected country."
          />
        </FormRow>
        <FormRow label="City">
          <Input type="text" placeholder="City" {...bind('city')} />
        </FormRow>
        <FormRow label="Zip Code">
          <Input type="text" placeholder="380001" {...bind('zip')} />
        </FormRow>
      </CardContent>
    </Card>
  );
};

export { CompanyAddress };
