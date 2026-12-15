'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { useScrollPosition } from '@/hooks/use-scroll-position';
import { useSettings } from '@/providers/settings-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Scrollspy } from '@/components/ui/scrollspy';
import { CustomerFormSidebar } from './customer-sidebar';
import {
  BuySupplyAddresses,
  CompanyAddress,
  CompanyBasic,
  CompanyPreferences,
  ContactDetails,
  LoginAccount,
} from './components';
import { CustomerFormProvider, useCustomerForm } from './use-customer-form';

const stickySidebarClasses = {
  'demo1-layout': 'top-[calc(var(--header-height)+1rem)]',
  'demo2-layout': 'top-[calc(var(--header-height)+1rem)]',
  'demo3-layout': 'top-[calc(var(--header-height)+var(--navbar-height)+1rem)]',
  'demo4-layout': 'top-[3rem]',
  'demo5-layout': 'top-[calc(var(--header-height)+1.5rem)]',
  'demo6-layout': 'top-[3rem]',
  'demo7-layout': 'top-[calc(var(--header-height)+1rem)]',
  'demo8-layout': 'top-[3rem]',
  'demo9-layout': 'top-[calc(var(--header-height)+1rem)]',
  'demo10-layout': 'top-[1.5rem]',
};

function SaveBar({ onSubmit }) {
  const { validate, toPayload, reset, errors } = useCustomerForm();
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const errorCount = Object.values(errors).filter(Boolean).length;

  const handleSave = async () => {
    setServerError('');
    if (!validate()) return;
    try {
      setSaving(true);
      await onSubmit?.(toPayload());
      reset();
    } catch (err) {
      setServerError(err?.message || 'Something went wrong while saving.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardContent className="flex items-center justify-between flex-wrap gap-2.5 py-4">
        <span className="text-sm text-destructive">
          {serverError || (errorCount > 0 ? `Please fix ${errorCount} highlighted field${errorCount > 1 ? 's' : ''}.` : '')}
        </span>
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="outline" onClick={reset} disabled={saving}>
            Reset
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save Customer / Vendor'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function CustomerFormContent({ onSubmit }) {
  const isMobile = useIsMobile();
  const { settings } = useSettings();
  const [sidebarSticky, setSidebarSticky] = useState(false);

  const parentRef = useRef(document);
  const scrollPosition = useScrollPosition({ targetRef: parentRef });

  useEffect(() => {
    const scrollableElement = document.getElementById('scrollable_content');
    if (scrollableElement) parentRef.current = scrollableElement;
  }, []);

  useEffect(() => {
    setSidebarSticky(scrollPosition > 100);
  }, [scrollPosition]);

  const stickyClass = settings?.layout
    ? stickySidebarClasses[settings?.layout] || 'top-[calc(var(--header-height)+1rem)]'
    : 'top-[calc(var(--header-height)+1rem)]';

  return (
    <CustomerFormProvider>
      <div className="flex grow gap-5 lg:gap-7.5">
        {!isMobile && (
          <div className="w-[230px] shrink-0">
            <div className={cn('w-[230px]', sidebarSticky && `fixed z-10 start-auto ${stickyClass}`)}>
              <Scrollspy offset={100} targetRef={parentRef}>
                <CustomerFormSidebar />
              </Scrollspy>
            </div>
          </div>
        )}
        <div className="flex flex-col items-stretch grow gap-5 lg:gap-7.5">
          <CompanyBasic />
          <CompanyPreferences />
          <CompanyAddress />
          <ContactDetails />
          <LoginAccount />
          <BuySupplyAddresses />
          <SaveBar onSubmit={onSubmit} />
        </div>
      </div>
    </CustomerFormProvider>
  );
}
