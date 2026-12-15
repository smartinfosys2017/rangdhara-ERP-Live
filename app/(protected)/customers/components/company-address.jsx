'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { COUNTRY_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { FormRow } from './form-row';
import { SelectField } from './select-field';

const CompanyAddress = () => {
  const { values, bind, setField } = useCustomerForm();

  return (
    <Card>
      <CardHeader id="company_address">
        <CardTitle>Company Address</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <FormRow label="Address">
          <Input type="text" placeholder="Street, building, area" {...bind('address')} />
        </FormRow>
        <FormRow label="City">
          <Input type="text" placeholder="City" {...bind('city')} />
        </FormRow>
        <FormRow label="State">
          <Input type="text" placeholder="State" {...bind('state')} />
        </FormRow>
        <FormRow label="Country">
          <SelectField value={values.country} onChange={(v) => setField('country', v)} options={COUNTRY_OPTIONS} />
        </FormRow>
        <FormRow label="Zip Code">
          <Input type="text" placeholder="380001" {...bind('zip')} />
        </FormRow>
      </CardContent>
    </Card>
  );
};

export { CompanyAddress };
