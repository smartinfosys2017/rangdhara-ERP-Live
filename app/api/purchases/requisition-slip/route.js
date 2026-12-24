import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

// ======================================================
// CONSTANTS & HELPERS
// ======================================================

const FALLBACK_APPROVAL_STATUSES = ["PENDING", "APPROVED", "REJECTED", "CLOSED"];
const REQUISITION_MODULE_SLUG = "requisition_slip";

async function getAllowedApprovalStatuses() {
  try {
    const masterStatuses = await prisma.employeeCandidateStatus.findMany({
      where: {
        deletedAt: null,
        mode: "Active",
        module: {
          equals: REQUISITION_MODULE_SLUG,
          mode: "insensitive",
        },
      },
      orderBy: [{ isDefault: "desc" }, { StatusName: "asc" }],
      select: {
        id: true,
        StatusName: true,
        isDefault: true,
      },
    });

    if (masterStatuses.length > 0) {
      return {
        source: "master",
        statuses: masterStatuses.map((s) => s.StatusName.trim()).filter(Boolean),
        defaultStatus:
          masterStatuses.find((s) => s.isDefault)?.StatusName?.trim() ||
          masterStatuses[0].StatusName.trim(),
      };
    }
  } catch (err) {
    console.error("Failed to fetch requisition statuses from master:", err);
  }

  return {
    source: "fallback",
    statuses: FALLBACK_APPROVAL_STATUSES,
    defaultStatus: "PENDING",
  };
}

function resolveValidStatus(rawStatus, allowedInfo) {
  const input = String(rawStatus || "").trim();
  if (!input) return null;

  const match = allowedInfo.statuses.find(
    (status) => status.toLowerCase() === input.toLowerCase()
  );

  return match || null;
}

const SORT_FIELDS = [
  "requisitionNumber",
  "requisitionDate",
  "deliveryWithinDays",
  "approvalStatus",
  "status",
  "createdAt",
  "updatedAt",
];

const getParamList = (searchParams, name) => [
  ...new Set(
    searchParams
      .getAll(name)
      .flatMap((value) => String(value).split(","))
      .map((value) => value.trim())
      .filter((value) => value && value.toLowerCase() !== "all")
  ),
];

const parseDay = (value) => {
  if (!value) return null;
  const trimmed = String(value).trim();
  const iso = trimmed.length === 10 ? `${trimmed}T00:00:00.000Z` : trimmed;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
};

const buildDateRange = (from, to, label = "Date") => {
  const start = parseDay(from);
  const end = parseDay(to);

  if ((from && !start) || (to && !end)) {
    return { error: `Invalid ${label.toLowerCase()} range.` };
  }

  if (start && end && start > end) {
    return { error: `${label}: From date cannot be after To date.` };
  }

  return {
    range:
      start || end
        ? {
            ...(start ? { gte: start } : {}),
            ...(end
              ? { lt: new Date(end.getTime() + 24 * 60 * 60 * 1000) }
              : {}),
          }
        : undefined,
  };
};

