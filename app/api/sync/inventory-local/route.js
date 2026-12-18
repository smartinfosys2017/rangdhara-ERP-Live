import { NextResponse } from "next/server";
import { Prisma, PrismaClient } from "@prisma/client";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// =====================================================
// CLIENTS (singleton so hot-reload doesn't leak connections)
// =====================================================

const makeClient = (url) =>
  new PrismaClient({ datasources: { db: { url } } });

const g = globalThis;
const localDb = (g.__syncLocalDb ??= makeClient(process.env.LOCAL_DATABASE_URL));
const liveDb = (g.__syncLiveDb ??= makeClient(process.env.LIVE_DATABASE_URL));

// =====================================================
// CONFIG
// Order matters: parents first, children after.
//   required : fields that must be non-null
//   json     : nullable Json columns (null must be written as Prisma.DbNull)
//   parent   : FK that must already exist in the target DB
// =====================================================

const SYNC_MODELS = [
  {
    key: "itemGroups",
    model: "itemGroup",
    label: "Item Group",
    required: ["groupName"],
    json: ["customFields"],
  },
  {
    key: "units",
    model: "unit",
    label: "Unit",
    required: ["unitName", "abbreviation"],
    json: ["customFields"],
  },
  {
    key: "locations",
    model: "location",
    label: "Location",
    required: ["locationName", "locationCode"],
    json: ["customFields"],
  },
  {
    key: "brandManufacturers",
    model: "brandManufacturer",
    label: "Brand Manufacturer",
    required: ["brandName", "manufacturerName"],
    json: ["customFields"],
  },
  {
    key: "taxes",
    model: "tax",
    label: "Tax",
    required: ["name"],
  },
  {
    key: "transactionTypes",
    model: "transactionType",
    label: "Transaction Type",
    required: ["TransactionType", "EffectOnTransaction"],
    json: ["customFields"],
  },
  {
    key: "productTypes",
    model: "ptoductType",
    label: "Product Type",
    required: ["ProductType", "Description"],
    json: ["customFields"],
  },
  {
    key: "itemMasters",
    model: "itemMaster",
    label: "Item Master",
    required: ["ItemName", "ItemGroupid", "Unitid", "Tax1", "Tax2", "rather"],
    json: ["customFields"],
  },
  {
    key: "itemRates",
    model: "itemRates",
    label: "Item Rate",
    required: [
      "ItemGroupid",
      "ItemMasterid",
      "BrandManufacturerid",
      "ItemConditionid",
      "ApplicableFromDate",
      "Rate",
      "Unitid",
    ],
    parent: {
      field: "ItemMasterid",
      model: "itemMaster",
      optional: false,
    },
    json: ["customFields"],
  },
  {
    key: "issueReceipts",
    model: "issueReceipt",
    label: "Issue Receipt",
    required: [
      "ItemGroupid",
      "ItemMasterid",
      "ItemTypeid",
      "TransactionTypeid",
      "IssueDate",
      "Qty",
      "Issue_by",
      "isProduction",
    ],
    json: ["customFields"],
  },
  {
    key: "inventoryChangeLogs",
    model: "inventoryChangeLog",
    label: "Inventory Change Log",
    required: ["UserName", "Action"],
  },
  {
    key: "machineMasters",
    model: "machineMaster",
    label: "Machine",
    required: ["machineNumber", "machineName", "machineCode", "GroupName", "OperateId"],
    json: ["customFields"],
  },
  {
    key: "machineItemDetails",
    model: "machineItemDetails",
    label: "Machine Item Detail",
    required: ["machineId", "SelectedGroupName", "Selecteditem", "itemUnit", "itemQty"],
    parent: { field: "machineId", model: "machineMaster", optional: false },
  },
  {
    key: "machineChangeLogs",
    model: "machineChangeLog",
    label: "Machine Change Log",
    required: ["UserName", "Action"],
    parent: { field: "machineId", model: "machineMaster", optional: true },
  },
];
// Fields that really exist on each model (accessor name -> Set of field names)
const MODEL_FIELDS = Object.fromEntries(
  Prisma.dmmf.datamodel.models.map((m) => [
    m.name.charAt(0).toLowerCase() + m.name.slice(1),
    new Set(m.fields.map((f) => f.name)),
  ]),
);
const CHUNK_SIZE = 200;
const MAX_ERRORS_PER_MODEL = 50;

