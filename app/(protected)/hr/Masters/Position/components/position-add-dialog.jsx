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
// DEFAULT FORM
// =======================================================

const DEFAULT_FORM = {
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

export default function PositionAddDialog({
  open,
  closeDialog,
  onSuccess,
  item = null,
}) {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [departments, setDepartments] = useState([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);

  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState({});

  // =======================================================
  // LOAD EDIT / DEFAULT DATA
  // =======================================================

  useEffect(() => {
    if (!open) return;

    if (item) {
      setForm({
        positionName: item.positionName || "",
        departmentId: item.departmentId ? String(item.departmentId) : "",
        description: item.description || "",
        status:
          typeof item.status === "boolean" ? String(item.status) : "true",
        isDefault:
          typeof item.isDefault === "boolean" ? String(item.isDefault) : "",
      });
      setCustomFields(item.customFields ?? {});
    } else {
      setForm(DEFAULT_FORM);
      setCustomFields({});
    }

    setErrors({});
  }, [item, open]);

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

          if (!item) {
            const defaultDept = list.find(
              (dept) => dept.isDefault === true && dept.status !== false,
            );

            if (defaultDept) {
              setForm((prev) =>
                prev.departmentId
                  ? prev
                  : { ...prev, departmentId: String(defaultDept.id) },
              );
              setErrors((prev) => ({ ...prev, departmentId: "" }));
            }
          }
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
      id: item?.id || null,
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
        method: item ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(positionData),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to save Job Position/Designation.",
        );
      }

      showSuccessToast(
        item
          ? "Job Position/Designation updated successfully."
          : "Job Position/Designation added successfully.",
      );

      onSuccess?.(result.data);
      handleClose();
    } catch (error) {
      console.error("Job Position/Designation SAVE ERROR:", error);
      showErrorToast(
        error.message || "Failed to save Job Position/Designation.",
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
    setForm(DEFAULT_FORM);
    setCustomFields({});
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
          <DialogTitle>
            {item
              ? "Edit Job Position/Designation"
              : "Add Job Position/Designation"}
          </DialogTitle>

          <DialogDescription>
            {item
              ? "Update job position/designation information."
              : "Create a new job position/designation."}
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
              onChange={(e) => updateField("positionName", e.target.value)}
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
              onValueChange={(value) => updateField("departmentId", value)}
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
              placeholder="Enter description"
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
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
              onValueChange={(value) => updateField("status", value)}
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
              onValueChange={(value) => updateField("isDefault", value)}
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
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
