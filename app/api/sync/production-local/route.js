import { NextResponse } from "next/server";
import { Prisma, PrismaClient } from "@prisma/client";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// =====================================================
// the inventory sync route.
// =====================================================

const makeClient = (url) =>
  new PrismaClient({ datasources: { db: { url } } });

const g = globalThis;
const localDb = (g.__productionSyncLocalDb ??= makeClient(process.env.LOCAL_DATABASE_URL));
const liveDb = (g.__productionSyncLiveDb ??= makeClient(process.env.LIVE_DATABASE_URL));

// =====================================================
// CONFIG
// =====================================================

const SYNC_MODELS = [
  { key: "shift", model: "shift", label: "Shift", required: ["name"] },
  { key: "unit", model: "unit", label: "Unit", required: ["unitName"] },
  { key: "machine", model: "machineMaster", label: "Machine", required: ["machineName"] },
  {
    key: "item",
    model: "itemMaster",
    label: "Item",
    required: ["ItemName"],
    parents: [
      { model: "machineMaster", field: "Machineid", optional: true },
      { model: "unit", field: "Unitid", optional: true },
    ],
  },

  {
    key: "production",
    model: "production",
    label: "Production",
    required: ["productionDate"],
    json: ["customFields"],
    parents: [
      { model: "shift", field: "shiftId", optional: true },
      { model: "machineMaster", field: "machineId", optional: true },
      { model: "itemMaster", field: "itemId", optional: true },
      { model: "unit", field: "unitId", optional: true },
    ],
  },
];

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
  if (cfg.hasLastSyncAt !== false) data.lastSyncAt = now;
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
// - supports several parent FKs per model
// =====================================================

async function syncModel(cfg, { sourceDb, targetDb, sourceName, targetName }) {
  const src = sourceDb[cfg.model];
  const tgt = targetDb[cfg.model];

  if (!src || !tgt) {
    throw new Error(`Prisma model "${cfg.model}" missing in source or target client.`);
  }

  const parentList = cfg.parents ?? (cfg.parent ? [cfg.parent] : []);
  const hasDeletedAt = cfg.hasDeletedAt !== false;

  for (const p of parentList) {
    if (!targetDb[p.model]) {
      throw new Error(`Parent Prisma model "${p.model}" missing in target client.`);
    }
  }

  const [records, targetRows, parentIdSets] = await Promise.all([
    src.findMany({ orderBy: { updatedAt: "asc" } }),
    tgt.findMany({
      select: { id: true, updatedAt: true, ...(hasDeletedAt ? { deletedAt: true } : {}) },
    }),
    Promise.all(
      parentList.map(async (p) => {
        const rows = await targetDb[p.model].findMany({ select: { id: true } });
        return new Set(rows.map((r) => r.id));
      }),
    ),
  ]);

  const targetIndex = new Map(targetRows.map((r) => [r.id, r]));

  const stats = emptyStats(records.length);
  const now = new Date();
  const fail = (rec, err) => pushError(stats, rec, err, sourceName, targetName, cfg.label);

  const toCreate = [];
  const toUpdate = []; // { rec, kind }

  // ---------- classify ----------
  for (const rec of records) {
    try {
      if (isMissing(rec.id)) throw new Error(`${cfg.label} ID missing`);
      if (isMissing(rec.updatedAt)) throw new Error(`${cfg.label} updatedAt missing`);

      for (const f of cfg.required ?? []) {
        if (isMissing(rec[f])) throw new Error(`${cfg.label}: "${f}" missing`);
      }

      parentList.forEach((p, i) => {
        const parentId = rec[p.field];
        if (isMissing(parentId)) {
          if (!p.optional) throw new Error(`${p.field} missing`);
        } else if (!parentIdSets[i].has(parentId)) {
          throw new Error(`Parent ${p.model} not found in target: ${parentId}`);
        }
      });

      const current = targetIndex.get(rec.id);

      if (!current) {
        toCreate.push(rec);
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
    } catch (batchError) {
      console.warn(
        `${cfg.label} batch create failed (${sourceName} -> ${targetName}), retrying row by row:`,
        batchError instanceof Error ? batchError.message : batchError,
      );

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
    } catch (batchError) {
      console.warn(
        `${cfg.label} batch update failed (${sourceName} -> ${targetName}), retrying row by row:`,
        batchError instanceof Error ? batchError.message : batchError,
      );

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
    result[cfg.key] = await syncModel(cfg, { sourceDb, targetDb, sourceName, targetName });
  }
  return result;
}

// Fails early with the exact wrong model name(s) and the valid ones.
function assertModelsExist() {
  const available = Object.values(Prisma.ModelName ?? {}).map(
    (name) => name.charAt(0).toLowerCase() + name.slice(1),
  );

  const wanted = new Set();
  for (const cfg of SYNC_MODELS) {
    wanted.add(cfg.model);
    for (const p of cfg.parents ?? (cfg.parent ? [cfg.parent] : [])) {
      wanted.add(p.model);
    }
  }

  const missing = [...wanted].filter(
    (name) =>
      typeof localDb[name]?.findMany !== "function" ||
      typeof liveDb[name]?.findMany !== "function",
  );

  if (missing.length) {
    throw new Error(
      `Prisma model(s) not found: ${missing.join(", ")}. ` +
      `Fix the "model" names in SYNC_MODELS. Available models: ${available.join(", ")}`,
    );
  }
}

async function countAll(db) {
  const entries = await Promise.all(
    SYNC_MODELS.map(async (cfg) => [cfg.key, await db[cfg.model].count()]),
  );
  return Object.fromEntries(entries);
}

// =====================================================
// POST /production sync  (LOCAL <-> LIVE)
// =====================================================

export async function POST() {
  if (g.__productionSyncRunning) {
    return NextResponse.json(
      { success: false, message: "A sync is already running." },
      { status: 409 },
    );
  }

  g.__productionSyncRunning = true;

  try {
    assertModelsExist();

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
          ? `Production synchronization completed with ${totalFailed} failed record(s).`
          : "Production synchronization completed.",
      totalFailed,
      equal,
      before: { local: localBefore, live: liveBefore },
      after: { local: localAfter, live: liveAfter },
      localToLive,
      liveToLocal,
    });
  } catch (error) {
    console.error("PRODUCTION SYNC ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Production sync failed.",
      },
      { status: 500 },
    );
  } finally {
    g.__productionSyncRunning = false;
  }
}