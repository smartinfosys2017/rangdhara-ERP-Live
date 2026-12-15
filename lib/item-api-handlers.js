
import "server-only";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

import { ITEM_GROUP_MODULES } from "@/lib/item-group-modules";

// ======================================================
// CONFIG
// ======================================================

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

// // ======================================================
// // MODULE GROUP IDS
// // Flagged root groups + all descendants
// // ======================================================

// async function getModuleGroupIds(db, moduleKey) {
//     const module = ITEM_GROUP_MODULES[moduleKey];

//     if (!module) {
//         throw new Error(`Unknown item group module: ${moduleKey}`);
//     }

//     const groups = await db.itemGroup.findMany({
//         where: { deletedAt: null },
//         select: {
//             id: true,
//             parentId: true,
//             [module.flag]: true,
//         },
//     });

//     const childrenOf = new Map();

//     for (const group of groups) {
//         if (!group.parentId) continue;

//         const parentId = String(group.parentId);
//         const childIds = childrenOf.get(parentId) || [];

//         childIds.push(String(group.id));
//         childrenOf.set(parentId, childIds);
//     }

//     const result = new Set(
//         groups
//             .filter((group) => group[module.flag] === true)
//             .map((group) => String(group.id)),
//     );

//     const queue = [...result];

//     while (queue.length > 0) {
//         const parentId = queue.shift();

//         for (const childId of childrenOf.get(parentId) || []) {
//             if (!result.has(childId)) {
//                 result.add(childId);
//                 queue.push(childId);
//             }
//         }
//     }

//     return [...result];
// }

// ======================================================
// COMMON HELPERS
// ======================================================

const getClientIp = (request) =>
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

const json = (data, status = 200) =>
    NextResponse.json(data, { status });

const unauthorized = () =>
    json(
        {
            success: false,
            message: "Unauthorized. Please log in again.",
        },
        401,
    );

const validDate = (value) => {
    if (!value) return null;

    const date = new Date(`${value}T00:00:00.000Z`);

    return Number.isNaN(date.getTime()) ? null : date;
};

const getDateRange = (from, to) => {
    const start = validDate(from);
    const end = validDate(to);

    if ((from && !start) || (to && !end)) {
        return { error: "Invalid date filter." };
    }

    if (start && end && start > end) {
        return {
            error: "The From date cannot be after the To date.",
        };
    }

    return {
        range:
            start || end
                ? {
                    ...(start ? { gte: start } : {}),
                    ...(end
                        ? { lt: new Date(end.getTime() + 86400000) }
                        : {}),
                }
                : undefined,
    };
};

const matchesName = (value, search) =>
    Boolean(value) &&
    String(value)
        .toLowerCase()
        .includes(String(search).trim().toLowerCase());

const validateSkuBarcode = (body) => {
    const SKU = String(body.SKU ?? "").trim();
    const Barcode = String(body.Barcode ?? "").trim();

    if (SKU.length > 100) {
        return "SKU must not exceed 100 characters.";
    }

    if (Barcode.length > 100) {
        return "Barcode must not exceed 100 characters.";
    }

    return null;
};

const normalizeIds = (values) =>
    [
        ...new Set(
            (Array.isArray(values) ? values : values ? [values] : [])
                .filter(
                    (id) =>
                        id !== null &&
                        id !== undefined &&
                        String(id).trim(),
                )
                .map(String),
        ),
    ];

const buildItemData = (body) => {
    const data = {};

    if (body.ItemGroupid !== undefined) {
        data.ItemGroupid = body.ItemGroupid;
    }

    if (body.ItemName !== undefined) {
        data.ItemName = String(body.ItemName ?? "").trim();
    }

    if (body.SKU !== undefined) {
        data.SKU = String(body.SKU ?? "").trim() || null;
    }

    if (body.Barcode !== undefined) {
        data.Barcode = String(body.Barcode ?? "").trim() || null;
    }

    if (body.Description !== undefined) {
        data.Description =
            String(body.Description ?? "").trim() || null;
    }

    if (body.openingBalance !== undefined) {
        data.openingBalance = body.openingBalance || null;
    }

    if (body.Unitid !== undefined) {
        data.Unitid = body.Unitid;
    }

    if (body.rather !== undefined) {
        data.rather = Number(body.rather || 0);
    }

    if (body.Tax1 !== undefined) {
        data.Tax1 = body.Tax1 || "";
    }

    if (body.Tax2 !== undefined) {
        data.Tax2 = body.Tax2 || "";
    }

    if (body.ApplicableForRelocateLevel !== undefined) {
        data.ApplicableForRelocateLevel =
            Boolean(body.ApplicableForRelocateLevel);
    }

    if (body.RelocateLevel !== undefined) {
        data.RelocateLevel = body.RelocateLevel || null;
    }

    if (body.status !== undefined) {
        data.status = Boolean(body.status);
    }

    if (body.isDefault !== undefined) {
        data.isDefault = Boolean(body.isDefault);
    }

    return data;
};

const isTrue = (value) =>
    value === true ||
    value === "true" ||
    value === 1 ||
    value === "1";

const logItem = async ({ request, event, item, user, config }) => {
    if (!item || !user?.id) return;

    const action =
        event === "create"
            ? "created"
            : event === "update"
                ? "updated"
                : "deleted";

    await systemLog({
        event,
        userId: String(user.id),
        entityId: String(item.id),
        entityType: config.entityType,
        description: `${config.singular} ${action}: ${item.ItemName}`,
        ipAddress: getClientIp(request),
    });
};

const errorResponse = (error, fallback) => {
    console.error(fallback, error);

    return json(
        {
            success: false,
            message: error?.message || fallback,
        },
        500,
    );
};
// ======================================================
// GET MODULE ITEM GROUP IDS
// Includes the module root group and all its descendants.
// ======================================================