const normalizeDisplayQuantities = (value) => {
  if (value === undefined || value === null || value === "") {
    return {};
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const normalized = {};

  for (const [unitId, qty] of Object.entries(value)) {
    const key = String(unitId).trim();
    if (!key) continue;
    if (qty === "" || qty === null || qty === undefined) continue;

    const number = Number(qty);
    if (!Number.isFinite(number) || number < 0) {
      return null;
    }

    if (number > 0) {
      normalized[key] = number;
    }
  }

  return normalized;
};

const getBodyIds = (body) => [
  ...new Set(
    (Array.isArray(body?.ids) ? body.ids : body?.id ? [body.id] : [])
      .map((id) => String(id ?? "").trim())
      .filter(Boolean)
  ),
];

const getUserDisplayName = (user) => {
  if (!user) return "-";
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return full || user.name || user.email || "-";
};

const generateNextRequisitionNumber = async (dateValue) => {
  const baseDate = parseDay(dateValue) || new Date();
  const y = baseDate.getUTCFullYear();
  const m = String(baseDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(baseDate.getUTCDate()).padStart(2, "0");
  const prefix = `RS-${y}${m}${d}-`;

  const existing = await prisma.requisitionSlip.findMany({
    where: {
      requisitionNumber: {
        startsWith: prefix,
      },
    },
    select: {
      requisitionNumber: true,
    },
  });

  let maxSeq = 0;

  for (const row of existing) {
    const suffix = String(row.requisitionNumber || "").slice(prefix.length);
    const num = Number.parseInt(suffix, 10);
    if (Number.isFinite(num) && num > maxSeq) {
      maxSeq = num;
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
};

async function resolveCurrentUserId() {
  try {
    const authUser = await getAuthenticatedUser();
    return authUser?.id ? String(authUser.id) : null;
  } catch {
    return null;
  }
}

async function enrichRequisitionSlips(slips) {
  if (!slips.length) return [];

  const departmentIds = [
    ...new Set(slips.map((s) => s.departmentId).filter(Boolean).map(String)),
  ];
  const userIds = [
    ...new Set(
      slips
        .flatMap((s) => [s.createby, s.updateby])
        .filter(Boolean)
        .map((id) => String(id).trim())
    ),
  ];

  const allItems = slips.flatMap((s) => s.items || []);
  const groupIds = [
    ...new Set(allItems.map((i) => i.itemGroupId).filter(Boolean).map(String)),
  ];
  const itemIds = [
    ...new Set(allItems.map((i) => i.itemMasterId).filter(Boolean).map(String)),
  ];
  const brandIds = [
    ...new Set(allItems.map((i) => i.itemBrandId).filter(Boolean).map(String)),
  ];
  const conditionIds = [
    ...new Set(
      allItems.map((i) => i.itemConditionId).filter(Boolean).map(String)
    ),
  ];

  const directUnitIds = allItems
    .map((i) => i.unitId)
    .filter(Boolean)
    .map(String);
  const displayQtyUnitIds = allItems.flatMap((i) =>
    i.displayQuantities && typeof i.displayQuantities === "object"
      ? Object.keys(i.displayQuantities)
      : []
  );

  const [departments, users, groups, itemMasters, brands, conditions] =
    await Promise.all([
      departmentIds.length
        ? prisma.department.findMany({
            where: { id: { in: departmentIds } },
            select: { id: true, name: true },
          })
        : [],
      userIds.length
        ? prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              name: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          })
        : [],
      groupIds.length
        ? prisma.itemGroup.findMany({
            where: { id: { in: groupIds } },
            select: { id: true, groupName: true },
          })
        : [],
      itemIds.length
        ? prisma.itemMaster.findMany({
            where: { id: { in: itemIds } },
            select: {
              id: true,
              ItemName: true,
              ItemConditionid: true,
              Unitid: true,
              DisplayUnitids: true,
            },
          })
        : [],
      brandIds.length
        ? prisma.brandManufacturer.findMany({
            where: { id: { in: brandIds } },
            select: {
              id: true,
              brandName: true,
              manufacturerName: true,
            },
          })
        : [],
      conditionIds.length
        ? prisma.ptoductType.findMany({
            where: { id: { in: conditionIds } },
            select: { id: true, ProductType: true },
          })
        : [],
    ]);

  // Also fetch units referenced by ItemMaster.DisplayUnitids and ItemMaster.Unitid.
  const allUnitIds = [
    ...new Set([
      ...directUnitIds,
      ...displayQtyUnitIds,
      ...itemMasters.map((i) => i.Unitid).filter(Boolean).map(String),
      ...itemMasters.flatMap((i) =>
        Array.isArray(i.DisplayUnitids) ? i.DisplayUnitids.map(String) : []
      ),
    ]),
  ];

  // Fetch any extra ItemCondition IDs coming from ItemMaster if missing.
  const missingConditionIds = [
    ...new Set(
      itemMasters
        .map((i) => i.ItemConditionid)
        .filter((id) => id && !conditionIds.includes(String(id)))
        .map(String)
    ),
  ];

  const [units, extraConditions] = await Promise.all([
    allUnitIds.length
      ? prisma.unit.findMany({
          where: { id: { in: allUnitIds } },
          select: { id: true, unitName: true, abbreviation: true },
        })
      : [],
    missingConditionIds.length
      ? prisma.ptoductType.findMany({
          where: { id: { in: missingConditionIds } },
          select: { id: true, ProductType: true },
        })
      : [],
  ]);

  const deptMap = new Map(departments.map((d) => [String(d.id), d.name || "-"]));
  const userMap = new Map(
    users.map((u) => [String(u.id).trim(), getUserDisplayName(u)])
  );
  const groupMap = new Map(
    groups.map((g) => [String(g.id), g.groupName || "-"])
  );
  const itemMap = new Map(itemMasters.map((i) => [String(i.id), i]));
  const brandMap = new Map(brands.map((b) => [String(b.id), b]));
  const conditionMap = new Map(
    [...conditions, ...extraConditions].map((c) => [
      String(c.id),
      c.ProductType || "-",
    ])
  );
  const unitMap = new Map(units.map((u) => [String(u.id), u]));

  return slips.map((slip) => {
    const enrichedItems = (slip.items || []).map((item) => {
      const master = itemMap.get(String(item.itemMasterId));
      const unit = unitMap.get(String(item.unitId));
      const brand = item.itemBrandId
        ? brandMap.get(String(item.itemBrandId))
        : null;
      const condId = item.itemConditionId || master?.ItemConditionid || null;
      const rawDisplayQty =
        item.displayQuantities &&
        typeof item.displayQuantities === "object" &&
        !Array.isArray(item.displayQuantities)
          ? item.displayQuantities
          : {};

      const displayUnitIds = Array.isArray(master?.DisplayUnitids)
        ? master.DisplayUnitids.map(String)
        : [];
      const allDisplayIds = [
        ...new Set([...displayUnitIds, ...Object.keys(rawDisplayQty)]),
      ];

      const displayUnits = allDisplayIds.map((uId) => {
        const u = unitMap.get(String(uId));
        return {
          unitId: String(uId),
          unitName: u?.unitName || "-",
          abbreviation: u?.abbreviation || "",
          qty:
            rawDisplayQty[uId] !== undefined && rawDisplayQty[uId] !== null
              ? Number(rawDisplayQty[uId])
              : "",
        };
      });

      const qtyNumber = Number(item.qty ?? 0);

      return {
        id: item.id,
        requisitionSlipId: item.requisitionSlipId,
        itemGroupId: item.itemGroupId,
        groupName: groupMap.get(String(item.itemGroupId)) || "-",
        itemMasterId: item.itemMasterId,
        itemName: master?.ItemName || "-",
        itemConditionId: condId,
        itemConditionName: condId ? conditionMap.get(String(condId)) || "-" : "-",
        itemBrandId: item.itemBrandId || null,
        brandName: brand?.brandName || "-",
        manufacturerName: brand?.manufacturerName || "-",
        brandLabel: brand
          ? `${brand.brandName}${
              brand.manufacturerName ? ` / ${brand.manufacturerName}` : ""
            }`
          : "-",
        qty: qtyNumber,
        unitId: item.unitId,
        unitName: unit?.unitName || "-",
        unitAbbreviation: unit?.abbreviation || "",
        displayQuantities: rawDisplayQty,
        displayUnits,
        remarks: item.remarks || "",
        sortOrder: item.sortOrder ?? 0,
      };
    });

    const totalQty = enrichedItems.reduce(
      (sum, item) => sum + (Number.isFinite(item.qty) ? item.qty : 0),
      0
    );

    return {
      id: slip.id,
      requisitionNumber: slip.requisitionNumber,
      requisitionDate: slip.requisitionDate,
      departmentId: slip.departmentId,
      DepartmentId: slip.departmentId,
      departmentName: deptMap.get(String(slip.departmentId)) || "-",
      purpose: slip.purpose || "",
      deliveryWithinDays: slip.deliveryWithinDays ?? 0,
      remarks: slip.remarks || "",
      status: Boolean(slip.status),
      approvalStatus: slip.approvalStatus || "PENDING",
      itemsCount: enrichedItems.length,
      totalQty,
      itemSummary: enrichedItems
        .map((i) =>
          `${i.itemName} (${i.qty}${i.unitAbbreviation ? ` ${i.unitAbbreviation}` : ""})`
        )
        .join(", "),
      items: enrichedItems,
      createby: slip.createby || null,
      updateby: slip.updateby || null,
      createdByName:
        userMap.get(String(slip.createby || "").trim()) || "-",
      updatedByName:
        userMap.get(String(slip.updateby || "").trim()) || "-",
      createdAt: slip.createdAt,
      updatedAt: slip.updatedAt,
    };
  });
}

async function validateAndPrepareItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: "At least one item row is required." };
  }

  const itemMasterIds = [
    ...new Set(
      rawItems
        .map((row) => String(row?.itemMasterId || "").trim())
        .filter(Boolean)
    ),
  ];

  const masters = itemMasterIds.length
    ? await prisma.itemMaster.findMany({
        where: { id: { in: itemMasterIds }, deletedAt: null },
        select: {
          id: true,
          ItemGroupid: true,
          ItemConditionid: true,
          Unitid: true,
          DisplayUnitids: true,
        },
      })
    : [];

  const masterMap = new Map(masters.map((m) => [String(m.id), m]));
  const prepared = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const row = rawItems[i];
    const rowNum = i + 1;
    const itemGroupId = String(row?.itemGroupId || "").trim();
    const itemMasterId = String(row?.itemMasterId || "").trim();
    const itemBrandId = row?.itemBrandId
      ? String(row.itemBrandId).trim() || null
      : null;
    const qtyNum = Number(row?.qty);

    if (!itemGroupId) {
      return { error: `Row #${rowNum}: Item Group is required.` };
    }

    if (!itemMasterId) {
      return { error: `Row #${rowNum}: Item Name is required.` };
    }

    const master = masterMap.get(itemMasterId);
    if (!master) {
      return { error: `Row #${rowNum}: Selected item was not found.` };
    }

    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      return { error: `Row #${rowNum}: Quantity must be greater than 0.` };
    }

    const displayQuantities = normalizeDisplayQuantities(row?.displayQuantities);
    if (displayQuantities === null) {
      return {
        error: `Row #${rowNum}: Display unit quantities must be valid non-negative numbers.`,
      };
    }

    const unitId = String(row?.unitId || master.Unitid || "").trim();
    if (!unitId) {
      return { error: `Row #${rowNum}: Unit is required.` };
    }

    const itemConditionId =
      row?.itemConditionId || master.ItemConditionid || null;

    prepared.push({
      itemGroupId,
      itemMasterId,
      itemConditionId: itemConditionId ? String(itemConditionId) : null,
      itemBrandId,
      qty: qtyNum,
      unitId,
      displayQuantities,
      remarks: row?.remarks ? String(row.remarks).trim() : null,
      sortOrder: i,
    });
  }

  return { items: prepared };
}

