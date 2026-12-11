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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Textarea } from "@/components/ui/textarea";

import DepartmentCustomFields, {
  validateRequiredCustomFields,
} from "../../../custom-fields/import-custom-fields";

const parseCustomFields = (value) => {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value) ? value : {};
};

// =======================================================
// EMPTY FORM
// =======================================================

const EMPTY_FORM = {
  id: null,

  securityName: "",

  description: "",

  status: "true",

  isDefault: "",
};

// =======================================================
// COMPONENT
// =======================================================

export default function SecurityEditDialog({
  open,

  closeDialog,

  onSuccess,

  Security,
}) {
  const [form, setForm] = useState(EMPTY_FORM);

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  // =======================================================
  // LOAD DATA
  // =======================================================

  useEffect(() => {
    if (!open) return;

    if (Security) {
      setForm({
        id: Security.id || null,

        securityName: Security.securityName || "",

        description: Security.description || "",

        status:
          typeof Security.status === "boolean"
            ? String(Security.status)
            : "true",

        isDefault:
          typeof Security.isDefault === "boolean"
            ? String(Security.isDefault)
            : "",
      });
      setCustomFields(parseCustomFields(Security.customFields));
    } else {
      setForm(EMPTY_FORM);
      setCustomFields({});
    }

    setCustomFieldDefinitions([]);
    setErrors({});
  }, [open, Security]);

  // =======================================================
  // CHANGE FIELD
  // =======================================================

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

  // =======================================================
  // VALIDATION
  // =======================================================

  const validate = () => {
    const newErrors = {};

    const securityName = form.securityName?.trim() || "";

    if (!securityName) {
      newErrors.securityName = "Employment Bond/Security Deposit is required.";
    } else if (securityName.length > 255) {
      newErrors.securityName =
        "Employment Bond/Security Deposit must not exceed 255 characters.";
    }

    if (form.status !== "true" && form.status !== "false") {
      newErrors.status = "Status is required.";
    }

    if (form.isDefault !== "true" && form.isDefault !== "false") {
      newErrors.isDefault = "Default is required.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      toast.error("Please check the required fields and character limits.");
      return false;
    }

    return true;
  };

  // =======================================================
  // SAVE
  // =======================================================

  const handleSave = async () => {
    if (saving) return;
    if (!validate()) return;

    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields,
    );

    if (missingCustomFields.length > 0) {
      toast.error(
        `Please fill in required custom fields: ${missingCustomFields.join(", ")}`,
      );
      return;
    }

    const securityData = {
      id: form.id,

      securityName: form.securityName.trim(),

      description: form.description.trim() || null,

      status: form.status === "true",

      isDefault: form.isDefault === "true",

      customFields: customFields ?? {},
    };

    try {
      setSaving(true);

      const response = await fetch("/api/hr/Security", {
        method: "PUT",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(securityData),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to update Employment Bond/Security Deposit.",
        );
      }

      toast.success("Employment Bond/Security Deposit updated successfully.");

      onSuccess?.(result.data);

      handleClose();
    } catch (error) {
      console.error("security UPDATE ERROR:", error);

      toast.error(
        error.message || "Unable to update Employment Bond/Security Deposit.",
      );
    } finally {
      setSaving(false);
    }
  };

  // =======================================================
  // CLOSE
  // =======================================================

  const handleClose = () => {
    setErrors({});
    setCustomFields({});
    setCustomFieldDefinitions([]);

    closeDialog?.();
  };

  return (
    <Dialog
      open={open}

      onOpenChange={(value) => {
        if (!value && !saving) {
          handleClose();
        }
      }}
    >
      <DialogContent>
        <div className="flex flex-col h-full max-h-[90vh] overflow-hidden">
          <DialogHeader>
            <DialogTitle>
              Edit Employment Bond/Security Deposit
            </DialogTitle>
            <DialogDescription>
              Update employment bond/security deposit information.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
            <DialogBody className="space-y-6 pt-0 px-0 min-h-0">
              {/* Employment Bond/Security Deposit */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Employment Bond/Security Deposit{" "}
                  <span className="text-destructive">*</span>
                </label>

                <Input
                  value={form.securityName}

                  placeholder="Enter employment bond/security deposit"

                  onChange={(e) => handleChange("securityName", e.target.value)}
                  disabled={saving}
                  aria-invalid={!!errors.securityName}
                  className={
                    errors.securityName
                      ? "border-destructive focus-visible:ring-destructive"
                      : ""
                  }
                />

                {errors.securityName && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.securityName}
                  </p>
                )}
              </div>

              {/* DESCRIPTION */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Description
                </label>

                <Textarea
                  rows={4}

                  value={form.description}

                  placeholder="Enter description"

                  onChange={(e) => handleChange("description", e.target.value)}
                  disabled={saving}
                />
              </div>

              {/* STATUS */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Status <span className="text-destructive">*</span>
                </label>

                <Select
                  value={form.status}

                  onValueChange={(value) => handleChange("status", value)}
                  disabled={saving}
                >
                  <SelectTrigger
                    aria-invalid={!!errors.status}
                    className={
                      errors.status
                        ? "border-destructive focus:ring-destructive"
                        : ""
                    }
                  >
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="true">Active</SelectItem>

                    <SelectItem value="false">Inactive</SelectItem>
                  </SelectContent>
                </Select>

                {errors.status && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.status}
                  </p>
                )}
              </div>

              {/* DEFAULT */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Default <span className="text-destructive">*</span>
                </label>

                <Select
                  value={form.isDefault}

                  onValueChange={(value) => handleChange("isDefault", value)}
                  disabled={saving}
                >
                  <SelectTrigger
                    aria-invalid={!!errors.isDefault}
                    className={
                      errors.isDefault
                        ? "border-destructive focus:ring-destructive"
                        : ""
                    }
                  >
                    <SelectValue placeholder="Select default" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="true">Yes</SelectItem>

                    <SelectItem value="false">No</SelectItem>
                  </SelectContent>
                </Select>

                {errors.isDefault && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.isDefault}
                  </p>
                )}
              </div>

              {/* CUSTOM FIELDS */}

              <div className="space-y-4 border-t pt-5">
                <div>
                  <h3 className="text-base font-semibold">Custom Fields</h3>
                  <p className="text-sm text-muted-foreground">
                    Additional employment bond/security deposit information.
                  </p>
                </div>

                <DepartmentCustomFields
                  moduleKey="security"
                  moduleField="human_resource"
                  values={customFields}
                  onChange={setCustomFields}
                  onFieldsLoaded={setCustomFieldDefinitions}
                  disabled={saving}
                />
              </div>
            </DialogBody>
          </ScrollArea>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={handleClose} disabled={saving}>
              Close
            </Button>
            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
