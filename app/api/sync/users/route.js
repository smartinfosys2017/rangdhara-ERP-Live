import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

// =======================================================
// PRISMA CLIENTS
// =======================================================

const globalForPrisma = globalThis;

const localPrisma = globalForPrisma.localPrisma || new PrismaClient();

const livePrisma =
  globalForPrisma.livePrisma ||
  new PrismaClient({ datasourceUrl: process.env.LIVE_DATABASE_URL });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.localPrisma = localPrisma;
  globalForPrisma.livePrisma = livePrisma;
}

// In-memory lock. For multi-instance / serverless deployments use a DB
// advisory lock or a lock table instead.
let syncRunning = false;

const CHUNK_SIZE = 100;

// =======================================================
// FIELD LISTS (passwords / sessions / lastSignInAt are NOT synced)
// =======================================================

const ROLE_FIELDS = [
  "name",
  "description",
  "status",
  "isTrashed",
  "isProtected",
  "isDefault",
  "createdByUserId",
];

const USER_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "country",
  "timezone",
  "name",
  "roleId",
  "status",
  "isTrashed",
  "avatar",
  "invitedByUserId",
  "isProtected",
  "emailVerifiedAt",
];

const DETAIL_FIELDS = [
  "name",
  "profilePhoto",
  "availability",
  "birthday",
  "gender",
  "address",
  "city",
  "state",
  "country",
  "postalCode",
  "publicProfile",
  "socialLinkedin",
  "socialTwitch",
  "socialX",
  "socialDribbble",
  "referralCode",
  "referralLink",
];

const PERMISSION_FIELDS = ["name", "description", "createdByUserId"];

// =======================================================
// HELPERS
// =======================================================

const counter = () => ({
  total: 0,
  created: 0,
  updated: 0,
  skipped: 0,
  failed: 0,
});

const toSelect = (fields, extra = {}) => ({
  id: true,
  ...Object.fromEntries(fields.map((f) => [f, true])),
  ...extra,
});

/** Pick fields, turning undefined into null. */
const pick = (source, fields) =>
  Object.fromEntries(fields.map((f) => [f, source[f] ?? null]));

const comparable = (value) =>
  value instanceof Date ? value.getTime() : (value ?? null);

const hasChanges = (next, current) =>
  Object.keys(next).some((k) => comparable(next[k]) !== comparable(current[k]));

const emailKey = (email) => email?.trim().toLowerCase() || null;

const chunk = (arr, size = CHUNK_SIZE) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const addError = (errors, type, key, error) =>
  errors.push({
    type,
    key,
    error: error?.message || "Unknown error",
  });

/**
 * Bulk create. Tries createMany per chunk; if a chunk fails it falls back
 * to single creates so only the bad rows are reported.
 * Returns the set of row ids that failed.
 */
const batchCreate = async (delegate, rows, type, errors, labelOf) => {
  const failed = new Set();
  let created = 0;

  for (const part of chunk(rows)) {
    try {
      const res = await delegate.createMany({
        data: part,
        skipDuplicates: true,
      });
      created += res.count;
    } catch {
      for (const row of part) {
        try {
          await delegate.create({ data: row });
          created++;
        } catch (err) {
          failed.add(row.id);
          addError(errors, type, labelOf(row), err);
        }
      }
    }
  }

  return { created, failed };
};

/**
 * Bulk update. `items` = [{ id, label, op }] where op is an un-awaited
 * Prisma promise. Runs each chunk in one transaction; on failure falls back
 * to running the chunk's ops one by one.
 * Returns the set of ids that failed.
 */
const batchUpdate = async (items, type, errors) => {
  const failed = new Set();
  let updated = 0;

  for (const part of chunk(items, 50)) {
    try {
      await livePrisma.$transaction(part.map((i) => i.op));
      updated += part.length;
    } catch {
      for (const item of part) {
        try {
          await item.op;
          updated++;
        } catch (err) {
          failed.add(item.id);
          addError(errors, type, item.label, err);
        }
      }
    }
  }

  return { updated, failed };
};

