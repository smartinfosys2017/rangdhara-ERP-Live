"use client";

import { useEffect, useState } from "react";

import {
  Calendar,
  CheckCircle,
  FileText,
  Layers,
  Package,
  Percent,
  Ruler,
  XCircle,
  MapPin,
  Cog,
  Barcode,
  ScanBarcode,
  IndianRupee,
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

import { apiFetch } from "@/lib/api";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

// =======================================================
// DATE FORMAT
// =======================================================

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const formatRate = (value) => {
  if (value === null || value === undefined || value === "") return "-";

  const amount = Number(value);
  if (!Number.isFinite(amount)) return "-";

  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

// =======================================================
// COMPONENT
// =======================================================

export default function ItemMasterViewDialog({
  open,
  closeDialog,
  ItemMaster,
}) {
  const [itemGroups, setItemGroups] = useState([]);
  const [units, setUnits] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [locations, setLocations] = useState([]);
  const [machines, setMachines] = useState([]);
  const [itemConditions, setItemConditions] = useState([]);
  const [itemRates, setItemRates] = useState([]);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState("");

  // =======================================================
  // LOAD DROPDOWN DATA
  // =======================================================

  useEffect(() => {
    if (open) {
      loadDropdownData();
    }
  }, [open]);

  // =======================================================
  // LOAD ITEM RATES
  // =======================================================

  useEffect(() => {
    if (!open || !ItemMaster?.id) {
      setItemRates([]);
      setRatesError("");
      setRatesLoading(false);
      return;
    }

    let cancelled = false;

    const loadItemRates = async () => {
      try {
        setRatesLoading(true);
        setRatesError("");

        const response = await apiFetch(
          `/api/inventory/item-master/${encodeURIComponent(ItemMaster.id)}/rates`
        );
        const result = await response.json().catch(() => ({}));

        if (cancelled) return;

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load item rates.");
        }

        setItemRates(Array.isArray(result.data) ? result.data : []);
      } catch (error) {
        if (cancelled) return;
        console.error("Item rates loading error", error);
        setItemRates([]);
        setRatesError(error.message || "Failed to load item rates.");
      } finally {
        if (!cancelled) {
          setRatesLoading(false);
        }
      }
    };

    loadItemRates();

    return () => {
      cancelled = true;
    };
  }, [open, ItemMaster?.id]);

  const loadDropdownData = async () => {
    try {
      const [
        groupResponse,
        unitResponse,
        taxResponse,
        locationResponse,
        machineResponse,
        itemConditionResponse,
      ] = await Promise.all([
        apiFetch("/api/inventory/item-groups?limit=100"),
        apiFetch("/api/inventory/unit?limit=10000&sort=unitName&dir=asc&status=active"),
        apiFetch("/api/finance/tax_rates?limit=100"),
        apiFetch("/api/inventory/location?limit=100"),
        apiFetch("/api/inventory/machine-master?limit=100"),
        apiFetch("/api/inventory/product-type?limit=10000&sort=ProductType&dir=asc"),
      ]);

      const [
        groupJson,
        unitJson,
        taxJson,
        locationJson,
        machineJson,
        itemConditionJson,
      ] = await Promise.all([
        groupResponse.json(),
        unitResponse.json(),
        taxResponse.json(),
        locationResponse.json(),
        machineResponse.json(),
        itemConditionResponse.json(),
      ]);

      setItemGroups(groupJson.data || []);
      setUnits(unitJson.data || []);
      setTaxes(taxJson.data || []);
      setLocations(locationJson.data || []);
      setMachines(machineJson.data || []);
      setItemConditions(itemConditionJson.data || []);
    } catch (error) {
      console.error("Dropdown loading error", error);
    }
  };
  const normalizeIds = (values = []) => [
    ...new Set(
      (Array.isArray(values) ? values : [])
        .map((value) => {
          if (value === null || value === undefined) return "";

          if (typeof value === "object") {
            return String(value.value ?? value.id ?? "");
          }

          return String(value);
        })
        .filter(Boolean)
    ),
  ];
  // =======================================================
  // GET NAMES
  // =======================================================

  const getItemGroupName = (id) => {
    const data = itemGroups.find((item) => String(item.id) === String(id));

    return data?.groupName || id || "-";
  };

  const getUnitName = (id) => {
    const data = units.find((item) => String(item.id) === String(id));

    if (!data) return id || "-";

    return data.abbreviation
      ? `${data.unitName} (${data.abbreviation})`
      : data.unitName || "-";
  };
  const getDisplayUnitName = (ids = []) => {
    const normalizedIds = normalizeIds(ids);

    if (!normalizedIds.length) return "-";

    return normalizedIds
      .map((id) => getUnitName(id))
      .join(", ");
  };
  const getTaxName = (id) => {
    if (!id) return "-";

    const data = taxes.find((item) => String(item.id) === String(id));

    if (!data) return id;

    const name = data.name || data.taxName || id;
    const rate = data.taxrate ?? data.rate;
    const type = data.type || "Percent";

    return `${name} (${rate ?? 0}${type === "Percent" ? " %" : ""})`;
  };

  // =======================================================
  // GET Warehouse NAME
  // =======================================================

  const getLocationName = (id) => {
    if (!id) return "-";

    const data = locations.find((item) => String(item.id) === String(id));

    if (!data) return id;

    return data.locationCode
      ? `${data.locationName} (${data.locationCode})`
      : data.locationName || "-";
  };

  // =======================================================
  // GET MACHINE NAME
  // =======================================================

  const getMachineName = (id) => {
    if (!id) return "-";

    const data = machines.find((item) => String(item.id) === String(id));

    if (!data) return id;

    return data.machineCode
      ? `${data.machineName} (${data.machineCode})`
      : data.machineName || "-";
  };

  // =======================================================
  // GET ITEM CONDITION NAME
  // =======================================================

  const getItemConditionName = (id) => {
    if (!id) return "-";

    const data = itemConditions.find((item) => String(item.id) === String(id));

    if (!data) return id;

    return data.ProductType || "-";
  };

  if (!ItemMaster) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) { closeDialog?.(); } }}>
      <DialogContent className="mx-auto flex w-[calc(100%-2rem)] max-w-[886px] max-h-[90vh] flex-col gap-0 overflow-hidden  px-4 sm:px-6 md:px-10 " variant="fullscreen">

        <DialogHeader>
          <DialogTitle>Item Details</DialogTitle>

          <DialogDescription>
            View complete item information.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1 py-0 mb-5 ps-0 pe-3 -me-7">
          <DialogBody className="space-y-6">
            {/* ITEM NAME */}

            <div className="rounded-lg border p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Package className="h-4 w-4" />
                Item Name
              </div>

              <p className="text-sm">{ItemMaster.ItemName || "-"}</p>
            </div>

            {/* SKU + BARCODE */}

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <Barcode className="h-4 w-4" />
                  SKU
                </div>

                <p className="text-sm break-all">{ItemMaster.SKU || "-"}</p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2 font-semibold">
                  <ScanBarcode className="h-4 w-4" />
                  Barcode
                </div>

                <p className="text-sm break-all">
                  {ItemMaster.Barcode || "-"}
                </p>
              </div>
            </div>

            {/* GROUP + UNIT */}

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Layers className="h-4 w-4" />
                  Item Group
                </div>

                <p className="text-sm">
                  {getItemGroupName(ItemMaster.ItemGroupid)}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Ruler className="h-4 w-4" />
                  Unit
                </div>

                <p className="text-sm">{getUnitName(ItemMaster.Unitid)}</p>
              </div>
            </div>

            {/* LOCATION + MACHINE + ITEM CONDITION */}

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Ruler className="h-4 w-4" />
                  Display Unit
                </div>

                <p className="text-sm">{getDisplayUnitName(ItemMaster.DisplayUnitids)}</p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <MapPin className="h-4 w-4" />
                  Location
                </div>

                <p className="text-sm break-words">
                  {getLocationName(ItemMaster.Locationid)}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Cog className="h-4 w-4" />
                  Machine
                </div>

                <p className="text-sm break-words">
                  {getMachineName(ItemMaster.Machineid)}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Cog className="h-4 w-4" />
                  Item Condition
                </div>

                <p className="text-sm break-words">
                  {getItemConditionName(ItemMaster.ItemConditionid)}
                </p>
              </div>
            </div>

            {/* DESCRIPTION */}

            <div className="rounded-lg border p-4">
              <div className="mb-2 flex gap-2 font-semibold">
                <FileText className="h-4 w-4" />
                Description
              </div>

              <p className="whitespace-pre-wrap text-sm">
                {ItemMaster.Description || "-"}
              </p>
            </div>

            {/* BALANCE + RATE */}

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-lg border p-4">
                <b>Opening Balance</b>

                <p className="text-sm">{ItemMaster.openingBalance || "-"}</p>
              </div>

              <div className="rounded-lg border p-4">
                <b>Closing Balance</b>

                <p className="text-sm">{ItemMaster.openingBalance || "-"}</p>
              </div>

              <div className="rounded-lg border p-4">
                <b>Rate</b>

                <p className="text-sm">{ItemMaster.rather ?? "-"}</p>
              </div>
            </div>

            {/* TAX */}

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Percent className="h-4 w-4" />
                  Tax 1
                </div>

                <p className="text-sm">{getTaxName(ItemMaster.Tax1)}</p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Percent className="h-4 w-4" />
                  Tax 2
                </div>

                <p className="text-sm">{getTaxName(ItemMaster.Tax2)}</p>
              </div>
            </div>

            {/* RELOCATE */}

            <div className="rounded-lg border p-4">
              <b>Applicable For Restock Level</b>

              <p className="text-sm">
                {ItemMaster.ApplicableForRelocateLevel ? "Yes" : "No"}
              </p>

              {ItemMaster.ApplicableForRelocateLevel && (
                <p className="mt-1 text-sm">
                  Level: {ItemMaster.RelocateLevel || "-"}
                </p>
              )}
            </div>

            {/* STATUS + DEFAULT */}

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  {ItemMaster.status ? (
                    <CheckCircle className="h-4 w-4 text-green-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-600" />
                  )}
                  Status
                </div>

                <p className="text-sm">
                  {ItemMaster.status ? "Active" : "Inactive"}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <b>Default</b>

                <p className="mt-2 text-sm">
                  {ItemMaster.isDefault ? "Yes" : "No"}
                </p>
              </div>
            </div>

            {/* DATE */}

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Created Date
                </div>

                <p className="text-sm">{formatDate(ItemMaster.createdAt)}</p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="mb-2 flex gap-2 font-semibold">
                  <Calendar className="h-4 w-4" />
                  Updated Date
                </div>

                <p className="text-sm">{formatDate(ItemMaster.updatedAt)}</p>
              </div>
            </div>

            {/* ID */}

            <div className="rounded-lg border p-4">
              <b>ID</b>

              <p className="break-all text-sm mt-2">{ItemMaster.id || "-"}</p>
            </div>

            {/* ITEM RATES */}

            <div className="rounded-lg border p-4 space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <div className="flex items-center gap-2 font-semibold">
                  <IndianRupee className="h-4 w-4" />
                  Item Rates
                </div>

                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                  {itemRates.length}
                </span>
              </div>

              {ratesLoading ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  Loading item rates...
                </div>
              ) : ratesError ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-center text-sm text-destructive">
                  {ratesError}
                </div>
              ) : itemRates.length === 0 ? (
                <div className="rounded-md border p-6 text-center text-sm text-muted-foreground">
                  No item rates available.
                </div>
              ) : (
                <div className="w-full overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[680px] text-sm border-collapse">
                    <thead className="bg-muted">
                      <tr className="border-b">
                        <th className="p-3 text-left font-semibold w-[50px]">
                          #
                        </th>
                        <th className="p-3 text-left font-semibold">
                          Brand
                        </th>
                        <th className="p-3 text-left font-semibold whitespace-nowrap">
                          Applicable From
                        </th>
                        <th className="p-3 text-left font-semibold whitespace-nowrap">
                          Applicable To
                        </th>
                        <th className="p-3 text-right font-semibold whitespace-nowrap">
                          Rate
                        </th>
                        <th className="p-3 text-right font-semibold whitespace-nowrap">
                          Used Qty
                        </th>
                        <th className="p-3 text-right font-semibold whitespace-nowrap">
                          Available Qty
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {itemRates.map((rate, index) => (
                        <tr
                          key={rate.id || index}
                          className="border-b last:border-0 hover:bg-muted/40"
                        >
                          <td className="p-3 text-muted-foreground">
                            {index + 1}
                          </td>
                          <td className="p-3 font-medium">
                            {rate.BrandManufacturerName || "-"}
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            {formatDate(rate.ApplicableFromDate)}
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            {formatDate(rate.ApplicableToDate)}
                          </td>
                          <td className="p-3 text-right font-medium whitespace-nowrap">
                            {formatRate(rate.Rate)}
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            {Number(rate.usedQty || 0)}
                          </td>
                          <td className="p-3 text-right font-medium whitespace-nowrap">
                            {Number(rate.availableQty || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>

                    <tfoot className="bg-muted/50 border-t font-semibold">
                      <tr>
                        <td colSpan={5} className="p-3 text-right">
                          Total
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          {itemRates.reduce(
                            (sum, rate) => sum + Number(rate.usedQty || 0),
                            0
                          )}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          {itemRates.reduce(
                            (sum, rate) => sum + Number(rate.availableQty || 0),
                            0
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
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
  );
}