import { NextResponse } from "next/server";

import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

// ======================================================
// CONFIG
// ======================================================

// Menu slug used for permission checks (same slug as the production-item page)
const MENU_KEY = "production-item";
const ENTITY_TYPE = "production.production-item";

// An item group counts as a "Production" group when its name contains this text.
// Change this one function if you identify production groups another way
// (exact name, a flag column such as isProduction, a fixed list of IDs, ...).
const isProductionParentGroup = (group) =>
  String(group.groupName || group.name || "")
    .toLowerCase()
    .includes("production") &&
  !group.parentId;

const ALLOWED_SORT_FIELDS = [
  "id",
  "ItemName",
  "SKU",
  "Barcode",
  "Description",
  "rather",
  "status",
  "isDefault",
  "createdAt",
  "updatedAt",
];

// ======================================================
// HELPERS
// ======================================================

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

const toBool = (v) => v === true || v === "true" || v === 1 || v === "1";

const validDate = (value) => {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const getDateRange = (from, to) => {
  const start = validDate(from);
  const end = validDate(to);

  if ((from && !start) || (to && !end)) return { error: "Invalid date filter." };
  if (start && end && start > end) {
    return { error: "The From date cannot be after the To date." };
  }

  return {
    range:
      start || end
        ? {
          ...(start ? { gte: start } : {}),
          ...(end ? { lt: new Date(end.getTime() + 24 * 60 * 60 * 1000) } : {}),
        }
        : undefined,
  };
};

const matchesName = (value, search) => {
  if (!search) return true;
  if (!value) return false;
  return String(value).toLowerCase().includes(String(search).trim().toLowerCase());
};

const normalizeIds = (input) => [
  ...new Set(
    (Array.isArray(input) ? input : [])
      .filter((id) => id !== null && id !== undefined && String(id))
      .map(String),
  ),
];

const json = (message, status = 400, extra = {}) =>
  NextResponse.json({ success: false, message, ...extra }, { status });

const unauthorized = () => json("Unauthorized. Please log in again.", 401);

const validateSkuBarcode = (body) => {
  if (String(body.SKU ?? "").trim().length > 100) {
    return "SKU must not exceed 100 characters.";
  }
  if (String(body.Barcode ?? "").trim().length > 100) {
    return "Barcode must not exceed 100 characters.";
  }
  return null;
};

// Returns the IDs of all active item groups that count as production groups
const getProductionGroupIds = async () => {
  const groups = await prisma.itemGroup.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      parentId: true,
      groupName: true,
    },
  });

  const productionParents = groups.filter(isProductionParentGroup);

  const productionParentIds = new Set(
    productionParents.map((group) => String(group.id))
  );

  return groups
    .filter(
      (group) =>
        productionParentIds.has(String(group.id)) ||
        productionParentIds.has(String(group.parentId))
    )
    .map((group) => group.id);
};

const inGroups = (groupIds, id) =>
  groupIds.some((groupId) => String(groupId) === String(id));

// Only these fields are ever written from the request body
const buildItemData = (body) => {
  const data = {};

  if (body.ItemGroupid !== undefined) data.ItemGroupid = body.ItemGroupid;
  if (body.ItemName !== undefined) data.ItemName = String(body.ItemName ?? "").trim();
  if (body.SKU !== undefined) data.SKU = String(body.SKU ?? "").trim() || null;
  if (body.Barcode !== undefined) data.Barcode = String(body.Barcode ?? "").trim() || null;
  if (body.Description !== undefined) {
    data.Description = String(body.Description ?? "").trim() || null;
  }
  if (body.openingBalance !== undefined) data.openingBalance = body.openingBalance || null;
  if (body.Unitid !== undefined) data.Unitid = body.Unitid;
  if (body.rather !== undefined) data.rather = Number(body.rather || 0);
  if (body.Tax1 !== undefined) data.Tax1 = body.Tax1 || "";
  if (body.Tax2 !== undefined) data.Tax2 = body.Tax2 || "";
  if (body.status !== undefined) data.status = Boolean(body.status);
  if (body.isDefault !== undefined) data.isDefault = Boolean(body.isDefault);

  return data;
};

