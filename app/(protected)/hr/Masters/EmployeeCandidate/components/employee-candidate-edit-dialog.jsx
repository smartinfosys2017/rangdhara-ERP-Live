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
import { Textarea } from "@/components/ui/textarea";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SelectSearch } from "@/components/ui/select-search";

// =======================================================
// HELPERS
// =======================================================

const flattenMenus = (menus = [], parentTitle = "") => {
  const result = [];
  const seen = new Set();

  const walk = (items, prefix) => {
    if (!Array.isArray(items)) return;

    for (const menu of items) {
      const title = String(menu?.title || "").trim();
      const label = prefix ? `${prefix} / ${title}` : title;
      const slug = String(menu?.slug || "").trim();
      const path = String(menu?.path || "").trim();
      const key = slug || (path ? path.replace(/^\//, "").replace(/\//g, "_") : "");

      if (key && title && menu?.menuType !== "separator" && !seen.has(key)) {
        seen.add(key);
        result.push({
          value: key,
          label,
          name: title,
        });
      }

      if (Array.isArray(menu?.children) && menu.children.length > 0) {
        walk(menu.children, label);
      }
    }
  };

  walk(menus, parentTitle);
  return result.sort((a, b) => a.label.localeCompare(b.label));
};

// =======================================================
// EMPTY FORM
// =======================================================

const EMPTY_FORM = {
  id: null,
  StatusName: "",
  roleId: "",
  module: "",
  moduleName: "",
  mode: "Active",
  description: "",
  isDefault: "false",
};

// =======================================================
// ROLE HELPERS
// =======================================================

const getRoleId = (role) =>
  String(role?.id ?? role?.roleId ?? role?.RoleId ?? "");

const getRoleName = (role) =>
  role?.name || role?.roleName || role?.RoleName || "";

// =======================================================
// COMPONENT
// =======================================================

export default function EmployeeCandidateEditDialog({
  open,
  closeDialog,
  onSuccess,
  EmployeeCandidate,
}) {
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [errors, setErrors] = useState({});
  const [roles, setRoles] = useState([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [modules, setModules] = useState([]);
  const [loadingModules, setLoadingModules] = useState(false);
  const [saving, setSaving] = useState(false);

  // =======================================================
  // LOAD ROLES
  // =======================================================

  useEffect(() => {
    if (!open) return;

    const fetchRoles = async () => {
      try {
        setLoadingRoles(true);

        const response = await fetch(
          "/api/user-management/roles/select"
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || "Failed to load roles."
          );
        }

        const roleList = Array.isArray(result)
          ? result
          : Array.isArray(result.data)
            ? result.data
            : Array.isArray(result.data?.items)
              ? result.data.items
              : [];

        setRoles(roleList);
      } catch (error) {
        console.error("ROLE FETCH ERROR:", error);
        toast.error(error.message || "Failed to load roles.");
        setRoles([]);
      } finally {
        setLoadingRoles(false);
      }
    };

    fetchRoles();
  }, [open]);

  // =======================================================
// LOAD MODULES (MENUS) - REQUISITION SLIP ONLY
// =======================================================

useEffect(() => {
  if (!open) return;

  const fetchModules = async () => {
    try {
      setLoadingModules(true);

      const response = await fetch("/api/menu");
      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(result.message || "Failed to load modules.");
      }

      const menuTree = Array.isArray(result?.menus)
        ? result.menus
        : Array.isArray(result?.data)
          ? result.data
          : [];

      const flattenedModules = flattenMenus(menuTree);

      setModules(
        flattenedModules.filter(
          (module) =>
            module.name?.trim().toLowerCase() === "requisition slip"
        )
      );
    } catch (error) {
      console.error("MODULE FETCH ERROR:", error);
      toast.error(error.message || "Failed to load modules.");
      setModules([]);
    } finally {
      setLoadingModules(false);
    }
  };

  fetchModules();
}, [open]);

  // =======================================================
  // LOAD EXISTING DATA
  // =======================================================

  useEffect(() => {
    if (!open) return;

    if (EmployeeCandidate) {
      setForm({
        id: EmployeeCandidate.id || null,

        StatusName: EmployeeCandidate.StatusName || "",

        roleId: String(
          EmployeeCandidate.roleId ??
          EmployeeCandidate.RoleId ??
          EmployeeCandidate.role?.id ??
          ""
        ),

        module: EmployeeCandidate.module || "",

        moduleName: EmployeeCandidate.moduleName || "",

        mode: EmployeeCandidate.mode || "Active",

        description: EmployeeCandidate.description || "",

        isDefault: EmployeeCandidate.isDefault
          ? "true"
          : "false",
      });
    } else {
      setForm({ ...EMPTY_FORM });
    }

    setErrors({});
  }, [open, EmployeeCandidate]);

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

    const statusName = form.StatusName?.trim() || "";

    if (!statusName) {
      newErrors.StatusName = "Status name is required.";
    } else if (statusName.length > 255) {
      newErrors.StatusName =
        "Status name must not exceed 255 characters.";
    }

    if (!form.roleId) {
      newErrors.roleId = "Please select a role.";
    }

    if (!["Active", "Inactive", "Hold"].includes(form.mode)) {
      newErrors.mode = "Please select a valid mode.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      toast.error("Please check the required fields.");
      return false;
    }

    return true;
  };

  // =======================================================
  // SAVE
  // =======================================================

  const handleSave = async () => {
    if (!validate()) return;

    const EmployeeCandidateData = {
      id: form.id,
      StatusName: form.StatusName.trim(),
      roleId: form.roleId,
      module: form.module || null,
      moduleName: form.moduleName || null,
      mode: form.mode,
      description: form.description.trim() || null,
      isDefault: form.isDefault === "true",
    };

    try {
      setSaving(true);

      const response = await fetch(
        "/api/hr/EmployeeCandidate",
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(EmployeeCandidateData),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
          "Failed to update Employee/Candidate Status."
        );
      }

      toast.success(
        "Employee/Candidate Status updated successfully."
      );

      onSuccess?.(result.data);

      handleClose();
    } catch (error) {
      console.error(
        "Employee/Candidate Status UPDATE ERROR:",
        error
      );

      toast.error(
        error.message ||
        "Unable to update Employee/Candidate Status."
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
    setForm({ ...EMPTY_FORM });
    closeDialog?.();
  };

  // =======================================================
  // UI
  // =======================================================

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) {
          handleClose();
        }
      }}
    >
      <DialogContent>
        <div className="flex h-full max-h-[90vh] flex-col overflow-hidden">

          <DialogHeader>
            <DialogTitle>
              Edit Employee/Candidate Status
            </DialogTitle>

            <DialogDescription>
              Update Employee/Candidate Status information.
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="min-h-0 grow">
            <DialogBody className="space-y-6 px-0 pt-0">

              {/* STATUS NAME */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Status Name{" "}
                  <span className="text-destructive">*</span>
                </label>

                <Input
                  value={form.StatusName}
                  placeholder="Enter status name"
                  onChange={(e) =>
                    handleChange("StatusName", e.target.value)
                  }
                />

                {errors.StatusName && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.StatusName}
                  </p>
                )}
              </div>

              {/* ROLE */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Role{" "}
                  <span className="text-destructive">*</span>
                </label>

                <Select
                  value={form.roleId}
                  onValueChange={(value) =>
                    handleChange("roleId", value)
                  }
                  disabled={loadingRoles}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        loadingRoles
                          ? "Loading roles..."
                          : "Select role"
                      }
                    />
                  </SelectTrigger>

                  <SelectContent>
                    {roles.map((role) => {
                      const roleId = getRoleId(role);
                      const roleName = getRoleName(role);

                      if (!roleId || !roleName) return null;

                      return (
                        <SelectItem
                          key={roleId}
                          value={roleId}
                        >
                          {roleName}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>

                {errors.roleId && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.roleId}
                  </p>
                )}
              </div>

              {/* MODULE */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Module
                </label>

                <SelectSearch
                  value={form.module}
                  onValueChange={(value) => {
                    const selected = modules.find(
                      (m) => m.value === value
                    );
                    setForm((prev) => ({
                      ...prev,
                      module: value || "",
                      moduleName:
                        selected?.name ||
                        selected?.label ||
                        "",
                    }));
                  }}
                  options={modules}
                  disabled={loadingModules}
                  placeholder={
                    loadingModules
                      ? "Loading modules..."
                      : "Select module"
                  }
                  searchPlaceholder="Search module..."
                />
              </div>

              {/* MODE */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Mode{" "}
                  <span className="text-destructive">*</span>
                </label>

                <Select
                  value={form.mode}
                  onValueChange={(value) =>
                    handleChange("mode", value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select mode" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="Active">
                      Active
                    </SelectItem>

                    <SelectItem value="Inactive">
                      Inactive
                    </SelectItem>

                    <SelectItem value="Hold">
                      Hold
                    </SelectItem>
                  </SelectContent>
                </Select>

                {errors.mode && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.mode}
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
                  onChange={(e) =>
                    handleChange("description", e.target.value)
                  }
                />
              </div>

              {/* IS DEFAULT */}

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Default
                </label>

                <Select
                  value={form.isDefault}
                  onValueChange={(value) =>
                    handleChange("isDefault", value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select default option" />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="true">
                      Yes
                    </SelectItem>

                    <SelectItem value="false">
                      No
                    </SelectItem>
                  </SelectContent>
                </Select>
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

            <Button
              type="button"
              onClick={handleSave}
              disabled={saving || loadingRoles}
            >
              {saving ? "Updating..." : "Update"}
            </Button>
          </DialogFooter>

        </div>
      </DialogContent>
    </Dialog>
  );
}