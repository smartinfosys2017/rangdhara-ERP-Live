
"use client";

import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LoaderCircleIcon } from "lucide-react";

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

const DocumentDeleteDialog = ({
    open,
    closeDialog,
    Document,
    onSuccess,
}) => {
    const queryClient = useQueryClient();

    const mutation = useMutation({
        mutationFn: async () => {
            if (!Document?.id) {
                throw new Error("Document ID is missing.");
            }

            const response = await apiFetch("/api/documents", {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    id: Document.id,
                }),
            });

            const result = await response.json();

            if (!response.ok || result.success === false) {
                throw new Error(
                    result.message || "Failed to delete document."
                );
            }

            return result;
        },

        onSuccess: async (result) => {
            toast.custom(
                () => (
                    <Alert variant="mono" icon="success" close={false}>
                        <AlertIcon>
                            <RiCheckboxCircleFill />
                        </AlertIcon>
                        <AlertTitle>
                            {result.message || "Document deleted successfully."}
                        </AlertTitle>
                    </Alert>
                ),
                { position: "top-center" }
            );

            closeDialog?.();

            if (typeof onSuccess === "function") {
                await onSuccess(result.data);
            }

            await queryClient.invalidateQueries({
                queryKey: ["documents"],
            });
        },

        onError: (error) => {
            toast.custom(
                () => (
                    <Alert variant="mono" icon="destructive" close={false}>
                        <AlertIcon>
                            <RiErrorWarningFill />
                        </AlertIcon>
                        <AlertTitle>
                            {error.message || "Unable to delete document."}
                        </AlertTitle>
                    </Alert>
                ),
                { position: "top-center" }
            );
        },
    });

    const isProcessing = mutation.isPending;

    const handleClose = () => {
        if (isProcessing) return;
        closeDialog?.();
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => {
                if (!value && !isProcessing) {
                    handleClose();
                }
            }}
        >
            <DialogContent
                showCloseButton={false}
                className="max-w-md"
            >
                <DialogHeader>
                    <DialogTitle>Confirm Delete</DialogTitle>
                </DialogHeader>

                <DialogDescription>
                    Are you sure you want to delete this document?
                </DialogDescription>

                <div className="space-y-3 rounded-md border bg-muted/30 p-4">
                    <p className="font-medium">
                        {Document?.documentTitle
                            ? Document.documentTitle.length > 100
                                ? `${Document.documentTitle.slice(0, 100)}...`
                                : Document.documentTitle
                            : "-"}
                    </p>

                    <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                        <div className="flex items-start gap-2">
                            <RiErrorWarningFill className="mt-0.5 size-4 shrink-0 text-destructive" />

                            <div className="space-y-1">
                                <p className="text-sm font-semibold text-destructive">
                                    Important
                                </p>

                                <p className="text-sm text-muted-foreground">
                                    Deleting this document will also delete
                                    all versions associated with it.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleClose}
                        disabled={isProcessing}
                    >
                        Cancel
                    </Button>

                    <Button
                        type="button"
                        variant="destructive"
                        onClick={() => mutation.mutate()}
                        disabled={isProcessing || !Document?.id}
                    >
                        {isProcessing && (
                            <LoaderCircleIcon className="animate-spin" />
                        )}
                        {isProcessing ? "Deleting..." : "Delete Document"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default DocumentDeleteDialog;