const logProductionItem = async ({ request, event, item, user }) => {
  if (!item || !user?.id) return;

  const action =
    event === "create" ? "created" : event === "update" ? "updated" : "deleted";

  await systemLog({
    event,
    userId: String(user.id),
    entityId: String(item.id),
    entityType: ENTITY_TYPE,
    description: `Production item ${action}: ${item.ItemName}`,
    ipAddress: getClientIp(request),
  });
};

const emptyList = (page, limit) =>
  NextResponse.json({
    success: true,
    message: "Production items fetched successfully.",
    data: [],
    pagination: { total: 0, page, limit, totalPages: 0 },
  });

// ======================================================
// SHARED VALIDATION FOR CREATE AND UPDATE
// existing = null for create
// ======================================================

async function validateAndBuild(body, existing, productionGroupIds) {
  const fail = (message, status = 400) => ({ error: json(message, status) });

  const skuError = validateSkuBarcode(body);
  if (skuError) return fail(skuError);

  const ItemName =
    body.ItemName !== undefined
      ? String(body.ItemName ?? "").trim()
      : existing?.ItemName;

  if (!ItemName) return fail("Item Name is required.");

  // The item group MUST be a production group
  const ItemGroupid =
    body.ItemGroupid !== undefined ? body.ItemGroupid : existing?.ItemGroupid;

  if (!ItemGroupid || !inGroups(productionGroupIds, ItemGroupid)) {
    return fail("Please select a Production item group.");
  }

  const pick = (key) =>
    body[key] !== undefined ? body[key] || null : (existing?.[key] ?? null);

  const ItemConditionid = pick("ItemConditionid");
  const Locationid = pick("Locationid");
  const Machineid = pick("Machineid");

  const openingBalance =
    body.openingBalance !== undefined
      ? Number(body.openingBalance || 0)
      : Number(existing?.openingBalance || 0);

  if (!Number.isFinite(openingBalance) || openingBalance < 0) {
    return fail("Invalid Opening Balance.");
  }

  if (openingBalance > 0 && !Locationid && !Machineid) {
    return fail(
      "Please select either Location or Machine when Opening Balance is greater than 0.",
    );
  }

  // Restock configuration
  const ApplicableForRelocateLevel =
    body.ApplicableForRelocateLevel !== undefined
      ? toBool(body.ApplicableForRelocateLevel)
      : Boolean(existing?.ApplicableForRelocateLevel);

  const RestockLevelType = String(
    body.RestockLevelType !== undefined
      ? body.RestockLevelType
      : existing?.RestockLevelType || "ITEM",
  ).toUpperCase();

  if (!["ITEM", "BRAND"].includes(RestockLevelType)) {
    return fail("Invalid Restock Level Type.");
  }

  const rawLevel =
    body.RelocateLevel !== undefined
      ? body.RelocateLevel
      : (existing?.RelocateLevel ?? null);

  const hasLevel =
    rawLevel !== null && rawLevel !== undefined && String(rawLevel).trim() !== "";

  const RelocateLevel =
    ApplicableForRelocateLevel && RestockLevelType === "ITEM" && hasLevel
      ? String(rawLevel).trim()
      : null;

  if (ApplicableForRelocateLevel && RestockLevelType === "ITEM") {
    if (!hasLevel || !Number.isFinite(Number(rawLevel)) || Number(rawLevel) < 0) {
      return fail("Please enter a valid Item Restock Level.");
    }
  }

  // Brands
  const requestedBrandIds =
    body.BrandManufacturerids !== undefined
      ? Array.isArray(body.BrandManufacturerids)
        ? body.BrandManufacturerids.map(String)
        : []
      : (existing?.brands || []).map((brand) => String(brand.ItemBrandid));

  const brandIds = [...new Set(requestedBrandIds)];

  if (brandIds.length !== requestedBrandIds.length) {
    return fail("Duplicate brands are not allowed.");
  }

  const existingBrandLevels = Object.fromEntries(
    (existing?.brands || []).map((brand) => [
      String(brand.ItemBrandid),
      brand.RestockLevel,
    ]),
  );

  const sentBrandLevels =
    body.BrandRestockLevels &&
      typeof body.BrandRestockLevels === "object" &&
      !Array.isArray(body.BrandRestockLevels)
      ? body.BrandRestockLevels
      : {};

  const brandLevels = { ...existingBrandLevels, ...sentBrandLevels };

  if (ApplicableForRelocateLevel && RestockLevelType === "BRAND") {
    if (brandIds.length === 0) return fail("Please select at least one brand.");

    for (const brandId of brandIds) {
      const level = brandLevels[brandId];

      if (
        level === undefined ||
        level === null ||
        String(level).trim() === "" ||
        !Number.isFinite(Number(level)) ||
        Number(level) < 0
      ) {
        return fail("Please enter a valid restock level for every selected brand.");
      }
    }
  }

  if (brandIds.length > 0) {
    const found = await prisma.brandManufacturer.findMany({
      where: { id: { in: brandIds }, status: true, deletedAt: null },
      select: { id: true },
    });
    const validIds = new Set(found.map((brand) => String(brand.id)));

    if (brandIds.some((id) => !validIds.has(id))) {
      return fail("One or more selected brands are invalid or inactive.");
    }
  }

  if (Locationid) {
    const location = await prisma.location.findFirst({
      where: { id: Locationid, status: true, deletedAt: null },
      select: { id: true },
    });
    if (!location) return fail("Selected Location is invalid or inactive.");
  }

  if (Machineid) {
    const machine = await prisma.machineMaster.findFirst({
      where: { id: Machineid, status: true, deletedAt: null },
      select: { id: true },
    });
    if (!machine) return fail("Selected Machine is invalid or inactive.");
  }

  if (ItemConditionid) {
    const condition = await prisma.PtoductType.findFirst({
      where: { id: ItemConditionid, status: true, deletedAt: null },
      select: { id: true },
    });
    if (!condition) return fail("Selected Item Condition is invalid or inactive.");
  }

  // Duplicate Item Name + Item Condition
  const duplicate = await prisma.itemMaster.findFirst({
    where: {
      ...(existing ? { id: { not: existing.id } } : {}),
      ItemName: { equals: ItemName, mode: "insensitive" },
      ItemConditionid,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (duplicate) {
    return fail("This Item Name already exists with the selected Item Condition.", 409);
  }

  return {
    values: {
      ItemName,
      ItemGroupid,
      ItemConditionid,
      Locationid,
      Machineid,
      openingBalance,
      ApplicableForRelocateLevel,
      RestockLevelType,
      RelocateLevel,
      brandIds,
      brandLevels,
    },
  };
}

const brandRows = (v) =>
  v.brandIds.map((brandId) => ({
    ItemBrandid: brandId,
    RestockLevel:
      v.ApplicableForRelocateLevel && v.RestockLevelType === "BRAND"
        ? String(v.brandLevels[brandId]).trim()
        : null,
  }));

const withBrands = { brands: { include: { brand: true } } };

// ======================================================
// GET: PRODUCTION ITEM LIST
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);

    // Pagination
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "10", 10);
    const limit = Math.min(
      10000,
      Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 10),
    );

    // Sorting
    const sort = searchParams.get("sort") || "createdAt";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";
    const sortField = ALLOWED_SORT_FIELDS.includes(sort) ? sort : "createdAt";

    // Filters
    const query = searchParams.get("query")?.trim() || "";
    const unitName = searchParams.get("unitName")?.trim() || "";
    const groupName = searchParams.get("groupName")?.trim() || "";
    const status = searchParams.get("status") || "all";
    const restockApplicable = searchParams.get("applicableForRestockLevel") || "all";
    const createdBy = searchParams.get("createdBy")?.trim() || "";
    const updatedBy = searchParams.get("updatedBy")?.trim() || "";

    // Accepts both parameter names (the old list sent groupIds)
    const selectedGroupIds = [
      ...new Set(
        `${searchParams.get("itemGroupIds") || ""},${searchParams.get("groupIds") || ""}`
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ];

    const restockLevelMin = searchParams.get("restockLevelMin");
    const restockLevelMax = searchParams.get("restockLevelMax");
    const closingBalanceFrom = searchParams.get("closingBalanceFrom");
    const closingBalanceTo = searchParams.get("closingBalanceTo");

    // Validate numeric filters
    const numericFilters = [
      ["Restock Level Minimum", restockLevelMin],
      ["Restock Level Maximum", restockLevelMax],
      ["Closing Balance From", closingBalanceFrom],
      ["Closing Balance To", closingBalanceTo],
    ];

    for (const [name, value] of numericFilters) {
      if (value !== null && value !== "" && !Number.isFinite(Number(value))) {
        return json(`${name} must be a valid number.`);
      }
    }

    const has = (v) => v !== null && v !== "";

    if (has(restockLevelMin) && has(restockLevelMax) && Number(restockLevelMin) > Number(restockLevelMax)) {
      return json("Restock Level minimum cannot be greater than maximum.");
    }

    if (has(closingBalanceFrom) && has(closingBalanceTo) && Number(closingBalanceFrom) > Number(closingBalanceTo)) {
      return json("Closing Balance from cannot be greater than to.");
    }

    // Lookups
    const [units, itemGroups, locations, machines, itemConditions] = await Promise.all([
      prisma.unit.findMany({ where: { deletedAt: null } }),
      prisma.itemGroup.findMany({ where: { deletedAt: null } }),
      prisma.location.findMany({
        where: { deletedAt: null },
        select: { id: true, locationName: true },
      }),
      prisma.machineMaster.findMany({
        where: { deletedAt: null },
        select: { id: true, machineName: true },
      }),
      prisma.PtoductType.findMany({
        where: { deletedAt: null },
        select: { id: true, ProductType: true },
      }),
    ]);

    // ---- PRODUCTION GROUP RESTRICTION ----
    const productionParents = itemGroups.filter(isProductionParentGroup);

    const productionParentIds = new Set(
      productionParents.map((group) => String(group.id))
    );

    let allowedGroupIds = itemGroups
      .filter(
        (group) =>
          productionParentIds.has(String(group.id)) ||
          productionParentIds.has(String(group.parentId))
      )
      .map((group) => group.id);

    if (selectedGroupIds.length) {
      allowedGroupIds = allowedGroupIds.filter((id) => inGroups(selectedGroupIds, id));
    }

    if (groupName) {
      const nameIds = itemGroups
        .filter((group) => matchesName(group.groupName || group.name, groupName))
        .map((group) => group.id);
      allowedGroupIds = allowedGroupIds.filter((id) => inGroups(nameIds, id));
    }

    if (allowedGroupIds.length === 0) return emptyList(page, limit);

    // Unit name filter
    const unitLabel = (unit) => unit.unitName || unit.name || unit.abbreviation;
    let unitIds;

    if (unitName) {
      unitIds = units.filter((unit) => matchesName(unitLabel(unit), unitName)).map((unit) => unit.id);
      if (unitIds.length === 0) return emptyList(page, limit);
    }

    // ---- WHERE ----
    const and = [{ ItemGroupid: { in: allowedGroupIds } }];

    if (query) {
      const searchUnitIds = units
        .filter((unit) => matchesName(unitLabel(unit), query))
        .map((unit) => unit.id);

      const searchGroupIds = itemGroups
        .filter((group) => matchesName(group.groupName || group.name, query))
        .map((group) => group.id);

      // Custom field search
      const customFieldMatches = await prisma.$queryRaw`
        SELECT DISTINCT im."id" AS "id"
        FROM public."ItemMaster" AS im
        CROSS JOIN LATERAL jsonb_path_query(im."customFields"::jsonb, '$.**') AS json_value(value)
        WHERE im."deletedAt" IS NULL
          AND im."customFields" IS NOT NULL
          AND jsonb_typeof(json_value.value) IN ('string', 'number', 'boolean')
          AND (json_value.value #>> '{}') ILIKE ${`%${query}%`}
      `;

      const or = [
        { ItemName: { contains: query, mode: "insensitive" } },
        { SKU: { contains: query, mode: "insensitive" } },
        { Barcode: { contains: query, mode: "insensitive" } },
        { Description: { contains: query, mode: "insensitive" } },
      ];

      if (searchUnitIds.length) or.push({ Unitid: { in: searchUnitIds } });
      if (searchGroupIds.length) or.push({ ItemGroupid: { in: searchGroupIds } });
      if (customFieldMatches.length) {
        or.push({ id: { in: customFieldMatches.map((row) => row.id) } });
      }

      and.push({ OR: or });
    }

    if (unitIds) and.push({ Unitid: { in: unitIds } });
    if (createdBy) and.push({ createby: createdBy });
    if (updatedBy) and.push({ updateby: updatedBy });
    if (status === "active") and.push({ status: true });
    if (status === "inactive") and.push({ status: false });
    if (restockApplicable === "true") and.push({ ApplicableForRelocateLevel: true });
    if (restockApplicable === "false") and.push({ ApplicableForRelocateLevel: false });

    const created = getDateRange(searchParams.get("createdFrom"), searchParams.get("createdTo"));
    if (created.error) return json(created.error);
    if (created.range) and.push({ createdAt: created.range });

    const updated = getDateRange(searchParams.get("updatedFrom"), searchParams.get("updatedTo"));
    if (updated.error) return json(updated.error);
    if (updated.range) and.push({ updatedAt: updated.range });

    // Numeric restock level filter (production items only)
    if (has(restockLevelMin) || has(restockLevelMax)) {
      const min = has(restockLevelMin) ? Number(restockLevelMin) : null;
      const max = has(restockLevelMax) ? Number(restockLevelMax) : null;

      const candidates = await prisma.itemMaster.findMany({
        where: {
          deletedAt: null,
          ApplicableForRelocateLevel: true,
          ItemGroupid: { in: allowedGroupIds },
        },
        select: {
          id: true,
          RestockLevelType: true,
          RelocateLevel: true,
          brands: { select: { RestockLevel: true } },
        },
      });

      const matchingIds = candidates
        .filter((item) => {
          let levels = [];

          if (item.RestockLevelType === "BRAND") {
            levels = item.brands
              .map((brand) => Number(brand.RestockLevel))
              .filter(Number.isFinite);
          } else if (item.RelocateLevel !== null && Number.isFinite(Number(item.RelocateLevel))) {
            levels = [Number(item.RelocateLevel)];
          }

          return levels.some(
            (level) => !(min !== null && level < min) && !(max !== null && level > max),
          );
        })
        .map((item) => item.id);

      and.push({ id: { in: matchingIds } });
    }

    const where = { deletedAt: null, AND: and };

    // ---- FETCH ----
    const [total, items] = await Promise.all([
      prisma.itemMaster.count({ where }),
      prisma.itemMaster.findMany({
        where,
        orderBy: { [sortField]: dir },
        skip: (page - 1) * limit,
        take: limit,
        include: withBrands,
      }),
    ]);

    // Display maps
    const unitMap = new Map(
      units.map((unit) => [
        String(unit.id),
        `${unit.unitName || unit.name || "-"}${unit.abbreviation ? ` (${unit.abbreviation})` : ""}`,
      ]),
    );
    const groupMap = new Map(
      itemGroups.map((group) => [String(group.id), group.groupName || group.name || "-"]),
    );
    const locationMap = new Map(
      locations.map((location) => [String(location.id), location.locationName || "-"]),
    );
    const machineMap = new Map(
      machines.map((machine) => [String(machine.id), machine.machineName || "-"]),
    );
    const conditionMap = new Map(
      itemConditions.map((condition) => [String(condition.id), condition.ProductType || "-"]),
    );

    const userIds = [
      ...new Set(
        items
          .flatMap((item) => [item.createby, item.updateby])
          .filter(Boolean)
          .map((id) => String(id).trim()),
      ),
    ];

    const users = userIds.length
      ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
      : [];

    const userMap = new Map(users.map((user) => [String(user.id).trim(), user.name || "-"]));

    const data = items.map((item) => ({
      ...item,
      RestockLevelType: item.RestockLevelType || "ITEM",
      UnitName: unitMap.get(String(item.Unitid)) || "-",
      GroupName: groupMap.get(String(item.ItemGroupid)) || "-",
      WarehouseName: locationMap.get(String(item.Locationid)) || "-",
      MachineName: machineMap.get(String(item.Machineid)) || "-",
      ItemConditionName: conditionMap.get(String(item.ItemConditionid)) || "-",
      createdByName: userMap.get(String(item.createby || "").trim()) || "-",
      updatedByName: userMap.get(String(item.updateby || "").trim()) || "-",
    }));

    return NextResponse.json({
      success: true,
      message: "Production items fetched successfully.",
      data,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("PRODUCTION ITEM GET ERROR:", error);
    return json(error.message || "Failed to fetch Production Items.", 500);
  }
}

// ======================================================
// POST: CREATE (ALSO USED BY COPY)
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

    const body = await request.json();

    const user = await getAuthenticatedUser();
    if (!user) return unauthorized();

    const productionGroupIds = await getProductionGroupIds();

    const { values: v, error } = await validateAndBuild(body, null, productionGroupIds);
    if (error) return error;

    // eslint-disable-next-line no-unused-vars
    const { BrandManufacturerids, BrandRestockLevels, ...itemBody } = body;

    const itemData = buildItemData({
      ...itemBody,
      ItemName: v.ItemName,
      ItemGroupid: v.ItemGroupid,
      openingBalance: String(v.openingBalance),
    });

    const item = await prisma.$transaction(async (tx) => {
      // Only one default per production group set
      if (body.isDefault === true) {
        await tx.itemMaster.updateMany({
          where: {
            isDefault: true,
            deletedAt: null,
            ItemGroupid: { in: productionGroupIds },
          },
          data: { isDefault: false, updateby: String(user.id), lastSyncAt: new Date() },
        });
      }

      return tx.itemMaster.create({
        data: {
          ...itemData,
          Locationid: v.Locationid,
          Machineid: v.Machineid,
          ItemConditionid: v.ItemConditionid,
          ApplicableForRelocateLevel: v.ApplicableForRelocateLevel,
          RestockLevelType: v.RestockLevelType,
          RelocateLevel: v.RelocateLevel,
          brands: { create: brandRows(v) },
          status: body.status ?? true,
          isDefault: body.isDefault ?? false,
          customFields: body.customFields ?? {},
          createby: String(user.id),
          updateby: String(user.id),
          lastSyncAt: new Date(),
        },
        include: withBrands,
      });
    });

    await logProductionItem({ request, event: "create", item, user });

    return NextResponse.json({
      success: true,
      message: "Production item created successfully.",
      data: item,
      sync: true,
    });
  } catch (error) {
    console.error("PRODUCTION ITEM CREATE ERROR:", error);
    return json(error.message || "Failed to create Production Item.", 500);
  }
}

