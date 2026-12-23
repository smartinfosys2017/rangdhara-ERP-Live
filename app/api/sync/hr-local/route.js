import { NextResponse } from "next/server";
import { Prisma, PrismaClient } from "@prisma/client";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// =====================================================
// PRISMA CLIENTS (lazy, cached on globalThis)
// =====================================================

const g = globalThis;

const getDb = (cacheKey, envVar) => {
  if (!g[cacheKey]) {
    const url = process.env[envVar];
    if (!url) throw new Error(`${envVar} is not set.`);
    g[cacheKey] = new PrismaClient({ datasources: { db: { url } } });
  }
  return g[cacheKey];
};

// =====================================================
// SYNC MODELS (parents first, children after)
//
// required   : fields that must not be null
// json       : nullable JSON columns
// parent     : { model, field, optional } FK dependency in target DB
// softDelete : set false if model has no deletedAt
// =====================================================

const SYNC_MODELS = [
  { key: "securities", model: "security", label: "Employment Bond/Security Deposit", required: ["securityName"], json: ["customFields"] },
  {
    key: "departments",
    model: "department",
    label: "Department",
    required: [],
    json: ["customFields"],
    softDelete: false,
  },
  {
    key: "positions",
    model: "position",
    label: "Job Position/Designation",
    required: ["positionName"],
    json: ["customFields"],
    parent: { model: "department", field: "departmentId", optional: true },
  },
  { key: "checklistItems", model: "checklistItem", label: "Checklist Item", required: ["itemName"] },
  { key: "holidays", model: "holiday", label: "Holiday", required: ["name", "fromDate", "toDate"], json: ["customFields"], },
  { key: "breakTimes", model: "breakTime", label: "Break Time", required: ["name", "fromTime", "toTime"], json: ["customFields"], },
  { key: "shifts", model: "shift", label: "Shift", required: ["name", "inTime", "outTime"], json: ["customFields"], },
  { key: "payHeadTypes", model: "payHeadType", label: "PayHead Type", required: ["name"], json: ["customFields"] },
  { key: "attendanceEntryTypes", model: "attendanceEntryType", label: "Attendance Entry Type", required: ["name"], json: ["customFields"] },
];

const CHUNK_SIZE = 200;
const MAX_ERRORS_PER_MODEL = 50;

// =====================================================
// HELPERS
// =====================================================

