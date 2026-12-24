"use client";

import {
  Calendar,
  CheckCircle,
  FileText,
  Layers,
  User,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";

import { ROOT_PARENT_LABEL, formatDateTime } from "./questionnaire-group-utils";

/**
 * Read-only details dialog for a Questionnaire Group.
 * Styled to match /inventory/item_group view dialog.
 */
export default function QuestionnaireGroupViewDialog({
  open,
  questionnaireGroup,
  closeDialog,
}) {
  if (!questionnaireGroup) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) closeDialog?.();
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Questionnaire Group Details</DialogTitle>
          <DialogDescription>
            View complete questionnaire group information.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody className="space-y-4">
            {/* GROUP NAME */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Layers className="h-4 w-4" />
                Group Name
              </div>
              <p className="text-sm">
                {questionnaireGroup.categoryName || "-"}
              </p>
            </div>

            {/* PARENT CATEGORY */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Layers className="h-4 w-4" />
                Parent Category
              </div>
              <p className="text-sm">
                {questionnaireGroup.parentName || ROOT_PARENT_LABEL}
              </p>
            </div>

            {/* DESCRIPTION */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <FileText className="h-4 w-4" />
                Description
              </div>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                {questionnaireGroup.description || "-"}
              </p>
            </div>

            {/* STATUS */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                {questionnaireGroup.status ? (
                  <CheckCircle className="h-4 w-4 text-green-600" />
                ) : (
                  <XCircle className="h-4 w-4 text-red-600" />
                )}
                Status
              </div>
              <Badge
                variant={questionnaireGroup.status ? "success" : "destructive"}
              >
                {questionnaireGroup.status ? "Active" : "Inactive"}
              </Badge>
            </div>

            {/* CREATED AUDIT */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Created Date
                </div>
                <p className="text-sm">
                  {formatDateTime(questionnaireGroup.createdAt)}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <User className="h-4 w-4" />
                  Created By
                </div>
                <p className="text-sm">
                  {questionnaireGroup.createdByName || "-"}
                </p>
              </div>
            </div>

            {/* UPDATED AUDIT */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Updated Date
                </div>
                <p className="text-sm">
                  {formatDateTime(questionnaireGroup.updatedAt)}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <User className="h-4 w-4" />
                  Updated By
                </div>
                <p className="text-sm">
                  {questionnaireGroup.updatedByName || "-"}
                </p>
              </div>
            </div>

            {/* ID */}
            <div className="rounded-lg border p-4">
              <div className="mb-2 font-semibold">ID</div>
              <p className="break-all text-sm text-muted-foreground">
                {questionnaireGroup.id || "-"}
              </p>
            </div>
          </DialogBody>
        </ScrollArea>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={closeDialog}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
