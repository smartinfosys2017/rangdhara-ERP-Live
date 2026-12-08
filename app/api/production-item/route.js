
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    // ======================================================
    // PAGINATION AND SORTING
    // ======================================================

    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") || "1", 10) || 1
    );

    const requestedLimit = Number.parseInt(
      searchParams.get("limit") || "10",
      10
    );

    const limit = Math.min(
      10000,
      Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 10)
    );

    const query = searchParams.get("query")?.trim() || "";
    const status = searchParams.get("status") || "all";

    const sort = searchParams.get("sort") || "createdAt";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";

    const createdFrom = searchParams.get("createdFrom");
    const createdTo = searchParams.get("createdTo");
    const updatedFrom = searchParams.get("updatedFrom");
    const updatedTo = searchParams.get("updatedTo");

    const unitName = searchParams.get("unitName")?.trim() || "";
    const groupName = searchParams.get("groupName")?.trim() || "";

    const createdBy = searchParams.get("createdBy")?.trim() || "";
    const updatedBy = searchParams.get("updatedBy")?.trim() || "";

    const itemGroupIds = [
      ...new Set(
        (searchParams.get("itemGroupIds") || "")
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean)
      ),
    ];

    const restockLevelMin = searchParams.get("restockLevelMin");
    const restockLevelMax = searchParams.get("restockLevelMax");

    const allowedSortFields = [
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

    const orderField = allowedSortFields.includes(sort)
      ? sort
      : "createdAt";

    // ======================================================
    // DATE VALIDATION
    // ======================================================

    const getDateRange = (from, to) => {
      const start = from ? new Date(`${from}T00:00:00.000Z`) : null;
      const end = to ? new Date(`${to}T00:00:00.000Z`) : null;

      if (
        (start && Number.isNaN(start.getTime())) ||
        (end && Number.isNaN(end.getTime()))
      ) {
        return { error: "Invalid date filter." };
      }

      if (start && end && start > end) {
        return { error: "From date cannot be after To date." };
      }

      return {
        range: {
          ...(start ? { gte: start } : {}),
          ...(end
            ? { lt: new Date(end.getTime() + 86400000) }
            : {}),
        },
      };
    };

    const createdRange = getDateRange(createdFrom, createdTo);
    const updatedRange = getDateRange(updatedFrom, updatedTo);

    if (createdRange.error || updatedRange.error) {
      return NextResponse.json(
        {
          success: false,
          message: createdRange.error || updatedRange.error,
        },
        { status: 400 }
      );
    }

    // ======================================================
    // NUMERIC FILTER VALIDATION
    // ======================================================

    for (const filter of [
      { name: "Restock Level Minimum", value: restockLevelMin },
      { name: "Restock Level Maximum", value: restockLevelMax },
    ]) {
      if (
        filter.value !== null &&
        filter.value !== "" &&
        !Number.isFinite(Number(filter.value))
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `${filter.name} must be a valid number.`,
          },
          { status: 400 }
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
      return NextResponse.json(
        {
          success: false,
          message: "Restock Level minimum cannot be greater than maximum.",
        },
        { status: 400 }
      );
    }

    // ======================================================
    // PRODUCTION ITEM GROUPS
    // ======================================================

    const productionGroups = await prisma.itemGroup.findMany({
      where: {
        isProduction: true,
        deletedAt: null,
      },
      select: {
        id: true,
        groupName: true,
      },
    });

    const productionGroupIds = productionGroups.map(
      (group) => String(group.id)
    );

    if (!productionGroupIds.length) {
      return NextResponse.json({
        success: true,
        message: "Production items fetched successfully.",
        data: [],
        pagination: {
          total: 0,
          page,
          limit,
          totalPages: 0,
        },
      });
    }

    // ======================================================
    // LOOKUP RECORDS
    // ======================================================

    const [
      units,
      locations,
      machines,
      itemConditions,
      usersForFilters,
    ] = await Promise.all([
      prisma.unit.findMany({
        where: { deletedAt: null },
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

      prisma.user.findMany({
        select: {
          id: true,
          name: true,
        },
      }),
    ]);

    const matchesName = (value, search) =>
      String(value || "")
        .toLowerCase()
        .includes(String(search || "").trim().toLowerCase());

    // Unit filters
    const unitIds = unitName
      ? units
        .filter((unit) =>
          matchesName(
            unit.unitName || unit.name || unit.abbreviation,
            unitName
          )
        )
        .map((unit) => String(unit.id))
      : undefined;

    // Group filters
    const groupNameIds = groupName
      ? productionGroups
        .filter((group) =>
          matchesName(group.groupName, groupName)
        )
        .map((group) => String(group.id))
      : undefined;

    // Global search lookup IDs
    const searchUnitIds = query
      ? units
        .filter((unit) =>
          matchesName(
            unit.unitName || unit.name || unit.abbreviation,
            query
          )
        )
        .map((unit) => String(unit.id))
      : [];

    const searchGroupIds = query
      ? productionGroups
        .filter((group) =>
          matchesName(group.groupName || group.name, query)
        )
        .map((group) => String(group.id))
      : [];

    if (
      (unitName && unitIds.length === 0) ||
      (groupName && groupNameIds.length === 0)
    ) {
      return NextResponse.json({
        success: true,
        message: "Production items fetched successfully.",
        data: [],
        pagination: {
          total: 0,
          page,
          limit,
          totalPages: 0,
        },
      });
    }

    // ======================================================
    // BUILD WHERE CONDITIONS
    // ======================================================

    const andConditions = [];

    // Global search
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

    if (itemGroupIds.length) {
      andConditions.push({
        ItemGroupid: {
          in: itemGroupIds,
        },
      });
    }

    if (createdBy) {
      andConditions.push({
        createby: createdBy,
      });
    }

    if (updatedBy) {
      andConditions.push({
        updateby: updatedBy,
      });
    }

    if (status === "active") {
      andConditions.push({ status: true });
    } else if (status === "inactive") {
      andConditions.push({ status: false });
    }

    if (createdRange.range) {
      andConditions.push({
        createdAt: createdRange.range,
      });
    }

    if (updatedRange.range) {
      andConditions.push({
        updatedAt: updatedRange.range,
      });
    }

    let where = {
      deletedAt: null,
      ItemGroupid: {
        in: productionGroupIds,
      },
      ...(andConditions.length
        ? { AND: andConditions }
        : {}),
    };

    // ======================================================
    // CUSTOM FIELD SEARCH
    // ======================================================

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
          AND im."ItemGroupid" IN (${Prisma.join(productionGroupIds)})
          AND im."customFields" IS NOT NULL
          AND jsonb_typeof(json_value.value) IN (
            'string',
            'number',
            'boolean'
          )
          AND (json_value.value #>> '{}') ILIKE ${`%${query}%`}
      `;

      const customFieldIds = customFieldMatches.map(
        (item) => item.id
      );

      const currentAnd = Array.isArray(where.AND)
        ? [...where.AND]
        : [];

      const searchIndex = currentAnd.findIndex(
        (condition) => Array.isArray(condition.OR)
      );

      if (searchIndex !== -1) {
        currentAnd[searchIndex] = {
          ...currentAnd[searchIndex],
          OR: [
            ...currentAnd[searchIndex].OR,
            { id: { in: customFieldIds } },
          ],
        };
      } else {
        currentAnd.push({
          id: { in: customFieldIds },
        });
      }

      where = {
        ...where,
        AND: currentAnd,
      };
    }

    // ======================================================
    // RESTOCK LEVEL FILTER
    // ======================================================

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
          ...where,
        },
        select: {
          id: true,
          RestockLevelType: true,
          ApplicableForRelocateLevel: true,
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
          let levels = [];

          if (item.RestockLevelType === "BRAND") {
            levels = item.brands
              .map((brand) => Number(brand.RestockLevel))
              .filter(Number.isFinite);
          } else if (
            item.ApplicableForRelocateLevel &&
            item.RelocateLevel !== null
          ) {
            const level = Number(item.RelocateLevel);

            if (Number.isFinite(level)) {
              levels = [level];
            }
          }

          return levels.some((level) => {
            if (min !== null && level < min) return false;
            if (max !== null && level > max) return false;
            return true;
          });
        })
        .map((item) => item.id);

      where = {
        ...where,
        id: {
          in: matchingIds,
        },
      };
    }

    // ======================================================
    // FETCH ITEMS AND TOTAL
    // ======================================================

    const [total, items] = await Promise.all([
      prisma.itemMaster.count({ where }),

      prisma.itemMaster.findMany({
        where,
        orderBy: {
          [orderField]: dir,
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

    // ======================================================
    // LOOKUP MAPS
    // ======================================================

    const unitMap = new Map(
      units.map((unit) => [
        String(unit.id),
        `${unit.unitName || unit.name || "-"}${unit.abbreviation ? ` (${unit.abbreviation})` : ""
        }`,
      ])
    );

    const groupMap = new Map(
      productionGroups.map((group) => [
        String(group.id),
        group.groupName || "-",
      ])
    );

    const locationMap = new Map(
      locations.map((location) => [
        String(location.id),
        location.locationName || "-",
      ])
    );

    const machineMap = new Map(
      machines.map((machine) => [
        String(machine.id),
        machine.machineName || "-",
      ])
    );

    const itemConditionMap = new Map(
      itemConditions.map((condition) => [
        String(condition.id),
        condition.ProductType || "-",
      ])
    );

    const userMap = new Map(
      usersForFilters.map((user) => [
        String(user.id).trim(),
        user.name || "-",
      ])
    );

    // ======================================================
    // FORMAT RESPONSE
    // ======================================================

    const formattedItems = items.map((item) => ({
      ...item,

      UnitName: unitMap.get(String(item.Unitid)) || "-",

      GroupName: groupMap.get(String(item.ItemGroupid)) || "-",

      groupName: groupMap.get(String(item.ItemGroupid)) || "-",

      WarehouseName:
        locationMap.get(String(item.Locationid)) || "-",

      MachineName:
        machineMap.get(String(item.Machineid)) || "-",

      ItemConditionName:
        itemConditionMap.get(String(item.ItemConditionid)) || "-",

      createdByName:
        userMap.get(String(item.createby || "").trim()) || "-",

      updatedByName:
        userMap.get(String(item.updateby || "").trim()) || "-",
    }));

    return NextResponse.json({
      success: true,
      message: "Production items fetched successfully.",
      data: formattedItems,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("PRODUCTION ITEM GET ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to fetch production items.",
      },
      { status: 500 }
    );
  }
}
