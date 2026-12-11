"use client";

import { useEffect, useState } from "react";

import { toast } from "sonner";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { apiFetch } from "@/lib/api";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import PositionCustomFields, {
  validateRequiredCustomFields,
} from "../../../custom-fields/import-custom-fields";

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
// EMPTY FORM
// =======================================================

const EMPTY_FORM = {
  id: null,
  positionName: "",
  departmentId: "",
  description: "",
  status: "true",
  isDefault: "",
};

const fetchAllDepartments = async () => {
  const allDepartments = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages) {
    const response = await apiFetch(
      `/api/hr/departments?page=${page}&limit=100&sort=name&dir=asc`,
      { cache: "no-store" },
    );
    const result = await response.json();

    if (!response.ok || result?.success === false) {
      throw new Error(result?.message || "Failed to load departments.");
    }

    if (Array.isArray(result?.data)) {
      allDepartments.push(...result.data);
    }

    totalPages = Number(result?.pagination?.totalPages || 1);
    page += 1;
  }

  return allDepartments;
};

// =======================================================
// COMPONENT
// =======================================================

export default function PositionEditDialog({
  open,
  closeDialog,
  onSuccess,
  Position,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [departments, setDepartments] = useState([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  // =======================================================
  // LOAD DATA
  // =======================================================

  useEffect(() => {
    if (!open) return;

    if (Position) {
      setForm({
        id: Position.id || null,
        positionName: Position.positionName || "",
        departmentId: Position.departmentId
          ? String(Position.departmentId)
          : "",
        description: Position.description || "",
        status:
          typeof Position.status === "boolean"
            ? String(Position.status)
            : "true",
        isDefault:
          typeof Position.isDefault === "boolean"
            ? String(Position.isDefault)
            : "false",
      });
      setCustomFields(Position?.customFields ?? {});
      setCustomFieldDefinitions([]);
    } else {
      setForm(EMPTY_FORM);
      setCustomFields({});
    }

    setErrors({});
  }, [open, Position]);

  // =======================================================
  // LOAD DEPARTMENTS
  // =======================================================

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const loadDepartments = async () => {
      try {
        setDepartmentsLoading(true);
        const list = await fetchAllDepartments();

        if (!cancelled) {
          setDepartments(list);
        }
      } catch (error) {
        console.error("LOAD DEPARTMENTS ERROR:", error);
        if (!cancelled) {
          setDepartments([]);
          showErrorToast(error.message || "Unable to load departments.");
        }
      } finally {
        if (!cancelled) setDepartmentsLoading(false);
      }
    };

    void loadDepartments();

    return () => {
      cancelled = true;
    };
  }, [open]);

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

    const positionName = form.positionName?.trim() || "";
    const description = form.description?.trim() || "";

    if (!positionName) {
      newErrors.positionName = "Job Position/Designation is required.";
    } else if (positionName.length > 255) {
      newErrors.positionName =
        "Job Position/Designation must not exceed 255 characters.";
    }

    if (!form.departmentId) {
      newErrors.departmentId = "Department is required.";
    }

    if (description && description.length > 255) {
      newErrors.description = "Description must not exceed 255 characters.";
    }

    if (form.status !== "true" && form.status !== "false") {
      newErrors.status = "Status is required.";
    }

    if (form.isDefault !== "true" && form.isDefault !== "false") {
      newErrors.isDefault = "Default is required.";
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
    if (saving) return;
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

    const positionData = {
      id: form.id,
      positionName: form.positionName.trim(),
      departmentId: Number(form.departmentId),
      description: form.description.trim() || null,
      status: form.status === "true",
      isDefault: form.isDefault === "true",
      customFields: customFields ?? {},
    };

    try {
      setSaving(true);

      const response = await fetch("/api/hr/Position", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(positionData),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to update Job Position/Designation.",
        );
      }

      showSuccessToast("Job Position/Designation updated successfully.");
      onSuccess?.(result.data);
      handleClose();
    } catch (error) {
      console.error("Job Position/Designation UPDATE ERROR:", error);
      showErrorToast(
        error.message || "Unable to update Job Position/Designation.",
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
    closeDialog?.();
  };

  const selectableDepartments = departments.filter(
    (dept) =>
      dept.status !== false ||
      String(dept.id) === String(form.departmentId || ""),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !saving) {
          handleClose();
        }
      }}
    >
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-[486px] max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 md:px-10"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Edit Job Position/Designation</DialogTitle>
          <DialogDescription>
            Update Job Position/Designation information.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          {/* JOB POSITION/DESIGNATION */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Job Position/Designation{" "}
              <span className="text-destructive">*</span>
            </label>

            <Input
              value={form.positionName}
              placeholder="Enter job position/designation"
              onChange={(e) => handleChange("positionName", e.target.value)}
              aria-invalid={!!errors.positionName}
              className={
                errors.positionName
                  ? "border-destructive focus-visible:ring-destructive"
                  : ""
              }
            />

            {errors.positionName && (
              <p className="mt-1 text-xs text-destructive">
                {errors.positionName}
              </p>
            )}
          </div>

          {/* DEPARTMENT */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Department <span className="text-destructive">*</span>
            </label>

            <Select
              value={form.departmentId}
              onValueChange={(value) => handleChange("departmentId", value)}
              disabled={departmentsLoading}
            >
              <SelectTrigger
                aria-invalid={!!errors.departmentId}
                className={
                  errors.departmentId
                    ? "border-destructive focus:ring-destructive"
                    : ""
                }
              >
                <SelectValue
                  placeholder={
                    departmentsLoading
                      ? "Loading departments..."
                      : "Select department"
                  }
                />
              </SelectTrigger>

              <SelectContent>
                {selectableDepartments.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">
                    No active departments found.
                  </div>
                ) : (
                  selectableDepartments.map((department) => (
                    <SelectItem
                      key={department.id}
                      value={String(department.id)}
                    >
                      {department.name}
                      {department.status === false ? " (Inactive)" : ""}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>

            {errors.departmentId && (
              <p className="mt-1 text-xs text-destructive">
                {errors.departmentId}
              </p>
            )}
          </div>

          {/* DESCRIPTION */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Description
            </label>

            <Textarea
              name="description"
              rows={4}
              maxLength={255}
              value={form.description}
              placeholder="Enter description"
              onChange={(e) => handleChange("description", e.target.value)}
              aria-invalid={!!errors.description}
              className={
                errors.description
                  ? "border-destructive focus-visible:ring-destructive"
                  : ""
              }
            />

            {errors.description && (
              <p className="mt-1 text-xs text-destructive">
                {errors.description}
              </p>
            )}

            <p className="mt-1 text-xs text-muted-foreground">
              {form.description.length}/255 characters
            </p>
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
              <p className="mt-1 text-xs text-destructive">{errors.status}</p>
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
                Additional job position/designation information.
              </p>
            </div>

            <PositionCustomFields
              moduleKey="position"
              values={customFields}
              onChange={setCustomFields}
              onFieldsLoaded={(loadedFields) => {
                setCustomFieldDefinitions(loadedFields);
              }}
            />
          </div>
        </DialogBody>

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
