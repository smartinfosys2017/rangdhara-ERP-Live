"use client";

import { useEffect, useState } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import LocationCustomFields, { validateRequiredCustomFields, } from "../../custom-fields/import-custom-fields";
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
const EMPTY_FORM = {
  id: null,
  locationName: "",
  locationCode: "",
  status: "true",
};

export default function LocationEditDialog({
  open,
  closeDialog,
  onSuccess,
  Location,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);
  // LOAD Warehouse DATA
  useEffect(() => {
    if (!open) return;

    if (Location) {
      setForm({
        id: Location.id || null,
        locationName: Location.locationName || "",
        locationCode: Location.locationCode || "",
        status: Location.status ? "true" : "false",
      });
      setCustomFields(Location?.customFields ?? {});
      setCustomFieldDefinitions([]);
      setCustomFieldsReady(false);
    } else {
      setForm(EMPTY_FORM);
    }

    setErrors({});
  }, [open, Location]);

  // CHANGE FIELD
  const handleChange = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [field]: "",
    }));
  };

  // VALIDATION
  const validate = () => {
    const newErrors = {};

    const locationName = form.locationName.trim();
    const locationCode = form.locationCode.trim();

    if (!locationName) {
      newErrors.locationName = "Warehouse name is required.";
    } else if (locationName.length > 255) {
      newErrors.locationName = "Warehouse name must not exceed 255 characters.";
    }

    if (!locationCode) {
      newErrors.locationCode = "Warehouse code is required.";
    } else if (locationCode.length > 25) {
      newErrors.locationCode = "Warehouse code must not exceed 25 characters.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive" close={false}>
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>
              Please check the required fields and character limits.
            </AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );

      return false;
    }

    return true;
  };

  // SAVE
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
    if (!form.id) {
      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive" close={false}>
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>Warehouse ID is missing.</AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );
      return;
    }

    const locationData = {
      id: form.id,
      locationName: form.locationName.trim(),
      locationCode: form.locationCode.trim(),
      status: form.status === "true",
      customFields: customFields ?? {},
    };

    try {
      setSaving(true);

      const response = await fetch("/api/inventory/location", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(locationData),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to update warehouse.");
      }

      toast.custom(
        () => (
          <Alert variant="mono" icon="success" close={false}>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>
            <AlertTitle>Warehouse updated successfully.</AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );

      onSuccess?.(result.data);
      handleClose();
    } catch (error) {
      console.error("Warehouse UPDATE ERROR:", error);

      toast.custom(
        () => (
          <Alert variant="mono" icon="destructive" close={false}>
            <AlertIcon>
              <RiErrorWarningFill />
            </AlertIcon>
            <AlertTitle>{error.message}</AlertTitle>
          </Alert>
        ),
        { position: "top-center" },
      );
    } finally {
      setSaving(false);
    }
  };

  // CLOSE
  const handleClose = () => {
    setErrors({});
    closeDialog?.();
  };

  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogContent className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-hidden  px-4 sm:px-6 md:px-10 " variant="fullscreen">

        <DialogHeader>
          <DialogTitle>Edit Warehouse</DialogTitle>
          <DialogDescription>Update warehouse information.</DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody>
            {/* Warehouse CODE */}
            <div>
              <label className="mb-2 block text-sm font-medium">
                Warehouse Code <span className="text-destructive">*</span>
              </label>

              <Input
                value={form.locationCode}
                maxLength={25}
                readOnly
                placeholder="Enter warehouse code"
                onChange={(e) => handleChange("locationCode", e.target.value)}
              />

              {errors.locationCode && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.locationCode}
                </p>
              )}
            </div>
            {/* Warehouse NAME */}
            <div>
              <label className="mb-2 block text-sm font-medium">
                Warehouse Name <span className="text-destructive">*</span>
              </label>

              <Input
                value={form.locationName}
                maxLength={255}
                placeholder="Enter warehouse name"
                onChange={(e) => handleChange("locationName", e.target.value)}
              />

              {errors.locationName && (
                <p className="mt-1 text-xs text-destructive">
                  {errors.locationName}
                </p>
              )}
            </div>

            {/* STATUS */}
            <div>
              <label className="mb-2 block text-sm font-medium">
                Status <span className="text-destructive">*</span>
              </label>

              <Select
                value={form.status}
                onValueChange={(value) => handleChange("status", value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>

                <SelectContent>
                  <SelectItem value="true">Active</SelectItem>
                  <SelectItem value="false">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* CUSTOM FIELDS */}

            <div className="space-y-4 border-t pt-5">
              <div>
                <h3 className="text-base font-semibold">Custom Fields</h3>

                <p className="text-sm text-muted-foreground">
                  Additional warehouse information.
                </p>
              </div>

              <LocationCustomFields
                moduleKey="location"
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
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={saving}
          >
            Close
          </Button>

          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Updating..." : "Update"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}