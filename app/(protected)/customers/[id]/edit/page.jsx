'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { CustomerFormContent } from '../../content';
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
export default function EditCustomerPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const customerId = params?.id;

  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function loadCustomer() {
      if (!customerId) {
        setError('Invalid customer ID.');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError('');
        const res = await apiFetch(`/api/customers?id=${encodeURIComponent(String(customerId))}`);
        const result = await res.json().catch(() => ({}));

        if (!res.ok || !result?.success || !result?.data) {
          throw new Error(result?.message || 'Failed to load customer.');
        }

        if (!cancelled) {
          setCustomer(result.data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Failed to load customer.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadCustomer();

    return () => {
      cancelled = true;
    };
  }, [customerId]);

  const updateCustomer = async ({ logoFile, ...data }) => {
    const body = new FormData();
    body.append('data', JSON.stringify({ ...data, id: String(customerId) }));
    if (logoFile) body.append('logo', logoFile);

    const res = await apiFetch('/api/customers', { method: 'PUT', body });
    const result = await res.json().catch(() => ({}));

    if (!res.ok || !result?.success) {
      throw new Error(result?.message || 'Failed to update customer');
    }

    showSuccessToast(result?.message || 'Customer updated successfully.');
    await queryClient.invalidateQueries({ queryKey: ['customers'] });
    router.push('/customers');
  };

  return (
    <Fragment>
      <Container>
        <Toolbar>
          <ToolbarHeading>
            <ToolbarTitle>
              {customer?.company ? `Edit Customer - ${customer.company}` : 'Edit Customer'}
            </ToolbarTitle>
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
        {loading ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin" />
              Loading customer details...
            </CardContent>
          </Card>
        ) : error ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-4 py-12 text-center">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" asChild>
                <Link href="/customers">Back to Customers</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <CustomerFormContent initialCustomer={customer} onSubmit={updateCustomer} />
        )}
      </Container>
    </Fragment>
  );
}
