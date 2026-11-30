"use client";

import { useState, useEffect } from "react";

import { toast } from "sonner";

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
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import ProductTypeCustomFields, { validateRequiredCustomFields, } from "../../custom-fields/import-custom-fields";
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
// =======================================================
// DEFAULT FORM
// =======================================================

const DEFAULT_FORM = {
  ProductType: "",

  Description: "",

  status: "true",

  isDefault: "false",
};

// =======================================================
// COMPONENT
// =======================================================

export default function ProductTypeAddDialog({
  open,

  closeDialog,

  onSuccess,

  item = null,
}) {
  const [form, setForm] = useState(DEFAULT_FORM);

  const [errors, setErrors] = useState({});

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  // =======================================================
  // LOAD EDIT DATA
  // =======================================================

  useEffect(() => {
    if (item) {
      setForm({
        ProductType: item.ProductType || "",

        Description: item.Description || "",

        status: item.status ? "true" : "false",

        isDefault: item.isDefault ? "true" : "false",

        customFields: customFields ?? {},
      });
    } else {
      setForm(DEFAULT_FORM);
    }
  }, [item, open]);

  // =======================================================
  // UPDATE FIELD
  // =======================================================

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

  // =======================================================
  // VALIDATION
  // =======================================================
  const validate = () => {
    const newErrors = {};

    const ProductType = form.ProductType?.trim() || "";
    const Description = form.Description?.trim() || "";

    if (!ProductType) {
      newErrors.ProductType = "item condition is required.";
    } else if (ProductType.length > 255) {
      newErrors.ProductType = "Item Condition must not exceed 255 characters.";
    }

    if (Description && Description.length > 255) {
      newErrors.Description = "Description must not exceed 255 characters.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast("Please check the required fields and character limits.");
      return false;
    }

    return true;
  };

  // =======================================================
  // SAVE
  // =======================================================

  const handleSave = async () => {
    if (!validate()) return;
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
    const ProductTypeData = {
      id: item?.id || null,

      ProductType: form.ProductType.trim(),

      Description: form.Description.trim() || null,

      status: form.status === "true",

      isDefault: form.isDefault === "true",

      customFields: customFields ?? {},
    };

    try {
      const response = await fetch("/api/inventory/product-type", {
        method: item ? "PUT" : "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(ProductTypeData),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Item Condition save failed.");
      }

      showSuccessToast(
        item
          ? "Item Condition updated successfully."
          : "Item Condition added successfully.",
      );

      onSuccess?.(result.data);

      handleClose();
    } catch (error) {
      console.error("Item Condition ERROR:", error);

      showErrorToast(error.message || "Something went wrong.");
    }
  };

  // =======================================================
  // CLOSE
  // =======================================================

  const handleClose = () => {
    setErrors({});

    setForm(DEFAULT_FORM);

    closeDialog?.();
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) { handleClose(); } }}>
      <DialogContent className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden  px-4 sm:px-6 md:px-10 " variant="fullscreen">

        <DialogHeader>
          <DialogTitle>
            {item ? "Edit Item Condition" : "Add Item Condition"}
          </DialogTitle>

          <DialogDescription>
            {item
              ? "Update item condition information."
              : "Create a new item condition."}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody className="space-y-6 ">
            {/* Item Condition */}

            <div>
              <label className="mb-2 block text-sm font-medium">
                Item Condition<span className="text-destructive">*</span>
              </label>

              <Input
                value={form.ProductType}

                placeholder="Enter item condition"

                onChange={(e) => updateField("ProductType", e.target.value)}
              />

              {errors.ProductType && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.ProductType}
                </p>
              )}
            </div>

            {/* DESCRIPTION */}

            <div>
              <label className="mb-2 block text-sm font-medium">
                Description
              </label>

              <Textarea
                name="Description"
                rows={4}
                maxLength={255}
                placeholder="Enter description"
                value={form.Description}
                onChange={(e) => updateField("Description", e.target.value)}
                aria-invalid={!!errors.Description}
                className={
                  errors.Description
                    ? "border-destructive focus-visible:ring-destructive"
                    : ""
                }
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

            {/* STATUS */}

            <div>
              <label className="mb-2 block text-sm font-medium">Status <span className="text-destructive">*</span></label>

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

            {/* DEFAULT */}

            <div>
              <label className="mb-2 block text-sm font-medium">
                Default Item Condition <span className="text-destructive">*</span>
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
            {/* CUSTOM FIELDS */}

            <div className="space-y-4 border-t pt-5">
              <div>
                <h3 className="text-base font-semibold">Custom Fields</h3>

                <p className="text-sm text-muted-foreground">
                  Additional item condition information.
                </p>
              </div>

              <ProductTypeCustomFields
                moduleKey="product_type"
                values={customFields}
                onChange={setCustomFields}
                onFieldsLoaded={(loadedFields) => {
                  setCustomFieldDefinitions(loadedFields);
                  setCustomFieldsReady(true);
                }}
              />
            </div>
          </DialogBody>
        </ScrollArea>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleClose}>
            Close
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}
