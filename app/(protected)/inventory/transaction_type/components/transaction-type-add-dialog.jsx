"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { LoaderCircle } from "lucide-react";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogBody,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import TransactionCustomFields, {
  validateRequiredCustomFields,
} from "../../custom-fields/import-custom-fields";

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

const DEFAULT_FORM = {
  TransactionType: "",
  Description: "",
  EffectOnTransaction: "addition",
  status: "true",
  isDefault: "false",
};

export default function TransactionTypeAddDialog({
  open,
  closeDialog,
  onSuccess,
}) {
  const [form, setForm] = useState({ ...DEFAULT_FORM });
  const [errors, setErrors] = useState({});

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  const [saving, setSaving] = useState(false);

  // Called once when custom fields have finished loading.
  const handleCustomFieldsLoaded = useCallback((loadedFields) => {
    setCustomFieldDefinitions(loadedFields || []);
    setCustomFieldsReady(true);
  }, []);

  const updateField = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [field]: "",
    }));
  };

  const validate = () => {
    const newErrors = {};

    const transactionType = form.TransactionType?.trim() || "";
    const description = form.Description?.trim() || "";

    if (!transactionType) {
      newErrors.TransactionType = "Transaction Type is required.";
    } else if (transactionType.length > 255) {
      newErrors.TransactionType =
        "Transaction Type must not exceed 255 characters.";
    }

    if (description.length > 255) {
      newErrors.Description = "Description must not exceed 255 characters.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast("Please check the required fields and character limits.");
      return false;
    }

    return true;
  };

  const handleClose = () => {
    if (saving) return;

    setErrors({});
    setForm({ ...DEFAULT_FORM });
    setCustomFields({});
    setCustomFieldDefinitions([]);
    setCustomFieldsReady(false);

    closeDialog?.();
  };

  const handleSave = async () => {
    if (saving || !customFieldsReady) return;

    if (!validate()) return;

    // Validate only selected required custom fields.
    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields,
    );

    if (missingCustomFields.length > 0) {
      showErrorToast(
        `Please fill in required custom fields: ${missingCustomFields.join(", ")}`,
      );
      return;
    }

    const data = {
      TransactionType: form.TransactionType.trim(),
      Description: form.Description.trim() || "",
      EffectOnTransaction: form.EffectOnTransaction,
      status: form.status === "true",
      isDefault: form.isDefault === "true",
      customFields: customFields || {},
    };

    try {
      setSaving(true);

      const response = await fetch("/api/inventory/transaction-type", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.message || "Failed to create Transaction Type.",
        );
      }

      showSuccessToast("Transaction Type added successfully.");

      onSuccess?.(result.data);

      // Close and reset the dialog after successful creation.
      setErrors({});
      setForm({ ...DEFAULT_FORM });
      setCustomFields({});
      setCustomFieldDefinitions([]);
      setCustomFieldsReady(false);
      closeDialog?.();
    } catch (error) {
      console.error("TRANSACTION TYPE CREATE ERROR", error);

      showErrorToast(error?.message || "Failed to add Transaction Type.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Add Transaction Type</DialogTitle>
          <DialogDescription>Create a new transaction type.</DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Transaction Type <span className="text-destructive">*</span>
            </label>

            <Input
              value={form.TransactionType}
              placeholder="Enter transaction type"
              onChange={(e) => updateField("TransactionType", e.target.value)}
            />

            {errors.TransactionType && (
              <p className="mt-1 text-xs text-destructive">
                {errors.TransactionType}
              </p>
            )}
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Description
            </label>

            <Textarea
              rows={4}
              maxLength={255}
              value={form.Description}
              placeholder="Enter description"
              onChange={(e) => updateField("Description", e.target.value)}
              aria-invalid={!!errors.Description}
              className={errors.Description ? "border-destructive" : ""}
            />

            {errors.Description && (
              <p className="mt-1 text-sm text-destructive">
                {errors.Description}
              </p>
            )}

            <p className="mt-1 text-xs text-muted-foreground">
              {form.Description.length}/255 characters
            </p>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Effect On Transaction <span className="text-destructive">*</span>
            </label>

            <Select
              value={form.EffectOnTransaction}
              onValueChange={(value) =>
                updateField("EffectOnTransaction", value)
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="addition">Addition</SelectItem>
                <SelectItem value="deductions">Deductions</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Status <span className="text-destructive">*</span>
            </label>

            <Select
              value={form.status}
              onValueChange={(value) => updateField("status", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="true">Active</SelectItem>
                <SelectItem value="false">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Default <span className="text-destructive">*</span>
            </label>

            <Select
              value={form.isDefault}
              onValueChange={(value) => updateField("isDefault", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="true">Yes</SelectItem>
                <SelectItem value="false">No</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">Custom Fields</h3>

              <p className="text-sm text-muted-foreground">
                Additional transaction type information.
              </p>
            </div>

            <TransactionCustomFields
              moduleKey="transaction_type"
              values={customFields}
              onChange={setCustomFields}
              onFieldsLoaded={handleCustomFieldsLoaded}
            />
          </div>
        </DialogBody>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleClose} disabled={saving}>
            Close
          </Button>

          <Button onClick={handleSave} disabled={!customFieldsReady || saving}>
            {saving || !customFieldsReady ? (
              <>
                <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                {saving ? "Saving..." : "Loading..."}
              </>
            ) : (
              "Save"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}