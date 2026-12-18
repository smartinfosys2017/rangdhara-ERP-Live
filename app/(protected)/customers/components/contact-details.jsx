'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SelectSearch } from '@/components/ui/select-search';
import { Switch } from '@/components/ui/switch';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';
import { FormRow } from './form-row';
import { PhoneInput } from './phone-rows';

const ContactDetails = () => {
  const { values, errors, bind, setField } = useCustomerForm();
  const {
    departmentOptions,
    designationOptions,
    phoneCodeOptions,
    loading,
  } = useFormOptions();

  return (
    <Card>
      <CardHeader id="contact_details">
        <CardTitle>Primary Contact</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <FormRow label="First Name" required error={errors.firstName}>
          <Input type="text" placeholder="First name" {...bind('firstName')} />
        </FormRow>
        <FormRow label="Last Name" required error={errors.lastName}>
          <Input type="text" placeholder="Last name" {...bind('lastName')} />
        </FormRow>
        <FormRow label="Department">
          <SelectSearch
            value={values.department}
            onValueChange={(v) => setField('department', v)}
            options={departmentOptions}
            disabled={loading && departmentOptions.length === 0}
            placeholder={
              loading && departmentOptions.length === 0
                ? 'Loading departments...'
                : 'Select department'
            }
            searchPlaceholder="Search department..."
          />
        </FormRow>
        <FormRow label="Designation">
          <SelectSearch
            value={values.designation}
            onValueChange={(v) => setField('designation', v)}
            options={designationOptions}
            disabled={loading && designationOptions.length === 0}
            placeholder={
              loading && designationOptions.length === 0
                ? 'Loading designations...'
                : 'Select designation'
            }
            searchPlaceholder="Search designation..."
          />
        </FormRow>
        <FormRow label="Email Address" error={errors.contactEmail}>
          <Input type="email" placeholder="name@company.com" {...bind('contactEmail')} />
        </FormRow>
        <FormRow label="Landline">
          <Input type="tel" placeholder="Landline" {...bind('contactLandline')} />
        </FormRow>
        <FormRow label="Mobile">
          <PhoneInput
            countryCode={values.contactMobileCountryCode}
            number={values.contactMobile}
            onCountryCodeChange={(code) => setField('contactMobileCountryCode', code)}
            onNumberChange={(num) => setField('contactMobile', num)}
            codeOptions={phoneCodeOptions}
            placeholder="Mobile Number"
          />
        </FormRow>
        <FormRow label="WhatsApp Number">
          <PhoneInput
            countryCode={values.contactWhatsappCountryCode}
            number={values.contactWhatsapp}
            onCountryCodeChange={(code) => setField('contactWhatsappCountryCode', code)}
            onNumberChange={(num) => setField('contactWhatsapp', num)}
            codeOptions={phoneCodeOptions}
            placeholder="WhatsApp Number"
          />
        </FormRow>

        <div className="flex items-center flex-wrap gap-2.5">
          <Label className="flex w-full max-w-56">Main Admin</Label>
          <div className="flex items-center gap-2">
            <Switch size="sm" checked={values.isMainAdmin} onCheckedChange={(c) => setField('isMainAdmin', c)} />
            <Label className="text-sm text-foreground">This contact is the main admin</Label>
          </div>
        </div>
        <div className="flex items-center flex-wrap gap-2.5">
          <Label className="flex w-full max-w-56">Chat Account</Label>
          <div className="flex items-center gap-2">
            <Switch size="sm" checked={values.isChatAccount} onCheckedChange={(c) => setField('isChatAccount', c)} />
            <Label className="text-sm text-foreground">Enable chat for this contact</Label>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export { ContactDetails };
