"use client";

import { formatDate } from "@/lib/helpers";

import { Button } from "@/components/ui/button";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// =======================================================
// INFO ITEM
// =======================================================

function InfoItem({ label, value }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>

      <div className="text-sm font-medium text-foreground">{value}</div>
    </div>
  );
}

// =======================================================
// COMPONENT
// =======================================================

const TaxViewDialog = ({ open, closeDialog, tax }) => {
  if (!tax) {
    return null;
  }

  // =====================================================
  // TAX DETAILS
  // =====================================================

  const taxRate = tax.rate ?? tax.taxRate ?? tax.taxrate;

  const taxType = tax.type || "Percent";

  const formattedTaxRate =
    taxRate !== null && taxRate !== undefined
      ? `${taxRate}${taxType === "Percent" ? " %" : ""}`
      : "-";

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) {
          closeDialog();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tax Details</DialogTitle>

          <DialogDescription>View tax information.</DialogDescription>
        </DialogHeader>

        {/* TAX INFORMATION */}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <InfoItem label="Tax ID" value={`#${tax.id}`} />

          <InfoItem label="Tax Name" value={tax.name || "-"} />

          <InfoItem label="Tax Type" value={taxType} />

          <InfoItem label="Tax Rate" value={formattedTaxRate} />

          <InfoItem
            label="Created Date"
            value={tax.createdAt ? formatDate(new Date(tax.createdAt)) : "-"}
          />

          <InfoItem
            label="Updated Date"
            value={tax.updatedAt ? formatDate(new Date(tax.updatedAt)) : "-"}
          />
        </div>

        {/* FOOTER */}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={closeDialog}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TaxViewDialog;