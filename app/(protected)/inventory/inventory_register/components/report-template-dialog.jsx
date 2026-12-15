"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, BookmarkPlus, Columns3, Filter, Save } from "lucide-react";
import { toast } from "sonner";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { apiFetch } from "@/lib/api";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";

const showSuccessToast = (message) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success" close={false}>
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

const hasValue = (value) =>
  value !== null && value !== undefined && value !== "";

const toArray = (value) => (Array.isArray(value) ? value : []);

const formatRangeText = (from, to) => {
  if (hasValue(from) && hasValue(to)) return `${from} to ${to}`;
  if (hasValue(from)) return `From ${from}`;
  if (hasValue(to)) return `Up to ${to}`;
  return "";
};

const namesFromIds = (ids, labels = {}) =>
  toArray(ids)
    .map((id) => labels[String(id)] || String(id))
    .join(", ");

// The one place that decides what a stock register template stores.
// The list page, the preview below and the saved payload all use it.
const normalizeFilterOptions = (filterOptions = {}) => {
  const search = String(
    filterOptions?.search ?? filterOptions?.query ?? "",
  ).trim();

  return {
    search,
    query: search,

    addedFrom: filterOptions?.addedFrom || "",
    addedTo: filterOptions?.addedTo || "",
    updatedFrom: filterOptions?.updatedFrom || "",
    updatedTo: filterOptions?.updatedTo || "",

    groupId: toArray(filterOptions?.groupId),
    itemId: toArray(filterOptions?.itemId),
    unitId: toArray(filterOptions?.unitId),

    balanceMin: filterOptions?.balanceMin ?? "",
    balanceMax: filterOptions?.balanceMax ?? "",
    restockLevelMin: filterOptions?.restockLevelMin ?? "",
    restockLevelMax: filterOptions?.restockLevelMax ?? "",

    createdBy: filterOptions?.createdBy || "",
    updatedBy: filterOptions?.updatedBy || "",
  };
};

