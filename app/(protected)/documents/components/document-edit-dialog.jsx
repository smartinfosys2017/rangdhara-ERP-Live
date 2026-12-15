"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Info, X } from "lucide-react";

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
import { Badge } from "@/components/ui/badge";
import { FileUpload } from "@/components/ui/file-upload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
} from "@remixicon/react";

import {
  Alert,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";

import DocumentCustomFields, {
  validateRequiredCustomFields,
} from "./import-custom-fields";

// Shared with the add dialog (all are exported from document-add-dialog.jsx).
import {
  DateField,
  DocumentCategorySelect,
  UrlField,
  getUrlError,
} from "./document-add-dialog";

const DOCUMENTS_API = "/api/documents";

const MAX_FILES = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_TAGS = 20;

// Reads a response safely. If the server returns HTML (error page, login
// redirect, missing route) we get a readable message instead of a JSON crash.
const readJson = async (response) => {
  const text = await response.text();

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {
      success: false,
      invalid: true,
      message: `Unexpected server response (HTTP ${response.status}${response.redirected ? ", redirected - please log in again" : ""}).`,
    };
  }
};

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
    { position: "top-center" }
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
    { position: "top-center" }
  );
};

const toDateInput = (value) => {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? ""
    : date.toISOString().slice(0, 10);
};

const parseObject = (value) => {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);

      return parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
};