// =======================================================
// 2. SYNC ROLES  (matched by slug)
// Returns Map<localRoleId, liveRoleId> and the set of failed local ids
// =======================================================

async function syncRoles(stats, errors) {
  const [localRoles, liveRoles] = await Promise.all([
    localPrisma.userRole.findMany({
      select: toSelect([...ROLE_FIELDS, "slug", "parentId"]),
      orderBy: { id: "asc" },
    }),
    livePrisma.userRole.findMany({
      select: toSelect([...ROLE_FIELDS, "slug", "parentId"]),
    }),
  ]);

  stats.total = localRoles.length;

  const liveBySlug = new Map(liveRoles.map((r) => [r.slug, r]));
  const roleIdMap = new Map(); // local id -> live id
  const failedLocalIds = new Set();

  const toCreate = [];
  const toUpdate = [];

  for (const role of localRoles) {
    const data = pick(role, ROLE_FIELDS);
    const live = liveBySlug.get(role.slug);

    if (!live) {
      roleIdMap.set(role.id, role.id); // preserve local id
      // parentId is set in a second pass so ordering never matters
      toCreate.push({ id: role.id, slug: role.slug, ...data, parentId: null });
    } else {
      roleIdMap.set(role.id, live.id);

      if (hasChanges(data, live)) {
        toUpdate.push({
          id: role.id,
          label: role.slug,
          op: livePrisma.userRole.update({ where: { id: live.id }, data }),
        });
      } else {
        stats.skipped++;
      }
    }
  }

  // ---- create / update
  const createRes = await batchCreate(
    livePrisma.userRole,
    toCreate,
    "ROLE",
    errors,
    (r) => r.slug,
  );
  stats.created += createRes.created;
  createRes.failed.forEach((id) => failedLocalIds.add(id));

  const updateRes = await batchUpdate(toUpdate, "ROLE", errors);
  stats.updated += updateRes.updated;
  updateRes.failed.forEach((id) => failedLocalIds.add(id));

  // ---- second pass: remap parentId to live ids
  const currentParent = new Map(
    liveRoles.map((r) => [r.id, r.parentId ?? null]),
  );
  const parentUpdates = [];

  for (const role of localRoles) {
    if (failedLocalIds.has(role.id)) continue;

    const liveId = roleIdMap.get(role.id);
    const desired = role.parentId
      ? (roleIdMap.get(role.parentId) ?? null)
      : null;

    if ((currentParent.get(liveId) ?? null) !== desired) {
      parentUpdates.push({
        id: role.id,
        label: `${role.slug} (parent)`,
        op: livePrisma.userRole.update({
          where: { id: liveId },
          data: { parentId: desired },
        }),
      });
    }
  }

  const parentRes = await batchUpdate(parentUpdates, "ROLE_PARENT", errors);
  parentRes.failed.forEach((id) => failedLocalIds.add(id));

  stats.failed = failedLocalIds.size;

  return { roleIdMap, failedLocalIds };
}

// =======================================================
// 1. SYNC PERMISSIONS  (matched by slug)
// Returns Map<localPermId, livePermId> and the set of failed local ids
// =======================================================

