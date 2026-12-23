import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";

const MENU_KEY = "item-master";

const DB_SORT_FIELDS = [
  "ApplicableFromDate",
  "ApplicableToDate",
  "Rate",
  "createdAt",
];

const COMPUTED_SORT_FIELDS = ["usedQty", "availableQty", "totalQty"];

const ALLOWED_SORT_FIELDS = [
  "BrandManufacturerName",
  ...DB_SORT_FIELDS,
  ...COMPUTED_SORT_FIELDS,
];

const getDateOnly = (value) => {
  if (!value) return null;

  let year;
  let month;
  let day;

  if (value instanceof Date) {
    year = value.getUTCFullYear();
    month = value.getUTCMonth() + 1;
    day = value.getUTCDate();
  } else {
    const match = String(value)
      .trim()
      .match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);

    if (!match) return null;

    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  }

  return Date.UTC(year, month - 1, day);
};

const normalizeBucketPart = (value) =>
  String(value ?? "").trim().toUpperCase();

const getBrandDisplayName = (brand) => {
  if (!brand) return "-";

  const brandName = String(brand.brandName || "").trim();
  const manufacturerName = String(brand.manufacturerName || "").trim();

  if (
    brandName &&
    manufacturerName &&
    brandName.toLowerCase() !== manufacturerName.toLowerCase()
  ) {
    return `${brandName} - ${manufacturerName}`;
  }

  return brandName || manufacturerName || "-";
};

