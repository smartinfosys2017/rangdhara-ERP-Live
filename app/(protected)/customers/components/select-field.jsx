'use client';

import { SelectSearch } from '@/components/ui/select-search';

export function SelectField({
  value,
  onChange,
  options,
  placeholder = 'Select',
  searchPlaceholder = 'Search...',
  disabled = false,
  className,
}) {
  return (
    <SelectSearch
      value={value || ''}
      onValueChange={(v) => onChange?.(v)}
      options={options}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      disabled={disabled}
      className={className}
    />
  );
}
