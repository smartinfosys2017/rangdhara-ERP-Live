'use client';

import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from '@remixicon/react';

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import { toast } from 'sonner';

import { apiFetch } from '@/lib/api';

import {
  Alert,
  AlertIcon,
  AlertTitle,
} from '@/components/ui/alert';

import { Button } from '@/components/ui/button';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { Trash2 } from 'lucide-react';

const DepartmentDeleteDialog = ({
  open,
  closeDialog,
  department,
  onSuccess,
}) => {
  const queryClient =
    useQueryClient();

  const mutation = useMutation({
    mutationFn: async () => {
      const response =
        await apiFetch(
          `/api/hr/departments?id=${department.id}`,
          {
            method: 'DELETE',
          }
        );

      let result = {};

      try {
        result =
          await response.json();
      } catch {
        result = {};
      }

      if (
        !response.ok ||
        !result.success
      ) {
        throw new Error(
          result?.message ||
            'Failed to delete department.'
        );
      }

      return result;
    },

    onSuccess: async (result) => {
      toast.custom(
        () => (
          <Alert
            variant="mono"
            icon="success"
            close={false}
          >
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>

            <AlertTitle>
              {result?.message ||
                'Department deleted successfully'}
            </AlertTitle>
          </Alert>
        ),
        {
          position: 'top-center',
        }
      );
      queryClient.invalidateQueries({
        queryKey: [
          'support-departments',
        ],
      });

      if (onSuccess) {
          await onSuccess(
            result?.data ||
              result?.department ||
              result
          );
        }
      closeDialog();
    },

    onError: (error) => {
      toast.custom(
        () => (
          <Alert
            variant="mono"
            icon="destructive"
            close={false}
          >
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>

            <AlertTitle>
              {error.message}
            </AlertTitle>
          </Alert>
        ),
        {
          position: 'top-center',
        }
      );
    },
  });

  const isProcessing =
    mutation.status ===
    'pending';

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !isProcessing) {
          closeDialog();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            Delete Department
          </DialogTitle>

          <DialogDescription>
            Are you sure you want to delete this department?
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border bg-muted/30 p-4">
          <p className="font-medium">
            {department?.name
              ? department.name.length > 100
                ? `${department.name.slice(0, 100)}...`
                : department.name
              : '-'}
          </p>

          <p className="mt-2 text-sm text-muted-foreground">
            This action cannot be undone.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={closeDialog}
            disabled={isProcessing}
          >
            Cancel
          </Button>

          <Button
            type="button"
            variant="destructive"
            onClick={() =>
              mutation.mutate()
            }
            disabled={isProcessing}
          >
            <Trash2 className="mr-2 h-4 w-4" />

            {isProcessing ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DepartmentDeleteDialog;