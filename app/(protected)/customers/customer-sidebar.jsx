'use client';

import { useEffect, useRef } from 'react';
import { ScrollspyMenu } from '@/partials/navbar/scrollspy-menu';

export const CUSTOMER_SIDEBAR_SECTIONS = [
  'company_basic',
  'company_preferences',
  'company_address',
  'contact_details',
  'contact_login',
  'addresses',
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
      title: 'Contact Person',
      children: [
        { title: 'Primary Contact', target: 'contact_details' },
        { title: 'Login Account', target: 'contact_login' },
      ],
    },
    {
      title: 'Buy / Supply Addresses',
      target: 'addresses',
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
