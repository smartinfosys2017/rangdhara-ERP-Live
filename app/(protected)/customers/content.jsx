'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CUSTOMER_SIDEBAR_SECTIONS, CustomerFormSidebar } from './customer-sidebar';
import {
  BuyShipAddresses,
  CompanyAddress,
  CompanyBasic,
  CompanyPreferences,
  ContactDetails,
  CustomerCustomFields,
  RoleBasedFields,
} from './components';
import { CustomerFormProvider, useCustomerForm } from './use-customer-form';
import { getEntityConfig } from './entity-config';

function findScrollContainer(element) {
  let current = element?.parentElement;
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      current.scrollHeight > current.clientHeight + 2
    ) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function getFirstErrorSection(errorMap = {}) {
  const keys = Object.keys(errorMap);
  if (keys.some((k) => ['company', 'roleIds', 'email', 'vatNumber'].includes(k))) {
    return 'company_basic';
  }
  if (
    keys.some(
      (k) =>
        [
          'firstName',
          'lastName',
          'contactCountry',
          'contactEmail',
          'contactMobile',
          'loginEmail',
          'loginMobile',
          'otpGateway',
          'password',
          'confirmPassword',
        ].includes(k) || k.startsWith('contact:')
    )
  ) {
    return 'contact_details';
  }
  if (keys.some((k) => k.startsWith('addr:'))) {
    return 'addresses';
  }
  if (keys.some((k) => k.startsWith('roleField:'))) {
    return 'role_based_fields';
  }
  if (keys.some((k) => k.startsWith('customField:'))) {
    return 'custom_fields';
  }
  return 'company_basic';
}