async function syncPermissions(stats, errors) {
  const [localPerms, livePerms] = await Promise.all([
    localPrisma.userPermission.findMany({
      select: toSelect([...PERMISSION_FIELDS, "slug"]),
    }),
    livePrisma.userPermission.findMany({
      select: toSelect([...PERMISSION_FIELDS, "slug"]),
    }),
  ]);

  stats.permissions.total = localPerms.length;

  const liveBySlug = new Map(livePerms.map((p) => [p.slug, p]));
  const permIdMap = new Map();
  const toCreate = [];
  const toUpdate = [];

  for (const perm of localPerms) {
    const data = pick(perm, PERMISSION_FIELDS);
    const live = liveBySlug.get(perm.slug);

    if (!live) {
      permIdMap.set(perm.id, perm.id);
      toCreate.push({ id: perm.id, slug: perm.slug, ...data });
    } else {
      permIdMap.set(perm.id, live.id);
      if (hasChanges(data, live)) {
        toUpdate.push({
          id: perm.id,
          label: perm.slug,
          op: livePrisma.userPermission.update({
            where: { id: live.id },
            data,
          }),
        });
      } else {
        stats.permissions.skipped++;
      }
    }
  }

  const c = await batchCreate(
    livePrisma.userPermission,
    toCreate,
    "PERMISSION",
    errors,
    (p) => p.slug,
  );
  const u = await batchUpdate(toUpdate, "PERMISSION", errors);

  stats.permissions.created += c.created;
  stats.permissions.updated += u.updated;
  const failedPermIds = new Set([...c.failed, ...u.failed]);
  stats.permissions.failed += failedPermIds.size;

  return { permIdMap, failedPermIds };
}

// =======================================================
// 3. SYNC ROLE <-> PERMISSION LINKS
// Runs after both roles and permissions exist in LIVE
// =======================================================

async function syncRolePermissions(
  permIdMap,
  failedPermIds,
  roleIdMap,
  failedRoleIds,
  stats,
  errors,
  prune,
) {
  const [localLinks, liveLinks] = await Promise.all([
    localPrisma.userRolePermission.findMany({
      select: { roleId: true, permissionId: true },
    }),
    livePrisma.userRolePermission.findMany({
      select: { id: true, roleId: true, permissionId: true },
    }),
  ]);

  const desired = new Map(); // key -> row
  for (const link of localLinks) {
    if (failedRoleIds.has(link.roleId)) continue;
    const roleId = roleIdMap.get(link.roleId);
    const permissionId = permIdMap.get(link.permissionId);
    if (!roleId || !permissionId || failedPermIds.has(link.permissionId)) continue;
    desired.set(`${roleId}:${permissionId}`, { roleId, permissionId });
  }

  const existingKeys = new Set(
    liveLinks.map((l) => `${l.roleId}:${l.permissionId}`),
  );

  const missing = [...desired.entries()]
    .filter(([key]) => !existingKeys.has(key))
    .map(([, row]) => row);

  for (const part of chunk(missing, 500)) {
    try {
      const res = await livePrisma.userRolePermission.createMany({
        data: part,
        skipDuplicates: true,
      });
      stats.permissions.linksCreated += res.count;
    } catch (err) {
      addError(errors, "ROLE_PERMISSION", `${part.length} links`, err);
    }
  }

  if (prune) {
    const syncedRoleIds = new Set(roleIdMap.values());
    const extraIds = liveLinks
      .filter(
        (l) =>
          syncedRoleIds.has(l.roleId) &&
          !desired.has(`${l.roleId}:${l.permissionId}`),
      )
      .map((l) => l.id);

    for (const part of chunk(extraIds, 500)) {
      try {
        const res = await livePrisma.userRolePermission.deleteMany({
          where: { id: { in: part } },
        });
        stats.permissions.linksRemoved += res.count;
      } catch (err) {
        addError(errors, "ROLE_PERMISSION_PRUNE", `${part.length} links`, err);
      }
    }
  }
}

// =======================================================
// 4. SYNC USERS
// Returns Map<localUserId, liveUserId> and failed local ids
// =======================================================