// ======================================================
// GET
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("requisition_slip");
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);

    // 1. Next auto-generated requisition number
    if (searchParams.get("nextNumber") === "true") {
      const nextNumber = await generateNextRequisitionNumber(
        searchParams.get("date")
      );
      return NextResponse.json({
        success: true,
        data: { requisitionNumber: nextNumber },
      });
    }

    // 2. Single requisition slip by ID
    const id = searchParams.get("id")?.trim();
    if (id) {
      const slip = await prisma.requisitionSlip.findFirst({
        where: { id, deletedAt: null },
        include: {
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
      });

      if (!slip) {
        return NextResponse.json(
          { success: false, message: "Requisition slip not found." },
          { status: 404 }
        );
      }

      const [enriched] = await enrichRequisitionSlips([slip]);
      return NextResponse.json({
        success: true,
        data: enriched,
      });
    }

    // 3. List parameters
    const page = Math.max(
      Number.parseInt(searchParams.get("page") || "1", 10) || 1,
      1
    );
    const limit = Math.min(
      Math.max(
        Number.parseInt(searchParams.get("limit") || "10", 10) || 10,
        1
      ),
      10000
    );
    const skip = (page - 1) * limit;

    const sortParam = searchParams.get("sort") || "createdAt";
    const dirParam = searchParams.get("dir") || "desc";
    const sortField = SORT_FIELDS.includes(sortParam)
      ? sortParam
      : "createdAt";
    const sortDir = dirParam.toLowerCase() === "asc" ? "asc" : "desc";

    const query = String(
      searchParams.get("query") || searchParams.get("search") || ""
    ).trim();
    const statusParam = String(searchParams.get("status") || "all")
      .trim()
      .toLowerCase();
    const approvalStatuses = getParamList(searchParams, "approvalStatus");
    const departmentIds = getParamList(searchParams, "departmentId");
    const groupIds = getParamList(searchParams, "groupId");
    const itemIds = getParamList(searchParams, "itemId");
    const createdByIds = getParamList(searchParams, "createdBy");
    const updatedByIds = getParamList(searchParams, "updatedBy");

    const reqDateRange = buildDateRange(
      searchParams.get("dateFrom"),
      searchParams.get("dateTo"),
      "Requisition Date"
    );
    const addedRange = buildDateRange(
      searchParams.get("addedFrom"),
      searchParams.get("addedTo"),
      "Created Date"
    );
    const updatedRange = buildDateRange(
      searchParams.get("updatedFrom"),
      searchParams.get("updatedTo"),
      "Updated Date"
    );

    const rangeError =
      reqDateRange.error || addedRange.error || updatedRange.error;
    if (rangeError) {
      return NextResponse.json(
        { success: false, message: rangeError },
        { status: 400 }
      );
    }

    const andConditions = [];

    if (statusParam === "active") {
      andConditions.push({ status: true });
    } else if (statusParam === "inactive") {
      andConditions.push({ status: false });
    }

    if (approvalStatuses.length > 0) {
      andConditions.push({
        OR: approvalStatuses.map((status) => ({
          approvalStatus: { equals: status, mode: "insensitive" },
        })),
      });
    }

    if (departmentIds.length > 0) {
      andConditions.push({
        departmentId: { in: departmentIds },
      });
    }

    if (groupIds.length > 0 || itemIds.length > 0) {
      andConditions.push({
        items: {
          some: {
            deletedAt: null,
            ...(groupIds.length > 0 ? { itemGroupId: { in: groupIds } } : {}),
            ...(itemIds.length > 0 ? { itemMasterId: { in: itemIds } } : {}),
          },
        },
      });
    }

    if (createdByIds.length > 0) {
      andConditions.push({
        createby: { in: createdByIds },
      });
    }

    if (updatedByIds.length > 0) {
      andConditions.push({
        updateby: { in: updatedByIds },
      });
    }

    if (reqDateRange.range) {
      andConditions.push({ requisitionDate: reqDateRange.range });
    }

    if (addedRange.range) {
      andConditions.push({ createdAt: addedRange.range });
    }

    if (updatedRange.range) {
      andConditions.push({ updatedAt: updatedRange.range });
    }

    if (query) {
      const [matchingDepts, matchingItems] = await Promise.all([
        prisma.department.findMany({
          where: {
            name: { contains: query, mode: "insensitive" },
          },
          select: { id: true },
        }),
        prisma.itemMaster.findMany({
          where: {
            deletedAt: null,
            ItemName: { contains: query, mode: "insensitive" },
          },
          select: { id: true },
        }),
      ]);

      const deptMatchIds = matchingDepts.map((d) => String(d.id));
      const itemMatchIds = matchingItems.map((i) => String(i.id));

      andConditions.push({
        OR: [
          { requisitionNumber: { contains: query, mode: "insensitive" } },
          { purpose: { contains: query, mode: "insensitive" } },
          { remarks: { contains: query, mode: "insensitive" } },
          { approvalStatus: { contains: query, mode: "insensitive" } },
          ...(deptMatchIds.length > 0
            ? [{ departmentId: { in: deptMatchIds } }]
            : []),
          ...(itemMatchIds.length > 0
            ? [
                {
                  items: {
                    some: {
                      deletedAt: null,
                      itemMasterId: { in: itemMatchIds },
                    },
                  },
                },
              ]
            : []),
        ],
      });
    }

    const where = {
      deletedAt: null,
      ...(andConditions.length > 0 ? { AND: andConditions } : {}),
    };

    const [slips, total] = await Promise.all([
      prisma.requisitionSlip.findMany({
        where,
        include: {
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: [{ [sortField]: sortDir }, { id: "desc" }],
        skip,
        take: limit,
      }),
      prisma.requisitionSlip.count({ where }),
    ]);

    const data = await enrichRequisitionSlips(slips);

    return NextResponse.json({
      success: true,
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("REQUISITION SLIP GET ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch requisition slips.",
      },
      { status: 500 }
    );
  }
}

// ======================================================
// POST - CREATE
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("requisition_slip");
    if (accessError) return accessError;

    const body = await request.json();
    const userId = await resolveCurrentUserId();

    const requisitionDate = parseDay(body.requisitionDate);
    if (!requisitionDate) {
      return NextResponse.json(
        { success: false, message: "Valid Requisition Date is required." },
        { status: 400 }
      );
    }

    const requisitionNumber =
      String(body.requisitionNumber || "").trim() ||
      (await generateNextRequisitionNumber(body.requisitionDate));

    const departmentId = String(
      body.departmentId || body.DepartmentId || ""
    ).trim();
    if (!departmentId) {
      return NextResponse.json(
        { success: false, message: "Department is required." },
        { status: 400 }
      );
    }

    const deliveryWithinDaysRaw =
      body.deliveryWithinDays ?? body.delayWithinDays ?? 0;
    const deliveryWithinDays = Number(deliveryWithinDaysRaw);
    if (
      !Number.isFinite(deliveryWithinDays) ||
      !Number.isInteger(deliveryWithinDays) ||
      deliveryWithinDays < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Delivery within days must be a non-negative whole number.",
        },
        { status: 400 }
      );
    }

    const duplicate = await prisma.requisitionSlip.findFirst({
      where: {
        requisitionNumber: {
          equals: requisitionNumber,
          mode: "insensitive",
        },
        deletedAt: null,
      },
      select: { id: true },
    });

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: `Requisition Number "${requisitionNumber}" already exists.`,
        },
        { status: 409 }
      );
    }

    const itemResult = await validateAndPrepareItems(body.items);
    if (itemResult.error) {
      return NextResponse.json(
        { success: false, message: itemResult.error },
        { status: 400 }
      );
    }

    const allowedInfo = await getAllowedApprovalStatuses();
    const approvalStatus =
      resolveValidStatus(body.approvalStatus, allowedInfo) ||
      allowedInfo.defaultStatus;

    const created = await prisma.$transaction(async (tx) => {
      return tx.requisitionSlip.create({
        data: {
          requisitionNumber,
          requisitionDate,
          departmentId,
          purpose: body.purpose ? String(body.purpose).trim() : null,
          deliveryWithinDays,
          remarks: body.remarks ? String(body.remarks).trim() : null,
          status:
            typeof body.status === "boolean" ? body.status : true,
          approvalStatus,
          createby: userId,
          updateby: null,
          updatedAt: null,
          items: {
            create: itemResult.items,
          },
        },
        include: {
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
      });
    });

    const [enriched] = await enrichRequisitionSlips([created]);

    return NextResponse.json(
      {
        success: true,
        message: "Requisition slip created successfully.",
        data: enriched,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("REQUISITION SLIP POST ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to create requisition slip.",
      },
      { status: 500 }
    );
  }
}