// ======================================================
// PUT: UPDATE
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

    const body = await request.json();

    if (!body.id) return json("Item ID is required.");

    const user = await getAuthenticatedUser();
    if (!user) return unauthorized();

    const productionGroupIds = await getProductionGroupIds();

    // Only production items can be edited through this API
    const existing = await prisma.itemMaster.findFirst({
      where: {
        id: body.id,
        deletedAt: null,
        ItemGroupid: { in: productionGroupIds },
      },
      include: { brands: true },
    });

    if (!existing) return json("Production item not found.", 404);

    const { values: v, error } = await validateAndBuild(body, existing, productionGroupIds);
    if (error) return error;

    const {
      // eslint-disable-next-line no-unused-vars
      id, BrandManufacturerids, BrandRestockLevels, RestockLevelType, ...itemBody
    } = body;

    const itemData = buildItemData({
      ...itemBody,
      ItemName: v.ItemName,
      ItemGroupid: v.ItemGroupid,
      openingBalance: String(v.openingBalance),
    });

    const updatedItem = await prisma.$transaction(async (tx) => {
      if (body.isDefault === true) {
        await tx.itemMaster.updateMany({
          where: {
            id: { not: existing.id },
            isDefault: true,
            deletedAt: null,
            ItemGroupid: { in: productionGroupIds },
          },
          data: { isDefault: false, updateby: String(user.id), lastSyncAt: new Date() },
        });
      }

      await tx.itemMaster.update({
        where: { id: existing.id },
        data: {
          ...itemData,
          Locationid: v.Locationid,
          Machineid: v.Machineid,
          ItemConditionid: v.ItemConditionid,
          ApplicableForRelocateLevel: v.ApplicableForRelocateLevel,
          RestockLevelType: v.RestockLevelType,
          RelocateLevel: v.RelocateLevel,
          updateby: String(user.id),
          customFields: body.customFields ?? existing.customFields ?? {},
          lastSyncAt: new Date(),
        },
      });

      const shouldUpdateBrands =
        body.BrandManufacturerids !== undefined ||
        body.BrandRestockLevels !== undefined ||
        body.RestockLevelType !== undefined ||
        body.ApplicableForRelocateLevel !== undefined;

      if (shouldUpdateBrands) {
        await tx.itemMasterBrand.deleteMany({ where: { ItemMasterid: existing.id } });

        if (v.brandIds.length > 0) {
          await tx.itemMasterBrand.createMany({
            data: brandRows(v).map((row) => ({ ItemMasterid: existing.id, ...row })),
          });
        }
      }

      return tx.itemMaster.findUnique({ where: { id: existing.id }, include: withBrands });
    });

    await logProductionItem({ request, event: "update", item: updatedItem, user });

    return NextResponse.json({
      success: true,
      message: "Production item updated successfully.",
      data: updatedItem,
      sync: true,
    });
  } catch (error) {
    console.error("PRODUCTION ITEM UPDATE ERROR:", error);
    return json(error.message || "Failed to update Production Item.", 500);
  }
}

