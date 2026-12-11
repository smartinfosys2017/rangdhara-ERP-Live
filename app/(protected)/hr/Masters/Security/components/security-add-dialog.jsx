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

import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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
// DEFAULT FORM
// =======================================================

const DEFAULT_FORM = {
  securityName: "",

  description: "",

  status: "true",

  isDefault: "",
};

// =======================================================
// COMPONENT
// =======================================================

export default function SecurityAddDialog({
  open,

  closeDialog,

  onSuccess,

  item = null,
}) {
  const [form, setForm] = useState(DEFAULT_FORM);

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  useEffect(() => {
    if (!open) return;

    if (item) {
      setForm({
        securityName: item.securityName || "",
        description: item.description || "",
        status:
          typeof item.status === "boolean" ? String(item.status) : "true",
        isDefault:
          typeof item.isDefault === "boolean" ? String(item.isDefault) : "",
      });
      setCustomFields(parseCustomFields(item.customFields));
    } else {
      setForm(DEFAULT_FORM);
      setCustomFields({});
    }

    setCustomFieldDefinitions([]);
    setErrors({});
  }, [open, item]);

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
      securityName: form.securityName.trim(),

      description: form.description.trim() || null,

      status: form.status === "true",

      isDefault: form.isDefault === "true",

      customFields: customFields ?? {},
    };

    try {
      setSaving(true);

      const response = await fetch("/api/hr/Security", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(securityData),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to create Employment Bond/Security Deposit.",
        );
      }

      toast.success("Employment Bond/Security Deposit added successfully.");

      onSuccess?.(result.data);

      handleClose();
    } catch (error) {
      console.error("Security CREATE ERROR", error);

      toast.error(
        error.message || "Failed to add Employment Bond/Security Deposit.",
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

    setForm({
      ...DEFAULT_FORM,
    });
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
              {item
                ? "Edit Employment Bond/Security Deposit"
                : "Add Employment Bond/Security Deposit"}
            </DialogTitle>

            <DialogDescription>
              {item
                ? "Update employment bond/security deposit information."
                : "Create a new employment bond/security deposit."}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
            <DialogBody className="space-y-6 pt-0 px-0 min-h-0">
              {/* EMPLOYMENT BOND/SECURITY DEPOSIT */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Employment Bond/Security Deposit{" "}
                  <span className="text-destructive">*</span>
                </label>

                <Input
                  value={form.securityName}

                  placeholder="Enter employment bond/security deposit"

                  onChange={(e) => updateField("securityName", e.target.value)}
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
                  placeholder="Enter description"
                  value={form.description}
                  onChange={(e) => updateField("description", e.target.value)}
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

                  onValueChange={(value) => updateField("status", value)}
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

                  onValueChange={(value) => updateField("isDefault", value)}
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