export default function ReportTemplateDialog({
  open,
  onOpenChange,
  moduleName = "StockRegister",
  moduleLabel = "Stock Register",
  filterOptions = {},
  columns = [],
  columnLabels = {},
  sortBy = [],
  activeTemplate = null,
  groupLabels = {},
  itemLabels = {},
  unitLabels = {},
  userLabels = {},
  onSaved,
}) {
  const canUpdateExisting = Boolean(
    activeTemplate?.id && activeTemplate?.isOwner,
  );

  const [saveMode, setSaveMode] = useState("new");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [nameError, setNameError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;

    setSaveMode("new");
    setName("");
    setDescription("");
    setIsPublic(false);
    setIsDefault(false);
    setNameError("");
  }, [open]);

  const handleModeChange = (mode) => {
    setSaveMode(mode);
    setNameError("");

    if (mode === "update" && canUpdateExisting) {
      setName(activeTemplate.name || "");
      setDescription(activeTemplate.description || "");
      setIsPublic(Boolean(activeTemplate.isPublic));
      setIsDefault(Boolean(activeTemplate.isDefault));
    } else {
      setName("");
      setDescription("");
      setIsPublic(false);
      setIsDefault(false);
    }
  };

  const normalizedFilters = useMemo(
    () => normalizeFilterOptions(filterOptions),
    [filterOptions],
  );

  // Preview of exactly what will be stored.
  const activeFilterBadges = useMemo(() => {
    const f = normalizedFilters;
    const badges = [];

    if (f.search) badges.push(`Search: "${f.search}"`);

    if (f.groupId.length) {
      badges.push(`Item Group: ${namesFromIds(f.groupId, groupLabels)}`);
    }

    if (f.itemId.length) {
      badges.push(`Item: ${namesFromIds(f.itemId, itemLabels)}`);
    }

    if (f.unitId.length) {
      badges.push(`Unit: ${namesFromIds(f.unitId, unitLabels)}`);
    }

    const balance = formatRangeText(f.balanceMin, f.balanceMax);
    if (balance) badges.push(`Balance: ${balance}`);

    const restock = formatRangeText(f.restockLevelMin, f.restockLevelMax);
    if (restock) badges.push(`Restock Level: ${restock}`);

    const created = formatRangeText(f.addedFrom, f.addedTo);
    if (created) badges.push(`Created Date: ${created}`);

    if (f.createdBy) {
      badges.push(`Created By: ${userLabels[f.createdBy] || f.createdBy}`);
    }

    const updated = formatRangeText(f.updatedFrom, f.updatedTo);
    if (updated) badges.push(`Updated Date: ${updated}`);

    if (f.updatedBy) {
      badges.push(`Updated By: ${userLabels[f.updatedBy] || f.updatedBy}`);
    }

    return badges;
  }, [normalizedFilters, groupLabels, itemLabels, unitLabels, userLabels]);

  const sortSummary = useMemo(() => {
    if (!Array.isArray(sortBy) || sortBy.length === 0) {
      return "Default order";
    }

    return sortBy
      .map((item) => {
        const label = columnLabels[item.id] || item.id;
        return `${label} (${item.desc ? "Desc" : "Asc"})`;
      })
      .join(", ");
  }, [sortBy, columnLabels]);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (saving) return;

    const trimmedName = name.trim();

    if (!trimmedName) {
      setNameError("Report template name is required.");
      return;
    }

    if (trimmedName.length > 255) {
      setNameError("Report template name must not exceed 255 characters.");
      return;
    }

    const isUpdating = saveMode === "update" && canUpdateExisting;

    const payload = {
      ...(isUpdating ? { id: activeTemplate.id } : {}),
      name: trimmedName,
      description: description.trim() || null,
      moduleName,
      filterOptions: normalizedFilters,
      columns: Array.isArray(columns) ? columns : [],
      sortBy: Array.isArray(sortBy)
        ? sortBy.map((item) => ({
            id: item.id,
            desc: Boolean(item.desc),
          }))
        : [],
      isPublic,
      isDefault,
      status: true,
    };

    try {
      setSaving(true);

      const response = await apiFetch("/api/inventory/report", {
        method: isUpdating ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result?.success) {
        throw new Error(result?.message || "Failed to save report template.");
      }

      showSuccessToast(
        result.message ||
          (isUpdating
            ? "Report template updated successfully."
            : "Report template saved successfully."),
      );

      onSaved?.(result.data);
      onOpenChange?.(false);
    } catch (error) {
      console.error("SAVE REPORT TEMPLATE ERROR:", error);
      showErrorToast(error?.message || "Failed to save report template.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (saving) return;
        onOpenChange?.(nextOpen);
      }}
    >
      <DialogContent className="w-[95vw] max-w-[540px] max-h-[90vh] flex flex-col gap-0 overflow-hidden p-0">
        <form
          onSubmit={handleSubmit}
          className="flex h-full max-h-[90vh] flex-col overflow-hidden"
        >
          <DialogHeader className="shrink-0 border-b border-border px-6 py-4 mb-0">
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-primary/10 text-primary">
                <BookmarkPlus className="size-4.5" />
              </div>

              <div className="min-w-0 text-left">
                <DialogTitle className="text-base">
                  {saveMode === "update" && canUpdateExisting
                    ? "Update Report Template"
                    : "Save as Report Template"}
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Save your current {moduleLabel.toLowerCase()} filters,
                  visible columns, and sorting for quick reuse.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <ScrollArea className="grow min-h-0 overflow-y-auto">
            <DialogBody className="space-y-5 px-6 py-5">
              {canUpdateExisting && (
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => handleModeChange("new")}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      saveMode === "new"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Save as New Template
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange("update")}
                    className={`truncate rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      saveMode === "update"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title={`Update "${activeTemplate.name}"`}
                  >
                    Update &ldquo;{activeTemplate.name}&rdquo;
                  </button>
                </div>
              )}

              {/* TEMPLATE NAME */}
              <div className="space-y-2">
                <Label htmlFor="report-template-name">
                  Template Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="report-template-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (nameError) setNameError("");
                  }}
                  placeholder="e.g., Low stock items this month"
                  maxLength={255}
                  disabled={saving}
                  autoFocus
                />
                {nameError && (
                  <p className="text-xs text-destructive">{nameError}</p>
                )}
              </div>

              {/* DESCRIPTION */}
              <div className="space-y-2">
                <Label htmlFor="report-template-description">Description</Label>
                <Textarea
                  id="report-template-description"
                  rows={2}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Optional notes about what this report template shows..."
                  disabled={saving}
                />
              </div>

              {/* CONFIGURATION PREVIEW */}
              <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">
                    Included Report Settings
                  </span>
                  <Badge variant="secondary" size="sm">
                    {moduleLabel}
                  </Badge>
                </div>

                {/* Filter Options */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <Filter className="size-3.5" />
                    <span>Filter Options ({activeFilterBadges.length})</span>
                  </div>
                  {activeFilterBadges.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {activeFilterBadges.map((label) => (
                        <Badge
                          key={label}
                          variant="outline"
                          size="sm"
                          className="bg-background font-normal"
                        >
                          {label}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      All records (no active filters applied)
                    </p>
                  )}
                </div>

                {/* Visible Columns */}
                <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <Columns3 className="size-3.5" />
                    <span>Visible Columns ({columns.length})</span>
                  </div>
                  {columns.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {columns.map((colId) => (
                        <Badge
                          key={colId}
                          variant="secondary"
                          size="sm"
                          className="font-normal"
                        >
                          {columnLabels[colId] || colId}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Default table columns
                    </p>
                  )}
                </div>

                {/* Sort Order */}
                <div className="space-y-1 border-t border-border/60 pt-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <ArrowUpDown className="size-3.5" />
                    <span>Sorting</span>
                  </div>
                  <p className="text-xs text-foreground">{sortSummary}</p>
                </div>
              </div>
            </DialogBody>
          </ScrollArea>

          <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 py-3.5 pt-3.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange?.(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              <Save className="size-4" />
              {saving
                ? "Saving..."
                : saveMode === "update" && canUpdateExisting
                  ? "Update Template"
                  : "Save Template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}