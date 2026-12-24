"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
    Dialog, DialogBody, DialogContent, DialogDescription,
    DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { apiFetch } from "@/lib/api";
import {
    DEFAULT_REMINDER, fromReminderRecord, validateReminder,
} from "@/lib/document/document-reminder";
import DocumentReminderSection from "./document-reminder-section";
import { VERSIONS_QUERY_KEY, formatDate } from "./document-versions-section";

const emptyReminder = () => ({ ...DEFAULT_REMINDER, enabled: true });

export default function DocumentReminderDialog({ open, documentItem, closeDialog, onSuccess }) {
    const queryClient = useQueryClient();
    const documentId = documentItem?.id;

    const [versionId, setVersionId] = useState("");
    const [reminder, setReminder] = useState(emptyReminder);
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);

    const { data: versions = [], isFetching, error } = useQuery({
        queryKey: [VERSIONS_QUERY_KEY, documentId],
        enabled: open && Boolean(documentId),
        staleTime: 0,
        queryFn: async () => {
            const response = await apiFetch(
                `/api/documents?type=versions&documentId=${encodeURIComponent(documentId)}`,
            );
            const result = await response.json();
            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to load versions");
            }
            return result.data || [];
        },
    });

    useEffect(() => {
        if (!open) return;
        setVersionId("");
        setReminder(emptyReminder());
        setErrors({});
    }, [open, documentId]);

    const version = versions.find((item) => String(item.id) === versionId);
    const validUntil = version?.validUntil ? String(version.validUntil).slice(0, 10) : "";

    const selectVersion = (id) => {
        const next = versions.find((item) => String(item.id) === id);
        const saved = next?.reminder;
        setVersionId(id);
        setReminder(saved && !saved.deletedAt ? fromReminderRecord(saved) : emptyReminder());
        setErrors({});
    };

    const handleSave = async () => {
        if (!version || saving) return;

        const nextErrors = validateReminder(reminder, { validUntil, isLifetime: version.isLifetime });
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length) {
            toast.error("Please check the reminder fields.");
            return;
        }

        try {
            setSaving(true);
            const response = await apiFetch("/api/documents", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "saveReminder", id: documentId, versionId, reminder }),
            });
            const result = await response.json();
            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to save reminder.");
            }

            toast.success(result.message);
            await queryClient.invalidateQueries({ queryKey: [VERSIONS_QUERY_KEY, documentId] });
            await onSuccess?.();
            closeDialog();
        } catch (saveError) {
            toast.error(saveError.message || "Failed to save reminder.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(value) => !value && !saving && closeDialog()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Add Reminder</DialogTitle>
                    <DialogDescription>{documentItem?.documentTitle}</DialogDescription>
                </DialogHeader>

                <DialogBody className="space-y-4">
                    <div>
                        <label className="mb-2 block text-sm font-medium">
                            Version<span className="text-destructive"> *</span>
                        </label>
                        <Select value={versionId} onValueChange={selectVersion} disabled={isFetching || saving}>
                            <SelectTrigger>
                                <SelectValue placeholder={isFetching ? "Loading versions..." : "Select version"} />
                            </SelectTrigger>
                            <SelectContent>
                                {versions.map((item) => (
                                    <SelectItem key={item.id} value={String(item.id)}>
                                        {item.documentNumber}
                                        {/* {item.isLifetime
                      ? ", lifetime"
                      : item.validUntil
                        ? `, valid until ${formatDate(item.validUntil)}`
                        : ""} */}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {error && <p className="mt-1 text-xs text-destructive">{error.message}</p>}
                    </div>

                    <DocumentReminderSection
                        hideToggle
                        value={reminder}
                        onChange={(next) => {
                            setReminder(next);
                            setErrors({});
                        }}
                        errors={errors}
                        validUntil={validUntil}
                        isLifetime={version?.isLifetime}
                        disabled={!version || saving}
                    />
                </DialogBody>

                <DialogFooter className="gap-2">
                    <Button type="button" variant="outline" onClick={closeDialog} disabled={saving}>
                        Cancel
                    </Button>
                    <Button type="button" onClick={handleSave} disabled={!version || saving}>
                        {saving ? "Saving..." : "Save Reminder"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}