const findMatchingRate = (layer, rates) => {
  const layerDay = getDateOnly(layer.issueDate);
  if (layerDay === null) return null;

  const candidates = rates.filter((rate) => {
    if (
      layer.brandId &&
      String(rate.BrandManufacturerid || "") !== String(layer.brandId)
    ) {
      return false;
    }

    const fromDay = getDateOnly(rate.ApplicableFromDate);
    const toDay = getDateOnly(rate.ApplicableToDate);

    if (fromDay === null || layerDay < fromDay) return false;
    if (toDay !== null && layerDay > toDay) return false;

    return true;
  });

  if (!candidates.length) return null;

  const scoreCandidate = (rate) => {
    const conditionMatch =
      layer.itemTypeId &&
      String(rate.ItemConditionid || "") === String(layer.itemTypeId)
        ? 2
        : 0;

    const priceMatch =
      Math.abs(Number(rate.Rate || 0) - Number(layer.rate || 0)) < 0.0001
        ? 1
        : 0;

    return conditionMatch + priceMatch;
  };

  candidates.sort((a, b) => {
    const scoreDiff = scoreCandidate(b) - scoreCandidate(a);
    if (scoreDiff !== 0) return scoreDiff;

    const fromDiff =
      (getDateOnly(b.ApplicableFromDate) ?? 0) -
      (getDateOnly(a.ApplicableFromDate) ?? 0);
    if (fromDiff !== 0) return fromDiff;

    return (
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  });

  return candidates[0];
};

// GET /api/inventory/item-master/[id]/rates
export async function GET(request, { params }) {
  try {
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

    const { id } = await params;

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Item ID is required." },
        { status: 400 }
      );
    }

    const itemMaster = await prisma.itemMaster.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      select: {
        id: true,
        ItemName: true,
        rather: true,
      },
    });

    if (!itemMaster) {
      return NextResponse.json(
        { success: false, message: "Item Master not found." },
        { status: 404 }
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedSort = searchParams.get("sort") || "BrandManufacturerName";
    const sortField = ALLOWED_SORT_FIELDS.includes(requestedSort)
      ? requestedSort
      : "BrandManufacturerName";
    const dir = searchParams.get("dir") === "desc" ? "desc" : "asc";
    const sqlDir = dir === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;

    const fetchItemRates = () => {
      if (sortField === "BrandManufacturerName") {
        return prisma.$queryRaw`
          SELECT
            ir."id",
            ir."ItemGroupid",
            ir."ItemMasterid",
            ir."BrandManufacturerid",
            ir."ItemConditionid",
            ir."ApplicableFromDate",
            ir."ApplicableToDate",
            ir."Rate",
            ir."Unitid",
            ir."Comments",
            ir."createdAt",
            COALESCE(
              CASE
                WHEN NULLIF(TRIM(bm."brandName"), '') IS NOT NULL
                  AND NULLIF(TRIM(bm."manufacturerName"), '') IS NOT NULL
                  AND LOWER(TRIM(bm."brandName")) <> LOWER(TRIM(bm."manufacturerName"))
                THEN TRIM(bm."brandName") || ' - ' || TRIM(bm."manufacturerName")
                ELSE COALESCE(NULLIF(TRIM(bm."brandName"), ''), NULLIF(TRIM(bm."manufacturerName"), ''))
              END,
              '-'
            ) AS "BrandManufacturerName"
          FROM public."ItemRates" AS ir
          LEFT JOIN public."BrandManufacturer" AS bm
            ON bm."id" = ir."BrandManufacturerid"
          WHERE ir."ItemMasterid" = ${id}
            AND ir."deletedAt" IS NULL
          ORDER BY
            LOWER(
              COALESCE(
                CASE
                  WHEN NULLIF(TRIM(bm."brandName"), '') IS NOT NULL
                    AND NULLIF(TRIM(bm."manufacturerName"), '') IS NOT NULL
                    AND LOWER(TRIM(bm."brandName")) <> LOWER(TRIM(bm."manufacturerName"))
                  THEN TRIM(bm."brandName") || ' - ' || TRIM(bm."manufacturerName")
                  ELSE COALESCE(NULLIF(TRIM(bm."brandName"), ''), NULLIF(TRIM(bm."manufacturerName"), ''))
                END,
                ''
              )
            ) ${sqlDir},
            ir."ApplicableFromDate" DESC,
            ir."Rate" ASC
        `;
      }

      if (DB_SORT_FIELDS.includes(sortField)) {
        return prisma.itemRates.findMany({
          where: {
            ItemMasterid: id,
            deletedAt: null,
          },
          orderBy: [
            { [sortField]: dir },
            { createdAt: "desc" },
          ],
        });
      }

      return prisma.itemRates.findMany({
        where: {
          ItemMasterid: id,
          deletedAt: null,
        },
        orderBy: [
          { ApplicableFromDate: "desc" },
          { createdAt: "desc" },
        ],
      });
    };

    const [itemRates, transactionTypes] = await Promise.all([
      fetchItemRates(),

      prisma.transactionType.findMany({
        where: {
          TransactionType: {
            in: ["Receipt", "Issue", "Issued"],
            mode: "insensitive",
          },
          deletedAt: null,
        },
        select: {
          id: true,
          TransactionType: true,
        },
      }),
    ]);

    const receiptTypeIds = new Set(
      transactionTypes
        .filter(
          (item) =>
            String(item.TransactionType).trim().toLowerCase() === "receipt"
        )
        .map((item) => item.id)
    );

    const issueTypeIds = new Set(
      transactionTypes
        .filter((item) =>
          ["issue", "issued"].includes(
            String(item.TransactionType).trim().toLowerCase()
          )
        )
        .map((item) => item.id)
    );

    const txTypeIds = [...receiptTypeIds, ...issueTypeIds];

    const transactions = txTypeIds.length
      ? await prisma.issueReceipt.findMany({
          where: {
            ItemMasterid: id,
            TransactionTypeid: { in: txTypeIds },
            deletedAt: null,
          },
          select: {
            id: true,
            ItemBrandid: true,
            ItemTypeid: true,
            TransactionTypeid: true,
            Qty: true,
            Price: true,
            IssueDate: true,
            FromType: true,
            FromId: true,
            ToType: true,
            ToId: true,
            createdAt: true,
          },
          orderBy: [
            { IssueDate: "asc" },
            { createdAt: "asc" },
            { id: "asc" },
          ],
        })
      : [];

    // Group Receipt layers and Issue totals by brand, condition, and location.
    const receiptsByBucket = new Map();
    const issuedByBucket = new Map();

    for (const tx of transactions) {
      const qty = Number(tx.Qty) || 0;
      if (qty <= 0) continue;

      if (receiptTypeIds.has(tx.TransactionTypeid)) {
        const key = [
          tx.ItemBrandid || "",
          tx.ItemTypeid || "",
          normalizeBucketPart(tx.ToType),
          tx.ToId || "",
        ].join("::");

        if (!receiptsByBucket.has(key)) {
          receiptsByBucket.set(key, []);
        }

        receiptsByBucket.get(key).push({
          id: tx.id,
          brandId: tx.ItemBrandid || "",
          itemTypeId: tx.ItemTypeid || "",
          issueDate: tx.IssueDate,
          rate: Number(tx.Price) || 0,
          qty,
        });
      } else if (issueTypeIds.has(tx.TransactionTypeid)) {
        const key = [
          tx.ItemBrandid || "",
          tx.ItemTypeid || "",
          normalizeBucketPart(tx.FromType),
          tx.FromId || "",
        ].join("::");

        issuedByBucket.set(key, (issuedByBucket.get(key) || 0) + qty);
      }
    }

    // Apply FIFO consumption per bucket and aggregate per matching ItemRates row.
    const usageByRateId = new Map();
    const unmatchedLayers = new Map();

    for (const [bucketKey, layers] of receiptsByBucket.entries()) {
      let remainingIssued = issuedByBucket.get(bucketKey) || 0;

      for (const layer of layers) {
        const usedQty = Math.min(layer.qty, remainingIssued);
        const availableQty = Math.max(0, layer.qty - usedQty);
        remainingIssued = Math.max(0, remainingIssued - usedQty);

        const matchedRate = findMatchingRate(layer, itemRates);

        if (matchedRate) {
          const current = usageByRateId.get(matchedRate.id) || {
            usedQty: 0,
            availableQty: 0,
            totalQty: 0,
          };

          current.usedQty += usedQty;
          current.availableQty += availableQty;
          current.totalQty += layer.qty;
          usageByRateId.set(matchedRate.id, current);
        } else {
          const fallbackKey = `${layer.brandId}::${layer.rate}`;
          const current = unmatchedLayers.get(fallbackKey) || {
            id: `unmatched-${fallbackKey}`,
            BrandManufacturerid: layer.brandId || null,
            ApplicableFromDate: null,
            ApplicableToDate: null,
            Rate: layer.rate,
            usedQty: 0,
            availableQty: 0,
            totalQty: 0,
            isItemMasterRate: true,
          };

          current.usedQty += usedQty;
          current.availableQty += availableQty;
          current.totalQty += layer.qty;
          unmatchedLayers.set(fallbackKey, current);
        }
      }
    }

    // Resolve brand names for rows not joined in SQL and fallback rows.
    const brandIds = [
      ...new Set(
        [
          ...itemRates
            .filter((rate) => !rate.BrandManufacturerName)
            .map((rate) => rate.BrandManufacturerid),
          ...[...unmatchedLayers.values()].map(
            (layer) => layer.BrandManufacturerid
          ),
        ].filter(Boolean)
      ),
    ];

    const brands = brandIds.length
      ? await prisma.brandManufacturer.findMany({
          where: {
            id: { in: brandIds },
          },
          select: {
            id: true,
            brandName: true,
            manufacturerName: true,
          },
        })
      : [];

    const brandMap = new Map(
      brands.map((brand) => [String(brand.id), getBrandDisplayName(brand)])
    );

    const data = [
      ...itemRates.map((rate) => {
        const usage = usageByRateId.get(rate.id) || {
          usedQty: 0,
          availableQty: 0,
          totalQty: 0,
        };

        return {
          id: rate.id,
          BrandManufacturerid: rate.BrandManufacturerid,
          BrandManufacturerName:
            rate.BrandManufacturerName ||
            brandMap.get(String(rate.BrandManufacturerid || "")) ||
            "-",
          ApplicableFromDate: rate.ApplicableFromDate,
          ApplicableToDate: rate.ApplicableToDate,
          Rate: rate.Rate,
          usedQty: usage.usedQty,
          availableQty: usage.availableQty,
          totalQty: usage.totalQty,
          isItemMasterRate: false,
        };
      }),
      ...[...unmatchedLayers.values()].map((layer) => ({
        ...layer,
        BrandManufacturerName: layer.BrandManufacturerid
          ? brandMap.get(String(layer.BrandManufacturerid)) || "-"
          : "Item Master",
      })),
    ];

    if (COMPUTED_SORT_FIELDS.includes(sortField)) {
      const multiplier = dir === "desc" ? -1 : 1;
      data.sort(
        (a, b) => (Number(a[sortField] || 0) - Number(b[sortField] || 0)) * multiplier
      );
    }

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("ITEM MASTER RATES GET ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to fetch item rates.",
      },
      { status: 500 }
    );
  }
}