const parseDateValue = (value) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T00:00:00`)
    : undefined;

const buildForm = (item) => ({
  categoryId: item?.categoryId || null,
  documentTitle: item?.documentTitle || "",
  documentUrl: item?.documentUrl || "",
  description: item?.description || "",
  documentNumber: item?.documentNumber || "",
  versionDocumentUrl: item?.versionDocumentUrl || "",
  documentDescription: item?.documentDescription || "",
  issueDate: toDateInput(item?.issueDate),
  validUntil: item?.isLifetime ? "" : toDateInput(item?.validUntil),
  isLifetime: Boolean(item?.isLifetime),
  status: item?.status === false ? "false" : "true",
});

/*
 * Props:
 *   open, closeDialog, onSuccess(updatedDocument)
 *   item  -> a row from the documents list (flattened current version)
 *
 * Saving corrects the CURRENT version in place. To renew a document
 * (new valid-until period), use the "Add Version" action instead.
 */
export default function DocumentEditDialog({
  open,
  closeDialog,
  onSuccess,
  item = null,
}) {
  const [form, setForm] = useState(buildForm(null));

  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState("");

  const [customFieldDefinitions, setCustomFieldDefinitions] =
    useState([]);
  const [customFields, setCustomFields] = useState({});

  const [existingAttachments, setExistingAttachments] = useState([]);
  const [newFiles, setNewFiles] = useState([]);

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [previousValidUntil, setPreviousValidUntil] = useState("");
  // Populate the form each time the dialog opens.
  useEffect(() => {
    if (!open || !item) return;

    setForm(buildForm(item));
    setTags(Array.isArray(item.tags) ? item.tags : []);
    setTagInput("");
    setExistingAttachments(
      Array.isArray(item.attachments) ? item.attachments : []
    );
    setNewFiles([]);
    setCustomFields(parseObject(item.customFields));
    setErrors({});
  }, [item, open]);
  useEffect(() => {
    if (!open || !item?.id) {
      setPreviousValidUntil("");
      return;
    }

    const fetchPreviousVersion = async () => {
      try {
        const response = await fetch(
          `${DOCUMENTS_API}?type=versions&documentId=${item.id}`
        );

        const result = await readJson(response);

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to fetch versions.");
        }

        const versions = result.data || [];

        // Exclude the current version and find the latest previous version.
        const previousVersions = versions.filter(
          (version) => version.id !== item.versionId
        );

        const latestPreviousVersion = previousVersions.sort(
          (a, b) => Number(b.versionNumber) - Number(a.versionNumber)
        )[0];

        setPreviousValidUntil(
          latestPreviousVersion?.isLifetime
            ? ""
            : toDateInput(latestPreviousVersion?.validUntil)
        );
      } catch (error) {
        console.error("FETCH VERSION HISTORY ERROR:", error);
        setPreviousValidUntil("");
      }
    };

    fetchPreviousVersion();
  }, [open, item?.id, item?.versionId]);
  const updateField = (field, value) => {
    setForm((previous) => {
      const updated = { ...previous, [field]: value };

      if (field === "isLifetime" && value) {
        updated.validUntil = "";
      }

      return updated;
    });

    setErrors((previous) => ({
      ...previous,
      [field]: "",
      ...(field === "isLifetime" ? { validUntil: "" } : {}),
    }));
  };

  // Tags
  const addTags = (rawValue) => {
    const incoming = String(rawValue)
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);

    if (!incoming.length) return;

    setTags((previous) => {
      const next = [...previous];

      incoming.forEach((tag) => {
        const exists = next.some(
          (value) => value.toLowerCase() === tag.toLowerCase()
        );

        if (!exists && next.length < MAX_TAGS) {
          next.push(tag.slice(0, 50));
        }
      });

      return next;
    });

    setTagInput("");
  };

  const removeTag = (tag) => {
    setTags((previous) => previous.filter((value) => value !== tag));
  };

  const handleTagKeyDown = (event) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTags(tagInput);
    } else if (
      event.key === "Backspace" &&
      !tagInput &&
      tags.length > 0
    ) {
      setTags((previous) => previous.slice(0, -1));
    }
  };

  // Validation
  const validate = () => {
    const newErrors = {};

    const documentTitle = form.documentTitle?.trim() || "";
    const description = form.description?.trim() || "";
    const documentNumber = form.documentNumber?.trim() || "";

    if (!form.categoryId) {
      newErrors.categoryId = "Document category is required.";
    }

    if (!documentTitle) {
      newErrors.documentTitle = "Document title is required.";
    } else if (documentTitle.length > 255) {
      newErrors.documentTitle =
        "Document title must not exceed 255 characters.";
    }

    const documentUrlError = getUrlError(form.documentUrl);

    if (documentUrlError) {
      newErrors.documentUrl = documentUrlError;
    }

    if (!description) {
      newErrors.description = "Description is required.";
    }

    if (!documentNumber) {
      newErrors.documentNumber = "Document number is required.";
    } else if (documentNumber.length > 100) {
      newErrors.documentNumber =
        "Document number must not exceed 100 characters.";
    }

    const versionUrlError = getUrlError(form.versionDocumentUrl);

    if (versionUrlError) {
      newErrors.versionDocumentUrl = versionUrlError;
    }

    if (form.isLifetime && !form.issueDate) {
      newErrors.issueDate =
        "Issue date is required for lifetime documents.";
    }

    if (!form.isLifetime && form.validUntil) {
      const issueDate = parseDateValue(form.issueDate);
      const validUntil = parseDateValue(form.validUntil);
      const previousDate = parseDateValue(previousValidUntil);

      const minimumDate = [issueDate, previousDate]
        .filter(Boolean)
        .reduce((latest, date) =>
          !latest || date > latest ? date : latest
          , null);

      if (minimumDate && validUntil <= minimumDate) {
        newErrors.validUntil =
          "Valid Until must be later than the Issue Date and previous version's Valid Until.";
      }
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      showErrorToast("Please check the required fields.");
      return false;
    }

    return true;
  };

  // Save
  const handleSave = async () => {
    if (saving || !item?.id || !validate()) return;

    const missingCustomFields = validateRequiredCustomFields(
      customFieldDefinitions,
      customFields
    );

    if (missingCustomFields.length > 0) {
      showErrorToast(
        `Please fill in required custom fields: ${missingCustomFields.join(", ")}`
      );
      return;
    }

    if (existingAttachments.length + newFiles.length > MAX_FILES) {
      showErrorToast(`You can attach up to ${MAX_FILES} files.`);
      return;
    }

    const documentData = {
      id: item.id,
      categoryId: form.categoryId,
      documentTitle: form.documentTitle.trim(),
      // Empty string clears the stored URL on the server.
      documentUrl: form.documentUrl.trim(),
      description: form.description.trim(),
      documentNumber: form.documentNumber.trim(),
      versionDocumentUrl: form.versionDocumentUrl.trim(),
      documentDescription: form.documentDescription.trim() || null,
      issueDate: form.issueDate || null,
      validUntil: form.isLifetime ? null : form.validUntil || null,
      isLifetime: form.isLifetime,
      tags,
      status: form.status === "true",
      customFields: customFields ?? {},
      // Files kept on the current version. Anything missing here is removed.
      existingAttachments,
    };

    const formData = new FormData();

    formData.append("data", JSON.stringify(documentData));

    newFiles.forEach((file) => {
      formData.append("attachments", file);
    });

    try {
      setSaving(true);

      const response = await fetch(DOCUMENTS_API, {
        method: "PUT",
        body: formData,
      });

      const result = await readJson(response);

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to update document.");
      }

      showSuccessToast("Document updated successfully.");

      onSuccess?.(result.data);

      handleClose();
    } catch (error) {
      console.error("DOCUMENT UPDATE ERROR:", error);

      showErrorToast(error.message || "Failed to update document.");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setErrors({});
    setCustomFields({});
    setCustomFieldDefinitions([]);
    setExistingAttachments([]);
    setNewFiles([]);
    setTags([]);
    setTagInput("");
    setForm(buildForm(null));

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
      <DialogContent
        className="mx-auto flex w-[calc(100%-2rem)] max-w-6xl max-h-[90vh] flex-col gap-0 overflow-y-auto px-4 sm:px-6 lg:px-8"
        variant="fullscreen"
      >
        <DialogHeader>
          <DialogTitle>Edit Document</DialogTitle>

          <DialogDescription>
            Update document information.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-6">
          {/* DOCUMENT DETAILS */}
          <div className="space-y-4">
            <div className="border-b pb-2">
              <h3 className="text-base font-semibold">Document Details</h3>

              <p className="text-sm text-muted-foreground">
                Information shared by all versions of this document.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {/* CATEGORY */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Document Category
                  <span className="text-destructive"> *</span>
                </label>

                <DocumentCategorySelect
                  value={form.categoryId || ""}
                  onChange={(value) => updateField("categoryId", value)}
                  selectedLabel={item?.categoryName || ""}
                  disabled={saving}
                  error={Boolean(errors.categoryId)}
                />

                {errors.categoryId && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.categoryId}
                  </p>
                )}
              </div>

              {/* TITLE */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Title
                  <span className="text-destructive"> *</span>
                </label>

                <Input
                  value={form.documentTitle}
                  placeholder="Enter document title"
                  disabled={saving}
                  onChange={(e) =>
                    updateField("documentTitle", e.target.value)
                  }
                />

                {errors.documentTitle && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.documentTitle}
                  </p>
                )}
              </div>

              {/* DOCUMENT URL */}
              <UrlField
                label="Document URL"
                value={form.documentUrl}
                onChange={(value) => updateField("documentUrl", value)}
                error={errors.documentUrl}
                disabled={saving}
              />

              {/* DESCRIPTION */}
              <div className="md:col-span-2 xl:col-span-4">
                <label className="mb-2 block text-sm font-medium">
                  Description
                  <span className="text-destructive"> *</span>
                </label>

                <Textarea
                  rows={2}
                  placeholder="Enter description"
                  value={form.description}
                  disabled={saving}
                  onChange={(e) =>
                    updateField("description", e.target.value)
                  }
                />

                {errors.description && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.description}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* CURRENT VERSION */}
          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">
                Versioning
              </h3>

              <p className="text-sm text-muted-foreground">
                New version with document number.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {/* DOCUMENT NUMBER */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Document Number
                  <span className="text-destructive"> *</span>
                </label>

                <Input
                  value={form.documentNumber}
                  placeholder="Enter document number"
                  maxLength={100}
                  disabled={saving}
                  onChange={(e) =>
                    updateField("documentNumber", e.target.value)
                  }
                />

                {errors.documentNumber && (
                  <p className="mt-1 text-xs text-destructive">
                    {errors.documentNumber}
                  </p>
                )}
              </div>

              {/* VERSION DOCUMENT URL */}
              <UrlField
                label="Document URL"
                value={form.versionDocumentUrl}
                onChange={(value) =>
                  updateField("versionDocumentUrl", value)
                }
                error={errors.versionDocumentUrl}
                disabled={saving}
              />

              {/* ISSUE DATE */}
              <DateField
                label="Issue Date"
                value={form.issueDate}
                onChange={(value) => updateField("issueDate", value)}
                error={errors.issueDate}
                disabled={saving}
              />

              {/* VALID UNTIL + LIFETIME */}
              <div>
                <DateField
                  label="Valid Until"
                  required={false}
                  value={form.validUntil}
                  onChange={(value) => updateField("validUntil", value)}
                  error={errors.validUntil}
                  disabled={saving || form.isLifetime}
                  disabledDates={(() => {
                    const issueDate = parseDateValue(form.issueDate);
                    const previousDate = parseDateValue(previousValidUntil);

                    const minimumDate = [issueDate, previousDate]
                      .filter(Boolean)
                      .reduce((latest, date) =>
                        !latest || date > latest ? date : latest
                        , null);

                    return minimumDate
                      ? {
                        before: new Date(
                          minimumDate.getTime() + 24 * 60 * 60 * 1000
                        ),
                      }
                      : undefined;
                  })()}
                />

                <div className="mt-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={form.isLifetime}
                      disabled={saving}
                      onCheckedChange={(checked) =>
                        updateField("isLifetime", checked === true)
                      }
                    />
                    Lifetime
                  </label>
                </div>
              </div>

              {/* DOCUMENT DESCRIPTION */}
              <div className="md:col-span-2 xl:col-span-4">
                <label className="mb-2 block text-sm font-medium">
                  Document Description
                </label>

                <Textarea
                  rows={3}
                  placeholder="Enter document description"
                  value={form.documentDescription}
                  disabled={saving}
                  onChange={(e) =>
                    updateField("documentDescription", e.target.value)
                  }
                />
              </div>

              {/* ATTACHMENTS */}
              <div className="md:col-span-2 xl:col-span-4">
                <FileUpload
                  value={newFiles}
                  onFilesChange={setNewFiles}
                  existingFiles={existingAttachments}
                  onExistingFilesChange={setExistingAttachments}
                  maxFiles={MAX_FILES}
                  maxSize={MAX_FILE_SIZE}
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                  multiple
                  label="Attachments"
                  description="Drag and drop files here or browse"
                />
              </div>
            </div>
          </div>

          {/* ADDITIONAL DETAILS */}
          <div className="space-y-4 border-t pt-5">
            <h3 className="text-base font-semibold">Additional Details</h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {/* TAGS */}
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-medium">
                  Tags
                </label>

                <Input
                  value={tagInput}
                  placeholder="Type a tag and press Enter"
                  disabled={saving}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleTagKeyDown}
                  onBlur={() => addTags(tagInput)}
                />

                {tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="gap-1">
                        {tag}

                        <button
                          type="button"
                          aria-label={`Remove tag ${tag}`}
                          className="rounded-full hover:text-destructive"
                          onClick={() => removeTag(tag)}
                        >
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              {/* STATUS */}
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Status
                  <span className="text-destructive"> *</span>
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
            </div>
          </div>

          {/* CUSTOM FIELDS */}
          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">Custom Fields</h3>

              <p className="text-sm text-muted-foreground">
                Additional document information.
              </p>
            </div>

            <DocumentCustomFields
              moduleKey="documents"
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
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}