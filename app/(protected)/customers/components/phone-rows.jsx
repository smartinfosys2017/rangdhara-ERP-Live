'use client';

import { X, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { SelectSearch } from '@/components/ui/select-search';
import { EMPTY_PHONE } from '../constants';

// Single phone field: country code dropdown + numeric input.
export function PhoneInput({
  countryCode = '+91',
  number = '',
  onCountryCodeChange,
  onNumberChange,
  codeOptions = [],
  placeholder = 'Mobile Number',
  disabled = false,
}) {
  return (
    <div className="flex items-center gap-2 w-full">
      <SelectSearch
        className="w-[180px] shrink-0"
        value={countryCode || '+91'}
        onValueChange={(value) => onCountryCodeChange?.(value || '+91')}
        options={codeOptions}
        placeholder="Select Code"
        searchPlaceholder="Search code..."
        disabled={disabled}
      />

      <Input
        type="tel"
        inputMode="numeric"
        pattern="[0-9]*"
        className="min-w-0 flex-1"
        value={number || ''}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onNumberChange?.(e.target.value.replace(/\D/g, ''))}
      />
    </div>
  );
}

// Repeatable "country code + number + default radio + add/remove" rows.
// Used for both Mobile and WhatsApp. `readOnly` locks it (WhatsApp "same as mobile").
export function PhoneRows({ rows, onChange, codeOptions, idPrefix, placeholder, readOnly = false }) {
  const defaultIndex = rows.findIndex((r) => r.isDefault);

  const update = (index, key, value) =>
    onChange(rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)));

  const add = () =>
    onChange([
      ...rows,
      { ...EMPTY_PHONE, isDefault: rows.length === 0 },
    ]);

  const remove = (index) => {
    const next = rows.filter((_, i) => i !== index);
    if (next.length === 0) return onChange([{ ...EMPTY_PHONE }]);
    if (rows[index]?.isDefault) next[0] = { ...next[0], isDefault: true };
    onChange(next);
  };

  const setDefault = (index) => onChange(rows.map((r, i) => ({ ...r, isDefault: i === index })));

  return (
    <RadioGroup
      value={String(defaultIndex)}
      onValueChange={(v) => setDefault(Number(v))}
      disabled={readOnly}
      className="space-y-2"
    >
      {rows.map((item, index) => (
        <div key={index} className="flex items-center gap-2 w-full">
          <SelectSearch
            className="w-[200px] shrink-0"
            value={item.countryCode || '+91'}
            onValueChange={(value) => update(index, 'countryCode', value || '+91')}
            options={codeOptions}
            placeholder="Select Code"
            searchPlaceholder="Search code..."
            disabled={readOnly}
          />

          <Input
            type="tel"
            inputMode="numeric"
            pattern="[0-9]*"
            className="min-w-0 flex-1"
            value={item.number}
            placeholder={placeholder}
            disabled={readOnly}
            onChange={(e) => update(index, 'number', e.target.value.replace(/\D/g, ''))}
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <RadioGroupItem
              value={String(index)}
              id={`${idPrefix}-${index}`}
            />
            <label
              htmlFor={`${idPrefix}-${index}`}
              title ="default"
              className="text-xs font-medium text-muted-foreground cursor-pointer whitespace-nowrap"
            >
              Default
            </label>
          </div>
          {!readOnly && (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-9 shrink-0"
                title="Remove number"
                onClick={() => remove(index)}
              >
                <X className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-9 shrink-0"
                title="Add number"
                onClick={add}
              >
                <Plus className="size-4" />
              </Button>
            </>
          )}
        </div>
      ))}
    </RadioGroup>
  );
}
