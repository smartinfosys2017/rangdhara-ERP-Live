"use client";

import { useQuery } from "@tanstack/react-query";
import {
    Calendar,
    CheckCircle,
    FileText,
    Layers,
    Link2,
    Paperclip,
    Settings2,
    Tag,
    XCircle,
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
import { ScrollArea } from "@/components/ui/scroll-area";

import { apiFetch } from "@/lib/api";

import DocumentVersionsSection, {
    AttachmentLinks,
    VERSIONS_QUERY_KEY,
    formatDate,
    toArray,
} from "./document-versions-section";

const API_URL = "/api/documents";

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

const getSavedFileName = (file) => {
    const path = file?.path || file?.url || "";

    return path.split(/[\\/]/).pop() || file?.name || "-";
};

// =======================================================
// COMPONENT
// =======================================================

export default function DocumentViewDialog({
    open,
    closeDialog,
    DocumentItem,
    onChanged,
}) {

    const { data: versions = [] } = useQuery({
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

    // Attachments of the current version.
    const currentVersion =
        versions.find((version) => version.isCurrent) || versions[0] || null;

    // Show attachments from the current version only.
    const attachments = currentVersion
        ? toArray(currentVersion.attachments)
        : toArray(DocumentItem?.attachments);

    const tags = toArray(DocumentItem?.tags);
    const customFields = parseCustomFields(DocumentItem?.customFields);
    const customFieldKeys = Object.keys(customFields);

    if (!DocumentItem) return null;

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
                            <DocumentVersionsSection
                                documentId={DocumentItem.id}
                                documentTitle={DocumentItem.documentTitle}
                                categoryName={DocumentItem.categoryName}
                                onChanged={onChanged}
                                mode="view"
                            />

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
        </>
    );
}