// ======================================================
// PUT - UPDATE / STATUS / APPROVAL STATUS
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("requisition_slip");
    if (accessError) return accessError;

    const body = await request.json();
    const userId = await resolveCurrentUserId();
    const ids = getBodyIds(body);

    if (ids.length === 0) {
      return NextResponse.json(
        { success: false, message: "Requisition slip ID is required." },
        { status: 400 }
      );
    }

    // Bulk or single active/inactive status toggle
    if (
      body.action === "status" ||
      (body.status !== undefined &&
        body.items === undefined &&
        body.requisitionDate === undefined &&
        body.departmentId === undefined &&
        body.DepartmentId === undefined)
    ) {
      const nextStatus =
        body.status === true || body.status === "true" || body.status === 1;

      await prisma.requisitionSlip.updateMany({
        where: { id: { in: ids }, deletedAt: null },
        data: {
          status: nextStatus,
          updateby: userId,
          updatedAt: new Date(),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Status updated to ${nextStatus ? "Active" : "Inactive"}.`,
      });
    }

    // Bulk or single approval status update
    if (
      body.action === "approvalStatus" ||
      (body.approvalStatus !== undefined &&
        body.items === undefined &&
        body.requisitionDate === undefined &&
        body.departmentId === undefined &&
        body.DepartmentId === undefined)
    ) {
      const allowedInfo = await getAllowedApprovalStatuses();
      const nextApproval = resolveValidStatus(body.approvalStatus, allowedInfo);
      if (!nextApproval) {
        return NextResponse.json(
          {
            success: false,
            message: `Invalid approval status. Allowed values: ${allowedInfo.statuses.join(", ")}.`,
          },
          { status: 400 }
        );
      }

      await prisma.requisitionSlip.updateMany({
        where: { id: { in: ids }, deletedAt: null },
        data: {
          approvalStatus: nextApproval,
          updateby: userId,
          updatedAt: new Date(),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Approval status updated to ${nextApproval}.`,
      });
    }

    // Full edit
    const id = ids[0];
    const existing = await prisma.requisitionSlip.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Requisition slip not found." },
        { status: 404 }
      );
    }

    const requisitionDate =
      body.requisitionDate !== undefined
        ? parseDay(body.requisitionDate)
        : existing.requisitionDate;

    if (!requisitionDate) {
      return NextResponse.json(
        { success: false, message: "Valid Requisition Date is required." },
        { status: 400 }
      );
    }

    const requisitionNumber =
      body.requisitionNumber !== undefined
        ? String(body.requisitionNumber || "").trim()
        : existing.requisitionNumber;

    if (!requisitionNumber) {
      return NextResponse.json(
        { success: false, message: "Requisition Number is required." },
        { status: 400 }
      );
    }

    if (
      requisitionNumber.toLowerCase() !==
      existing.requisitionNumber.toLowerCase()
    ) {
      const duplicate = await prisma.requisitionSlip.findFirst({
        where: {
          requisitionNumber: {
            equals: requisitionNumber,
            mode: "insensitive",
          },
          deletedAt: null,
          NOT: { id },
        },
        select: { id: true },
      });

      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            message: `Requisition Number "${requisitionNumber}" already exists.`,
          },
          { status: 409 }
        );
      }
    }

    const departmentId = String(
      body.departmentId ?? body.DepartmentId ?? existing.departmentId ?? ""
    ).trim();
    if (!departmentId) {
      return NextResponse.json(
        { success: false, message: "Department is required." },
        { status: 400 }
      );
    }

    const deliveryWithinDays =
      body.deliveryWithinDays !== undefined ||
      body.delayWithinDays !== undefined
        ? Number(body.deliveryWithinDays ?? body.delayWithinDays)
        : existing.deliveryWithinDays;

    if (
      !Number.isFinite(deliveryWithinDays) ||
      !Number.isInteger(deliveryWithinDays) ||
      deliveryWithinDays < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Delivery within days must be a non-negative whole number.",
        },
        { status: 400 }
      );
    }

    const itemResult = await validateAndPrepareItems(body.items);
    if (itemResult.error) {
      return NextResponse.json(
        { success: false, message: itemResult.error },
        { status: 400 }
      );
    }

    const allowedInfo = await getAllowedApprovalStatuses();
    const approvalStatus =
      body.approvalStatus !== undefined
        ? resolveValidStatus(body.approvalStatus, allowedInfo) ||
          existing.approvalStatus
        : existing.approvalStatus;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.requisitionSlipItem.deleteMany({
        where: { requisitionSlipId: id },
      });

      return tx.requisitionSlip.update({
        where: { id },
        data: {
          requisitionNumber,
          requisitionDate,
          departmentId,
          purpose:
            body.purpose !== undefined
              ? body.purpose
                ? String(body.purpose).trim()
                : null
              : existing.purpose,
          deliveryWithinDays,
          remarks:
            body.remarks !== undefined
              ? body.remarks
                ? String(body.remarks).trim()
                : null
              : existing.remarks,
          status:
            typeof body.status === "boolean" ? body.status : existing.status,
          approvalStatus,
          updateby: userId,
          updatedAt: new Date(),
          items: {
            create: itemResult.items,
          },
        },
        include: {
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
      });
    });

    const [enriched] = await enrichRequisitionSlips([updated]);

    return NextResponse.json({
      success: true,
      message: "Requisition slip updated successfully.",
      data: enriched,
    });
  } catch (error) {
    console.error("REQUISITION SLIP PUT ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update requisition slip.",
      },
      { status: 500 }
    );
  }
}

// ======================================================
// DELETE - SOFT DELETE (SINGLE OR BULK)
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("requisition_slip");
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    let body = {};

    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const queryId = searchParams.get("id")?.trim();
    const ids = queryId
      ? [...new Set([queryId, ...getBodyIds(body)])]
      : getBodyIds(body);

    if (ids.length === 0) {
      return NextResponse.json(
        { success: false, message: "Requisition slip ID is required." },
        { status: 400 }
      );
    }

    const userId = await resolveCurrentUserId();
    const now = new Date();

    await prisma.$transaction([
      prisma.requisitionSlipItem.updateMany({
        where: { requisitionSlipId: { in: ids }, deletedAt: null },
        data: { deletedAt: now, updatedAt: now },
      }),
      prisma.requisitionSlip.updateMany({
        where: { id: { in: ids }, deletedAt: null },
        data: { deletedAt: now, updateby: userId, updatedAt: now },
      }),
    ]);

    return NextResponse.json({
      success: true,
      message:
        ids.length === 1
          ? "Requisition slip deleted successfully."
          : `${ids.length} requisition slips deleted successfully.`,
    });
  } catch (error) {
    console.error("REQUISITION SLIP DELETE ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to delete requisition slip.",
      },
      { status: 500 }
    );
  }
}