async function syncUsers(localUsers, roleIdMap, failedRoleIds, stats, errors) {
  stats.total = localUsers.length;

  // One query for all live users instead of 1-2 per user
  const liveUsers = await livePrisma.user.findMany({
    select: toSelect(USER_FIELDS),
  });

  const liveById = new Map(liveUsers.map((u) => [u.id, u]));
  const liveByEmail = new Map(liveUsers.map((u) => [emailKey(u.email), u]));

  // ---- pass 1: resolve live id for every local user
  const userIdMap = new Map();
  const failedLocalIds = new Set();
  const resolved = []; // { user, live }

  for (const user of localUsers) {
    const byId = liveById.get(user.id);
    const byEmail = liveByEmail.get(emailKey(user.email));

    // Same id in live but the email belongs to a different live user -> unsafe
    if (byId && byEmail && byId.id !== byEmail.id) {
      failedLocalIds.add(user.id);
      addError(
        errors,
        "USER",
        user.email,
        new Error(
          `Conflict: id ${user.id} and email belong to different LIVE users.`,
        ),
      );
      continue;
    }

    const live = byId || byEmail || null;
    userIdMap.set(user.id, live ? live.id : user.id);
    resolved.push({ user, live });
  }

  // ---- pass 2: build create / update lists
  const toCreate = [];
  const toUpdate = [];

  for (const { user, live } of resolved) {
    const liveRoleId = roleIdMap.get(user.roleId);

    if (!liveRoleId || failedRoleIds.has(user.roleId)) {
      failedLocalIds.add(user.id);
      addError(
        errors,
        "USER",
        user.email,
        new Error(`Role ${user.roleId} could not be resolved in LIVE.`),
      );
      continue;
    }

    const data = {
      ...pick(user, USER_FIELDS),
      email: user.email.trim(),
      roleId: liveRoleId,
      invitedByUserId: user.invitedByUserId
        ? (userIdMap.get(user.invitedByUserId) ?? null)
        : null,
    };

    if (!live) {
      toCreate.push({ id: user.id, ...data }); // password intentionally omitted
    } else if (hasChanges(data, live)) {
      toUpdate.push({
        id: user.id,
        label: user.email,
        op: livePrisma.user.update({ where: { id: live.id }, data }),
      });
    } else {
      stats.skipped++;
    }
  }

  const c = await batchCreate(
    livePrisma.user,
    toCreate,
    "USER",
    errors,
    (r) => r.email,
  );
  const u = await batchUpdate(toUpdate, "USER", errors);

  stats.created += c.created;
  stats.updated += u.updated;

  c.failed.forEach((id) => failedLocalIds.add(id));
  u.failed.forEach((id) => failedLocalIds.add(id));
  stats.failed = failedLocalIds.size;

  return { userIdMap, failedLocalIds };
}

// =======================================================
// 5. SYNC USER DETAILS
// =======================================================

async function syncUserDetails(localUsers, userIdMap, failedUserIds, stats, errors) {
  const withDetails = localUsers.filter(
    (u) => u.user_details && !failedUserIds.has(u.id),
  );

  stats.total = withDetails.length;
  if (withDetails.length === 0) return;

  // One query for all live details
  const liveDetails = await livePrisma.user_details.findMany({
    select: { userId: true, ...toSelect(DETAIL_FIELDS) },
  });
  const liveByUserId = new Map(liveDetails.map((d) => [d.userId, d]));

  const toCreate = [];
  const toUpdate = [];

  for (const user of withDetails) {
    const liveUserId = userIdMap.get(user.id);
    const data = {
      ...pick(user.user_details, DETAIL_FIELDS),
      availability: user.user_details.availability ?? "available",
      publicProfile: user.user_details.publicProfile,
    };
    const live = liveByUserId.get(liveUserId);

    if (!live) {
      toCreate.push({ id: user.user_details.id, userId: liveUserId, ...data });
    } else if (hasChanges(data, live)) {
      toUpdate.push({
        id: user.id,
        label: user.email,
        op: livePrisma.user_details.update({
          where: { userId: liveUserId },
          data,
        }),
      });
    } else {
      stats.skipped++;
    }
  }

  // Details rows may not have a client-supplied id; strip it if undefined
  const createRows = toCreate.map((r) =>
    r.id === undefined ? (({ id, ...rest }) => rest)(r) : r,
  );

  const c = await batchCreate(
    livePrisma.user_details,
    createRows,
    "USER_DETAILS",
    errors,
    (r) => r.userId,
  );
  const u = await batchUpdate(toUpdate, "USER_DETAILS", errors);

  stats.created += c.created;
  stats.updated += u.updated;
  stats.failed += c.failed.size + u.failed.size;
}

