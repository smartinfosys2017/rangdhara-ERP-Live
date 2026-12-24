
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
import { Trash2 } from "lucide-react";

const DocumentsDeleteDialog = ({
    open,
    onOpenChange,
    selectedCount = 0,
    loading = false,
    onConfirm,
}) => {
    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (!loading) onOpenChange(nextOpen);
            }}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <span className="flex size-9 items-center justify-center rounded-full bg-destructive/10">
                            <Trash2 className="size-5 text-destructive" />
                        </span>
                        Delete Documents
                    </DialogTitle>

                    <DialogDescription>
                        Are you sure you want to delete{" "}
                        <strong className="text-foreground">
                            {selectedCount} document
                            {selectedCount !== 1 ? "s" : ""}
                        </strong>
                        ?
                    </DialogDescription>
                </DialogHeader>

                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                    <p className="text-sm text-destructive font-medium">
                        Important
                    </p>

                    <p className="mt-1 text-sm text-muted-foreground">
                        All versions associated with the selected documents
                        will also be deleted.
                    </p>

                    <p className="mt-2 text-sm text-muted-foreground">
                        This action cannot be undone.
                    </p>
                </div>

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        disabled={loading}
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>

                    <Button
                        type="button"
                        variant="destructive"
                        disabled={loading || selectedCount === 0}
                        onClick={onConfirm}
                    >
                        <Trash2 className="mr-2 size-4" />
                        {loading ? "Deleting..." : "Delete Selected"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default DocumentsDeleteDialog;