export async function getModuleGroupIds(
  db = prisma,
  moduleKey,
) {
  const moduleConfig = ITEM_GROUP_MODULES[moduleKey];

  if (!moduleConfig) {
    throw new Error(`Unknown item group module: ${moduleKey}`);
  }

  const flag = moduleConfig.flag;

  const groups = await db.itemGroup.findMany({
    where: {
      deletedAt: null,
    },
    select: {
      id: true,
      parentId: true,
      [flag]: true,
    },
  });

  // Find module root groups.
  const rootIds = groups
    .filter(
      (group) =>
        !group.parentId && group[flag] === true,
    )
    .map((group) => String(group.id));

  if (!rootIds.length) {
    return [];
  }

  // Build parent-to-children lookup.
  const childrenMap = new Map();

  for (const group of groups) {
    if (!group.parentId) continue;

    const parentId = String(group.parentId);

    if (!childrenMap.has(parentId)) {
      childrenMap.set(parentId, []);
    }

    childrenMap.get(parentId).push(String(group.id));
  }

  // Include root groups and all descendants.
  const result = new Set(rootIds);
  const queue = [...rootIds];

  while (queue.length > 0) {
    const parentId = queue.shift();
    const children = childrenMap.get(parentId) || [];

    for (const childId of children) {
      if (result.has(childId)) continue;

      result.add(childId);
      queue.push(childId);
    }
  }

  return [...result];
}
// ======================================================
// CREATE SHARED HANDLERS
// ======================================================

