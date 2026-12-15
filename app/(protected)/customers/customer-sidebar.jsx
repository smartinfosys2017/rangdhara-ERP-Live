'use client';

import { ScrollspyMenu } from '@/partials/navbar/scrollspy-menu';

export function CustomerFormSidebar() {
  const items = [
    {
      title: 'Company',
      children: [
        { title: 'Company Details', target: 'company_basic', active: true },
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

  return <ScrollspyMenu items={items} />;
}
