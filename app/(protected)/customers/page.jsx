'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import {
  Toolbar,
  ToolbarActions,
  ToolbarDescription,
  ToolbarHeading,
  ToolbarPageTitle,
} from '@/partials/common/toolbar';
import { useSettings } from '@/providers/settings-provider';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/common/container';
import { PageNavbar } from '@/app/(protected)/account/page-navbar';
import { CustomerFormContent } from './content';

// Sends JSON + optional logo as multipart. Point this at your own route / server action.
async function submitCustomer({ logoFile, ...data }) {
  const body = new FormData();
  body.append('data', JSON.stringify(data));
  if (logoFile) body.append('logo', logoFile);

  const res = await fetch('/api/customers', { method: 'POST', body });
  if (!res.ok) {
    const { message } = await res.json().catch(() => ({}));
    throw new Error(message || 'Failed to save customer');
  }
}

export default function CustomerFormPage() {
  const { settings } = useSettings();

  return (
    <Fragment>
      <PageNavbar />
      {settings?.layout === 'demo1' && (
        <Container>
          <Toolbar>
            <ToolbarHeading>
              <ToolbarPageTitle />
              <ToolbarDescription>Add a new customer or vendor</ToolbarDescription>
            </ToolbarHeading>
            <ToolbarActions>
              <Button variant="outline">
                <Link href="/customers">Back to list</Link>
              </Button>
            </ToolbarActions>
          </Toolbar>
        </Container>
      )}
      <Container>
        <CustomerFormContent onSubmit={submitCustomer} />
      </Container>
    </Fragment>
  );
}
