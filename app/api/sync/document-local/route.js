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
    key: "document",
    model: "document",
    label: "Document",
    required: ["documentTitle"],
    json: ["customFields"],
  },
  {
    key: "documentVersion",
    model: "documentVersion",
    label: "Document Version",
    required: ["documentId", "versionNumber", "documentNumber"],
    parent: {
      model: "document",
      field: "documentId",
    },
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
  const data = { ...record, lastSyncAt: now };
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

  if (!src || !tgt) {
    throw new Error(`Prisma model "${cfg.model}" missing in source or target client.`);
  }

  const [records, targetRows, parentRows] = await Promise.all([
    src.findMany({ orderBy: { updatedAt: "asc" } }),
    tgt.findMany({
      select: {
        id: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
      },
    }),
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
      if (isMissing(rec.createdAt)) {
        throw new Error(`${cfg.label} createdAt missing`);
      }

      for (const f of cfg.required ?? []) {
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

      // Compare updatedAt when available, otherwise createdAt.
      const sourceTime = new Date(
        rec.updatedAt ?? rec.createdAt
      ).getTime();

      const targetTime = new Date(
        current.updatedAt ?? current.createdAt
      ).getTime();

      if (
        Number.isFinite(sourceTime) &&
        Number.isFinite(targetTime) &&
        sourceTime <= targetTime
      ) {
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
    result[cfg.key] = await syncModel(cfg, { sourceDb, targetDb, sourceName, targetName });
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
    // Update lastSyncAt only after both directions finish without failures.
    if (totalFailed === 0) {
      const syncCompletedAt = new Date();

      for (const cfg of SYNC_MODELS) {
        await Promise.all([
          localDb[cfg.model].updateMany({
            data: { lastSyncAt: syncCompletedAt },
          }),
          liveDb[cfg.model].updateMany({
            data: { lastSyncAt: syncCompletedAt },
          }),
        ]);
      }
    }
    return NextResponse.json({
      success: true,
      message:
        totalFailed > 0
          ? `Document synchronization completed with ${totalFailed} failed record(s).`
          : "Document synchronization completed.",
      totalFailed,
      equal,
      before: { local: localBefore, live: liveBefore },
      after: { local: localAfter, live: liveAfter },
      localToLive,
      liveToLocal,
    });
  } catch (error) {
    console.error("DOCUMENT SYNC ERROR", error);

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Document sync failed.",
      },
      { status: 500 },
    );
  } finally {
    g.__inventorySyncRunning = false;
  }
}