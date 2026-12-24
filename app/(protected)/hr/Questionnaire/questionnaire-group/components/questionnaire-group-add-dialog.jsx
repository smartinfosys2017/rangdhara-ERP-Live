"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
import { SelectSearch } from "@/components/ui/select-search";
import { Textarea } from "@/components/ui/textarea";

import {
  QUESTIONNAIRE_GROUP_API,
  ROOT_PARENT_LABEL,
  buildGroupTree,
  flattenGroupTree,
  showErrorToast,
  showSuccessToast,
} from "./questionnaire-group-utils";

const PAGE_SIZE = 100;

const DEFAULT_FORM = {
  categoryName: "",
  parentId: null,
  description: "",
  status: "true",
};

/**
 * Dialog for creating a new Questionnaire Group with optional Parent Category.
 */
export default function QuestionnaireGroupAddDialog({
  open,
  closeDialog,
  onSuccess,
}) {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Parent group list state
  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const requestIdRef = useRef(0);

  // Fetch all active groups (paginated) for the Parent Category hierarchy picker
  const fetchGroups = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setGroupsLoading(true);

    try {
      const collected = [];
      let page = 1;
      let totalPages = 1;

      while (page <= totalPages) {
        const response = await fetch(
          `${QUESTIONNAIRE_GROUP_API}?page=${page}&limit=${PAGE_SIZE}&sort=categoryName&dir=asc`,
          { cache: "no-store" },
        );
        const result = await response.json();

        if (requestId !== requestIdRef.current) return;

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Failed to load parent categories.",
          );
        }

        const pageRows = Array.isArray(result.data) ? result.data : [];
        collected.push(...pageRows);

        totalPages = Number(result.pagination?.totalPages || 1);
        if (pageRows.length < PAGE_SIZE) break;
        page += 1;
      }

      if (requestId === requestIdRef.current) {
        setGroups(collected);
      }
    } catch (error) {
      if (requestId === requestIdRef.current) {
        console.error("QUESTIONNAIRE GROUP FETCH ERROR:", error);
        showErrorToast(error.message || "Failed to load parent categories.");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setGroupsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    setForm(DEFAULT_FORM);
    setErrors({});
    setGroups([]);
    void fetchGroups();

    return () => {
      requestIdRef.current += 1;
    };
  }, [open, fetchGroups]);

  // Build flattened tree options for SelectSearch
  const parentOptions = useMemo(() => {
    const tree = buildGroupTree(groups);
    const flattened = flattenGroupTree(tree);

    return [
      { value: "", label: ROOT_PARENT_LABEL },
      ...flattened.map((group) => ({
        value: String(group.id),
        label: `${"— ".repeat(group.level || 0)}${group.categoryName}`,
      })),
    ];
  }, [groups]);

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: "" }));
  };

  const validate = () => {
    const newErrors = {};
    const groupName = form.categoryName.trim();

    if (!groupName) {
      newErrors.categoryName = "Group name is required.";
    } else if (groupName.length > 255) {
      newErrors.categoryName = "Group name must not exceed 255 characters.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast("Please check the required fields and character limits.");
      return false;
    }

    return true;
  };

  const handleSave = async () => {
    if (!validate() || saving) return;

    const payload = {
      categoryName: form.categoryName.trim(),
      parentId: form.parentId || null,
      description: form.description.trim() || null,
      status: form.status === "true",
    };

    try {
      setSaving(true);

      const response = await fetch(QUESTIONNAIRE_GROUP_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to add questionnaire group.",
        );
      }

      showSuccessToast("Questionnaire Group added successfully.");
      onSuccess?.(result.data);
      setForm(DEFAULT_FORM);
      setErrors({});
      void fetchGroups();
    } catch (error) {
      console.error("QUESTIONNAIRE GROUP CREATE ERROR:", error);
      showErrorToast(error.message || "Failed to add questionnaire group.");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (saving) return;

    requestIdRef.current += 1;
    setForm(DEFAULT_FORM);
    setErrors({});
    setGroups([]);
    closeDialog?.();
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
          <DialogTitle>Add Questionnaire Group</DialogTitle>
          <DialogDescription>
            Create a new questionnaire group.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          {/* GROUP NAME */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Group Name <span className="text-destructive">*</span>
            </label>

            <Input
              value={form.categoryName}
              placeholder="Enter group name"
              maxLength={255}
              disabled={saving}
              onChange={(e) => updateField("categoryName", e.target.value)}
            />

            {errors.categoryName && (
              <p className="mt-1 text-xs text-destructive">
                {errors.categoryName}
              </p>
            )}
          </div>

          {/* PARENT CATEGORY */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Parent Category
            </label>

            <SelectSearch
              options={parentOptions}
              value={form.parentId ? String(form.parentId) : ""}
              onValueChange={(value) => updateField("parentId", value || null)}
              placeholder={
                groupsLoading
                  ? "Loading parent categories..."
                  : "Select parent category"
              }
              searchPlaceholder="Search parent category..."
              emptyMessage="No questionnaire groups found."
              disabled={groupsLoading || saving}
            />

            {errors.parentId && (
              <p className="mt-1 text-xs text-destructive">
                {errors.parentId}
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
              disabled={saving}
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
            />
          </div>

          {/* STATUS */}
          <div>
            <label className="mb-2 block text-sm font-medium">
              Status <span className="text-destructive">*</span>
            </label>

            <Select
              value={form.status}
              disabled={saving}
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
        </DialogBody>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={handleClose}
          >
            Close
          </Button>

          <Button type="button" disabled={saving} onClick={handleSave}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
