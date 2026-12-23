"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  BookmarkPlus,
  Columns3,
  Filter,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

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

const formatDateRangeText = (from, to) => {
  if (from && to) return `${from} to ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return "";
};

const normalizeIdList = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter((item) => item && item !== "all");
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item && item !== "all");
  }
  return [];
};

const formatUserList = (value, userLabels = {}) => {
  const ids = normalizeIdList(value);
  if (!ids.length) return "";
  return ids.map((id) => userLabels[id] || id).join(", ");
};

export default function ReportTemplateDialog({
  open,
  onOpenChange,
  moduleName = "Department",
  filterOptions = {},
  columns = [],
  columnLabels = {},
  sortBy = [],
  activeTemplate = null,
  userLabels = {},
  roleLabels = {},
  staffLabels = {},
  onSaved,
}) {
  const canUpdateExisting = Boolean(activeTemplate?.id && activeTemplate?.isOwner);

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

  const activeFilterBadges = useMemo(() => {
    const badges = [];
    const search = String(filterOptions?.search ?? filterOptions?.query ?? "").trim();
    const status = String(filterOptions?.status ?? "all").toLowerCase();
    const createdRange = formatDateRangeText(
      filterOptions?.createdFrom,
      filterOptions?.createdTo,
    );
    const updatedRange = formatDateRangeText(
      filterOptions?.updatedFrom,
      filterOptions?.updatedTo,
    );
    const createdByText = formatUserList(filterOptions?.createdBy, userLabels);
    const updatedByText = formatUserList(filterOptions?.updatedBy, userLabels);

    if (search) badges.push(`Search: "${search}"`);
    if (status && status !== "all") {
      badges.push(`Status: ${status === "active" ? "Active" : "Inactive"}`);
    }
    if (filterOptions?.description) {
      badges.push(`Description: "${filterOptions.description}"`);
    }
    if (filterOptions?.departmentEmail) {
      badges.push(`Email: "${filterOptions.departmentEmail}"`);
    }
    if (filterOptions?.departmentMobile) {
      badges.push(`Mobile: "${filterOptions.departmentMobile}"`);
    }
    if (filterOptions?.departmentWhatsapp) {
      badges.push(`WhatsApp: "${filterOptions.departmentWhatsapp}"`);
    }
    if (filterOptions?.roleId) {
      badges.push(`Role: ${roleLabels[filterOptions.roleId] || filterOptions.roleId}`);
    }
    if (filterOptions?.staffId) {
      badges.push(`Staff: ${staffLabels[filterOptions.staffId] || filterOptions.staffId}`);
    }
    if (filterOptions?.isDefault === "true" || filterOptions?.isDefault === "false") {
      badges.push(`Default: ${filterOptions.isDefault === "true" ? "Yes" : "No"}`);
    }
    if (
      filterOptions?.enableNameInTicketSection === "true" ||
      filterOptions?.enableNameInTicketSection === "false"
    ) {
      badges.push(
        `Ticket Section: ${filterOptions.enableNameInTicketSection === "true" ? "Yes" : "No"}`,
      );
    }
    if (createdRange) badges.push(`Created: ${createdRange}`);
    if (createdByText) badges.push(`Created By: ${createdByText}`);
    if (updatedRange) badges.push(`Updated: ${updatedRange}`);
    if (updatedByText) badges.push(`Updated By: ${updatedByText}`);

    return badges;
  }, [filterOptions, userLabels, roleLabels, staffLabels]);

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
    const normalizedSearch = String(
      filterOptions?.search ?? filterOptions?.query ?? "",
    ).trim();

    const payload = {
      ...(isUpdating ? { id: activeTemplate.id } : {}),
      name: trimmedName,
      description: description.trim() || null,
      moduleName,
      filterOptions: {
        search: normalizedSearch,
        query: normalizedSearch,
        description: String(filterOptions?.description ?? "").trim(),
        departmentEmail: String(filterOptions?.departmentEmail ?? "").trim(),
        departmentMobile: String(filterOptions?.departmentMobile ?? "").trim(),
        departmentWhatsapp: String(filterOptions?.departmentWhatsapp ?? "").trim(),
        roleId: String(filterOptions?.roleId ?? "").trim(),
        staffId: String(filterOptions?.staffId ?? "").trim(),
        status: filterOptions?.status || "all",
        isDefault: String(filterOptions?.isDefault ?? "").trim(),
        enableNameInTicketSection: String(
          filterOptions?.enableNameInTicketSection ?? "",
        ).trim(),
        createdFrom: filterOptions?.createdFrom || "",
        createdTo: filterOptions?.createdTo || "",
        updatedFrom: filterOptions?.updatedFrom || "",
        updatedTo: filterOptions?.updatedTo || "",
        createdBy: normalizeIdList(filterOptions?.createdBy),
        updatedBy: normalizeIdList(filterOptions?.updatedBy),
      },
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

      const response = await fetch("/api/inventory/report", {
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
                  Save your current {moduleName.toLowerCase()} filters, visible columns, and sorting for quick reuse.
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
                  placeholder="e.g., Active Departments This Month"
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

              {/* SUMMARY */}
              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5 text-xs">
                <div className="flex items-start gap-2">
                  <Filter className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="font-medium text-foreground">Included Filters</p>
                    {activeFilterBadges.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {activeFilterBadges.map((badge) => (
                          <Badge
                            key={badge}
                            variant="outline"
                            size="sm"
                            className="bg-background font-normal"
                          >
                            {badge}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-muted-foreground">
                        All records (no active filters)
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-2 border-t border-border/60 pt-2.5">
                  <Columns3 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground">
                      Visible Columns ({columns.length})
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      {columns.length > 0
                        ? columns.map((id) => columnLabels[id] || id).join(", ")
                        : "Default columns"}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2 border-t border-border/60 pt-2.5">
                  <ArrowUpDown className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground">Sorting</p>
                    <p className="mt-0.5 text-muted-foreground">{sortSummary}</p>
                  </div>
                </div>
              </div>
            </DialogBody>
          </ScrollArea>

          <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange?.(false)}
              disabled={saving}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={saving}>
              <Save className="mr-2 size-4" />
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
