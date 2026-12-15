'use client';

import { useMemo, useRef } from 'react';
import { Building2, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SOURCE_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { useCountries, useRoles } from '../use-form-options';
import { FormRow } from './form-row';
import { PhoneRows } from './phone-rows';
import { SelectField } from './select-field';

const stripProtocol = (url) => url.replace(/^https?:\/\//i, '');

const CompanyBasic = () => {
  const { values, errors, bind, setField } = useCustomerForm();
  const fileRef = useRef(null);

  // Dynamic dropdown data (same endpoints as the company-info settings page)
  const { roles, loading: rolesLoading } = useRoles();
  const { countries } = useCountries();

  const roleOptions = useMemo(
    () => roles.map((r) => ({ value: String(r.id), label: r.name })),
    [roles]
  );

  const codeOptions = useMemo(
    () =>
      countries
        .filter((c) => c.phoneCode)
        .map((c) => ({ label: `${c.phoneCode} (${c.name})`, value: String(c.phoneCode) })),
    [countries]
  );

  const onLogoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (values.logoPreview) URL.revokeObjectURL(values.logoPreview);
    setField('logoFile', file);
    setField('logoPreview', URL.createObjectURL(file));
  };

  const removeLogo = () => {
    if (values.logoPreview) URL.revokeObjectURL(values.logoPreview);
    setField('logoFile', null);
    setField('logoPreview', '');
    if (fileRef.current) fileRef.current.value = '';
  };

  const onWhatsappSameChange = (checked) => {
    const same = Boolean(checked);
    setField('whatsappSameAsMobile', same);
    // keep a copy so unticking leaves the last mirrored numbers editable
    if (same) setField('whatsappNumbers', values.mobileNumbers.map((r) => ({ ...r })));
  };

  return (
    <Card className="pb-2.5">
      <CardHeader id="company_basic">
        <CardTitle>Company Details</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="flex items-center flex-wrap gap-2.5">
          <Label className="flex w-full max-w-56">Company Logo</Label>
          <div className="flex items-center justify-between flex-wrap grow gap-2.5">
            <span className="text-sm text-secondary-foreground">150x150px JPEG, PNG Image</span>
            <div className="flex items-center gap-2.5">
              <div className="size-16 rounded-lg border border-dashed border-input bg-muted/40 flex items-center justify-center overflow-hidden">
                {values.logoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={values.logoPreview} alt="Company logo" className="size-full object-contain" />
                ) : (
                  <Building2 className="size-6 text-muted-foreground" />
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={onLogoChange} />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload /> Upload
              </Button>
              {values.logoPreview && (
                <Button type="button" variant="outline" size="sm" mode="icon" onClick={removeLogo} aria-label="Remove logo">
                  <Trash2 />
                </Button>
              )}
            </div>
          </div>
        </div>

        <FormRow label="Company Name" required error={errors.company}>
          <Input type="text" placeholder="Registered company name" {...bind('company')} />
        </FormRow>

        <FormRow label="Role" required error={errors.roleId}>
          <SelectField
            value={values.roleId}
            onChange={(v) => setField('roleId', v)}
            options={roleOptions}
            disabled={rolesLoading}
            placeholder={rolesLoading ? 'Loading roles...' : 'Select role'}
          />
        </FormRow>

        <FormRow label="GST Number" error={errors.vatNumber}>
          <Input
            type="text"
            maxLength={15}
            placeholder="GSTIN"
            value={values.vatNumber}
            onChange={(e) => setField('vatNumber', e.target.value.toUpperCase())}
          />
        </FormRow>

        <FormRow label="Customer Source">
          <SelectField
            value={values.source}
            onChange={(v) => setField('source', v)}
            options={SOURCE_OPTIONS}
            placeholder="Select source"
          />
        </FormRow>

        <FormRow label="Company Email" error={errors.email}>
          <Input type="email" placeholder="info@company.com" {...bind('email')} />
        </FormRow>

        <FormRow label="Website">
          <div className="flex w-full">
            <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">
              https://
            </span>
            <Input
              type="text"
              value={stripProtocol(values.website)}
              onChange={(e) => {
                const host = stripProtocol(e.target.value);
                setField('website', host ? `https://${host}` : '');
              }}
              placeholder="example.com"
              maxLength={248}
              className="rounded-l-none"
            />
          </div>
        </FormRow>

        <FormRow label="Landline">
          <Input type="tel" placeholder="079 1234 5678" {...bind('landline')} />
        </FormRow>

        <FormRow label="Mobile" hint="Select the radio button to mark the default number">
          <PhoneRows
            rows={values.mobileNumbers}
            onChange={(rows) => setField('mobileNumbers', rows)}
            codeOptions={codeOptions}
            idPrefix="company-mobile"
            placeholder="Mobile Number"
          />
        </FormRow>

        <FormRow label="WhatsApp Number">
          <div className="space-y-3">
            <PhoneRows
              rows={values.whatsappSameAsMobile ? values.mobileNumbers : values.whatsappNumbers}
              onChange={(rows) => setField('whatsappNumbers', rows)}
              codeOptions={codeOptions}
              idPrefix="company-whatsapp"
              placeholder="WhatsApp Number"
              readOnly={values.whatsappSameAsMobile}
            />
            <div className="flex items-center gap-2">
              <Checkbox
                id="whatsapp-same-as-mobile"
                checked={values.whatsappSameAsMobile}
                onCheckedChange={onWhatsappSameChange}
              />
              <Label htmlFor="whatsapp-same-as-mobile" className="cursor-pointer text-sm">
                Same as Mobile
              </Label>
            </div>
          </div>
        </FormRow>
      </CardContent>
    </Card>
  );
};

export { CompanyBasic };
