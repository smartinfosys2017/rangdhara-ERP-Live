"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
    Calendar,
    CheckCircle,
    Ellipsis,
    Eye,
    EyeOff,
    FileText,
    Layers,
    Link2,
    Paperclip,
    Pencil,
    Settings2,
    Tag,
    Trash2,
    XCircle,
    History,
} from "lucide-react";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogBody,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { FileUpload } from "@/components/ui/file-upload";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";

import {
    DateField,
    UrlField,
    getUrlError,
} from "./document-add-dialog";

const API_URL = "/api/documents";
const VERSIONS_QUERY_KEY = "document-versions";
const MAX_FILES = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

// =======================================================
// HELPERS
// =======================================================

const formatDate = (value) => {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
};

const toDateInput = (value) => {
    if (!value) return "";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? ""
        : date.toISOString().slice(0, 10);
};

const parseDateValue = (value) =>
    value
        ? new Date(`${String(value).slice(0, 10)}T00:00:00`)
        : undefined;

const toArray = (value) => (Array.isArray(value) ? value : []);

// The version that comes right before the given one (highest lower
// version number). Returns null for the first version.
const getPreviousVersion = (version, versions) => {
    if (!version) return null;

    return (
        toArray(versions)
            .filter(
                (record) =>
                    String(record.id) !== String(version.id) &&
                    Number(record.versionNumber) < Number(version.versionNumber)
            )
            .sort(
                (a, b) => Number(b.versionNumber) - Number(a.versionNumber)
            )[0] || null
    );
};

const parseCustomFields = (value) => {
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

const formatCustomFieldLabel = (key) =>
    String(key)
        .replace(/([A-Z])/g, " $1")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "object") return JSON.stringify(value);

    return String(value);
};

const getExpiryState = (item) => {
    if (!item || item.isLifetime || !item.validUntil) return null;

    const end = new Date(item.validUntil);

    if (Number.isNaN(end.getTime())) return null;

    end.setHours(23, 59, 59, 999);

    const days = Math.ceil((end.getTime() - Date.now()) / 86400000);

    if (days < 0) {
        return { label: "Expired", className: "border-red-300 text-red-600" };
    }

    if (days <= 30) {
        return {
            label: `${days}d left`,
            className: "border-amber-300 text-amber-600",
        };
    }

    return null;
};

const UrlLink = ({ href }) => {
    if (!href) return <span>-</span>;

    return (
        <a
            href={href}
            target="_blank"
            rel="noreferrer"
            title={href}
            className="block max-w-[200px] truncate text-primary underline"
        >
            {href}
        </a>
    );
};