// =====================================================
// HELPERS
// =====================================================

const isMissing = (v) => v === undefined || v === null;

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function toData(record, cfg, now, { withId }) {
  const data = { ...record };
  if (MODEL_FIELDS[cfg.model]?.has("lastSyncAt")) data.lastSyncAt = now;
  if (!withId) delete data.id;
  for (const f of cfg.json ?? []) {
    if (data[f] === null) data[f] = Prisma.DbNull;
  }
  return data;
}

function emptyStats(total) {
  return {
    total,
    created: 0,
    updated: 0,
    deleted: 0,
    restored: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };
}

function pushError(stats, record, error, sourceName, targetName, label) {
  stats.failed++;
  if (stats.errors.length < MAX_ERRORS_PER_MODEL) {
    stats.errors.push({
      id: record?.id ?? null,
      model: label,
      source: sourceName,
      target: targetName,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// =====================================================
// GENERIC SYNC: CREATE + UPDATE + SOFT DELETE + RESTORE
// - 2 reads (source rows + lightweight target index) instead of N lookups
// - batched createMany / transactional updates
// - falls back to row-by-row only when a batch fails, to isolate bad rows
// =====================================================

async function syncModel(cfg, { sourceDb, targetDb, sourceName, targetName }) {
  const src = sourceDb[cfg.model];
  const tgt = targetDb[cfg.model];
  const fields = MODEL_FIELDS[cfg.model];

  if (!src || !tgt || !fields) {
    throw new Error(`Prisma model "${cfg.model}" missing in source or target client.`);
  }

  const hasUpdatedAt = fields.has("updatedAt");
  const hasDeletedAt = fields.has("deletedAt");
  const required = (cfg.required ?? []).filter((f) => fields.has(f));

  const select = {
    id: true,
    ...(hasUpdatedAt ? { updatedAt: true } : {}),
    ...(hasDeletedAt ? { deletedAt: true } : {}),
  };

  const [records, targetRows, parentRows] = await Promise.all([
    src.findMany(hasUpdatedAt ? { orderBy: { updatedAt: "asc" } } : undefined),
    tgt.findMany({ select }),
    cfg.parent
      ? targetDb[cfg.parent.model].findMany({ select: { id: true } })
      : Promise.resolve(null),
  ]);

  const targetIndex = new Map(targetRows.map((r) => [r.id, r]));
  const parentIds = parentRows ? new Set(parentRows.map((r) => r.id)) : null;

  const stats = emptyStats(records.length);
  const now = new Date();
  const fail = (rec, err) => pushError(stats, rec, err, sourceName, targetName, cfg.label);

  const toCreate = [];
  const toUpdate = []; // { rec, kind }

  // ---------- classify ----------
  for (const rec of records) {
    try {
      if (isMissing(rec.id)) throw new Error(`${cfg.label} ID missing`);
      if (hasUpdatedAt && isMissing(rec.updatedAt)) {
        throw new Error(`${cfg.label} updatedAt missing`);
      }

      for (const f of required) {
        if (isMissing(rec[f])) throw new Error(`${cfg.label}: "${f}" missing`);
      }

      if (cfg.parent) {
        const parentId = rec[cfg.parent.field];
        if (isMissing(parentId)) {
          if (!cfg.parent.optional) throw new Error(`${cfg.parent.field} missing`);
        } else if (!parentIds.has(parentId)) {
          throw new Error(`Parent ${cfg.parent.model} not found in target: ${parentId}`);
        }
      }

      const current = targetIndex.get(rec.id);

      if (!current) {
        toCreate.push(rec);
        continue;
      }
      // Models without updatedAt are insert-only
      if (!hasUpdatedAt) {
        stats.skipped++;
        continue;
      }
      // Newer side wins
      if (new Date(rec.updatedAt).getTime() <= new Date(current.updatedAt).getTime()) {
        stats.skipped++;
        continue;
      }

      const kind = rec.deletedAt ? "deleted" : current.deletedAt ? "restored" : "updated";
      toUpdate.push({ rec, kind });
    } catch (err) {
      fail(rec, err);
    }
  }

  // ---------- create ----------
  const countCreated = (rec) => (rec.deletedAt ? stats.deleted++ : stats.created++);

  for (const batch of chunk(toCreate, CHUNK_SIZE)) {
    try {
      await tgt.createMany({
        data: batch.map((r) => toData(r, cfg, now, { withId: true })),
      });
      batch.forEach(countCreated);
    } catch {
      // isolate the bad row(s)
      for (const rec of batch) {
        try {
          await tgt.create({ data: toData(rec, cfg, now, { withId: true }) });
          countCreated(rec);
        } catch (err) {
          fail(rec, err);
        }
      }
    }
  }

  // ---------- update ----------
  for (const batch of chunk(toUpdate, CHUNK_SIZE)) {
    try {
      await targetDb.$transaction(
        batch.map(({ rec }) =>
          tgt.update({
            where: { id: rec.id },
            data: toData(rec, cfg, now, { withId: false }),
          }),
        ),
      );
      batch.forEach(({ kind }) => stats[kind]++);
    } catch {
      for (const { rec, kind } of batch) {
        try {
          await tgt.update({
            where: { id: rec.id },
            data: toData(rec, cfg, now, { withId: false }),
          });
          stats[kind]++;
        } catch (err) {
          fail(rec, err);
        }
      }
    }
  }

  return stats;
}

async function runDirection(sourceDb, targetDb, sourceName, targetName) {
  const result = {};
  for (const cfg of SYNC_MODELS) {
    try {
      result[cfg.key] = await syncModel(cfg, { sourceDb, targetDb, sourceName, targetName });
    } catch (err) {
      console.error(`SYNC ${sourceName} -> ${targetName} (${cfg.label}) FAILED`, err);
      const stats = emptyStats(0);
      stats.failed = 1;
      stats.errors.push({
        id: null,
        model: cfg.label,
        source: sourceName,
        target: targetName,
        error: err instanceof Error ? err.message : String(err),
      });
      result[cfg.key] = stats;
    }
  }
  return result;
}

async function countAll(db) {
  const entries = await Promise.all(
    SYNC_MODELS.map(async (cfg) => [cfg.key, await db[cfg.model].count()]),
  );
  return Object.fromEntries(entries);
}

// =====================================================
// POST /inventory sync  (LOCAL <-> LIVE)
// =====================================================

export async function POST() {
  if (g.__inventorySyncRunning) {
    return NextResponse.json(
      { success: false, message: "A sync is already running." },
      { status: 409 },
    );
  }

  g.__inventorySyncRunning = true;

  try {
    await Promise.all([localDb.$queryRaw`SELECT 1`, liveDb.$queryRaw`SELECT 1`]);

    const [localBefore, liveBefore] = await Promise.all([
      countAll(localDb),
      countAll(liveDb),
    ]);

    // Sequential on purpose: LOCAL -> LIVE, then LIVE -> LOCAL
    const localToLive = await runDirection(localDb, liveDb, "LOCAL", "LIVE");
    const liveToLocal = await runDirection(liveDb, localDb, "LIVE", "LOCAL");

    const [localAfter, liveAfter] = await Promise.all([
      countAll(localDb),
      countAll(liveDb),
    ]);

    const equal = Object.fromEntries(
      SYNC_MODELS.map((c) => [c.key, localAfter[c.key] === liveAfter[c.key]]),
    );

    const totalFailed = [localToLive, liveToLocal].reduce(
      (sum, dir) => sum + Object.values(dir).reduce((s, r) => s + r.failed, 0),
      0,
    );

    return NextResponse.json({
      success: true,
      message:
        totalFailed > 0
          ? `Inventory synchronization completed with ${totalFailed} failed record(s).`
          : "Inventory synchronization completed.",
      totalFailed,
      equal,
      before: { local: localBefore, live: liveBefore },
      after: { local: localAfter, live: liveAfter },
      localToLive,
      liveToLocal,
    });
  } catch (error) {
    console.error("INVENTORY SYNC ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Inventory sync failed.",
      },
      { status: 500 },
    );
  } finally {
    g.__inventorySyncRunning = false;
  }
}