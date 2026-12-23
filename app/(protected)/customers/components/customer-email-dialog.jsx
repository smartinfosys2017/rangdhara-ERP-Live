"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, Mail, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CustomerEmailDialog({
  open,
  onOpenChange,
  entityConfig,
  selectedIds = [],
  filters = {},
}) {
  const [recipientInput, setRecipientInput] = useState("");
  const [recipients, setRecipients] = useState([]);
  const [staffOptions, setStaffOptions] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attachExcel, setAttachExcel] = useState(true);
  const [attachCsv, setAttachCsv] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;

    setRecipients([]);
    setRecipientInput("");
    setSubject(entityConfig.reportTitle);
    setMessage(
      `Please find the ${entityConfig.plural} report attached for your review.`,
    );
    setAttachExcel(true);
    setAttachCsv(false);

    let cancelled = false;
    async function loadStaff() {
      try {
        setStaffLoading(true);
        const res = await apiFetch("/api/staff?limit=100");
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && json?.success && Array.isArray(json.data)) {
          const mapped = json.data
            .map((person) => ({
              id: person.id,
              name:
                person.name ||
                [person.firstName, person.lastName].filter(Boolean).join(" ") ||
                person.email,
              email: String(person.email || "").trim(),
            }))
            .filter((person) => EMAIL_REGEX.test(person.email));
          setStaffOptions(mapped);
        }
      } catch {
        if (!cancelled) setStaffOptions([]);
      } finally {
        if (!cancelled) setStaffLoading(false);
      }
    }

    loadStaff();
    return () => {
      cancelled = true;
    };
  }, [open, entityConfig.plural, entityConfig.reportTitle]);

  const addEmailsFromText = (raw) => {
    const parts = String(raw || "")
      .split(/[,;\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    if (!parts.length) return;

    const invalid = parts.filter((item) => !EMAIL_REGEX.test(item));
    if (invalid.length > 0) {
      toast.error(`Invalid email address: ${invalid[0]}`);
      return;
    }

    setRecipients((prev) => [...new Set([...prev, ...parts])]);
    setRecipientInput("");
  };

  const toggleRecipient = (email) => {
    setRecipients((prev) =>
      prev.includes(email)
        ? prev.filter((item) => item !== email)
        : [...prev, email],
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    let finalRecipients = [...recipients];
    const pending = recipientInput.trim();
    if (pending) {
      const parts = pending
        .split(/[,;\s]+/)
        .map((item) => item.trim())
        .filter(Boolean);
      const invalid = parts.filter((item) => !EMAIL_REGEX.test(item));
      if (invalid.length > 0) {
        toast.error(`Invalid email address: ${invalid[0]}`);
        return;
      }
      finalRecipients = [...new Set([...finalRecipients, ...parts])];
    }

    if (finalRecipients.length === 0) {
      toast.error("Please add or select at least one recipient email.");
      return;
    }

    if (!subject.trim()) {
      toast.error("Please enter an email subject.");
      return;
    }

    try {
      setSending(true);
      const res = await apiFetch("/api/customers/email-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients: finalRecipients,
          subject: subject.trim(),
          message: message.trim(),
          attachExcel,
          attachCsv,
          selectedIds,
          filters,
          entityType: entityConfig.type,
        }),
      });

      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result?.success) {
        throw new Error(result?.message || "Failed to send email report.");
      }

      toast.success(result?.message || `${entityConfig.plural} report sent.`);
      onOpenChange?.(false);
    } catch (error) {
      toast.error(error?.message || "Failed to send email report.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!sending) onOpenChange?.(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-[580px]">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="size-5" />
              Email {entityConfig.plural} Report
            </DialogTitle>
            <DialogDescription>
              {selectedIds.length > 0
                ? `Send the ${selectedIds.length} selected ${entityConfig.singularLower}${selectedIds.length > 1 ? "s" : ""} by email.`
                : `Send the current filtered ${entityConfig.pluralLower} list by email.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="recipient-email-input">Recipient Email(s)</Label>
            <div className="flex gap-2">
              <Input
                id="recipient-email-input"
                type="text"
                placeholder="name@company.com"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addEmailsFromText(recipientInput);
                  }
                }}
                disabled={sending}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => addEmailsFromText(recipientInput)}
                disabled={sending || !recipientInput.trim()}
              >
                <Plus className="mr-1 size-4" />
                Add
              </Button>
            </div>

            {recipients.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {recipients.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1 rounded-md border bg-muted px-2 py-0.5 text-xs"
                  >
                    {email}
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => toggleRecipient(email)}
                      aria-label={`Remove ${email}`}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {staffOptions.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Quick select staff
                </span>
                {staffLoading && (
                  <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" />
                )}
              </div>
              <ScrollArea className="h-28 rounded-md border p-2">
                <div className="space-y-1.5">
                  {staffOptions.map((person) => {
                    const checked = recipients.includes(person.email);
                    return (
                      <label
                        key={person.id || person.email}
                        className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/60"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleRecipient(person.email)}
                          disabled={sending}
                        />
                        <span className="font-medium">{person.name}</span>
                        <span className="text-muted-foreground">
                          ({person.email})
                        </span>
                      </label>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="email-report-subject">Subject</Label>
            <Input
              id="email-report-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              disabled={sending}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email-report-message">Message</Label>
            <Textarea
              id="email-report-message"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={sending}
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={attachExcel}
                onCheckedChange={(val) => setAttachExcel(Boolean(val))}
                disabled={sending}
              />
              Attach Excel (.xlsx)
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={attachCsv}
                onCheckedChange={(val) => setAttachCsv(Boolean(val))}
                disabled={sending}
              />
              Attach CSV (.csv)
            </label>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange?.(false)}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={sending}>
              {sending ? (
                <>
                  <LoaderCircle className="mr-2 size-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Mail className="mr-2 size-4" />
                  Send Email
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
