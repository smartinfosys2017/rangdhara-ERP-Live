
"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { LoaderCircle, Trash2 } from "lucide-react";

const ProductionItemsDeleteDialog = ({
  open,
  onOpenChange,
  selectedCount = 0,
  loading = false,
  onConfirm,
}) => {
  const handleOpenChange = (nextOpen) => {
    if (loading) return;

    onOpenChange?.(nextOpen);
  };

  const handleConfirm = () => {
    if (loading || selectedCount === 0) return;

    onConfirm?.();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-full bg-destructive/10">
              <Trash2 className="size-5 text-destructive" />
            </span>
            Delete Production Items
          </DialogTitle>

          <DialogDescription>
            Are you sure you want to delete{" "}
            <strong className="text-foreground">
              {selectedCount} item{selectedCount !== 1 ? "s" : ""}
            </strong>
            ? This action cannot be undone.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>

          <Button
            type="button"
            variant="destructive"
            disabled={loading || selectedCount === 0}
            onClick={handleConfirm}
          >
            {loading ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" />
            ) : (
              <Trash2 className="mr-2 size-4" />
            )}

            {loading ? "Deleting..." : "Delete Selected"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProductionItemsDeleteDialog;
