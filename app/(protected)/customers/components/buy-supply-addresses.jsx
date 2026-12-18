'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SelectSearch } from '@/components/ui/select-search';
import { ADDRESS_FILTER_OPTIONS, ADDRESS_TYPE_OPTIONS, COUNTRY_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';
import { StackedField } from './form-row';
import { PhoneInput } from './phone-rows';

const BuySupplyAddresses = () => {
  const { addresses, errors, addAddress, updateAddress, removeAddress } = useCustomerForm();
  const { countryOptions, phoneCodeOptions, loading } = useFormOptions();
  const [filter, setFilter] = useState('all');

  const resolvedCountries = countryOptions.length > 0 ? countryOptions : COUNTRY_OPTIONS;
  const visible = filter === 'all' ? addresses : addresses.filter((a) => a.type === filter.toUpperCase());

  return (
    <Card>
      <CardHeader id="addresses" className="flex-wrap gap-2.5">
        <CardTitle>Buy / Supply Addresses</CardTitle>
        <div className="w-40">
          <SelectSearch
            value={filter}
            onValueChange={(v) => setFilter(v || 'all')}
            options={ADDRESS_FILTER_OPTIONS}
            placeholder="All"
            searchPlaceholder="Filter type..."
          />
        </div>
      </CardHeader>

      <CardContent className="grid gap-5">
        {visible.length === 0 && (
          <div className="rounded-lg border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
            {addresses.length === 0
              ? 'No addresses added yet.'
              : `No ${filter} addresses. Switch the filter to "All" to see the rest.`}
          </div>
        )}

        {visible.map((a) => {
          const idx = addresses.findIndex((x) => x.id === a.id) + 1;
          return (
            <div key={a.id} className="rounded-lg border border-input p-4 grid gap-4">
              <div className="flex items-center justify-between gap-2.5">
                <span className="text-sm font-medium text-foreground">Address #{idx}</span>
                <div className="flex items-center gap-2.5">
                  <div className="w-32">
                    <SelectSearch
                      value={a.type}
                      onValueChange={(v) => updateAddress(a.id, { type: v || 'BUY' })}
                      options={ADDRESS_TYPE_OPTIONS}
                      placeholder="Type"
                      searchPlaceholder="Search type..."
                    />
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
                <StackedField label="City">
                  <Input type="text" value={a.city} onChange={(e) => updateAddress(a.id, { city: e.target.value })} />
                </StackedField>
                <StackedField label="State">
                  <Input type="text" value={a.state} onChange={(e) => updateAddress(a.id, { state: e.target.value })} />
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
                <StackedField label="Zip Code">
                  <Input type="text" value={a.zip} onChange={(e) => updateAddress(a.id, { zip: e.target.value })} />
                </StackedField>
                <StackedField label="Email" error={errors[`addr:${a.id}:email`]} className="md:col-span-2">
                  <Input type="email" value={a.email} onChange={(e) => updateAddress(a.id, { email: e.target.value })} />
                </StackedField>
                <StackedField label="Mobile">
                  <PhoneInput
                    countryCode={a.mobileCountryCode}
                    number={a.mobile}
                    onCountryCodeChange={(code) => updateAddress(a.id, { mobileCountryCode: code })}
                    onNumberChange={(num) => updateAddress(a.id, { mobile: num })}
                    codeOptions={phoneCodeOptions}
                    placeholder="Mobile Number"
                  />
                </StackedField>
                <StackedField label="WhatsApp Number">
                  <PhoneInput
                    countryCode={a.whatsappCountryCode}
                    number={a.whatsapp}
                    onCountryCodeChange={(code) => updateAddress(a.id, { whatsappCountryCode: code })}
                    onNumberChange={(num) => updateAddress(a.id, { whatsapp: num })}
                    codeOptions={phoneCodeOptions}
                    placeholder="WhatsApp Number"
                  />
                </StackedField>
              </div>
            </div>
          );
        })}

        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => addAddress(filter === 'supply' ? 'SUPPLY' : 'BUY')}
          >
            <Plus /> Add Address
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export { BuySupplyAddresses };
