"use client";

import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import {
  createEmptyItemRow,
  RequisitionSlipFormFields,
} from "./requisition-slip-form-fields";

const showSuccess = (message) =>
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

const showError = (message) =>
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

const toInputDate = (value) => {
  if (!value) return new Date().toISOString().slice(0, 10);
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? new Date().toISOString().slice(0, 10)
    : d.toISOString().slice(0, 10);
};

const buildFormFromRecord = (record) => ({
  requisitionDate: toInputDate(record?.requisitionDate),
  requisitionNumber: record?.requisitionNumber || "",
  departmentId: record?.departmentId ? String(record.departmentId) : "",
  purpose: record?.purpose || "",
  deliveryWithinDays:
    record?.deliveryWithinDays !== undefined &&
    record?.deliveryWithinDays !== null
      ? String(record.deliveryWithinDays)
      : "0",
  approvalStatus: record?.approvalStatus || "PENDING",
  status: typeof record?.status === "boolean" ? record.status : true,
  remarks: record?.remarks || "",
  items:
    Array.isArray(record?.items) && record.items.length > 0
      ? record.items.map((item, idx) => ({
          key: item.id || `row_${idx}_${Date.now()}`,
          itemGroupId: String(item.itemGroupId || ""),
          itemGroupIds: item.itemGroupId ? [String(item.itemGroupId)] : [],
          itemMasterId: String(item.itemMasterId || ""),
          itemConditionId: item.itemConditionId
            ? String(item.itemConditionId)
            : "",
          itemConditionName:
            item.itemConditionName && item.itemConditionName !== "-"
              ? item.itemConditionName
              : "",
          itemBrandId: item.itemBrandId ? String(item.itemBrandId) : "",
          qty:
            item.qty !== undefined && item.qty !== null
              ? String(item.qty)
              : "",
          unitId: String(item.unitId || ""),
          unitName: item.unitName || "",
          unitAbbreviation: item.unitAbbreviation || "",
          displayQuantities:
            item.displayQuantities && typeof item.displayQuantities === "object"
              ? Object.fromEntries(
                  Object.entries(item.displayQuantities).map(([k, v]) => [
                    String(k),
                    v !== undefined && v !== null ? String(v) : "",
                  ])
                )
              : {},
          remarks: item.remarks || "",
        }))
      : [createEmptyItemRow()],
});

export default function RequisitionSlipEditDialog({
  open,
  closeDialog,
  record,
  onSuccess,
  departments = [],
  groups = [],
  items = [],
  units = [],
  brands = [],
  statusOptions = [],
  loadingOptions = false,
}) {
  const [form, setForm] = useState(() => buildFormFromRecord(record));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !record) return;
    setForm(buildFormFromRecord(record));
    setErrors({});
  }, [open, record]);

  const validate = () => {
    const nextErrors = {};

    if (!form.requisitionDate) {
      nextErrors.requisitionDate = "Requisition date is required.";
    }
    if (!String(form.requisitionNumber || "").trim()) {
      nextErrors.requisitionNumber = "Requisition number is required.";
    }
    if (!form.departmentId) {
      nextErrors.departmentId = "Department is required.";
    }

    const days = Number(
      form.deliveryWithinDays === "" ? 0 : form.deliveryWithinDays
    );
    if (!Number.isFinite(days) || !Number.isInteger(days) || days < 0) {
      nextErrors.deliveryWithinDays = "Enter a valid non-negative whole number.";
    }

    if (!Array.isArray(form.items) || form.items.length === 0) {
      nextErrors.items = "Add at least one item row.";
    } else {
      for (let i = 0; i < form.items.length; i += 1) {
        const row = form.items[i];
        if (!row.itemGroupId && !(row.itemGroupIds && row.itemGroupIds.length > 0)) {
          nextErrors.items = `Item #${i + 1}: Select an Item Group.`;
          break;
        }
        if (!row.itemMasterId) {
          nextErrors.items = `Item #${i + 1}: Select an Item Name.`;
          break;
        }
        if (!Number.isFinite(Number(row.qty)) || Number(row.qty) <= 0) {
          nextErrors.items = `Item #${i + 1}: Quantity must be greater than 0.`;
          break;
        }
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!record?.id || !validate()) return;

    try {
      setSaving(true);
      const payload = {
        id: record.id,
        requisitionDate: form.requisitionDate,
        requisitionNumber: String(form.requisitionNumber).trim(),
        departmentId: form.departmentId,
        purpose: form.purpose,
        deliveryWithinDays:
          form.deliveryWithinDays === ""
            ? 0
            : Number.parseInt(form.deliveryWithinDays, 10),
        approvalStatus: form.approvalStatus || "PENDING",
        status: Boolean(form.status),
        remarks: form.remarks,
        items: form.items.map((row) => ({
          itemGroupId: row.itemGroupId,
          itemMasterId: row.itemMasterId,
          itemConditionId: row.itemConditionId || null,
          itemBrandId: row.itemBrandId || null,
          qty: Number(row.qty),
          unitId: row.unitId,
          displayQuantities: row.displayQuantities || {},
          remarks: row.remarks || "",
        })),
      };

      const response = await apiFetch("/api/purchases/requisition-slip", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success === false) {
        throw new Error(
          result?.message || "Failed to update requisition slip."
        );
      }

      showSuccess(result?.message || "Requisition slip updated successfully.");
      onSuccess?.(result?.data);
      closeDialog?.();
    } catch (error) {
      showError(error?.message || "Failed to update requisition slip.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeDialog?.()}>
      <DialogContent
        className="mx-auto flex w-[calc(100%-1rem)] max-w-[1500px] max-h-[94vh] flex-col gap-0 overflow-hidden px-4 sm:px-6"
        variant="fullscreen"
      >
        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <DialogHeader>
            <DialogTitle>
              Edit Requisition Slip: {record?.requisitionNumber}
            </DialogTitle>
            <DialogDescription>
              Update requisition details and line items.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-1 pe-1">
            <DialogBody className="w-full min-w-0 max-w-full space-y-4">
              <RequisitionSlipFormFields
                form={form}
                setForm={setForm}
                errors={errors}
                departments={departments}
                groups={groups}
                items={items}
                units={units}
                brands={brands}
                statusOptions={statusOptions}
                loadingOptions={loadingOptions}
                isEdit={true}
              />
            </DialogBody>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <div className="flex items-center text-sm text-muted-foreground mr-auto">
              No of total items ({form.items?.length || 0})
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={closeDialog}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              {saving ? "Updating..." : "Update Requisition Slip"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