// =======================================================
// POST - SYNC (LOCAL -> LIVE)
// Order: UserPermission -> UserRole -> UserRolePermission -> User -> UserDetails
//   ?prune=true   remove live role-permission links not present locally
// =======================================================

export async function POST(request) {
  const startedAt = new Date();

  if (syncRunning) {
    return NextResponse.json(
      { success: false, message: "Sync is already running.", running: true },
      { status: 409 },
    );
  }

  syncRunning = true;

  const { searchParams } = new URL(request.url);
  const prune = searchParams.get("prune") === "true";

  const stats = {
    roles: counter(),
    users: counter(),
    details: counter(),
    permissions: {
      ...counter(),
      linksCreated: 0,
      linksRemoved: 0,
    },
  };
  const errors = [];

  try {
    if (!process.env.LIVE_DATABASE_URL) {
      throw new Error("LIVE_DATABASE_URL is not configured.");
    }

    await Promise.all([
      localPrisma.$queryRaw`SELECT 1`,
      livePrisma.$queryRaw`SELECT 1`,
    ]);

    // 1. Permissions
    const { permIdMap, failedPermIds } = await syncPermissions(stats, errors);

    // 2. Roles (users depend on live role ids)
    const { roleIdMap, failedLocalIds: failedRoleIds } = await syncRoles(
      stats.roles,
      errors,
    );

    // 3. Role <-> permission links (needs both of the above)
    await syncRolePermissions(
      permIdMap,
      failedPermIds,
      roleIdMap,
      failedRoleIds,
      stats,
      errors,
      prune,
    );

    // 4. Users (password / sessions / accounts are never copied)
    const localUsers = await localPrisma.user.findMany({
      select: {
        ...toSelect(USER_FIELDS),
        user_details: true,
      },
      orderBy: { id: "asc" },
    });

    const { userIdMap, failedLocalIds: failedUserIds } = await syncUsers(
      localUsers,
      roleIdMap,
      failedRoleIds,
      stats.users,
      errors,
    );

    // 5. User details
    await syncUserDetails(
      localUsers,
      userIdMap,
      failedUserIds,
      stats.details,
      errors,
    );

    const totalFailures =
      stats.roles.failed +
      stats.users.failed +
      stats.details.failed +
      stats.permissions.failed;

    const changed =
      stats.roles.created + stats.roles.updated +
      stats.users.created + stats.users.updated +
      stats.details.created + stats.details.updated +
      stats.permissions.created + stats.permissions.updated +
      stats.permissions.linksCreated + stats.permissions.linksRemoved;

    const message =
      totalFailures > 0
        ? "Synchronization completed with errors."
        : changed === 0
          ? "Synchronization completed. No changes were required."
          : "Synchronization completed.";

    return NextResponse.json(
      {
        success: totalFailures === 0,
        message,
        direction: "LOCAL_TO_LIVE",
        stats,
        errors,
        startedAt,
        completedAt: new Date(),
        durationMs: Date.now() - startedAt.getTime(),
      },
      { status: totalFailures > 0 ? 207 : 200 },
    );
  } catch (error) {
    console.error("[SYNC FATAL ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Synchronization failed.",
        direction: "LOCAL_TO_LIVE",
        stats,
        errors,
        startedAt,
        completedAt: new Date(),
      },
      { status: 500 },
    );
  } finally {
    syncRunning = false;
  }
}

// =======================================================
// GET - SYNC STATUS
// =======================================================

export async function GET() {
  return NextResponse.json({
    success: true,
    running: syncRunning,
    direction: "LOCAL_TO_LIVE",
    environment: process.env.NODE_ENV || "development",
    liveConfigured: Boolean(process.env.LIVE_DATABASE_URL),
  });
}