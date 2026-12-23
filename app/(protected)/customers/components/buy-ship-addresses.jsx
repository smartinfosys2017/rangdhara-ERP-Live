'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SelectSearch } from '@/components/ui/select-search';
import { ADDRESS_FILTER_OPTIONS, COUNTRY_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';
import { StackedField } from './form-row';
import { PhoneInput } from './phone-rows';

const BuyShipAddresses = () => {
  const { addresses, errors, addAddress, updateAddress, removeAddress } = useCustomerForm();
  const { countryOptions, phoneCodeOptions, getStateOptions, isStatesLoading, loading } =
    useFormOptions();
  const [filter, setFilter] = useState('all');

  const resolvedCountries = countryOptions.length > 0 ? countryOptions : COUNTRY_OPTIONS;

  const visible =
    filter === 'all'
      ? addresses
      : addresses.filter((a) =>
          filter === 'Shipping' ? Boolean(a.isShipping) : Boolean(a.isBilling)
        );

  const handleAddAddress = () => {
    addAddress({
      isBilling: filter !== 'Shipping',
      isShipping: filter === 'Shipping',
    });
  };

  return (
    <Card>
      <CardHeader id="addresses" className="flex-wrap gap-2.5">
        <CardTitle>Billing / Shipping Addresses</CardTitle>
        <div className="flex items-center gap-2.5">
          <div className="w-40">
            <SelectSearch
              value={filter}
              onValueChange={(v) => setFilter(v || 'all')}
              options={ADDRESS_FILTER_OPTIONS}
              placeholder="All"
              searchPlaceholder="Filter type..."
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleAddAddress}>
            <Plus /> Add Address
          </Button>
        </div>
      </CardHeader>

      <CardContent className="grid gap-5">
        {visible.length === 0 && (
          <div className="rounded-lg border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
            {addresses.length === 0
              ? 'No addresses added yet. Click "Add Address" to add Billing or Shipping addresses.'
              : `No ${filter} addresses. Switch the filter to "All" to see the rest.`}
          </div>
        )}

        {visible.map((a) => {
          const idx = addresses.findIndex((x) => x.id === a.id) + 1;
          const stateOptions = getStateOptions(a.country);
          const statesLoading = isStatesLoading(a.country);

          return (
            <div key={a.id} className="rounded-lg border border-input p-4 grid gap-4">
              <div className="flex items-center justify-between flex-wrap gap-2.5 border-b border-border pb-3">
                <span className="text-sm font-medium text-foreground">Address #{idx}</span>
                <div className="flex items-center flex-wrap gap-4">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`addr-${a.id}-billing`}
                      checked={Boolean(a.isBilling)}
                      onCheckedChange={(checked) =>
                        updateAddress(a.id, { isBilling: Boolean(checked) })
                      }
                    />
                    <Label
                      htmlFor={`addr-${a.id}-billing`}
                      className="cursor-pointer text-sm font-normal"
                    >
                      Billing
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`addr-${a.id}-shipping`}
                      checked={Boolean(a.isShipping)}
                      onCheckedChange={(checked) =>
                        updateAddress(a.id, { isShipping: Boolean(checked) })
                      }
                    />
                    <Label
                      htmlFor={`addr-${a.id}-shipping`}
                      className="cursor-pointer text-sm font-normal"
                    >
                      Shipping
                    </Label>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    mode="icon"
                    size="sm"
                    aria-label="Remove address"
                    onClick={() => removeAddress(a.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <StackedField label="Address" className="md:col-span-2">
                  <Input
                    type="text"
                    placeholder="Street, building, area"
                    value={a.address}
                    onChange={(e) => updateAddress(a.id, { address: e.target.value })}
                  />
                </StackedField>
                <StackedField label="Country">
                  <SelectSearch
                    value={a.country}
                    onValueChange={(v) => updateAddress(a.id, { country: v })}
                    options={resolvedCountries}
                    disabled={loading && countryOptions.length === 0}
                    placeholder={
                      loading && countryOptions.length === 0
                        ? 'Loading countries...'
                        : 'Select country'
                    }
                    searchPlaceholder="Search country..."
                  />
                </StackedField>
                <StackedField label="State">
                  <SelectSearch
                    value={a.state}
                    onValueChange={(v) => updateAddress(a.id, { state: v })}
                    options={stateOptions}
                    disabled={!a.country || statesLoading}
                    placeholder={
                      !a.country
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
                </StackedField>
                <StackedField label="City">
                  <Input
                    type="text"
                    placeholder="City"
                    value={a.city}
                    onChange={(e) => updateAddress(a.id, { city: e.target.value })}
                  />
                </StackedField>
                <StackedField label="Zip Code">
                  <Input
                    type="text"
                    placeholder="Zip Code"
                    value={a.zip}
                    onChange={(e) => updateAddress(a.id, { zip: e.target.value })}
                  />
                </StackedField>
                <StackedField
                  label="Email"
                  error={errors[`addr:${a.id}:email`]}
                  className="md:col-span-2"
                >
                  <Input
                    type="email"
                    placeholder="address@company.com"
                    value={a.email}
                    onChange={(e) => updateAddress(a.id, { email: e.target.value })}
                  />
                </StackedField>
                <StackedField label="Mobile">
                  <PhoneInput
                    countryCode={a.mobileCountryCode}
                    number={a.mobile}
                    onCountryCodeChange={(code) =>
                      updateAddress(a.id, {
                        mobileCountryCode: code,
                        ...(a.whatsappSameAsMobile ? { whatsappCountryCode: code } : {}),
                      })
                    }
                    onNumberChange={(num) =>
                      updateAddress(a.id, {
                        mobile: num,
                        ...(a.whatsappSameAsMobile ? { whatsapp: num } : {}),
                      })
                    }
                    codeOptions={phoneCodeOptions}
                    placeholder="Mobile Number"
                  />
                </StackedField>
                <StackedField label="WhatsApp Number">
                  <div className="space-y-2">
                    <PhoneInput
                      countryCode={
                        a.whatsappSameAsMobile ? a.mobileCountryCode : a.whatsappCountryCode
                      }
                      number={a.whatsappSameAsMobile ? a.mobile : a.whatsapp}
                      onCountryCodeChange={(code) =>
                        updateAddress(a.id, { whatsappCountryCode: code })
                      }
                      onNumberChange={(num) => updateAddress(a.id, { whatsapp: num })}
                      codeOptions={phoneCodeOptions}
                      placeholder="WhatsApp Number"
                      disabled={Boolean(a.whatsappSameAsMobile)}
                    />
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`addr-${a.id}-wa-same`}
                        checked={Boolean(a.whatsappSameAsMobile)}
                        onCheckedChange={(checked) => {
                          const same = Boolean(checked);
                          updateAddress(a.id, {
                            whatsappSameAsMobile: same,
                            ...(same
                              ? {
                                  whatsappCountryCode: a.mobileCountryCode || '+91',
                                  whatsapp: a.mobile || '',
                                }
                              : {}),
                          });
                        }}
                      />
                      <Label
                        htmlFor={`addr-${a.id}-wa-same`}
                        className="cursor-pointer text-sm font-normal"
                      >
                        Same as Mobile
                      </Label>
                    </div>
                  </div>
                </StackedField>
              </div>
            </div>
          );
        })}

        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={handleAddAddress}>
            <Plus /> Add Address
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export { BuyShipAddresses };