// ======================================================
// PATCH: STATUS  ({ id, status } or { ids: [], status })
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

    const body = await request.json();

    const user = await getAuthenticatedUser();
    if (!user) return unauthorized();

    const ids = normalizeIds(Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : []);

    if (ids.length === 0) return json("Please provide at least one valid Item ID.");
    if (typeof body.status !== "boolean") return json("Status must be true or false.");

    const productionGroupIds = await getProductionGroupIds();

    const existingItems = await prisma.itemMaster.findMany({
      where: { id: { in: ids }, deletedAt: null, ItemGroupid: { in: productionGroupIds } },
      select: { id: true },
    });

    if (existingItems.length === 0) return json("No active production items found.", 404);

    const existingIds = existingItems.map((item) => item.id);

    await prisma.itemMaster.updateMany({
      where: { id: { in: existingIds }, deletedAt: null },
      data: { status: body.status, updateby: String(user.id), lastSyncAt: new Date() },
    });

    const updatedItems = await prisma.itemMaster.findMany({
      where: { id: { in: existingIds } },
      include: withBrands,
    });

    await Promise.all(
      updatedItems.map((item) => logProductionItem({ request, event: "update", item, user })),
    );

    return NextResponse.json({
      success: true,
      message: `Production item status ${body.status ? "activated" : "deactivated"} successfully.`,
      count: updatedItems.length,
      data: updatedItems,
      sync: true,
    });
  } catch (error) {
    console.error("PRODUCTION ITEM STATUS ERROR:", error);
    return json(error.message || "Failed to update Production Item status.", 500);
  }
}

