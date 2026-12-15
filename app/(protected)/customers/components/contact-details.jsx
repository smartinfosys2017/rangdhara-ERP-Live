'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useCustomerForm } from '../use-customer-form';
import { FormRow } from './form-row';

const ContactDetails = () => {
  const { values, errors, bind, setField } = useCustomerForm();

  return (
    <Card>
      <CardHeader id="contact_details">
        <CardTitle>Primary Contact</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <FormRow label="First Name" required error={errors.firstName}>
          <Input type="text" placeholder="First name" {...bind('firstName')} />
        </FormRow>
        <FormRow label="Last Name">
          <Input type="text" placeholder="Last name" {...bind('lastName')} />
        </FormRow>
        <FormRow label="Department">
          <Input type="text" placeholder="e.g. Purchase" {...bind('department')} />
        </FormRow>
        <FormRow label="Designation">
          <Input type="text" placeholder="e.g. Manager" {...bind('designation')} />
        </FormRow>
        <FormRow label="Email Address" error={errors.contactEmail}>
          <Input type="email" placeholder="name@company.com" {...bind('contactEmail')} />
        </FormRow>
        <FormRow label="Landline">
          <Input type="tel" placeholder="Landline" {...bind('contactLandline')} />
        </FormRow>
        <FormRow label="Mobile">
          <Input type="tel" placeholder="Mobile" {...bind('contactMobile')} />
        </FormRow>
        <FormRow label="WhatsApp Number">
          <Input type="tel" placeholder="WhatsApp" {...bind('contactWhatsapp')} />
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