function SaveBar({ onSubmit, onValidationError, entityConfig }) {
  const { isEdit, validate, toPayload, reset, errors } = useCustomerForm();
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const errorCount = Object.values(errors).filter(Boolean).length;

  const handleSave = async () => {
    setServerError('');
    const result = validate();
    const isValid = typeof result === 'boolean' ? result : Boolean(result?.valid);
    if (!isValid) {
      const nextErrors = typeof result === 'object' ? result.errors : {};
      onValidationError?.(getFirstErrorSection(nextErrors));
      return;
    }
    try {
      setSaving(true);
      await onSubmit?.(toPayload());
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
          {serverError ||
            (errorCount > 0
              ? `Please fix ${errorCount} highlighted field${errorCount > 1 ? 's' : ''}.`
              : '')}
        </span>
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="outline" onClick={reset} disabled={saving}>
            Reset
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : isEdit ? `Update ${entityConfig.singular}` : `Save ${entityConfig.singular}`}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function CustomerFormContent({ initialCustomer = null, onSubmit, entityType = 'customer' }) {
  const entityConfig = getEntityConfig(entityType);
  const isMobile = useIsMobile();
  const containerRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const programmaticUntilRef = useRef(0);
  const [activeSection, setActiveSection] = useState('company_basic');

  const updateActiveOnScroll = useCallback(() => {
    if (Date.now() < programmaticUntilRef.current) return;

    const scrollEl = scrollContainerRef.current;
    const containerTop = scrollEl ? scrollEl.getBoundingClientRect().top : 0;
    const scrollTop = scrollEl
      ? scrollEl.scrollTop
      : window.scrollY || document.documentElement.scrollTop;
    const scrollHeight = scrollEl
      ? scrollEl.scrollHeight
      : document.documentElement.scrollHeight;
    const clientHeight = scrollEl ? scrollEl.clientHeight : window.innerHeight;

    if (scrollTop + clientHeight >= scrollHeight - 8) {
      setActiveSection(CUSTOMER_SIDEBAR_SECTIONS[CUSTOMER_SIDEBAR_SECTIONS.length - 1]);
      return;
    }

    const threshold = containerTop + 140;
    let current = CUSTOMER_SIDEBAR_SECTIONS[0];

    for (const id of CUSTOMER_SIDEBAR_SECTIONS) {
      const el = document.getElementById(id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top <= threshold) {
        current = id;
      }
    }

    setActiveSection(current);
  }, []);

  useEffect(() => {
    const setupScrollListener = () => {
      const scrollEl = findScrollContainer(containerRef.current);
      scrollContainerRef.current = scrollEl;
      const target = scrollEl || window;

      target.addEventListener('scroll', updateActiveOnScroll, { passive: true });
      window.addEventListener('resize', updateActiveOnScroll, { passive: true });

      return () => {
        target.removeEventListener('scroll', updateActiveOnScroll);
        window.removeEventListener('resize', updateActiveOnScroll);
      };
    };

    const cleanup = setupScrollListener();
    const timer = setTimeout(updateActiveOnScroll, 100);

    return () => {
      clearTimeout(timer);
      cleanup();
    };
  }, [updateActiveOnScroll]);

  const scrollToSection = useCallback((sectionId) => {
    const targetEl = document.getElementById(sectionId);
    if (!targetEl) return;

    setActiveSection(sectionId);
    programmaticUntilRef.current = Date.now() + 700;

    const scrollEl = findScrollContainer(containerRef.current);
    scrollContainerRef.current = scrollEl;

    const offset = 24;
    if (scrollEl) {
      const containerTop = scrollEl.getBoundingClientRect().top;
      const targetTop = targetEl.getBoundingClientRect().top;
      const top = Math.max(0, scrollEl.scrollTop + (targetTop - containerTop) - offset);
      scrollEl.scrollTo({ top, behavior: 'smooth' });
    } else {
      const top = Math.max(
        0,
        targetEl.getBoundingClientRect().top +
          (window.scrollY || document.documentElement.scrollTop) -
          80
      );
      window.scrollTo({ top, behavior: 'smooth' });
    }
  }, []);

  return (
    <CustomerFormProvider initialCustomer={initialCustomer} entityType={entityType}>
      <div ref={containerRef} className="flex items-start grow gap-5 lg:gap-7.5">
        {!isMobile && (
          <div className="w-[230px] shrink-0 sticky top-6 self-start">
            <CustomerFormSidebar activeSection={activeSection} onSelect={scrollToSection} />
          </div>
        )}
        <div className="flex flex-col items-stretch grow min-w-0 gap-5 lg:gap-7.5">
          <div
            onClickCapture={() => setActiveSection('company_basic')}
            onFocusCapture={() => setActiveSection('company_basic')}
          >
            <CompanyBasic />
          </div>
          <div
            onClickCapture={() => setActiveSection('company_preferences')}
            onFocusCapture={() => setActiveSection('company_preferences')}
          >
            <CompanyPreferences />
          </div>
          <div
            onClickCapture={() => setActiveSection('company_address')}
            onFocusCapture={() => setActiveSection('company_address')}
          >
            <CompanyAddress />
          </div>
          <div
            onClickCapture={() => setActiveSection('contact_details')}
            onFocusCapture={() => setActiveSection('contact_details')}
          >
            <ContactDetails />
          </div>
          <div
            onClickCapture={() => setActiveSection('addresses')}
            onFocusCapture={() => setActiveSection('addresses')}
          >
            <BuyShipAddresses />
          </div>
          <div
            onClickCapture={() => setActiveSection('role_based_fields')}
            onFocusCapture={() => setActiveSection('role_based_fields')}
          >
            <RoleBasedFields />
          </div>
          <div
            onClickCapture={() => setActiveSection('custom_fields')}
            onFocusCapture={() => setActiveSection('custom_fields')}
          >
            <CustomerCustomFields entityType={entityType} />
          </div>
          <SaveBar
            entityConfig={entityConfig}
            onSubmit={onSubmit}
            onValidationError={(sectionId) => scrollToSection(sectionId || 'company_basic')}
          />
        </div>
      </div>
    </CustomerFormProvider>
  );
}