export function createItemHandlers(config) {
    const {
        moduleKey,
        menuKey,
        entityType,
        label,
        singular,
        plural,
    } = config;

    if (!ITEM_GROUP_MODULES[moduleKey]) {
        throw new Error(`Invalid item module: ${moduleKey}`);
    }

    const groupIdsForModule = async () =>
        getModuleGroupIds(prisma, moduleKey);

    const moduleWhere = async () => {
        const groupIds = await groupIdsForModule();

        return {
            ItemGroupid: {
                in: groupIds,
            },
        };
    };

    const validateModuleGroup = async (groupId) => {
        if (!groupId) return false;

        const groupIds = await groupIdsForModule();

        return groupIds.includes(String(groupId));
    };

    const log = (args) =>
        logItem({
            ...args,
            config: {
                ...config,
                entityType,
                singular,
            },
        });

    // ====================================================
    // GET
    // ====================================================

    async function GET(request) {
        try {
            const accessError = await checkMenuAccess(menuKey);

            if (accessError) return accessError;

            const { searchParams } = new URL(request.url);

            const moduleGroupIds = await groupIdsForModule();

            // ----------------------------------------------
            // DROPDOWNS ONLY - ADD / EDIT
            // ----------------------------------------------

            if (searchParams.get("type") === "dropdowns") {
                const [
                    units,
                    itemGroups,
                    locations,
                    machines,
                    itemConditions,
                ] = await Promise.all([
                    prisma.unit.findMany({
                        where: { deletedAt: null },
                    }),

                    moduleGroupIds.length
                        ? prisma.itemGroup.findMany({
                            where: {
                                deletedAt: null,
                                id: {
                                    in: moduleGroupIds,
                                },
                            },
                            orderBy: {
                                groupName: "asc",
                            },
                        })
                        : Promise.resolve([]),

                    prisma.location.findMany({
                        where: { deletedAt: null },
                        select: {
                            id: true,
                            locationName: true,
                        },
                    }),

                    prisma.machineMaster.findMany({
                        where: { deletedAt: null },
                        select: {
                            id: true,
                            machineName: true,
                        },
                    }),

                    prisma.PtoductType.findMany({
                        where: { deletedAt: null },
                        select: {
                            id: true,
                            ProductType: true,
                        },
                    }),
                ]);

                return json({
                    success: true,
                    message: `${plural} dropdowns fetched successfully.`,
                    data: {
                        units,
                        itemGroups,
                        locations,
                        machines,
                        itemConditions,
                    },
                });
            }

            // ----------------------------------------------
            // NORMAL LIST QUERY
            // ----------------------------------------------

            const page = Math.max(
                1,
                Number.parseInt(searchParams.get("page") || "1", 10) || 1,
            );

            const requestedLimit = Number.parseInt(
                searchParams.get("limit") || "10",
                10,
            );

            const limit = Math.min(
                10000,
                Math.max(
                    1,
                    Number.isFinite(requestedLimit)
                        ? requestedLimit
                        : 10,
                ),
            );

            const sort = searchParams.get("sort") || "createdAt";
            const dir =
                searchParams.get("dir") === "asc" ? "asc" : "desc";

            const sortField = ALLOWED_SORT_FIELDS.includes(sort)
                ? sort
                : "createdAt";

            const query = searchParams.get("query")?.trim() || "";
            const unitName = searchParams.get("unitName")?.trim() || "";
            const groupName = searchParams.get("groupName")?.trim() || "";

            const itemGroupIds = normalizeIds(
                (searchParams.get("itemGroupIds") || "")
                    .split(",")
                    .filter(Boolean),
            );

            const createdBy = searchParams.get("createdBy")?.trim() || "";
            const updatedBy = searchParams.get("updatedBy")?.trim() || "";

            const restockLevelMin =
                searchParams.get("restockLevelMin");

            const restockLevelMax =
                searchParams.get("restockLevelMax");

            const closingBalanceFrom =
                searchParams.get("closingBalanceFrom");

            const closingBalanceTo =
                searchParams.get("closingBalanceTo");

            const numericFilters = [
                {
                    name: "Restock Level Minimum",
                    value: restockLevelMin,
                },
                {
                    name: "Restock Level Maximum",
                    value: restockLevelMax,
                },
                {
                    name: "Closing Balance From",
                    value: closingBalanceFrom,
                },
                {
                    name: "Closing Balance To",
                    value: closingBalanceTo,
                },
            ];

            for (const filter of numericFilters) {
                if (
                    filter.value !== null &&
                    filter.value !== "" &&
                    !Number.isFinite(Number(filter.value))
                ) {
                    return json(
                        {
                            success: false,
                            message: `${filter.name} must be a valid number.`,
                        },
                        400,
                    );
                }
            }

            if (
                restockLevelMin !== null &&
                restockLevelMin !== "" &&
                restockLevelMax !== null &&
                restockLevelMax !== "" &&
                Number(restockLevelMin) > Number(restockLevelMax)
            ) {
                return json(
                    {
                        success: false,
                        message:
                            "Restock Level minimum cannot be greater than maximum.",
                    },
                    400,
                );
            }

            if (
                closingBalanceFrom !== null &&
                closingBalanceFrom !== "" &&
                closingBalanceTo !== null &&
                closingBalanceTo !== "" &&
                Number(closingBalanceFrom) > Number(closingBalanceTo)
            ) {
                return json(
                    {
                        success: false,
                        message:
                            "Closing Balance from cannot be greater than to.",
                    },
                    400,
                );
            }

            // No groups assigned to this module.
            if (moduleGroupIds.length === 0) {
                return json({
                    success: true,
                    message: `${plural} fetched successfully.`,
                    data: [],
                    itemGroups: [],
                    pagination: {
                        total: 0,
                        page,
                        limit,
                        totalPages: 0,
                    },
                });
            }

            const [
                units,
                itemGroups,
                locations,
                machines,
                itemConditions,
            ] = await Promise.all([
                prisma.unit.findMany({
                    where: { deletedAt: null },
                }),

                prisma.itemGroup.findMany({
                    where: {
                        deletedAt: null,
                        id: {
                            in: moduleGroupIds,
                        },
                    },
                }),

                prisma.location.findMany({
                    where: { deletedAt: null },
                    select: {
                        id: true,
                        locationName: true,
                    },
                }),

                prisma.machineMaster.findMany({
                    where: { deletedAt: null },
                    select: {
                        id: true,
                        machineName: true,
                    },
                }),

                prisma.PtoductType.findMany({
                    where: { deletedAt: null },
                    select: {
                        id: true,
                        ProductType: true,
                    },
                }),
            ]);

            const searchUnitIds = query
                ? units
                    .filter((unit) =>
                        matchesName(
                            unit.unitName ||
                            unit.name ||
                            unit.abbreviation,
                            query,
                        ),
                    )
                    .map((unit) => unit.id)
                : [];

            const searchGroupIds = query
                ? itemGroups
                    .filter((group) =>
                        matchesName(
                            group.groupName || group.name,
                            query,
                        ),
                    )
                    .map((group) => group.id)
                : [];

            const unitIds = unitName
                ? units
                    .filter((unit) =>
                        matchesName(
                            unit.unitName ||
                            unit.name ||
                            unit.abbreviation,
                            unitName,
                        ),
                    )
                    .map((unit) => unit.id)
                : undefined;

            const groupNameIds = groupName
                ? itemGroups
                    .filter((group) =>
                        matchesName(
                            group.groupName || group.name,
                            groupName,
                        ),
                    )
                    .map((group) => group.id)
                : undefined;

            if (
                (unitName && unitIds.length === 0) ||
                (groupName && groupNameIds.length === 0)
            ) {
                return json({
                    success: true,
                    message: `${plural} fetched successfully.`,
                    data: [],
                    itemGroups,
                    pagination: {
                        total: 0,
                        page,
                        limit,
                        totalPages: 0,
                    },
                });
            }

            const andConditions = [
                {
                    ItemGroupid: {
                        in: moduleGroupIds,
                    },
                },
            ];

            if (query) {
                andConditions.push({
                    OR: [
                        {
                            ItemName: {
                                contains: query,
                                mode: "insensitive",
                            },
                        },
                        {
                            SKU: {
                                contains: query,
                                mode: "insensitive",
                            },
                        },
                        {
                            Barcode: {
                                contains: query,
                                mode: "insensitive",
                            },
                        },
                        {
                            Description: {
                                contains: query,
                                mode: "insensitive",
                            },
                        },
                        ...(searchUnitIds.length
                            ? [{ Unitid: { in: searchUnitIds } }]
                            : []),
                        ...(searchGroupIds.length
                            ? [{ ItemGroupid: { in: searchGroupIds } }]
                            : []),
                    ],
                });
            }

            if (unitIds) {
                andConditions.push({
                    Unitid: { in: unitIds },
                });
            }

            if (groupNameIds) {
                andConditions.push({
                    ItemGroupid: { in: groupNameIds },
                });
            }

            if (createdBy) {
                andConditions.push({
                    createby: String(createdBy),
                });
            }

            if (updatedBy) {
                andConditions.push({
                    updateby: String(updatedBy),
                });
            }

            const status = searchParams.get("status") || "all";

            const statusCondition =
                status === "active"
                    ? { status: true }
                    : status === "inactive"
                        ? { status: false }
                        : {};

            const applicableForRestockLevel =
                searchParams.get("applicableForRestockLevel") || "all";

            if (applicableForRestockLevel === "true") {
                andConditions.push({
                    ApplicableForRelocateLevel: true,
                });
            } else if (applicableForRestockLevel === "false") {
                andConditions.push({
                    ApplicableForRelocateLevel: false,
                });
            }

            const createdDateResult = getDateRange(
                searchParams.get("createdFrom"),
                searchParams.get("createdTo"),
            );

            if (createdDateResult.error) {
                return json(
                    {
                        success: false,
                        message: createdDateResult.error,
                    },
                    400,
                );
            }

            if (createdDateResult.range) {
                andConditions.push({
                    createdAt: createdDateResult.range,
                });
            }

            const updatedDateResult = getDateRange(
                searchParams.get("updatedFrom"),
                searchParams.get("updatedTo"),
            );

            if (updatedDateResult.error) {
                return json(
                    {
                        success: false,
                        message: updatedDateResult.error,
                    },
                    400,
                );
            }

            if (updatedDateResult.range) {
                andConditions.push({
                    updatedAt: updatedDateResult.range,
                });
            }

            let where = {
                deletedAt: null,
                ...statusCondition,
                AND: andConditions,
            };

            // ----------------------------------------------
            // CUSTOM FIELD SEARCH
            // ----------------------------------------------

            if (query) {
                const customFieldMatches = await prisma.$queryRaw`
                    SELECT DISTINCT im."id" AS "id"
                    FROM public."ItemMaster" AS im
                    CROSS JOIN LATERAL jsonb_path_query(
                        im."customFields"::jsonb,
                        '$.**'
                    ) AS json_value(value)
                    WHERE
                        im."deletedAt" IS NULL
                        AND im."ItemGroupid" IN (
                            ${prisma.join(moduleGroupIds)}
                        )
                        AND im."customFields" IS NOT NULL
                        AND jsonb_typeof(json_value.value) IN (
                            'string',
                            'number',
                            'boolean'
                        )
                        AND (json_value.value #>> '{}')
                            ILIKE ${`%${query}%`}
                `;

                const customFieldIds = customFieldMatches.map(
                    (item) => item.id,
                );

                const normalSearchCondition = where.AND.find(
                    (condition) => condition.OR,
                );

                where = {
                    ...where,
                    AND: [
                        ...where.AND.filter(
                            (condition) => !condition.OR,
                        ),
                        {
                            OR: [
                                ...(normalSearchCondition?.OR || []),
                                {
                                    id: {
                                        in: customFieldIds,
                                    },
                                },
                            ],
                        },
                    ],
                };
            }

            // ----------------------------------------------
            // SELECTED ITEM GROUP FILTER
            // ----------------------------------------------

            if (itemGroupIds.length) {
                const allowedIds = itemGroupIds.filter((id) =>
                    moduleGroupIds.includes(id),
                );

                where.AND.push({
                    ItemGroupid: {
                        in: allowedIds,
                    },
                });
            }

            // ----------------------------------------------
            // RESTOCK LEVEL RANGE
            // ----------------------------------------------

            if (
                (restockLevelMin !== null && restockLevelMin !== "") ||
                (restockLevelMax !== null && restockLevelMax !== "")
            ) {
                const min =
                    restockLevelMin !== null && restockLevelMin !== ""
                        ? Number(restockLevelMin)
                        : null;

                const max =
                    restockLevelMax !== null && restockLevelMax !== ""
                        ? Number(restockLevelMax)
                        : null;

                const allItems = await prisma.itemMaster.findMany({
                    where: {
                        deletedAt: null,
                        ApplicableForRelocateLevel: true,
                        ItemGroupid: {
                            in: moduleGroupIds,
                        },
                    },
                    select: {
                        id: true,
                        RestockLevelType: true,
                        RelocateLevel: true,
                        brands: {
                            select: {
                                RestockLevel: true,
                            },
                        },
                    },
                });

                const matchingIds = allItems
                    .filter((item) => {
                        const levels =
                            item.RestockLevelType === "BRAND"
                                ? item.brands
                                    .map((brand) =>
                                        Number(brand.RestockLevel),
                                    )
                                    .filter(Number.isFinite)
                                : item.RelocateLevel !== null
                                    ? [Number(item.RelocateLevel)]
                                        .filter(Number.isFinite)
                                    : [];

                        return levels.some(
                            (level) =>
                                (min === null || level >= min) &&
                                (max === null || level <= max),
                        );
                    })
                    .map((item) => item.id);

                where.AND.push({
                    id: {
                        in: matchingIds,
                    },
                });
            }

            // Closing balance filters are validated above.
            // The original Item Master API did not implement
            // closing balance filtering.

            // ----------------------------------------------
            // FETCH ITEMS
            // ----------------------------------------------

            const [total, items] = await Promise.all([
                prisma.itemMaster.count({
                    where,
                }),

                prisma.itemMaster.findMany({
                    where,
                    orderBy: {
                        [sortField]: dir,
                    },
                    skip: (page - 1) * limit,
                    take: limit,
                    include: {
                        brands: {
                            include: {
                                brand: true,
                            },
                        },
                    },
                }),
            ]);

            const unitMap = new Map(
                units.map((unit) => [
                    String(unit.id),
                    `${unit.unitName || unit.name || "-"}${
                        unit.abbreviation
                            ? ` (${unit.abbreviation})`
                            : ""
                    }`,
                ]),
            );

            const groupMap = new Map(
                itemGroups.map((group) => [
                    String(group.id),
                    group.groupName || group.name || "-",
                ]),
            );

            const locationMap = new Map(
                locations.map((location) => [
                    String(location.id),
                    location.locationName || "-",
                ]),
            );

            const machineMap = new Map(
                machines.map((machine) => [
                    String(machine.id),
                    machine.machineName || "-",
                ]),
            );

            const itemConditionMap = new Map(
                itemConditions.map((condition) => [
                    String(condition.id),
                    condition.ProductType || "-",
                ]),
            );

            const userIds = [
                ...new Set(
                    items
                        .flatMap((item) => [
                            item.createby,
                            item.updateby,
                        ])
                        .filter(Boolean)
                        .map(String),
                ),
            ];

            const users = userIds.length
                ? await prisma.user.findMany({
                    where: {
                        id: {
                            in: userIds,
                        },
                    },
                    select: {
                        id: true,
                        name: true,
                    },
                })
                : [];

            const userMap = new Map(
                users.map((user) => [
                    String(user.id),
                    user.name || "-",
                ]),
            );

            const data = items.map((item) => ({
                ...item,
                ApplicableForRelocateLevel:
                    item.ApplicableForRelocateLevel,
                RestockLevelType: item.RestockLevelType || "ITEM",
                RelocateLevel: item.RelocateLevel,

                brands: (item.brands || []).map((brandItem) => ({
                    ...brandItem,
                    ItemBrandid: brandItem.ItemBrandid,
                    RestockLevel: brandItem.RestockLevel,
                    brand: brandItem.brand,
                })),

                UnitName:
                    unitMap.get(String(item.Unitid)) || "-",

                GroupName:
                    groupMap.get(String(item.ItemGroupid)) || "-",

                WarehouseName:
                    locationMap.get(String(item.Locationid)) || "-",

                MachineName:
                    machineMap.get(String(item.Machineid)) || "-",

                ItemConditionName:
                    itemConditionMap.get(
                        String(item.ItemConditionid),
                    ) || "-",

                createdByName:
                    userMap.get(String(item.createby || "")) || "-",

                updatedByName:
                    userMap.get(String(item.updateby || "")) || "-",
            }));

            return json({
                success: true,
                message: `${plural} fetched successfully.`,
                data,
                itemGroups,
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit),
                },
            });
        } catch (error) {
            return errorResponse(
                error,
                `Failed to fetch ${plural}.`,
            );
        }
    }

    // ====================================================
    // POST
    // ====================================================

    async function POST(request) {
        try {
            const accessError = await checkMenuAccess(menuKey);

            if (accessError) return accessError;

            const body = await request.json();

            const skuBarcodeError = validateSkuBarcode(body);

            if (skuBarcodeError) {
                return json(
                    {
                        success: false,
                        message: skuBarcodeError,
                    },
                    400,
                );
            }

            const ItemName = String(body.ItemName ?? "").trim();

            if (!ItemName) {
                return json(
                    {
                        success: false,
                        message: "Item Name is required.",
                    },
                    400,
                );
            }

            const user = await getAuthenticatedUser();

            if (!user) return unauthorized();

            if (!(await validateModuleGroup(body.ItemGroupid))) {
                return json(
                    {
                        success: false,
                        message: `Please select a valid ${label} item group.`,
                    },
                    400,
                );
            }

            const openingBalance = Number(
                body.openingBalance || 0,
            );

            if (
                !Number.isFinite(openingBalance) ||
                openingBalance < 0
            ) {
                return json(
                    {
                        success: false,
                        message: "Invalid Opening Balance.",
                    },
                    400,
                );
            }

            const Locationid = body.Locationid || null;
            const Machineid = body.Machineid || null;
            const ItemConditionid = body.ItemConditionid || null;

            if (
                openingBalance > 0 &&
                !Locationid &&
                !Machineid
            ) {
                return json(
                    {
                        success: false,
                        message:
                            "Please select either Location or Machine when Opening Balance is greater than 0.",
                    },
                    400,
                );
            }

            const ApplicableForRelocateLevel = isTrue(
                body.ApplicableForRelocateLevel,
            );

            const RestockLevelType = String(
                body.RestockLevelType || "ITEM",
            ).toUpperCase();

            if (!["ITEM", "BRAND"].includes(RestockLevelType)) {
                return json(
                    {
                        success: false,
                        message: "Invalid Restock Level Type.",
                    },
                    400,
                );
            }

            const RelocateLevel =
                RestockLevelType === "ITEM"
                    ? body.RelocateLevel || null
                    : null;

            const submittedBrandIds = Array.isArray(
                body.BrandManufacturerids,
            )
                ? body.BrandManufacturerids.map(String)
                : [];

            const brandIds = normalizeIds(submittedBrandIds);

            if (brandIds.length !== submittedBrandIds.length) {
                return json(
                    {
                        success: false,
                        message: "Duplicate brands are not allowed.",
                    },
                    400,
                );
            }

            const BrandRestockLevels =
                body.BrandRestockLevels &&
                typeof body.BrandRestockLevels === "object" &&
                !Array.isArray(body.BrandRestockLevels)
                    ? body.BrandRestockLevels
                    : {};

            if (
                ApplicableForRelocateLevel &&
                RestockLevelType === "ITEM"
            ) {
                if (
                    RelocateLevel === null ||
                    String(RelocateLevel).trim() === "" ||
                    !Number.isFinite(Number(RelocateLevel)) ||
                    Number(RelocateLevel) < 0
                ) {
                    return json(
                        {
                            success: false,
                            message:
                                "Please enter a valid Item Restock Level.",
                        },
                        400,
                    );
                }
            }

            if (
                ApplicableForRelocateLevel &&
                RestockLevelType === "BRAND"
            ) {
                if (!brandIds.length) {
                    return json(
                        {
                            success: false,
                            message: "Please select at least one brand.",
                        },
                        400,
                    );
                }

                for (const brandId of brandIds) {
                    const level = BrandRestockLevels[brandId];

                    if (
                        level === undefined ||
                        level === null ||
                        String(level).trim() === "" ||
                        !Number.isFinite(Number(level)) ||
                        Number(level) < 0
                    ) {
                        return json(
                            {
                                success: false,
                                message:
                                    "Please enter a valid restock level for every selected brand.",
                            },
                            400,
                        );
                    }
                }
            }

            if (brandIds.length) {
                const existingBrands =
                    await prisma.brandManufacturer.findMany({
                        where: {
                            id: {
                                in: brandIds,
                            },
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                const validIds = new Set(
                    existingBrands.map((brand) =>
                        String(brand.id),
                    ),
                );

                if (brandIds.some((id) => !validIds.has(id))) {
                    return json(
                        {
                            success: false,
                            message:
                                "One or more selected brands are invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            if (Locationid) {
                const location =
                    await prisma.location.findFirst({
                        where: {
                            id: Locationid,
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                if (!location) {
                    return json(
                        {
                            success: false,
                            message:
                                "Selected Location is invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            if (Machineid) {
                const machine =
                    await prisma.machineMaster.findFirst({
                        where: {
                            id: Machineid,
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                if (!machine) {
                    return json(
                        {
                            success: false,
                            message:
                                "Selected Machine is invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            if (ItemConditionid) {
                const condition =
                    await prisma.PtoductType.findFirst({
                        where: {
                            id: ItemConditionid,
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                if (!condition) {
                    return json(
                        {
                            success: false,
                            message:
                                "Selected Item Condition is invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            const duplicateItem =
                await prisma.itemMaster.findFirst({
                    where: {
                        ItemName: {
                            equals: ItemName,
                            mode: "insensitive",
                        },
                        ItemConditionid,
                        deletedAt: null,
                    },
                    select: {
                        id: true,
                    },
                });

            if (duplicateItem) {
                return json(
                    {
                        success: false,
                        message:
                            "This Item Name already exists with the selected Item Condition.",
                    },
                    409,
                );
            }

            const {
                BrandManufacturerids: ignoredBrandIds,
                BrandRestockLevels: ignoredBrandLevels,
                ...itemBody
            } = body;

            const itemData = buildItemData({
                ...itemBody,
                ItemName,
                openingBalance: String(openingBalance),
                ApplicableForRelocateLevel,
                RelocateLevel,
            });

            const item = await prisma.$transaction(async (tx) => {
                if (isTrue(body.isDefault)) {
                    await tx.itemMaster.updateMany({
                        where: {
                            isDefault: true,
                            deletedAt: null,
                        },
                        data: {
                            isDefault: false,
                            updateby: String(user.id),
                            lastSyncAt: new Date(),
                        },
                    });
                }

                return tx.itemMaster.create({
                    data: {
                        ...itemData,
                        ItemName,
                        Locationid,
                        Machineid,
                        ItemConditionid,
                        ApplicableForRelocateLevel,
                        RestockLevelType,
                        RelocateLevel,

                        brands: {
                            create: brandIds.map((brandId) => ({
                                ItemBrandid: brandId,
                                RestockLevel:
                                    ApplicableForRelocateLevel &&
                                    RestockLevelType === "BRAND"
                                        ? String(
                                            BrandRestockLevels[brandId],
                                        ).trim()
                                        : null,
                            })),
                        },

                        status: body.status ?? true,
                        isDefault: body.isDefault ?? false,
                        customFields: body.customFields ?? {},
                        createby: String(user.id),
                        updateby: String(user.id),
                        lastSyncAt: new Date(),
                    },

                    include: {
                        brands: {
                            include: {
                                brand: true,
                            },
                        },
                    },
                });
            });

            await log({
                request,
                event: "create",
                item,
                user,
            });

            return json({
                success: true,
                message: `${singular} created successfully.`,
                data: item,
                sync: true,
            });
        } catch (error) {
            return errorResponse(
                error,
                `Failed to create ${singular}.`,
            );
        }
    }

    // ====================================================
    // PUT
    // ====================================================

    async function PUT(request) {
        try {
            const accessError = await checkMenuAccess(menuKey);

            if (accessError) return accessError;

            const body = await request.json();

            if (!body.id) {
                return json(
                    {
                        success: false,
                        message: "Item ID is required.",
                    },
                    400,
                );
            }

            const user = await getAuthenticatedUser();

            if (!user) return unauthorized();

            const existingItem =
                await prisma.itemMaster.findFirst({
                    where: {
                        id: body.id,
                        deletedAt: null,
                        ...(await moduleWhere()),
                    },
                    include: {
                        brands: true,
                    },
                });

            if (!existingItem) {
                return json(
                    {
                        success: false,
                        message: `${singular} not found.`,
                    },
                    404,
                );
            }

            const skuBarcodeError = validateSkuBarcode(body);

            if (skuBarcodeError) {
                return json(
                    {
                        success: false,
                        message: skuBarcodeError,
                    },
                    400,
                );
            }

            if (
                body.ItemGroupid !== undefined &&
                !(await validateModuleGroup(body.ItemGroupid))
            ) {
                return json(
                    {
                        success: false,
                        message: `Please select a valid ${label} item group.`,
                    },
                    400,
                );
            }

            const ItemName =
                body.ItemName !== undefined
                    ? String(body.ItemName ?? "").trim()
                    : existingItem.ItemName;

            if (!ItemName) {
                return json(
                    {
                        success: false,
                        message: "Item Name is required.",
                    },
                    400,
                );
            }

            const ItemConditionid =
                body.ItemConditionid !== undefined
                    ? body.ItemConditionid || null
                    : existingItem.ItemConditionid;

            const Locationid =
                body.Locationid !== undefined
                    ? body.Locationid || null
                    : existingItem.Locationid;

            const Machineid =
                body.Machineid !== undefined
                    ? body.Machineid || null
                    : existingItem.Machineid;

            const openingBalance =
                body.openingBalance !== undefined
                    ? Number(body.openingBalance || 0)
                    : Number(existingItem.openingBalance || 0);

            if (
                !Number.isFinite(openingBalance) ||
                openingBalance < 0
            ) {
                return json(
                    {
                        success: false,
                        message: "Invalid Opening Balance.",
                    },
                    400,
                );
            }

            if (
                openingBalance > 0 &&
                !Locationid &&
                !Machineid
            ) {
                return json(
                    {
                        success: false,
                        message:
                            "Please select either Location or Machine when Opening Balance is greater than 0.",
                    },
                    400,
                );
            }

            const ApplicableForRelocateLevel =
                body.ApplicableForRelocateLevel !== undefined
                    ? isTrue(body.ApplicableForRelocateLevel)
                    : Boolean(
                        existingItem.ApplicableForRelocateLevel,
                    );

            const RestockLevelType = String(
                body.RestockLevelType !== undefined
                    ? body.RestockLevelType
                    : existingItem.RestockLevelType || "ITEM",
            ).toUpperCase();

            if (!["ITEM", "BRAND"].includes(RestockLevelType)) {
                return json(
                    {
                        success: false,
                        message: "Invalid Restock Level Type.",
                    },
                    400,
                );
            }

            const RelocateLevel =
                body.RelocateLevel !== undefined
                    ? body.RelocateLevel
                    : existingItem.RelocateLevel;

            const submittedBrandIds =
                body.BrandManufacturerids !== undefined
                    ? Array.isArray(body.BrandManufacturerids)
                        ? body.BrandManufacturerids.map(String)
                        : []
                    : existingItem.brands.map((brand) =>
                        String(brand.ItemBrandid),
                    );

            const brandIds = normalizeIds(submittedBrandIds);

            if (brandIds.length !== submittedBrandIds.length) {
                return json(
                    {
                        success: false,
                        message: "Duplicate brands are not allowed.",
                    },
                    400,
                );
            }

            const existingBrandLevels = Object.fromEntries(
                existingItem.brands.map((brand) => [
                    String(brand.ItemBrandid),
                    brand.RestockLevel,
                ]),
            );

            const submittedLevels =
                body.BrandRestockLevels &&
                typeof body.BrandRestockLevels === "object" &&
                !Array.isArray(body.BrandRestockLevels)
                    ? body.BrandRestockLevels
                    : {};

            const finalBrandLevels = {
                ...existingBrandLevels,
                ...submittedLevels,
            };

            if (
                ApplicableForRelocateLevel &&
                RestockLevelType === "ITEM"
            ) {
                if (
                    RelocateLevel === null ||
                    RelocateLevel === undefined ||
                    String(RelocateLevel).trim() === "" ||
                    !Number.isFinite(Number(RelocateLevel)) ||
                    Number(RelocateLevel) < 0
                ) {
                    return json(
                        {
                            success: false,
                            message:
                                "Please enter a valid Item Restock Level.",
                        },
                        400,
                    );
                }
            }

            if (
                ApplicableForRelocateLevel &&
                RestockLevelType === "BRAND"
            ) {
                if (!brandIds.length) {
                    return json(
                        {
                            success: false,
                            message: "Please select at least one brand.",
                        },
                        400,
                    );
                }

                for (const brandId of brandIds) {
                    const level = finalBrandLevels[brandId];

                    if (
                        level === undefined ||
                        level === null ||
                        String(level).trim() === "" ||
                        !Number.isFinite(Number(level)) ||
                        Number(level) < 0
                    ) {
                        return json(
                            {
                                success: false,
                                message:
                                    "Please enter a valid restock level for every selected brand.",
                            },
                            400,
                        );
                    }
                }
            }

            if (brandIds.length) {
                const existingBrands =
                    await prisma.brandManufacturer.findMany({
                        where: {
                            id: {
                                in: brandIds,
                            },
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                const validIds = new Set(
                    existingBrands.map((brand) =>
                        String(brand.id),
                    ),
                );

                if (brandIds.some((id) => !validIds.has(id))) {
                    return json(
                        {
                            success: false,
                            message:
                                "One or more selected brands are invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            if (Locationid) {
                const location =
                    await prisma.location.findFirst({
                        where: {
                            id: Locationid,
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                if (!location) {
                    return json(
                        {
                            success: false,
                            message:
                                "Selected Location is invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            if (Machineid) {
                const machine =
                    await prisma.machineMaster.findFirst({
                        where: {
                            id: Machineid,
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                if (!machine) {
                    return json(
                        {
                            success: false,
                            message:
                                "Selected Machine is invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            if (ItemConditionid) {
                const condition =
                    await prisma.PtoductType.findFirst({
                        where: {
                            id: ItemConditionid,
                            status: true,
                            deletedAt: null,
                        },
                        select: {
                            id: true,
                        },
                    });

                if (!condition) {
                    return json(
                        {
                            success: false,
                            message:
                                "Selected Item Condition is invalid or inactive.",
                        },
                        400,
                    );
                }
            }

            const duplicateItem =
                await prisma.itemMaster.findFirst({
                    where: {
                        id: {
                            not: existingItem.id,
                        },
                        ItemName: {
                            equals: ItemName,
                            mode: "insensitive",
                        },
                        ItemConditionid,
                        deletedAt: null,
                    },
                    select: {
                        id: true,
                    },
                });

            if (duplicateItem) {
                return json(
                    {
                        success: false,
                        message:
                            "This Item Name already exists with the selected Item Condition.",
                    },
                    409,
                );
            }

            const {
                id,
                BrandManufacturerids: ignoredBrandIds,
                BrandRestockLevels: ignoredBrandLevels,
                RestockLevelType: ignoredRestockType,
                ...itemBody
            } = body;

            const itemData = buildItemData({
                ...itemBody,
                ItemName,
                openingBalance: String(openingBalance),
                ApplicableForRelocateLevel,
                RelocateLevel:
                    ApplicableForRelocateLevel &&
                    RestockLevelType === "ITEM"
                        ? String(RelocateLevel).trim()
                        : null,
            });

            const updatedItem = await prisma.$transaction(
                async (tx) => {
                    if (isTrue(body.isDefault)) {
                        await tx.itemMaster.updateMany({
                            where: {
                                id: {
                                    not: existingItem.id,
                                },
                                isDefault: true,
                                deletedAt: null,
                            },
                            data: {
                                isDefault: false,
                                updateby: String(user.id),
                                lastSyncAt: new Date(),
                            },
                        });
                    }

                    await tx.itemMaster.update({
                        where: {
                            id: existingItem.id,
                        },
                        data: {
                            ...itemData,
                            Locationid,
                            Machineid,
                            ItemConditionid,
                            ApplicableForRelocateLevel,
                            RestockLevelType,
                            RelocateLevel:
                                ApplicableForRelocateLevel &&
                                RestockLevelType === "ITEM"
                                    ? String(RelocateLevel).trim()
                                    : null,
                            updateby: String(user.id),
                            customFields:
                                body.customFields ??
                                existingItem.customFields ??
                                {},
                            lastSyncAt: new Date(),
                        },
                    });

                    const shouldUpdateBrands =
                        body.BrandManufacturerids !== undefined ||
                        body.BrandRestockLevels !== undefined ||
                        body.RestockLevelType !== undefined ||
                        body.ApplicableForRelocateLevel !== undefined;

                    if (shouldUpdateBrands) {
                        await tx.itemMasterBrand.deleteMany({
                            where: {
                                ItemMasterid: existingItem.id,
                            },
                        });

                        if (brandIds.length) {
                            await tx.itemMasterBrand.createMany({
                                data: brandIds.map((brandId) => ({
                                    ItemMasterid: existingItem.id,
                                    ItemBrandid: brandId,
                                    RestockLevel:
                                        ApplicableForRelocateLevel &&
                                        RestockLevelType === "BRAND"
                                            ? String(
                                                finalBrandLevels[brandId],
                                            ).trim()
                                            : null,
                                })),
                            });
                        }
                    }

                    return tx.itemMaster.findUnique({
                        where: {
                            id: existingItem.id,
                        },
                        include: {
                            brands: {
                                include: {
                                    brand: true,
                                },
                            },
                        },
                    });
                },
            );

            await log({
                request,
                event: "update",
                item: updatedItem,
                user,
            });

            return json({
                success: true,
                message: `${singular} updated successfully.`,
                data: updatedItem,
                sync: true,
            });
        } catch (error) {
            return errorResponse(
                error,
                `Failed to update ${singular}.`,
            );
        }
    }

    // ====================================================
    // PATCH - STATUS
    // ====================================================

    async function PATCH(request) {
        try {
            const accessError = await checkMenuAccess(menuKey);

            if (accessError) return accessError;

            const body = await request.json();
            const user = await getAuthenticatedUser();

            if (!user) return unauthorized();

            const ids = normalizeIds(
                Array.isArray(body.ids)
                    ? body.ids
                    : body.id
                        ? [body.id]
                        : [],
            );

            if (!ids.length) {
                return json(
                    {
                        success: false,
                        message:
                            "Please provide at least one valid Item ID.",
                    },
                    400,
                );
            }

            if (typeof body.status !== "boolean") {
                return json(
                    {
                        success: false,
                        message: "Status must be true or false.",
                    },
                    400,
                );
            }

            const existingItems =
                await prisma.itemMaster.findMany({
                    where: {
                        id: {
                            in: ids,
                        },
                        deletedAt: null,
                        ...(await moduleWhere()),
                    },
                });

            if (!existingItems.length) {
                return json(
                    {
                        success: false,
                        message: `No active ${plural} found.`,
                    },
                    404,
                );
            }

            const existingIds = existingItems.map(
                (item) => item.id,
            );

            await prisma.itemMaster.updateMany({
                where: {
                    id: {
                        in: existingIds,
                    },
                    deletedAt: null,
                    ...(await moduleWhere()),
                },
                data: {
                    status: body.status,
                    updateby: String(user.id),
                    lastSyncAt: new Date(),
                },
            });

            const updatedItems =
                await prisma.itemMaster.findMany({
                    where: {
                        id: {
                            in: existingIds,
                        },
                        ...(await moduleWhere()),
                    },
                    include: {
                        brands: {
                            include: {
                                brand: true,
                            },
                        },
                    },
                });

            await Promise.all(
                updatedItems.map((item) =>
                    log({
                        request,
                        event: "update",
                        item,
                        user,
                    }),
                ),
            );

            return json({
                success: true,
                message: `${singular} status ${
                    body.status ? "activated" : "deactivated"
                } successfully.`,
                data: updatedItems,
                sync: true,
            });
        } catch (error) {
            return errorResponse(
                error,
                `Failed to update ${singular} status.`,
            );
        }
    }

    // ====================================================
    // DELETE - SOFT DELETE
    // ====================================================

    async function DELETE(request) {
        try {
            const accessError = await checkMenuAccess(menuKey);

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

            if (!ids.length) {
                return json(
                    {
                        success: false,
                        message:
                            "Please provide at least one valid Item ID.",
                    },
                    400,
                );
            }

            const user = await getAuthenticatedUser();

            if (!user) return unauthorized();

            const existingItems =
                await prisma.itemMaster.findMany({
                    where: {
                        id: {
                            in: ids,
                        },
                        deletedAt: null,
                        ...(await moduleWhere()),
                    },
                    include: {
                        brands: {
                            include: {
                                brand: true,
                            },
                        },
                    },
                });

            if (!existingItems.length) {
                return json(
                    {
                        success: false,
                        message:
                            `No active ${plural} found to delete.`,
                    },
                    404,
                );
            }

            const now = new Date();

            const existingIds = existingItems.map(
                (item) => item.id,
            );

            await prisma.itemMaster.updateMany({
                where: {
                    id: {
                        in: existingIds,
                    },
                    deletedAt: null,
                    ...(await moduleWhere()),
                },
                data: {
                    deletedAt: now,
                    updateby: String(user.id),
                    lastSyncAt: now,
                },
            });

            const deletedItems = existingItems.map((item) => ({
                ...item,
                deletedAt: now,
                updateby: String(user.id),
                lastSyncAt: now,
            }));

            await Promise.all(
                deletedItems.map((item) =>
                    log({
                        request,
                        event: "delete",
                        item,
                        user,
                    }),
                ),
            );

            return json({
                success: true,
                message:
                    deletedItems.length === 1
                        ? `${singular} deleted successfully.`
                        : `${deletedItems.length} items deleted successfully.`,
                data: deletedItems,
                sync: true,
            });
        } catch (error) {
            return errorResponse(
                error,
                `Failed to delete ${plural}.`,
            );
        }
    }

    return {
        GET,
        POST,
        PUT,
        PATCH,
        DELETE,
    };
}
