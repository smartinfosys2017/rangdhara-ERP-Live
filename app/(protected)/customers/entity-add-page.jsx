'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { RiCheckboxCircleFill } from '@remixicon/react';

import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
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

export function EntityAddPage({ entityType = 'customer' }) {
  const entityConfig = getEntityConfig(entityType);
  const router = useRouter();
  const queryClient = useQueryClient();

  const submitEntity = async ({ logoFile, ...data }) => {
    const body = new FormData();
    body.append('data', JSON.stringify(data));
    if (logoFile) body.append('logo', logoFile);

    const res = await apiFetch('/api/customers', { method: 'POST', body });
    const result = await res.json().catch(() => ({}));

    if (!res.ok || !result?.success) {
      throw new Error(result?.message || `Failed to save ${entityConfig.singularLower}`);
    }

    showSuccessToast(result?.message || `${entityConfig.singular} created successfully.`);
    await queryClient.invalidateQueries({ queryKey: ['customers'] });
    router.push(entityConfig.basePath);
  };

  return (
    <Fragment>
      <Container>
        <Toolbar>
          <ToolbarHeading>
            <ToolbarTitle>Add {entityConfig.singular}</ToolbarTitle>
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
        <CustomerFormContent entityType={entityType} onSubmit={submitEntity} />
      </Container>
    </Fragment>
  );
}
