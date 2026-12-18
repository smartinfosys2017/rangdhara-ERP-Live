'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/common/container';
import {
  Toolbar,
  ToolbarActions,
  ToolbarHeading,
  ToolbarTitle,
} from '@/components/common/toolbar';
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";

import {
  Alert,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { CustomerFormContent } from '../content';
// =======================================================
// TOAST HELPERS
// =======================================================

const showSuccessToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success">
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};

const showErrorToast = (message) => {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={true}
        onClose={() => toast.dismiss(t)}
      >
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" },
  );
};
export default function AddCustomerPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const submitCustomer = async ({ logoFile, ...data }) => {
    const body = new FormData();
    body.append('data', JSON.stringify(data));
    if (logoFile) body.append('logo', logoFile);

    const res = await apiFetch('/api/customers', { method: 'POST', body });
    const result = await res.json().catch(() => ({}));

    if (!res.ok || !result?.success) {
      throw new Error(result?.message || 'Failed to save customer');
    }

    showSuccessToast(result?.message || 'Customer created successfully.');
    await queryClient.invalidateQueries({ queryKey: ['customers'] });
    router.push('/customers');
  };

  return (
    <Fragment>
      <Container>
        <Toolbar>
          <ToolbarHeading>
            <ToolbarTitle>Add Customer</ToolbarTitle>
          </ToolbarHeading>
          <ToolbarActions>
            <Button variant="outline" asChild>
              <Link href="/customers">
                <ArrowLeft className="mr-2 size-4" />
                Back to list
              </Link>
            </Button>
          </ToolbarActions>
        </Toolbar>
      </Container>
      <Container className="pb-10">
        <CustomerFormContent onSubmit={submitCustomer} />
      </Container>
    </Fragment>
  );
}
