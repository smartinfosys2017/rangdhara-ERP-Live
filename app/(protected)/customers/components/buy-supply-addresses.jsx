'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ADDRESS_FILTER_OPTIONS, ADDRESS_TYPE_OPTIONS, COUNTRY_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { StackedField } from './form-row';
import { SelectField } from './select-field';

const BuySupplyAddresses = () => {
  const { addresses, errors, addAddress, updateAddress, removeAddress } = useCustomerForm();
  const [filter, setFilter] = useState('all');

  const visible = filter === 'all' ? addresses : addresses.filter((a) => a.type === filter.toUpperCase());

  return (
    <Card>
      <CardHeader id="addresses" className="flex-wrap gap-2.5">
        <CardTitle>Buy / Supply Addresses</CardTitle>
        <div className="w-40">
          <SelectField value={filter} onChange={setFilter} options={ADDRESS_FILTER_OPTIONS} />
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
                    <SelectField
                      value={a.type}
                      onChange={(v) => updateAddress(a.id, { type: v })}
                      options={ADDRESS_TYPE_OPTIONS}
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
                  <SelectField value={a.country} onChange={(v) => updateAddress(a.id, { country: v })} options={COUNTRY_OPTIONS} />
                </StackedField>
                <StackedField label="Zip Code">
                  <Input type="text" value={a.zip} onChange={(e) => updateAddress(a.id, { zip: e.target.value })} />
                </StackedField>
                <StackedField label="Email" error={errors[`addr:${a.id}:email`]}>
                  <Input type="email" value={a.email} onChange={(e) => updateAddress(a.id, { email: e.target.value })} />
                </StackedField>
                <StackedField label="Mobile">
                  <Input type="tel" value={a.mobile} onChange={(e) => updateAddress(a.id, { mobile: e.target.value })} />
                </StackedField>
                <StackedField label="WhatsApp Number">
                  <Input type="tel" value={a.whatsapp} onChange={(e) => updateAddress(a.id, { whatsapp: e.target.value })} />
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
