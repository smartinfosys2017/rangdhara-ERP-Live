"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

const showSuccess = (message) =>
  toast.custom(
    () => (
      <Alert variant="mono" icon="success">
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { position: "top-center" }
  );

const showError = (message) =>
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
    { position: "top-center" }
  );

export default function RequisitionSlipDeleteDialog({
  open,
  closeDialog,
  record,
  records = [],
  onSuccess,
}) {
  const [deleting, setDeleting] = useState(false);

  const isBulk = Array.isArray(records) && records.length > 0;
  const targets = isBulk ? records : record ? [record] : [];

  const handleDelete = async () => {
    if (targets.length === 0) return;

    try {
      setDeleting(true);
      const ids = targets.map((t) => String(t.id));
      const response = await apiFetch("/api/purchases/requisition-slip", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ids.length === 1 ? { id: ids[0] } : { ids }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success === false) {
        throw new Error(
          result?.message || "Failed to delete requisition slip."
        );
      }

      showSuccess(result?.message || "Deleted successfully.");
      onSuccess?.();
      closeDialog?.();
    } catch (error) {
      showError(error?.message || "Failed to delete requisition slip.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeDialog?.()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>
            {isBulk
              ? `Delete ${targets.length} Requisition Slips`
              : "Delete Requisition Slip"}
          </DialogTitle>
          <DialogDescription>
            {isBulk
              ? `Are you sure you want to delete the ${targets.length} selected requisition slips? This action cannot be undone from the list.`
              : `Are you sure you want to delete requisition slip "${
                  record?.requisitionNumber || ""
                }"?`}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={closeDialog}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleDelete}
            disabled={deleting}
          >
            {deleting ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Trash2 className="mr-2 size-4" />
            )}
            {deleting ? "Deleting..." : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
