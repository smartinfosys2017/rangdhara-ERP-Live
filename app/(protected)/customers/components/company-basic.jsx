'use client';

import { useRef } from 'react';
import { Building2, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MultiSelect } from '@/components/ui/multi-select';
import { SelectSearch } from '@/components/ui/select-search';
import { Switch } from '@/components/ui/switch';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';
import { FormRow } from './form-row';
import { PhoneRows } from './phone-rows';

const stripProtocol = (url) => String(url || '').replace(/^https?:\/\//i, '');

const CompanyBasic = () => {
  const { values, errors, bind, setField } = useCustomerForm();
  const fileRef = useRef(null);

  const {
    roleOptions,
    customerGroupOptions,
    sourceOptions,
    phoneCodeOptions,
    loading,
  } = useFormOptions();

  const onLogoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (values.logoPreview && values.logoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(values.logoPreview);
    }
    setField('logoFile', file);
    setField('logoPreview', URL.createObjectURL(file));
    setField('removeLogo', false);
  };

  const removeLogo = () => {
    if (values.logoPreview && values.logoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(values.logoPreview);
    }
    setField('logoFile', null);
    setField('logoPreview', '');
    setField('removeLogo', true);
    if (fileRef.current) fileRef.current.value = '';
  };

  const onWhatsappSameChange = (checked) => {
    const same = Boolean(checked);
    setField('whatsappSameAsMobile', same);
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
                  <Building2 alt="Company logo" className="size-6 text-muted-foreground" />
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={onLogoChange} />
              <Button type="button" variant="outline"  title="Upload Company Logo" size="sm" onClick={() => fileRef.current?.click()}>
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

        <FormRow label="Role" required error={errors.roleIds}>
          <MultiSelect
            value={values.roleIds || []}
            onValueChange={(v) => setField('roleIds', v)}
            options={roleOptions}
            disabled={loading && roleOptions.length === 0}
            placeholder={loading && roleOptions.length === 0 ? 'Loading roles...' : 'Select roles'}
            searchPlaceholder="Search roles..."
            showSelectedBelow
          />
        </FormRow>

        {customerGroupOptions.length > 0 && (
          <FormRow label="Customer Groups">
            <MultiSelect
              options={customerGroupOptions}
              value={values.groups || []}
              onValueChange={(v) => setField('groups', v)}
              placeholder="Select customer groups"
              searchPlaceholder="Search customer groups..."
              showSelectedBelow
            />
          </FormRow>
        )}

        <FormRow label="GST Number" error={errors.vatNumber}>
          <Input
            type="text"
            maxLength={15}
            placeholder="GSTIN"
            value={values.vatNumber}
            onChange={(e) => setField('vatNumber', e.target.value.toUpperCase())}
          />
        </FormRow>

        <FormRow label="Sources">
          <SelectSearch
            value={values.source}
            onValueChange={(v) => setField('source', v)}
            options={sourceOptions}
            disabled={loading && sourceOptions.length === 0}
            placeholder={
              loading && sourceOptions.length === 0 ? 'Loading sources...' : 'Select source'
            }
            searchPlaceholder="Search source..."
            emptyMessage="No sources found."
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

        <FormRow label="Mobile">
          <PhoneRows
            rows={values.mobileNumbers}
            onChange={(rows) => setField('mobileNumbers', rows)}
            codeOptions={phoneCodeOptions}
            idPrefix="company-mobile"
            placeholder="Mobile Number"
          />
        </FormRow>

        <FormRow label="WhatsApp Number">
          <div className="space-y-3">
            <PhoneRows
              rows={values.whatsappSameAsMobile ? values.mobileNumbers : values.whatsappNumbers}
              onChange={(rows) => setField('whatsappNumbers', rows)}
              codeOptions={phoneCodeOptions}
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

        <div className="flex items-center flex-wrap gap-2.5">
          <Label className="flex w-full max-w-56">Status</Label>
          <div className="flex items-center gap-2">
            <Switch
              size="sm"
              checked={Boolean(values.active)}
              onCheckedChange={(c) => setField('active', Boolean(c))}
            />
            <Label className="text-sm text-foreground">
              {values.active ? 'Active' : 'Inactive'}
            </Label>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export { CompanyBasic };
