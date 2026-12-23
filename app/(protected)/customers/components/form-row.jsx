'use client';

import { Label } from '@/components/ui/label';

// Same row layout as the settings-sidebar cards: label left (max-w-56), control right. 
export function FormRow({ label, required, hint, error, htmlFor, children }) {
  return (
    <div className="w-full">
      <div className="flex items-baseline flex-wrap lg:flex-nowrap gap-2.5">
        <Label htmlFor={htmlFor} className="flex w-full items-center gap-1 max-w-56">
          {label}
          {required && <span className="text-destructive">*</span>}
        </Label>
        <div className="grow">
          {children}
          {hint && !error && <div className="form-hint mt-1.5">{hint}</div>}
          {error && <p className="mt-1.5 text-xs text-destructive">{error}</p>}
        </div>
      </div>
    </div>
  );
}

// Stacked label/control used inside the repeating address/contact blocks.
export function StackedField({ label, required, hint, error, children, className }) {
  return (
    <div className={className}>
      <Label className="mb-1.5 flex items-center gap-1">
        {label}
        {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {hint && !error && <div className="form-hint mt-1.5">{hint}</div>}
      {error && <p className="mt-1.5 text-xs text-destructive">{error}</p>}
    </div>
  );
}
