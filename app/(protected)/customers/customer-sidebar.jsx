'use client';

import { useEffect, useRef } from 'react';
import { ScrollspyMenu } from '@/partials/navbar/scrollspy-menu';

export const CUSTOMER_SIDEBAR_SECTIONS = [
  'company_basic',
  'company_preferences',
  'company_address',
  'contact_details',
  'addresses',
  'role_based_fields',
  'custom_fields',
];

export function CustomerFormSidebar({ activeSection = 'company_basic', onSelect }) {
  const wrapperRef = useRef(null);

  const items = [
    {
      title: 'Company',
      children: [
        { title: 'Company Details', target: 'company_basic' },
        { title: 'Preferences', target: 'company_preferences' },
        { title: 'Company Address', target: 'company_address' },
      ],
    },
    {
      title: 'Contacts',
      target: 'contact_details',
    },
    {
      title: 'Billing / Shipping Addresses',
      target: 'addresses',
    },
    {
      title: 'Additional Information',
      children: [
        { title: 'Role Based Fields', target: 'role_based_fields' },
        { title: 'Custom Fields', target: 'custom_fields' },
      ],
    },
  ];

  useEffect(() => {
    const root = wrapperRef.current;
    if (!root) return;
    const anchors = root.querySelectorAll('[data-scrollspy-anchor]');
    anchors.forEach((el) => {
      const target = el.getAttribute('data-scrollspy-anchor');
      if (target === activeSection) {
        el.setAttribute('data-active', 'true');
      } else {
        el.removeAttribute('data-active');
      }
    });
  }, [activeSection]);

  const handleClick = (event) => {
    const anchor = event.target.closest('[data-scrollspy-anchor]');
    if (!anchor) return;
    event.preventDefault();
    const target = anchor.getAttribute('data-scrollspy-anchor');
    if (target) onSelect?.(target);
  };

  return (
    <div ref={wrapperRef} onClick={handleClick}>
      <ScrollspyMenu items={items} />
    </div>
  );
}
