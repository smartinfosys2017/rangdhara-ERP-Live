'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { RiCheckboxCircleFill } from '@remixicon/react';

import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, AlertIcon, AlertTitle } from '@/components/ui/alert';
import { Container } from '@/components/common/container';
import {
  Toolbar,
  ToolbarActions,
  ToolbarHeading,
  ToolbarTitle,
} from '@/components/common/toolbar';
import { CustomerFormContent } from './content';
import { getEntityConfig } from './entity-config';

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
    { position: 'top-center' },
  );
};

export function EntityEditPage({ entityType = 'customer' }) {
  const entityConfig = getEntityConfig(entityType);
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const entityId = params?.id;

  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function loadRecord() {
      if (!entityId) {
        setError(`Invalid ${entityConfig.singularLower} ID.`);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError('');
        const res = await apiFetch(`/api/customers?id=${encodeURIComponent(String(entityId))}`);
        const result = await res.json().catch(() => ({}));

        if (!res.ok || !result?.success || !result?.data) {
          throw new Error(result?.message || `Failed to load ${entityConfig.singularLower}.`);
        }

        if (!cancelled) {
          setRecord(result.data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || `Failed to load ${entityConfig.singularLower}.`);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadRecord();

    return () => {
      cancelled = true;
    };
  }, [entityId, entityConfig.singularLower]);

  const updateRecord = async ({ logoFile, ...data }) => {
    const body = new FormData();
    body.append('data', JSON.stringify({ ...data, id: String(entityId) }));
    if (logoFile) body.append('logo', logoFile);

    const res = await apiFetch('/api/customers', { method: 'PUT', body });
    const result = await res.json().catch(() => ({}));

    if (!res.ok || !result?.success) {
      throw new Error(result?.message || `Failed to update ${entityConfig.singularLower}`);
    }

    showSuccessToast(result?.message || `${entityConfig.singular} updated successfully.`);
    await queryClient.invalidateQueries({ queryKey: ['customers'] });
    router.push(entityConfig.basePath);
  };

  return (
    <Fragment>
      <Container>
        <Toolbar>
          <ToolbarHeading>
            <ToolbarTitle>
              {record?.company
                ? `Edit ${entityConfig.singular} - ${record.company}`
                : `Edit ${entityConfig.singular}`}
            </ToolbarTitle>
          </ToolbarHeading>
          <ToolbarActions>
            <Button variant="outline" asChild>
              <Link href={entityConfig.basePath}>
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
              Loading {entityConfig.singularLower} details...
            </CardContent>
          </Card>
        ) : error ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-4 py-12 text-center">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" asChild>
                <Link href={entityConfig.basePath}>Back to {entityConfig.plural}</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <CustomerFormContent
            entityType={entityType}
            initialCustomer={record}
            onSubmit={updateRecord}
          />
        )}
      </Container>
    </Fragment>
  );
}
