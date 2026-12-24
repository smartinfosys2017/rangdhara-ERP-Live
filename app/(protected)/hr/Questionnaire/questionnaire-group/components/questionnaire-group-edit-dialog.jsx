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
  getDescendantIds,
  showErrorToast,
  showSuccessToast,
} from "./questionnaire-group-utils";

const PAGE_SIZE = 100;

const EMPTY_FORM = {
  id: null,
  categoryName: "",
  parentId: null,
  description: "",
  status: "true",
};

/**
 * Dialog for editing an existing Questionnaire Group and its Parent Category.
 * Automatically prevents selecting itself or any descendant as parent.
 */
export default function QuestionnaireGroupEditDialog({
  open,
  closeDialog,
  onSuccess,
  questionnaireGroup,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const requestIdRef = useRef(0);

  // Sync form state with selected group whenever dialog opens
  useEffect(() => {
    if (!open) return;

    if (questionnaireGroup) {
      setForm({
        id: questionnaireGroup.id || null,
        categoryName: questionnaireGroup.categoryName || "",
        parentId: questionnaireGroup.parentId || null,
        description: questionnaireGroup.description || "",
        status: questionnaireGroup.status ? "true" : "false",
      });
    } else {
      setForm(EMPTY_FORM);
    }

    setErrors({});
  }, [open, questionnaireGroup]);

  // Fetch all active groups for Parent Category hierarchy picker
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

    setGroups([]);
    void fetchGroups();

    return () => {
      requestIdRef.current += 1;
    };
  }, [open, fetchGroups]);

  // Exclude self and descendants to prevent circular hierarchy
  const parentOptions = useMemo(() => {
    let available = groups;

    if (form.id) {
      const invalidIds = new Set([
        form.id,
        ...getDescendantIds(groups, form.id),
      ]);
      available = groups.filter((group) => !invalidIds.has(group.id));
    }

    const flattened = flattenGroupTree(buildGroupTree(available));

    return [
      { value: "", label: ROOT_PARENT_LABEL },
      ...flattened.map((group) => ({
        value: String(group.id),
        label: `${"— ".repeat(group.level || 0)}${group.categoryName}`,
      })),
    ];
  }, [groups, form.id]);

  const handleChange = (field, value) => {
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

    if (form.parentId && form.id) {
      const invalidIds = [form.id, ...getDescendantIds(groups, form.id)];
      if (invalidIds.includes(form.parentId)) {
        newErrors.parentId =
          "You cannot select this group or its child group as parent.";
      }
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
      id: form.id,
      categoryName: form.categoryName.trim(),
      parentId: form.parentId || null,
      description: form.description.trim() || null,
      status: form.status === "true",
    };

    try {
      setSaving(true);

      const response = await fetch(QUESTIONNAIRE_GROUP_API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to update questionnaire group.",
        );
      }

      showSuccessToast("Questionnaire Group updated successfully.");
      onSuccess?.(result.data);
      handleClose();
    } catch (error) {
      console.error("QUESTIONNAIRE GROUP UPDATE ERROR:", error);
      showErrorToast(error.message || "Unable to update questionnaire group.");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (saving) return;

    requestIdRef.current += 1;
    setErrors({});
    setGroups([]);
    setForm(EMPTY_FORM);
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
          <DialogTitle>Edit Questionnaire Group</DialogTitle>
          <DialogDescription>
            Update questionnaire group information.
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
              onChange={(e) => handleChange("categoryName", e.target.value)}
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
              onValueChange={(value) => handleChange("parentId", value || null)}
              placeholder={
                groupsLoading
                  ? "Loading parent categories..."
                  : ROOT_PARENT_LABEL
              }
              searchPlaceholder="Search parent category..."
              emptyMessage={
                groupsLoading
                  ? "Loading parent categories..."
                  : "No questionnaire groups found."
              }
              disabled={groupsLoading || saving}
              triggerClassName="w-full"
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
              value={form.description}
              disabled={saving}
              placeholder="Enter description"
              onChange={(e) => handleChange("description", e.target.value)}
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
              onValueChange={(value) => handleChange("status", value)}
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