const AttachmentLinks = ({ files }) => {
    const list = toArray(files);

    if (!list.length) {
        return <p className="text-sm text-muted-foreground">No attachments.</p>;
    }

    return (
        <div className="flex flex-col gap-1">
            {list.map((file) => (
                <a
                    key={file.id || file.url}
                    href={file.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 truncate text-sm text-primary underline"
                >
                    <Paperclip className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{file.name || "File"}</span>
                </a>
            ))}
        </div>
    );
};

// =======================================================
// EDIT VERSION DIALOG
// =======================================================

const buildVersionForm = (version) => ({
    documentNumber: version?.documentNumber || "",
    versionDocumentUrl: version?.documentUrl || "",
    documentDescription: version?.documentDescription || "",
    issueDate: toDateInput(version?.issueDate),
    validUntil: version?.isLifetime ? "" : toDateInput(version?.validUntil),
    isLifetime: Boolean(version?.isLifetime),
});

const VersionEditDialog = ({ open, version, versions = [], closeDialog, onSuccess }) => {
    const [form, setForm] = useState(buildVersionForm(null));
    const [existingAttachments, setExistingAttachments] = useState([]);
    const [newFiles, setNewFiles] = useState([]);
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open || !version) return;

        setForm(buildVersionForm(version));
        setExistingAttachments(toArray(version.attachments));
        setNewFiles([]);
        setErrors({});
    }, [open, version]);

    // Valid until of the previous version (empty when there is no
    // previous version or it is a lifetime version).
    const previousVersion = useMemo(
        () => getPreviousVersion(version, versions),
        [version, versions]
    );

    const previousValidUntil =
        previousVersion && !previousVersion.isLifetime
            ? toDateInput(previousVersion.validUntil)
            : "";

    // Valid until cannot be earlier than the issue date of this
    // version, or the valid until date of the previous version.
    const minValidUntil =
        [form.issueDate, previousValidUntil].filter(Boolean).sort().pop() || "";
    const minValidUntilDate = minValidUntil
        ? parseDateValue(minValidUntil)
        : undefined;

    if (minValidUntilDate) {
        minValidUntilDate.setDate(minValidUntilDate.getDate() + 1);
    }
    const updateField = (field, value) => {
        setForm((previous) => {
            const updated = { ...previous, [field]: value };

            if (field === "isLifetime" && value) updated.validUntil = "";

            return updated;
        });

        setErrors((previous) => ({
            ...previous,
            [field]: "",
            ...(field === "isLifetime" ? { validUntil: "" } : {}),
            ...(field === "issueDate" ? { validUntil: "" } : {}),
        }));
    };

    const validate = () => {
        const next = {};
        const documentNumber = form.documentNumber.trim();

        if (!documentNumber) {
            next.documentNumber = "Document number is required.";
        } else if (documentNumber.length > 100) {
            next.documentNumber = "Document number must not exceed 100 characters.";
        }

        const urlError = getUrlError(form.versionDocumentUrl);
        if (urlError) next.versionDocumentUrl = urlError;

        if (form.isLifetime && !form.issueDate) {
            next.issueDate = "Issue date is required when Lifetime is selected.";
        }
        
        if (!form.isLifetime && form.validUntil) {
            if (form.issueDate && form.validUntil < form.issueDate) {
                next.validUntil =
                    "Valid until cannot be earlier than the issue date.";
            } else if (
                previousValidUntil &&
                form.validUntil <= previousValidUntil
            ) {
                next.validUntil = `Valid until must be later than the previous version's valid until date (${formatDate(
                    previousValidUntil
                )}).`;
            }
        }

        setErrors(next);

        if (Object.keys(next).length) {
            toast.error("Please check the required fields.");
            return false;
        }

        return true;
    };

    const handleSave = async () => {
        if (saving || !version?.id || !validate()) return;

        if (existingAttachments.length + newFiles.length > MAX_FILES) {
            toast.error(`You can attach up to ${MAX_FILES} files.`);
            return;
        }

        const formData = new FormData();

        formData.append(
            "data",
            JSON.stringify({
                action: "editVersion",
                id: version.documentId, // Parent Document ID required by PUT API
                versionId: version.id,  // Specific DocumentVersion ID
                documentNumber: form.documentNumber.trim(),
                versionDocumentUrl: form.versionDocumentUrl.trim(),
                documentDescription: form.documentDescription.trim() || null,
                issueDate: form.issueDate || null,
                validUntil: form.isLifetime ? null : form.validUntil || null,
                isLifetime: form.isLifetime,
                existingAttachments,
            })
        );

        newFiles.forEach((file) => formData.append("attachments", file));

        try {
            setSaving(true);

            const response = await apiFetch(API_URL, {
                method: "PUT",
                body: formData,
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to update version.");
            }

            toast.success(`Version ${version.documentNumber} updated.`);
            closeDialog();
            await onSuccess?.(result.data);
        } catch (error) {
            console.error("EDIT VERSION ERROR", error);
            toast.error(error.message || "Failed to update version.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(value) => !value && !saving && closeDialog()}
        >
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>
                        Edit Version
                        {/* {version?.isCurrent ? " (Current)" : ""} */}
                    </DialogTitle>
                    <DialogDescription>
                        Correct the details and attachments of this version.
                    </DialogDescription>
                </DialogHeader>

                <DialogBody className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label className="mb-2 block text-sm font-medium">
                                Document Number
                                <span className="text-destructive"> *</span>
                            </label>
                            <Input
                                value={form.documentNumber}
                                maxLength={100}
                                disabled={saving}
                                placeholder="Enter document number"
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

                        <UrlField
                            label="Document URL"
                            value={form.versionDocumentUrl}
                            onChange={(value) => updateField("versionDocumentUrl", value)}
                            error={errors.versionDocumentUrl}
                            disabled={saving}
                        />

                        <DateField
                            label="Issue Date"
                            value={form.issueDate}
                            onChange={(value) => updateField("issueDate", value)}
                            error={errors.issueDate}
                            disabled={saving}
                        />

                        <div>
                            <DateField
                                label="Valid Until"
                                required={false}
                                value={form.validUntil}
                                onChange={(value) => updateField("validUntil", value)}
                                error={errors.validUntil}
                                disabled={saving || form.isLifetime}
                                disabledDates={
                                    minValidUntilDate
                                        ? { before: minValidUntilDate }
                                        : undefined
                                }
                            />

                            {!form.isLifetime && previousValidUntil && (
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Previous version is valid until{" "}
                                    {formatDate(previousValidUntil)}.
                                </p>
                            )}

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
                    </div>

                    <div>
                        <label className="mb-2 block text-sm font-medium">
                            Document Description
                        </label>
                        <Textarea
                            rows={3}
                            value={form.documentDescription}
                            disabled={saving}
                            placeholder="Enter document description"
                            onChange={(e) =>
                                updateField("documentDescription", e.target.value)
                            }
                        />
                    </div>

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
                </DialogBody>

                <DialogFooter className="gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={closeDialog}
                        disabled={saving}
                    >
                        Cancel
                    </Button>

                    <Button type="button" onClick={handleSave} disabled={saving}>
                        {saving ? "Saving..." : "Save Changes"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

// =======================================================
// DELETE VERSION CONFIRMATION
// =======================================================

const VersionDeleteDialog = ({ open, version, loading, onConfirm, closeDialog }) => (
    <Dialog
        open={open}
        onOpenChange={(value) => !value && !loading && closeDialog()}
    >
        <DialogContent className="sm:max-w-md">
            <DialogHeader>
                <DialogTitle>Delete Version</DialogTitle>
                <DialogDescription>
                    Delete version v{version?.versionNumber}
                    {version?.documentNumber ? ` (${version.documentNumber})` : ""}? Its
                    attachments will be removed permanently.
                    {version?.isCurrent
                        ? " The latest remaining version will become the current version."
                        : ""}
                </DialogDescription>
            </DialogHeader>

            <DialogFooter className="gap-2">
                <Button
                    type="button"
                    variant="outline"
                    onClick={closeDialog}
                    disabled={loading}
                >
                    Cancel
                </Button>

                <Button
                    type="button"
                    variant="destructive"
                    onClick={onConfirm}
                    disabled={loading}
                >
                    <Trash2 className="mr-2 size-4" />
                    {loading ? "Deleting..." : "Delete"}
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
);

// =======================================================
// COMPONENT
//
// Props:
//   open, closeDialog
//   DocumentItem -> a row from the documents list
//   onChanged()  -> called after a version is edited or deleted so the
//                   parent list can refresh
// =======================================================

export default function DocumentViewDialog({
    open,
    closeDialog,
    DocumentItem,
    onChanged,
}) {
    const queryClient = useQueryClient();
    const { data: session } = useSession();

    const userPermissions = useMemo(
        () => session?.user?.permissions || [],
        [session?.user?.permissions]
    );

    const canEdit =
        can("documents.edit", userPermissions) ||
        can("documents.manage", userPermissions);
    const canDelete = can("documents.delete", userPermissions);

    const [expandedId, setExpandedId] = useState(null);
    const [editVersion, setEditVersion] = useState(null);
    const [deleteVersion, setDeleteVersion] = useState(null);
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        if (!open) {
            setExpandedId(null);
            setEditVersion(null);
            setDeleteVersion(null);
        }
    }, [open]);

    const { data: versions = [], isLoading } = useQuery({
        queryKey: [VERSIONS_QUERY_KEY, DocumentItem?.id],
        enabled: Boolean(open && DocumentItem?.id),
        staleTime: 0,
        queryFn: async () => {
            const response = await apiFetch(
                `${API_URL}?type=versions&documentId=${encodeURIComponent(DocumentItem.id)}`
            );
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to load versions");
            }

            return result.data || [];
        },
    });

    const currentVersion =
        versions.find((version) => version.isCurrent) || versions[0] || null;

    // Attachments of the current version.
    const attachments = currentVersion
        ? toArray(currentVersion.attachments)
        : toArray(DocumentItem?.attachments);

    const tags = toArray(DocumentItem?.tags);
    const customFields = parseCustomFields(DocumentItem?.customFields);
    const customFieldKeys = Object.keys(customFields);

    const afterChange = async () => {
        await queryClient.invalidateQueries({ queryKey: [VERSIONS_QUERY_KEY] });
        await onChanged?.();
    };

    const handleDeleteConfirm = async () => {
        if (!deleteVersion?.id) return;

        try {
            setDeleting(true);

            const response = await apiFetch(API_URL, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ versionId: deleteVersion.id }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to delete version.");
            }

            toast.success(result.message || "Version deleted.");
            setDeleteVersion(null);
            setExpandedId(null);
            await afterChange();
        } catch (error) {
            console.error("DELETE VERSION ERROR", error);
            toast.error(error.message || "Failed to delete version.");
        } finally {
            setDeleting(false);
        }
    };

    if (!DocumentItem) return null;

    const onlyOneVersion = versions.length <= 1;

    return (
        <>
            <Dialog
                open={open}
                onOpenChange={(value) => {
                    if (!value) closeDialog?.();
                }}
            >
                <DialogContent
                    className="mx-auto flex w-[calc(100%-2rem)] max-w-5xl max-h-[90vh] flex-col gap-0 overflow-hidden px-4 sm:px-6 md:px-10"
                    variant="fullscreen"
                >
                    <DialogHeader>
                        <DialogTitle>Document Details</DialogTitle>

                        <DialogDescription>
                            View complete document information and its versions.
                        </DialogDescription>
                    </DialogHeader>

                    <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
                        <DialogBody className="space-y-6">
                            {/* CATEGORY */}
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex items-center gap-2 font-semibold">
                                        <Layers className="h-4 w-4" />
                                        Document Category
                                    </div>

                                    <p className="text-sm">{DocumentItem.categoryName || "-"}</p>
                                </div>

                                {/* TITLE + URL */}

                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex items-center gap-2 font-semibold">
                                        <FileText className="h-4 w-4" />
                                        Title
                                    </div>

                                    <p className="break-words text-sm">
                                        {DocumentItem.documentTitle || "-"}
                                    </p>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex items-center gap-2 font-semibold">
                                        <Link2 className="h-4 w-4" />
                                        Document URL
                                    </div>

                                    {DocumentItem.documentUrl ? (
                                        <a
                                            href={DocumentItem.documentUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="break-all text-sm text-primary underline"
                                        >
                                            {DocumentItem.documentUrl}
                                        </a>
                                    ) : (
                                        <p className="text-sm">-</p>
                                    )}
                                </div>


                                {/* DESCRIPTION */}
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex items-center gap-2 font-semibold">
                                        <FileText className="h-4 w-4" />
                                        Description
                                    </div>

                                    <p className="whitespace-pre-wrap text-sm">
                                        {DocumentItem.description || "-"}
                                    </p>
                                </div>
                            </div>
                            {/* VERSIONS */}
                            <div className="rounded-lg border">
                                <div className="flex items-center justify-between gap-2 border-b p-4">
                                    <div className="flex items-center gap-2 font-semibold">
                                        <History className="h-4 w-4" />
                                        Versions
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[820px] border-collapse text-sm">
                                        <thead>
                                            <tr className="border-b bg-muted/40 text-left">
                                                <th className="p-3 font-medium">Document No</th>
                                                <th className="p-3 font-medium">Document URL</th>
                                                <th className="p-3 font-medium">Document Description</th>
                                                <th className="p-3 font-medium">Issue Date</th>
                                                <th className="p-3 font-medium">Valid Until</th>
                                                {!currentVersion?.isLifetime && (<th className="p-3 text-right font-medium">Action</th>)}
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {isLoading ? (
                                                <tr>
                                                    <td
                                                        colSpan={6}
                                                        className="p-4 text-center text-muted-foreground"
                                                    >
                                                        Loading versions...
                                                    </td>
                                                </tr>
                                            ) : versions.length === 0 ? (
                                                <tr>
                                                    <td
                                                        colSpan={6}
                                                        className="p-4 text-center text-muted-foreground"
                                                    >
                                                        No versions found.
                                                    </td>
                                                </tr>
                                            ) : (
                                                versions.map((version) => {
                                                    const expiry = getExpiryState(version);
                                                    const expanded = expandedId === version.id;

                                                    return (
                                                        <Fragment key={version.id}>
                                                            <tr className="border-b align-top">
                                                                <td className="p-3">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <span className="font-medium">
                                                                            {version.documentNumber || "-"}
                                                                        </span>
                                                                    </div>
                                                                </td>

                                                                <td className="p-3">
                                                                    <UrlLink href={version.documentUrl} />
                                                                </td>

                                                                <td className="max-w-[220px] p-3">
                                                                    <span
                                                                        className="block truncate"
                                                                        title={version.documentDescription || ""}
                                                                    >
                                                                        {version.documentDescription || "-"}
                                                                    </span>
                                                                </td>

                                                                <td className="whitespace-nowrap p-3">
                                                                    {formatDate(version.issueDate)}
                                                                </td>

                                                                <td className="p-3">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <span className="whitespace-nowrap">
                                                                            {version.isLifetime
                                                                                ? "Lifetime"
                                                                                : formatDate(version.validUntil)}
                                                                        </span>

                                                                        {version.isLifetime && (
                                                                            <Badge variant="outline">Lifetime</Badge>
                                                                        )}

                                                                        {expiry && (
                                                                            <Badge
                                                                                variant="outline"
                                                                                className={expiry.className}
                                                                            >
                                                                                {expiry.label}
                                                                            </Badge>
                                                                        )}
                                                                    </div>
                                                                </td>

                                                                {!version.isLifetime && (
                                                                    <td className="p-3 text-right">
                                                                        <DropdownMenu>
                                                                            <DropdownMenuTrigger asChild>
                                                                                <Button
                                                                                    type="button"
                                                                                    mode="icon"
                                                                                    variant="ghost"
                                                                                    aria-label={`Actions for version ${version.versionNumber}`}
                                                                                >
                                                                                    <Ellipsis />
                                                                                </Button>
                                                                            </DropdownMenuTrigger>

                                                                            <DropdownMenuContent align="end">
                                                                                <DropdownMenuItem
                                                                                    onClick={() =>
                                                                                        setExpandedId(expanded ? null : version.id)
                                                                                    }
                                                                                >
                                                                                    {expanded ? (
                                                                                        <EyeOff className="mr-2 size-4" />
                                                                                    ) : (
                                                                                        <Eye className="mr-2 size-4" />
                                                                                    )}
                                                                                    {expanded ? "Hide" : "View"}
                                                                                </DropdownMenuItem>

                                                                                {canEdit && (
                                                                                    <DropdownMenuItem
                                                                                        onClick={() => setEditVersion(version)}
                                                                                    >
                                                                                        <Pencil className="mr-2 size-4" />
                                                                                        Edit
                                                                                    </DropdownMenuItem>
                                                                                )}

                                                                                {canDelete && (
                                                                                    <>
                                                                                        <DropdownMenuSeparator />
                                                                                        <DropdownMenuItem
                                                                                            className="text-destructive"
                                                                                            disabled={onlyOneVersion}
                                                                                            onClick={() => setDeleteVersion(version)}
                                                                                        >
                                                                                            <Trash2 className="mr-2 size-4" />
                                                                                            Delete
                                                                                        </DropdownMenuItem>
                                                                                    </>
                                                                                )}
                                                                            </DropdownMenuContent>
                                                                        </DropdownMenu>
                                                                    </td>
                                                                )}
                                                            </tr>

                                                            {expanded && (
                                                                <tr className="border-b bg-muted/20">
                                                                    <td colSpan={6} className="p-4">
                                                                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                                                            <div>
                                                                                <p className="mb-1 text-xs font-medium text-muted-foreground">
                                                                                    Document Description
                                                                                </p>
                                                                                <p className="whitespace-pre-wrap text-sm">
                                                                                    {version.documentDescription || "-"}
                                                                                </p>
                                                                            </div>

                                                                            <div>
                                                                                <p className="mb-1 text-xs font-medium text-muted-foreground">
                                                                                    Attachments
                                                                                </p>
                                                                                <AttachmentLinks
                                                                                    files={version.attachments}
                                                                                />
                                                                            </div>

                                                                            <div>
                                                                                <p className="mb-1 text-xs font-medium text-muted-foreground">
                                                                                    Created
                                                                                </p>
                                                                                <p className="text-sm">
                                                                                    {formatDate(version.createdAt)}
                                                                                    {version.createdByName
                                                                                        ? ` · ${version.createdByName}`
                                                                                        : ""}
                                                                                </p>
                                                                            </div>

                                                                            <div>
                                                                                <p className="mb-1 text-xs font-medium text-muted-foreground">
                                                                                    Updated
                                                                                </p>
                                                                                <p className="text-sm">
                                                                                    {formatDate(version.updatedAt)}
                                                                                    {version.updatedByName
                                                                                        ? ` · ${version.updatedByName}`
                                                                                        : ""}
                                                                                </p>
                                                                            </div>
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            )}
                                                        </Fragment>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                {onlyOneVersion && versions.length === 1 && canDelete && (
                                    <p className="border-t p-3 text-xs text-muted-foreground">
                                        The only version of a document cannot be deleted.
                                    </p>
                                )}
                            </div>

                            {/* ATTACHMENTS (current version) */}
                            <div className="rounded-lg border p-4">
                                <div className="mb-2 flex items-center gap-2 font-semibold">
                                    <Paperclip className="h-4 w-4" />
                                    Attachments
                                </div>

                                <AttachmentLinks files={attachments} />
                            </div>

                            {/* TAGS */}
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex items-center gap-2 font-semibold">
                                        <Tag className="h-4 w-4" />
                                        Tags
                                    </div>

                                    {tags.length ? (
                                        <div className="flex flex-wrap gap-2">
                                            {tags.map((tag, index) => (
                                                <Badge key={`${tag}-${index}`} variant="secondary">
                                                    {tag}
                                                </Badge>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-sm">-</p>
                                    )}
                                </div>

                                {/* STATUS */}
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex items-center gap-2 font-semibold">
                                        {DocumentItem.status ? (
                                            <CheckCircle className="h-4 w-4 text-green-600" />
                                        ) : (
                                            <XCircle className="h-4 w-4 text-red-600" />
                                        )}
                                        Status
                                    </div>

                                    <p className="text-sm">
                                        {DocumentItem.status ? "Active" : "Inactive"}
                                    </p>
                                </div>
                            </div>
                            {/* CUSTOM FIELDS */}
                            <div className="rounded-lg border p-4">
                                <div className="mb-3 flex items-center gap-2 font-semibold">
                                    <Settings2 className="h-4 w-4" />
                                    Custom Fields
                                </div>

                                {customFieldKeys.length ? (
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        {customFieldKeys.map((key) => (
                                            <div key={key}>
                                                <p className="mb-1 text-xs font-medium text-muted-foreground">
                                                    {formatCustomFieldLabel(key)}
                                                </p>
                                                <p className="break-words text-sm">
                                                    {formatCustomFieldValue(customFields[key])}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-sm">-</p>
                                )}
                            </div>

                            {/* DATES */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex gap-2 font-semibold">
                                        <Calendar className="h-4 w-4" />
                                        Created Date
                                    </div>

                                    <p className="text-sm">
                                        {formatDate(DocumentItem.createdAt)}
                                    </p>
                                </div>

                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex gap-2 font-semibold">
                                        <Calendar className="h-4 w-4" />
                                        Created By
                                    </div>
                                    <p className="text-sm">
                                        {DocumentItem.createdByName || "-"}
                                    </p>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex gap-2 font-semibold">
                                        <Calendar className="h-4 w-4" />
                                        Updated Date
                                    </div>
                                    <p className="text-sm">
                                        {formatDate(DocumentItem.updatedAt)}
                                    </p>
                                </div>
                                <div className="rounded-lg border p-4">
                                    <div className="mb-2 flex gap-2 font-semibold">
                                        <Calendar className="h-4 w-4" />
                                        Updated By
                                    </div>
                                    <p className="text-sm">
                                        {DocumentItem.updatedByName || "-"}
                                    </p>
                                </div>
                            </div>

                            {/* ID */}
                            <div className="rounded-lg border p-4">
                                <b>ID</b>

                                <p className="mt-2 break-all text-sm">
                                    {DocumentItem.id || "-"}
                                </p>
                            </div>
                        </DialogBody>
                    </ScrollArea>

                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={closeDialog}>
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <VersionEditDialog
                open={Boolean(editVersion)}
                version={editVersion}
                versions={versions}
                closeDialog={() => setEditVersion(null)}
                onSuccess={afterChange}
            />

            <VersionDeleteDialog
                open={Boolean(deleteVersion)}
                version={deleteVersion}
                loading={deleting}
                onConfirm={handleDeleteConfirm}
                closeDialog={() => setDeleteVersion(null)}
            />
        </>
    );
}