// ======================================================
// DELETE: SOFT DELETE  ({ id } or { ids: [] })
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess(MENU_KEY);
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));

    const rawIds = Array.isArray(body.ids)
      ? body.ids
      : body.id
        ? [body.id]
        : searchParams.get("ids")
          ? searchParams.get("ids").split(",")
          : searchParams.get("id")
            ? [searchParams.get("id")]
            : [];

    const ids = normalizeIds(rawIds);

    if (ids.length === 0) return json("Please provide at least one valid Item ID.");

    const user = await getAuthenticatedUser();
    if (!user) return unauthorized();

    const productionGroupIds = await getProductionGroupIds();

    const existingItems = await prisma.itemMaster.findMany({
      where: { id: { in: ids }, deletedAt: null, ItemGroupid: { in: productionGroupIds } },
      include: withBrands,
    });

    if (existingItems.length === 0) {
      return json("No active production items found to delete.", 404);
    }

    const now = new Date();

    await prisma.itemMaster.updateMany({
      where: { id: { in: existingItems.map((item) => item.id) }, deletedAt: null },
      data: { deletedAt: now, updateby: String(user.id), lastSyncAt: now },
    });

    await Promise.all(
      existingItems.map((item) =>
        logProductionItem({ request, event: "delete", item, user }),
      ),
    );

    return NextResponse.json({
      success: true,
      message:
        existingItems.length === 1
          ? "Production item deleted successfully."
          : `${existingItems.length} production items deleted successfully.`,
      count: existingItems.length,
      data: existingItems,
      sync: true,
    });
  } catch (error) {
    console.error("PRODUCTION ITEM DELETE ERROR:", error);
    return json(error.message || "Failed to delete Production Item.", 500);
  }
}