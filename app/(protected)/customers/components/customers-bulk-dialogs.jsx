"use client";

import { CheckCircle, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getEntityConfig } from "../entity-config";

function CustomerBulkConfirmDialog({
  open,
  onOpenChange,
  selectedCount = 0,
  loading = false,
  onConfirm,
  title,
  description,
  confirmLabel,
  loadingLabel,
  variant = "default",
  icon,
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!loading) onOpenChange?.(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {icon}
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => onOpenChange?.(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={variant}
            disabled={loading || selectedCount === 0}
            onClick={onConfirm}
          >
            {loading ? loadingLabel : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CustomersActiveDialog({
  open,
  onOpenChange,
  selectedCount = 0,
  loading = false,
  onConfirm,
  entityType = "customer",
}) {
  const entityConfig = getEntityConfig(entityType);
  return (
    <CustomerBulkConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      selectedCount={selectedCount}
      loading={loading}
      onConfirm={onConfirm}
      title={`Mark ${entityConfig.plural} Active`}
      icon={<CheckCircle className="size-5 text-green-600" />}
      description={
        <>
          Are you sure you want to mark{" "}
          <strong className="text-foreground">
            {selectedCount} {selectedCount !== 1 ? entityConfig.pluralLower : entityConfig.singularLower}
          </strong>{" "}
          as active?
        </>
      }
      confirmLabel={
        <>
          <CheckCircle className="mr-2 size-4" />
          Mark Active
        </>
      }
      loadingLabel="Updating..."
    />
  );
}

export function CustomersInactiveDialog({
  open,
  onOpenChange,
  selectedCount = 0,
  loading = false,
  onConfirm,
  entityType = "customer",
}) {
  const entityConfig = getEntityConfig(entityType);
  return (
    <CustomerBulkConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      selectedCount={selectedCount}
      loading={loading}
      onConfirm={onConfirm}
      title={`Mark ${entityConfig.plural} Inactive`}
      icon={<XCircle className="size-5 text-red-600" />}
      description={
        <>
          Are you sure you want to mark{" "}
          <strong className="text-foreground">
            {selectedCount} {selectedCount !== 1 ? entityConfig.pluralLower : entityConfig.singularLower}
          </strong>{" "}
          as inactive?
        </>
      }
      confirmLabel={
        <>
          <XCircle className="mr-2 size-4" />
          Mark Inactive
        </>
      }
      loadingLabel="Updating..."
      variant="destructive"
    />
  );
}

export function CustomersBulkDeleteDialog({
  open,
  onOpenChange,
  selectedCount = 0,
  loading = false,
  onConfirm,
  entityType = "customer",
}) {
  const entityConfig = getEntityConfig(entityType);
  return (
    <CustomerBulkConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      selectedCount={selectedCount}
      loading={loading}
      onConfirm={onConfirm}
      title={`Delete ${entityConfig.plural}`}
      icon={
        <span className="flex size-9 items-center justify-center rounded-full bg-destructive/10">
          <Trash2 className="size-5 text-destructive" />
        </span>
      }
      description={
        <>
          Are you sure you want to delete{" "}
          <strong className="text-foreground">
            {selectedCount} {selectedCount !== 1 ? entityConfig.pluralLower : entityConfig.singularLower}
          </strong>
          ? This action cannot be undone.
        </>
      }
      confirmLabel={
        <>
          <Trash2 className="mr-2 size-4" />
          Delete Selected
        </>
      }
      loadingLabel="Deleting..."
      variant="destructive"
    />
  );
}