const isMissing = (v) => v === undefined || v === null;
const hasSoftDelete = (cfg) => cfg.softDelete !== false;

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function toData(record, cfg, now, withId) {
  const { id, ...rest } = record;
  const data = withId ? { id, ...rest } : rest;
  data.lastSyncAt = now;

  if (!hasSoftDelete(cfg)) delete data.deletedAt;

  for (const field of cfg.json ?? []) {
    if (data[field] === null) data[field] = Prisma.DbNull;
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

function makeFail(stats, cfg, sourceName, targetName) {
  return (record, error) => {
    stats.failed++;
    if (stats.errors.length < MAX_ERRORS_PER_MODEL) {
      stats.errors.push({
        id: record?.id ?? null,
        model: cfg.label,
        source: sourceName,
        target: targetName,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}

// =====================================================
// STEP 1: LIGHTWEIGHT INDEX (id, updatedAt, deletedAt only)
// =====================================================

async function loadIndex(db, cfg) {
  const rows = await db[cfg.model].findMany({
    select: {
      id: true,
      updatedAt: true,
      ...(hasSoftDelete(cfg) ? { deletedAt: true } : {}),
    },
  });
  return new Map(rows.map((r) => [r.id, r]));
}

// =====================================================
// STEP 2: DIFF
// Each record is newer on at most one side, so the two
// directions never touch the same row and can run in parallel.
// =====================================================

function planDirection(cfg, srcIndex, tgtIndex, fail) {
  const toCreate = [];
  const toUpdate = []; // { id, kind }
  const softDelete = hasSoftDelete(cfg);

  for (const [id, s] of srcIndex) {
    if (isMissing(s.updatedAt)) {
      fail({ id }, new Error(`${cfg.label} updatedAt missing`));
      continue;
    }

    const t = tgtIndex.get(id);

    if (!t) {
      toCreate.push(id);
      continue;
    }

    if (new Date(s.updatedAt).getTime() <= new Date(t.updatedAt).getTime()) continue;

    const kind = !softDelete
      ? "updated"
      : s.deletedAt
        ? "deleted"
        : t.deletedAt
          ? "restored"
          : "updated";

    toUpdate.push({ id, kind });
  }

  return { toCreate, toUpdate };
}

// =====================================================
// STEP 3: APPLY (fetch full rows only for what changed)
// =====================================================

async function validate(rec, cfg, parentIds) {
  if (isMissing(rec.id)) throw new Error(`${cfg.label} ID missing`);

  for (const field of cfg.required ?? []) {
    if (isMissing(rec[field])) {
      throw new Error(`${cfg.label}: "${field}" missing`);
    }
  }

  if (cfg.parent) {
    const parentId = rec[cfg.parent.field];
    if (isMissing(parentId)) {
      if (!cfg.parent.optional) throw new Error(`${cfg.parent.field} missing`);
    } else if (!parentIds.has(parentId)) {
      throw new Error(`Parent ${cfg.parent.model} not found in target: ${parentId}`);
    }
  }
}

async function applyPlan(cfg, plan, { sourceDb, targetDb, sourceName, targetName }, stats) {
  const src = sourceDb[cfg.model];
  const tgt = targetDb[cfg.model];
  const now = new Date();
  const fail = makeFail(stats, cfg, sourceName, targetName);

  const parentIds = cfg.parent
    ? new Set(
      (await targetDb[cfg.parent.model].findMany({ select: { id: true } })).map((r) => r.id),
    )
    : null;

  // Fetch a batch of full records by id and drop the invalid ones.
  const loadValid = async (ids) => {
    const rows = await src.findMany({ where: { id: { in: ids } } });
    const valid = [];
    for (const rec of rows) {
      try {
        await validate(rec, cfg, parentIds);
        valid.push(rec);
      } catch (e) {
        fail(rec, e);
      }
    }
    return valid;
  };

  const countCreated = (rec) => {
    if (hasSoftDelete(cfg) && rec.deletedAt) stats.deleted++;
    else stats.created++;
  };

  // ---------- CREATE ----------
  for (const ids of chunk(plan.toCreate, CHUNK_SIZE)) {
    const batch = await loadValid(ids);
    if (!batch.length) continue;

    try {
      await tgt.createMany({
        data: batch.map((r) => toData(r, cfg, now, true)),
      });
      batch.forEach(countCreated);
    } catch {
      for (const rec of batch) {
        try {
          await tgt.create({ data: toData(rec, cfg, now, true) });
          countCreated(rec);
        } catch (e) {
          fail(rec, e);
        }
      }
    }
  }

  // ---------- UPDATE ----------
  const kindById = new Map(plan.toUpdate.map(({ id, kind }) => [id, kind]));

  for (const items of chunk(plan.toUpdate, CHUNK_SIZE)) {
    const batch = await loadValid(items.map((i) => i.id));
    if (!batch.length) continue;

    const run = (rec) =>
      tgt.update({
        where: { id: rec.id },
        data: toData(rec, cfg, now, false),
      });

    try {
      await targetDb.$transaction(batch.map(run));
      batch.forEach((rec) => stats[kindById.get(rec.id)]++);
    } catch {
      for (const rec of batch) {
        try {
          await run(rec);
          stats[kindById.get(rec.id)]++;
        } catch (e) {
          fail(rec, e);
        }
      }
    }
  }
}

// =====================================================
// SYNC ONE MODEL (both directions at once)
// =====================================================

async function syncModel(cfg, localDb, liveDb) {
  const [localIdx, liveIdx] = await Promise.all([
    loadIndex(localDb, cfg),
    loadIndex(liveDb, cfg),
  ]);

  const l2l = emptyStats(localIdx.size); // local -> live
  const v2l = emptyStats(liveIdx.size); // live -> local

  const ctxLocalToLive = {
    sourceDb: localDb,
    targetDb: liveDb,
    sourceName: "LOCAL",
    targetName: "LIVE",
  };
  const ctxLiveToLocal = {
    sourceDb: liveDb,
    targetDb: localDb,
    sourceName: "LIVE",
    targetName: "LOCAL",
  };

  const planA = planDirection(cfg, localIdx, liveIdx, makeFail(l2l, cfg, "LOCAL", "LIVE"));
  const planB = planDirection(cfg, liveIdx, localIdx, makeFail(v2l, cfg, "LIVE", "LOCAL"));

  l2l.skipped = l2l.total - planA.toCreate.length - planA.toUpdate.length - l2l.failed;
  v2l.skipped = v2l.total - planB.toCreate.length - planB.toUpdate.length - v2l.failed;

  await Promise.all([
    applyPlan(cfg, planA, ctxLocalToLive, l2l),
    applyPlan(cfg, planB, ctxLiveToLocal, v2l),
  ]);

  return { localToLive: l2l, liveToLocal: v2l };
}

// =====================================================
// COUNTS
// =====================================================

async function countAll(db) {
  const entries = await Promise.all(
    SYNC_MODELS.map(async (cfg) => [cfg.key, await db[cfg.model].count()]),
  );
  return Object.fromEntries(entries);
}

const sumFailed = (direction) =>
  Object.values(direction).reduce((sum, r) => sum + r.failed, 0);

// =====================================================
// POST / HR SYNC (LOCAL <-> LIVE)
// =====================================================

export async function POST(request) {
  if (g.__hrSyncRunning) {
    return NextResponse.json(
      { success: false, message: "A sync is already running." },
      { status: 409 },
    );
  }

  g.__hrSyncRunning = true;

  try {
    // Optional delete propagation for models without soft-delete (e.g. Department).
    let deleteDepartmentIds = [];
    if (request) {
      const body = await request.json().catch(() => ({}));
      if (Array.isArray(body?.deleteDepartmentIds)) {
        deleteDepartmentIds = [
          ...new Set(
            body.deleteDepartmentIds
              .map((id) => String(id ?? "").trim())
              .filter(Boolean),
          ),
        ];
      }
    }

    const localDb = getDb("__syncLocalDb", "LOCAL_DATABASE_URL");
    const liveDb = getDb("__syncLiveDb", "LIVE_DATABASE_URL");

    // Propagate hard-deleted department IDs to both DBs before diffing
    // so deleted records are not re-created by the opposite DB.
    if (deleteDepartmentIds.length > 0) {
      await Promise.allSettled([
        localDb.department.deleteMany({ where: { id: { in: deleteDepartmentIds } } }),
        liveDb.department.deleteMany({ where: { id: { in: deleteDepartmentIds } } }),
      ]);
    }

    // Connection check + "before" counts in one round trip
    const [localBefore, liveBefore] = await Promise.all([
      countAll(localDb),
      countAll(liveDb),
    ]);

    const localToLive = {};
    const liveToLocal = {};

    // Models stay sequential (parent before child)
    for (const cfg of SYNC_MODELS) {
      const res = await syncModel(cfg, localDb, liveDb);
      localToLive[cfg.key] = res.localToLive;
      liveToLocal[cfg.key] = res.liveToLocal;
    }

    const [localAfter, liveAfter] = await Promise.all([
      countAll(localDb),
      countAll(liveDb),
    ]);

    const equal = Object.fromEntries(
      SYNC_MODELS.map((cfg) => [cfg.key, localAfter[cfg.key] === liveAfter[cfg.key]]),
    );

    const totalFailed = sumFailed(localToLive) + sumFailed(liveToLocal);

    return NextResponse.json({
      success: true,
      message:
        totalFailed > 0
          ? `HR synchronization completed with ${totalFailed} failed record(s).`
          : "HR synchronization completed.",
      totalFailed,
      equal,
      before: { local: localBefore, live: liveBefore },
      after: { local: localAfter, live: liveAfter },
      localToLive,
      liveToLocal,
    });
  } catch (error) {
    console.error("HR SYNC ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "HR sync failed.",
      },
      { status: 500 },
    );
  } finally {
    g.__hrSyncRunning = false;
  }
}