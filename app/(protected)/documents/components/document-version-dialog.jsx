
"use client";

import { useEffect, useState } from "react";
import { FilePlus2, Info, X } from "lucide-react";
import { toast } from "sonner";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogBody,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Alert,
    AlertIcon,
    AlertTitle,
} from "@/components/ui/alert";

import { apiFetch } from "@/lib/api";

import DocumentCustomFields from "./import-custom-fields";

import {
    DateField,
    PaginatedSearchSelect,
    UrlField,
    getUrlError,
} from "./document-add-dialog";

const MAX_FILES = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const API_URL = "/api/documents";

const emptyVersionForm = {
    documentNumber: "",
    versionDocumentUrl: "",
    documentDescription: "",
    issueDate: "",
    validUntil: "",
    isLifetime: false,
};

const showSuccessToast = (message) =>
    toast.custom(
        () => (
            <Alert variant="mono" icon="success" close={false}>
                <AlertIcon>
                    <RiCheckboxCircleFill />
                </AlertIcon>
                <AlertTitle>{message}</AlertTitle>
            </Alert>
        ),
        { position: "top-center" }
    );

const showErrorToast = (message) =>
    toast.custom(
        (t) => (
            <Alert
                variant="mono"
                icon="destructive"
                close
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

const formatValidUntil = (item) => {
    if (item?.isLifetime) return "Lifetime";
    if (!item?.validUntil) return "-";

    const date = new Date(item.validUntil);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });
};

