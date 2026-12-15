"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import { apiFetch } from "@/lib/api";

import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import { Button } from "@/components/ui/button";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// =======================================================
// TOAST
// =======================================================

function showSuccessToast(message) {
  toast.custom(
    () => (
      <Alert
        variant="mono"
        icon="success"
        className="min-w-[320px] max-w-[500px] shadow-lg"
      >
        <AlertIcon>
          <RiCheckboxCircleFill className="size-5" />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    {
      position: "top-center",
      duration: 4000,
    },
  );
}

function showErrorToast(message) {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={true}
        className="min-w-[320px] max-w-[500px] shadow-lg"
        onClose={() => toast.dismiss(t)}
      >
        <AlertIcon>
          <RiErrorWarningFill className="size-5" />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    {
      position: "top-center",
      duration: 5000,
    },
  );
}

// =======================================================
// COMPONENT
// =======================================================

const TaxEditDialog = ({ open, closeDialog, tax, onSuccess }) => {
  const [name, setName] = useState("");
  const [taxrate, setTaxrate] = useState("");
  const [type, setType] = useState("Percent");
  const [loading, setLoading] = useState(false);

  // =====================================================
  // LOAD TAX DATA
  // =====================================================

  useEffect(() => {
    if (open && tax) {
      setName(tax.name || "");

      setTaxrate(
        tax.taxrate !== null && tax.taxrate !== undefined
          ? String(tax.taxrate)
          : "",
      );

      setType(tax.type === "Fixed" ? "Fixed" : "Percent");
    }
  }, [open, tax]);

  // =====================================================
  // CLOSE
  // =====================================================

  const handleClose = () => {
    if (loading) return;

    setName("");
    setTaxrate("");
    setType("Percent");

    closeDialog();
  };

  // =====================================================
  // SUBMIT
  // =====================================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!tax?.id) {
      showErrorToast("Invalid Tax.");
      return;
    }

    const taxName = name.trim();

    if (!taxName) {
      showErrorToast("Tax name is required.");
      return;
    }

    const taxRate = taxrate.trim();
    const numericRate = Number(taxRate);

    if (
      taxRate !== "" &&
      (!Number.isFinite(numericRate) ||
        numericRate < 0 ||
        (type === "Percent" && numericRate > 100))
    ) {
      showErrorToast(
        type === "Percent"
          ? "Tax rate must be between 0 and 100."
          : "Tax rate must be 0 or greater.",
      );
      return;
    }

    try {
      setLoading(true);

      const response = await apiFetch("/api/finance/tax_rates", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: tax.id,
          name: taxName,
          type,
          taxrate: taxRate === "" ? null : numericRate,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(result?.message || "Failed to update Tax.");
      }

      showSuccessToast(result?.message || "Tax updated successfully.");

      if (onSuccess) {
        onSuccess(result);
      } else {
        closeDialog();
      }
    } catch (error) {
      console.error("UPDATE Tax ERROR:", error);

      showErrorToast(error?.message || "Failed to update Tax.");
    } finally {
      setLoading(false);
    }
  };

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Tax</DialogTitle>
          <DialogDescription>Update Tax information.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* TAX NAME */}

          <div className="space-y-2">
            <label htmlFor="tax-edit-name" className="text-sm font-medium">
              Tax Name
              <span className="ms-1 text-destructive">*</span>
            </label>

            <Input
              id="tax-edit-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Enter Tax name"
              disabled={loading}
              autoFocus
            />
          </div>

          {/* TAX TYPE */}

          <div className="space-y-2">
            <label className="text-sm font-medium">
              Tax Type
              <span className="ms-1 text-destructive">*</span>
            </label>

            <Select value={type} onValueChange={setType} disabled={loading}>
              <SelectTrigger>
                <SelectValue placeholder="Select tax type" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="Fixed">Fixed</SelectItem>
                <SelectItem value="Percent">Percent</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* TAX RATE */}

          <div className="space-y-2">
            <label htmlFor="tax-edit-rate" className="text-sm font-medium">
              Tax Rate ({type === "Percent" ? "%" : "Fixed Amount"})
            </label>

            <Input
              id="tax-edit-rate"
              type="number"
              value={taxrate}
              onChange={(event) => setTaxrate(event.target.value)}
              placeholder="Enter Tax rate"
              min="0"
              max={type === "Percent" ? "100" : undefined}
              step="0.01"
              disabled={loading}
            />
          </div>

          {/* FOOTER */}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={loading}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={loading}>
              {loading ? "Updating..." : "Update Tax"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default TaxEditDialog;