const DocumentVersionDialog = ({
    open,
    documentItem,
    closeDialog,
    onSuccess,
}) => {
    const [form, setForm] = useState(emptyVersionForm);

    const [files, setFiles] = useState([]);
    const [loading, setLoading] = useState(false);
    const [urlError, setUrlError] = useState("");

    const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
    const [customFields, setCustomFields] = useState({});

    const currentLifetime = Boolean(documentItem?.isLifetime);

    const currentValidUntil = currentLifetime
        ? ""
        : toDateInput(documentItem?.validUntil);

    const tags = Array.isArray(documentItem?.tags)
        ? documentItem.tags
        : [];

    const currentCustomFields = parseObject(documentItem?.customFields);

    const minValidUntil =
        [currentValidUntil, form.issueDate]
            .filter(Boolean)
            .sort()
            .pop() || undefined;

    useEffect(() => {
        if (!open || !documentItem) return;

        setForm({
            ...emptyVersionForm,
            // A lifetime document must remain lifetime when renewed.
            isLifetime: Boolean(documentItem.isLifetime),
        });

        setFiles([]);
        setUrlError("");
        setCustomFields(parseObject(documentItem.customFields));
        setCustomFieldDefinitions([]);
    }, [open, documentItem]);

    const updateField = (field, value) => {
        setForm((previous) => {
            const updated = {
                ...previous,
                [field]: value,
            };

            if (field === "isLifetime" && value) {
                updated.validUntil = "";
            }

            return updated;
        });

        if (field === "versionDocumentUrl") {
            setUrlError("");
        }
    };

    const handleClose = () => {
        if (loading) return;

        setForm(emptyVersionForm);
        setFiles([]);
        setUrlError("");
        setCustomFields({});
        setCustomFieldDefinitions([]);

        closeDialog?.();
    };

    const handleSubmit = async () => {
        if (loading || !documentItem?.id) return;

        if (!form.documentNumber.trim()) {
            showErrorToast("Document number is required.");
            return;
        }

        const nextUrlError = getUrlError(form.versionDocumentUrl);

        if (nextUrlError) {
            setUrlError(nextUrlError);
            showErrorToast(nextUrlError);
            return;
        }

        if (files.length > MAX_FILES) {
            showErrorToast(`You can attach up to ${MAX_FILES} files.`);
            return;
        }

        if (!form.isLifetime && form.validUntil) {
            // Check against the previous version's Valid Until
            if (
                currentValidUntil &&
                form.validUntil < currentValidUntil
            ) {
                showErrorToast(
                    "Valid Until cannot be earlier than the previous version's Valid Until."
                );
                return;
            }

            // Check against Issue Date only when Issue Date is selected
            if (
                form.issueDate &&
                form.validUntil < form.issueDate
            ) {
                showErrorToast(
                    "Valid Until cannot be earlier than Issue Date."
                );
                return;
            }
        }

        try {
            setLoading(true);

            const formData = new FormData();

            formData.append(
                "data",
                JSON.stringify({
                    action: "addVersion",
                    documentId: documentItem.id,
                    documentNumber: form.documentNumber.trim(),
                    versionDocumentUrl:
                        form.versionDocumentUrl.trim() || null,
                    documentDescription:
                        form.documentDescription.trim(),
                    issueDate: form.issueDate || null,
                    validUntil: form.isLifetime
                        ? null
                        : form.validUntil,
                    isLifetime: form.isLifetime,
                })
            );

            files.forEach((file) => {
                formData.append("attachments", file);
            });

            const response = await apiFetch(API_URL, {
                method: "POST",
                body: formData,
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Failed to add version."
                );
            }

            showSuccessToast(
                result.message || "New version added successfully."
            );

            setForm(emptyVersionForm);
            setFiles([]);
            closeDialog?.();

            await onSuccess?.(result.data || documentItem);
        } catch (error) {
            console.error("ADD VERSION ERROR:", error);

            showErrorToast(
                error.message || "Failed to add version."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => {
                if (!value && !loading) {
                    handleClose();
                }
            }}
        >
            <DialogContent
                className="mx-auto flex w-[calc(100%-2rem)] max-h-[90vh] max-w-6xl flex-col gap-0 overflow-y-auto px-4 sm:px-6 lg:px-8"
                variant="fullscreen"
            >
                <DialogHeader>
                    <DialogTitle>Add Version</DialogTitle>
                </DialogHeader>

                <DialogBody className="space-y-6">
                    {/* INFO */}
                    <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
                        <Info className="mt-0.5 size-4 shrink-0" />
                        <p>
                            Document details and additional information are
                            carried forward from the existing document.
                            Only the new version details need to be entered.
                        </p>
                    </div>

                    {/* DOCUMENT DETAILS - READ ONLY */}
                    <div className="space-y-4">
                        <div className="border-b pb-2">
                            <h3 className="text-base font-semibold">
                                Document Details
                            </h3>

                            <p className="text-sm text-muted-foreground">
                                Existing document information.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                            {/* CATEGORY */}
                            <div>
                                <label className="mb-2 block text-sm font-medium">
                                    Document Category
                                </label>

                                <PaginatedSearchSelect
                                    endpoint="/api/documents?type=categories"
                                    value={documentItem?.categoryId || ""}
                                    onChange={() => { }}
                                    placeholder="Select Document Category"
                                    searchPlaceholder="Search document category..."
                                    selectedLabel={documentItem?.categoryName || ""}
                                    disabled
                                    getLabel={(category) =>
                                        category.parentName
                                            ? `${category.parentName} / ${category.groupName}`
                                            : category.groupName
                                    }
                                />
                            </div>

                            {/* TITLE */}
                            <div>
                                <label className="mb-2 block text-sm font-medium">
                                    Title
                                </label>

                                <Input
                                    value={documentItem?.documentTitle || ""}
                                    readOnly
                                    className="cursor-not-allowed"
                                />
                            </div>

                            {/* DOCUMENT URL */}
                            <UrlField
                                label="Document URL"
                                value={documentItem?.documentUrl || ""}
                                onChange={() => { }}
                                readOnly
                            />

                            {/* DESCRIPTION */}
                            <div className="md:col-span-2 xl:col-span-4">
                                <label className="mb-2 block text-sm font-medium">
                                    Description
                                </label>

                                <Textarea
                                    rows={2}
                                    value={documentItem?.description || ""}
                                    readOnly
                                    className="cursor-not-allowed"
                                />
                            </div>
                        </div>
                    </div>

                    {/* NEW VERSION - EDITABLE */}
                    <div className="space-y-4 border-t pt-5">
                        <div>
                            <h3 className="text-base font-semibold">
                                New Version
                            </h3>

                            <p className="text-sm text-muted-foreground">
                                Enter the details for the new version.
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
                                    disabled={loading}
                                    onChange={(event) =>
                                        updateField(
                                            "documentNumber",
                                            event.target.value
                                        )
                                    }
                                />
                            </div>

                            {/* VERSION URL */}
                            <UrlField
                                label="Document URL"
                                value={form.versionDocumentUrl}
                                onChange={(value) =>
                                    updateField("versionDocumentUrl", value)
                                }
                                error={urlError}
                                disabled={loading}
                            />

                            {/* ISSUE DATE */}
                            <DateField
                                label="Issue Date"
                                value={form.issueDate}
                                onChange={(value) =>
                                    updateField("issueDate", value)
                                }
                                disabled={loading}
                            />

                            {/* VALID UNTIL */}
                            <div>
                                <DateField
                                    label="Valid Until"
                                    required={false}
                                    value={form.validUntil}
                                    onChange={(value) =>
                                        updateField("validUntil", value)
                                    }
                                    disabled={loading || form.isLifetime}
                                    disabledDates={
                                        minValidUntil
                                            ? {
                                                before: parseDateValue(minValidUntil),
                                            }
                                            : undefined
                                    }
                                />

                                <div className="mt-3">
                                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                                        <Checkbox
                                            checked={form.isLifetime}
                                            disabled={loading || currentLifetime}
                                            onCheckedChange={(checked) =>
                                                updateField(
                                                    "isLifetime",
                                                    checked === true
                                                )
                                            }
                                        />
                                        Lifetime
                                    </label>

                                    {currentLifetime && (
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            The current version is lifetime,
                                            so the new version must also be lifetime.
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* DOCUMENT DESCRIPTION */}
                            <div className="md:col-span-2 xl:col-span-4">
                                <label className="mb-2 block text-sm font-medium">
                                    Document Description
                                </label>

                                <Textarea
                                    rows={3}
                                    value={form.documentDescription}
                                    placeholder="Enter document description"
                                    disabled={loading}
                                    onChange={(event) =>
                                        updateField(
                                            "documentDescription",
                                            event.target.value
                                        )
                                    }
                                />
                            </div>

                            {/* ATTACHMENTS */}
                            <div className="md:col-span-2 xl:col-span-4">
                                <FileUpload
                                    value={files}
                                    onFilesChange={setFiles}
                                    existingFiles={[]}
                                    onExistingFilesChange={() => { }}
                                    maxFiles={MAX_FILES}
                                    maxSize={MAX_FILE_SIZE}
                                    accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                                    multiple
                                    label="Attachments"
                                    description="Drag and drop files here or browse"
                                    disabled={loading}
                                />
                            </div>
                        </div>
                    </div>

                    {/* ADDITIONAL DETAILS - READ ONLY */}
                    <div className="space-y-4 border-t pt-5">
                        <h3 className="text-base font-semibold">
                            Additional Details
                        </h3>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                            {/* TAGS */}
                            <div className="md:col-span-2">
                                <label className="mb-2 block text-sm font-medium">
                                    Tags
                                </label>

                                <div className="min-h-10 rounded-md border bg-muted/30 p-2">
                                    {tags.length > 0 ? (
                                        <div className="flex flex-wrap gap-2">
                                            {tags.map((tag) => (
                                                <Badge
                                                    key={tag}
                                                    variant="secondary"
                                                >
                                                    {tag}
                                                </Badge>
                                            ))}
                                        </div>
                                    ) : (
                                        <span className="text-sm text-muted-foreground">
                                            No tags
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* STATUS */}
                            <div>
                                <label className="mb-2 block text-sm font-medium">
                                    Status
                                </label>

                                <Select
                                    value={
                                        documentItem?.status === false
                                            ? "false"
                                            : "true"
                                    }
                                    disabled
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>

                                    <SelectContent>
                                        <SelectItem value="true">
                                            Active
                                        </SelectItem>
                                        <SelectItem value="false">
                                            Inactive
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>

                    {/* CUSTOM FIELDS - READ ONLY */}
                    <div className="space-y-4 border-t pt-5">
                        <div>
                            <h3 className="text-base font-semibold">
                                Custom Fields
                            </h3>

                            <p className="text-sm text-muted-foreground">
                                Existing additional document information.
                            </p>
                        </div>

                        <DocumentCustomFields
                            moduleKey="documents"
                            values={customFields}
                            onChange={() => { }}
                            onFieldsLoaded={(loadedFields) => {
                                setCustomFieldDefinitions(loadedFields);
                            }}
                            disabled
                        />
                    </div>
                </DialogBody>

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleClose}
                        disabled={loading}
                    >
                        Cancel
                    </Button>

                    <Button
                        type="button"
                        onClick={handleSubmit}
                        disabled={loading}
                    >
                        <FilePlus2 className="mr-2 size-4" />
                        {loading ? "Saving..." : "Add Version"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default DocumentVersionDialog;
