import { NextResponse } from "next/server";

import { Prisma } from "@prisma/client";

import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

// ======================================================
// HELPERS
// ======================================================

const fail = (message, status = 400) =>
  NextResponse.json({ success: false, message }, { status });

const unauthorized = () => fail("Unauthorized. Please log in again.", 401);

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

const isValidId = (value) =>
  typeof value === "string" && value.trim().length > 0;

// Date-only value (YYYY-MM-DD) used by the list filters.
const validDate = (value) => {
  if (!value) return null;

  const date = new Date(`${value}T00:00:00.000Z`);

  return Number.isNaN(date.getTime()) ? null : date;
};

// Any date / date-time value used by the form.
const parseDate = (value) => {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
};

const parseProductionDate = (value) => {
  if (!value) return null;

  const dateString =
    typeof value === "string"
      ? value.slice(0, 10)
      : null;

  if (!dateString || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    return null;
  }

  const [year, month, day] = dateString.split("-").map(Number);

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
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
            ? {
              lt: new Date(end.getTime() + 24 * 60 * 60 * 1000),
            }
            : {}),
        }
        : undefined,
  };
};

const validateQuantity = (value) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value > 0;

// Only entered values are stored, keyed by display unit ID.
const normalizeDisplayQuantities = (value) => {
  if (value === undefined || value === null) {
    return {};
  }
  if (
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return null;
  }
  const normalized = {};
  for (const [unitId, quantity] of Object.entries(value)) {
    const key = String(unitId).trim();
    if (!key) return null;
    // Empty inputs are optional and are not stored.
    if (quantity === "" || quantity === null || quantity === undefined) {
      continue;
    }
    const number = Number(quantity);
    if (!Number.isFinite(number) || number <= 0) {
      return null;
    }
    normalized[key] = number;
  }
  return normalized;
};

const DISPLAY_QUANTITIES_ERROR =
  "Display quantities must contain valid positive numbers.";

// Same rule as the location route: customFields must be a plain object.
const isValidCustomFields = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const CUSTOM_FIELDS_ERROR = "customFields must be a valid object.";

// Reads ids from { ids: [] } or { id }, unique and trimmed.
const getBodyIds = (body) => [
  ...new Set(
    (Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [])
      .filter((id) => id !== null && id !== undefined && String(id).trim())
      .map(String),
  ),
];

// Returns a unique list of trimmed text ids, or null if not an array.
const normalizeIdList = (value) => {
  if (!Array.isArray(value)) return null;

  return [
    ...new Set(
      value
        .filter((id) => id !== null && id !== undefined)
        .map((id) => String(id).trim())
        .filter(Boolean),
    ),
  ];
};

// ======================================================
// DEPARTMENT / STAFF HELPERS
// ======================================================

const lowerFirst = (value) => value.charAt(0).toLowerCase() + value.slice(1);

// Converts an id from the URL / request to the column type.
const castId = (value, type) => {
  if (type === "Int" || type === "Float") return Number(value);
  if (type === "BigInt") return BigInt(value);
  return value;
};

const getDataModelModels = () => {
  if (Prisma?.dmmf?.datamodel?.models) return Prisma.dmmf.datamodel.models;

  const runtime = prisma._runtimeDataModel?.models;

  return runtime
    ? Object.entries(runtime).map(([name, model]) => ({
      name,
      dbName: model.dbName,
      fields: model.fields,
    }))
    : [];
};

const getModelIdType = (modelName) =>
  getDataModelModels()
    .find((model) => model.name.toLowerCase() === modelName.toLowerCase())
    ?.fields?.find((field) => field.isId)?.type || "String";

const getModelFields = (modelName) =>
  getDataModelModels().find(
    (model) => model.name.toLowerCase() === modelName.toLowerCase(),
  )?.fields || [];

// If the Prisma model info is not available, assume the field exists
// (that is how the route behaved before).
const staffHasField = (fieldName) => {
  const fields = getModelFields("StaffUser");

  return !fields.length || fields.some((field) => field.name === fieldName);
};

const describeStaffFields = () =>
  getModelFields("StaffUser")
    .map((field) => `${field.name}:${field.type}${field.isList ? "[]" : ""}`)
    .join(", ");

// ---------- 1. find where the staff schema stores the department ----------

const findStaffDepartmentLink = () => {
  const models = getDataModelModels();

  const staffModel = models.find((model) => /^staffusers?$/i.test(model.name));
  const deptModel = models.find((model) => /^departments?$/i.test(model.name));

  const staffFields = staffModel?.fields || [];

  const idField = (model) => model?.fields?.find((field) => field.isId);
  const fieldType = (model, name) =>
    model?.fields?.find((field) => field.name === name)?.type || "String";

  // 1. Relation on StaffUser -> Department (for example `department`)
  const relation = staffFields.find(
    (field) =>
      field.kind === "object" && deptModel && field.type === deptModel.name,
  );

  if (relation) {
    return {
      type: "relation",
      field: relation.name,
      isList: Boolean(relation.isList),
      deptIdName: idField(deptModel)?.name || "id",
      deptIdType: idField(deptModel)?.type || "String",
    };
  }

  // 2. Plain department id column on StaffUser
  //    (departmentId, departmentIds, deptId, department_id ...).
  //    Names that look like an id are preferred over other "department" fields.
  const columns = staffFields.filter(
    (field) =>
      field.kind !== "object" &&
      field.type !== "Json" &&
      /dept|department/i.test(field.name),
  );

  const column =
    columns.find((field) => /^(dept|department)_?ids?$/i.test(field.name)) ||
    columns.find((field) => /id/i.test(field.name)) ||
    columns[0];

  if (column) {
    return {
      type: "column",
      field: column.name,
      isList: Boolean(column.isList),
      fieldType: column.type,
    };
  }

  // 3. Join model that points to both StaffUser and Department
  for (const model of models) {
    if (model === staffModel || model === deptModel) continue;

    const toStaff = model.fields.find(
      (field) =>
        field.kind === "object" &&
        staffModel &&
        field.type === staffModel.name &&
        field.relationFromFields?.length,
    );

    const toDept = model.fields.find(
      (field) =>
        field.kind === "object" &&
        deptModel &&
        field.type === deptModel.name &&
        field.relationFromFields?.length,
    );

    if (toStaff && toDept) {
      const departmentField = toDept.relationFromFields[0];

      return {
        type: "join",
        model: model.name,
        staffField: toStaff.relationFromFields[0],
        departmentField,
        departmentType: fieldType(model, departmentField),
      };
    }
  }

  console.error(
    "STAFF DEPARTMENT LINK NOT FOUND. StaffUser fields:",
    staffFields.map((field) => `${field.name}:${field.type}`),
  );

  return null;
};
// Real database table name of a Prisma model (respects @@map).
const getTableName = (modelName) => {
  const model = getDataModelModels().find(
    (item) => item.name.toLowerCase() === modelName.toLowerCase(),
  );

  return model?.dbName || model?.name || modelName;
};

// The link never changes while the server runs, so it is found once.
let cachedLink;
const getStaffDepartmentLink = () =>
  (cachedLink ??= findStaffDepartmentLink());

// Returns a Prisma `where` for staff in the given departments, or null.
const buildStaffDepartmentWhere = async (departmentIds) => {
  const link = getStaffDepartmentLink();

  if (!link) return null;

  if (link.type === "relation") {
    const ids = departmentIds.map((id) => castId(id, link.deptIdType));
    const match = { [link.deptIdName]: { in: ids } };

    return {
      [link.field]: link.isList ? { some: match } : { is: match },
    };
  }

  if (link.type === "join") {
    const rows = await prisma[lowerFirst(link.model)].findMany({
      where: {
        [link.departmentField]: {
          in: departmentIds.map((id) => castId(id, link.departmentType)),
        },
      },
      select: { [link.staffField]: true },
    });

    return {
      id: { in: [...new Set(rows.map((row) => row[link.staffField]))] },
    };
  }

  const ids = departmentIds.map((id) => castId(id, link.fieldType));

  return { [link.field]: link.isList ? { hasSome: ids } : { in: ids } };
};

// ======================================================
// PRODUCTION DATE RANGE AND DUPLICATE CHECK
// Duplicate = same date + shift + item + machine.
// Same date + shift + item with a different machine is allowed.
// ======================================================

const DUPLICATE_PRODUCTION_MESSAGE =
  "Production already exists for the same date, shift, item and machine.";

const getProductionDayRange = (value) => {
  const date = parseDate(value);

  if (!date) return null;

  const start = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );

  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);

  return { start, end };
};

const findDuplicateProduction = async ({
  productionDate,
  shiftId,
  itemId,
  machineId,
  excludeId = null,
}) => {
  if (!productionDate || !shiftId || !itemId || !machineId) return null;

  const range = getProductionDayRange(productionDate);

  if (!range) return null;

  return prisma.production.findFirst({
    where: {
      shiftId: String(shiftId),
      itemId: String(itemId),
      machineId: String(machineId),
      deletedAt: null,
      productionDate: {
        gte: range.start,
        lt: range.end,
      },
      ...(excludeId ? { id: { not: String(excludeId) } } : {}),
    },
    select: { id: true },
  });
};

// ======================================================
// FILTERS
// The text search (query / search) is built in GET because
// it also needs customFields, department and staff matches.
// ======================================================

const getFilterIds = (searchParams, ...keys) => {
  const ignoredValues = new Set([
    "",
    "all",
    "undefined",
    "null",
    "none",
  ]);

  return [
    ...new Set(
      keys
        .flatMap((key) => searchParams.getAll(key))
        .flatMap((value) => String(value).split(","))
        .map((id) => id.trim())
        .filter((id) => !ignoredValues.has(id.toLowerCase())),
    ),
  ];
};

const getProductionWhere = (searchParams) => {
  const status = searchParams.get("status") || "all";

  // Multi-select filters
  const createdByIds = getFilterIds(searchParams, "createdBy");
  const updatedByIds = getFilterIds(searchParams, "updatedBy");

  const shiftIds = getFilterIds(searchParams, "shiftId", "shiftIds");
  const machineIds = getFilterIds(searchParams, "machineId", "machineIds");
  const machineNumbers = getFilterIds(searchParams, "machineNumber", "machineNumbers");
  const itemIds = getFilterIds(searchParams, "itemId", "itemIds");

  const departmentIds = getFilterIds(searchParams, "departmentIds");
  const staffIds = getFilterIds(searchParams, "staffIds");

  const quantityMin = searchParams.get("quantityMin");
  const quantityMax = searchParams.get("quantityMax");

  const productionRange = getDateRange(
    searchParams.get("productionDateFrom") ??
    searchParams.get("productionFrom"),
    searchParams.get("productionDateTo") ??
    searchParams.get("productionTo"),
  );

  const createdRange = getDateRange(
    searchParams.get("createdFrom"),
    searchParams.get("createdTo"),
  );

  const updatedRange = getDateRange(
    searchParams.get("updatedFrom"),
    searchParams.get("updatedTo"),
  );

  if (productionRange.error || createdRange.error || updatedRange.error) {
    return {
      error:
        productionRange.error || createdRange.error || updatedRange.error,
    };
  }

  const minQuantity =
    quantityMin !== null && quantityMin !== ""
      ? Number(quantityMin)
      : null;

  const maxQuantity =
    quantityMax !== null && quantityMax !== ""
      ? Number(quantityMax)
      : null;

  if (
    (minQuantity !== null &&
      (!Number.isFinite(minQuantity) || minQuantity < 0)) ||
    (maxQuantity !== null &&
      (!Number.isFinite(maxQuantity) || maxQuantity < 0))
  ) {
    return { error: "Invalid quantity filter." };
  }

  if (
    minQuantity !== null &&
    maxQuantity !== null &&
    minQuantity > maxQuantity
  ) {
    return {
      error: "Minimum quantity cannot be greater than maximum quantity.",
    };
  }

  return {
    where: {
      deletedAt: null,

      ...(status === "active"
        ? { status: true }
        : status === "inactive"
          ? { status: false }
          : {}),

      // Multi-select reference filters
      ...(shiftIds.length
        ? { shiftId: { in: shiftIds } }
        : {}),

      ...(machineIds.length
        ? { machineId: { in: machineIds } }
        : {}),

      ...(machineNumbers.length
        ? { machine: { is: { machineNumber: { in: machineNumbers } } } }
        : {}),

      ...(itemIds.length
        ? { itemId: { in: itemIds } }
        : {}),

      // Department and Staff
      ...(departmentIds.length
        ? { departmentIds: { hasSome: departmentIds } }
        : {}),

      ...(staffIds.length
        ? { staffIds: { hasSome: staffIds } }
        : {}),

      // Date filters
      ...(productionRange.range
        ? { productionDate: productionRange.range }
        : {}),

      ...(createdRange.range
        ? { createdAt: createdRange.range }
        : {}),

      ...(updatedRange.range
        ? { updatedAt: updatedRange.range }
        : {}),

      // Created By / Updated By
      ...(createdByIds.length
        ? { createby: { in: createdByIds } }
        : {}),

      ...(updatedByIds.length
        ? { updateby: { in: updatedByIds } }
        : {}),

      // Production quantity
      ...(minQuantity !== null || maxQuantity !== null
        ? {
          productionQuantity: {
            ...(minQuantity !== null ? { gte: minQuantity } : {}),
            ...(maxQuantity !== null ? { lte: maxQuantity } : {}),
          },
        }
        : {}),
    },
  };
};

// ======================================================
// SORTING
// shiftName, machineName and itemName are not columns on
// Production, so they are mapped to the related tables.
// ======================================================

const getOrderBy = (sort, dir) => {
  const primary = (() => {
    switch (sort) {
      case "shiftName":
        return { shift: { name: dir } };

      case "machineName":
        return { machine: { machineName: dir } };

      case "itemName":
        return { item: { ItemName: dir } };

      case "id":
      case "productionDate":
      case "productionQuantity":
      case "remarks":
      case "status":
      case "createdAt":
      case "updatedAt":
        return { [sort]: dir };

      default:
        return { productionDate: dir };
    }
  })();

  // Stable order so pages never repeat or skip rows.
  return [primary, { id: "asc" }];
};

// ======================================================
// PRISMA SELECT
// ======================================================

const productionSelect = {
  id: true,
  productionDate: true,
  shiftId: true,
  departmentIds: true,
  staffIds: true,
  machineId: true,
  itemId: true,
  productionQuantity: true,
  displayQuantities: true,
  remarks: true,
  customFields: true,
  status: true,
  createby: true,
  updateby: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  lastSyncAt: true,

  shift: {
    select: {
      id: true,
      name: true,
      inTime: true,
      outTime: true,
    },
  },

  machine: {
    select: {
      id: true,
      machineName: true,
      machineCode: true,
      machineNumber: true,
    },
  },

  item: {
    select: {
      id: true,
      ItemName: true,
      SKU: true,
      Unitid: true,
      DisplayUnitids: true,
    },
  },
};

// ======================================================
// ATTACH EXTRA DETAILS (ONE PASS)
// Accepts one production or a list and adds:
//   - unit (also on item.unit)
//   - departmentNames and staffNames
//   - createdByName and updatedByName
// All lookups run together in a single Promise.all.
// ======================================================

const enrichProductions = async (input) => {
  const isArray = Array.isArray(input);
  const records = isArray ? input : input ? [input] : [];

  if (!records.length) return isArray ? [] : null;

  const collect = (getValues) => [
    ...new Set(records.flatMap(getValues).filter(Boolean).map(String)),
  ];

  const unitIds = collect((record) => [
    record.item?.Unitid,
    ...(Array.isArray(record.item?.DisplayUnitids)
      ? record.item.DisplayUnitids
      : []),
  ]);

  const departmentIds = collect((record) => record.departmentIds || []);
  const staffIds = collect((record) => record.staffIds || []);
  const userIds = collect((record) => [record.createby, record.updateby]);

  const departmentType = getModelIdType("Department");
  const staffType = getModelIdType("StaffUser");

  const [units, departments, staff, users] = await Promise.all([
    unitIds.length
      ? prisma.unit.findMany({
        where: { id: { in: unitIds } },
        select: { id: true, unitName: true, abbreviation: true },
      })
      : [],

    departmentIds.length
      ? prisma.department.findMany({
        where: {
          id: { in: departmentIds.map((id) => castId(id, departmentType)) },
        },
      })
      : [],

    staffIds.length
      ? prisma.staffUser.findMany({
        where: {
          id: { in: staffIds.map((id) => castId(id, staffType)) },
        },
        select: { id: true, firstName: true, lastName: true, email: true },
      })
      : [],

    userIds.length
      ? prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
      : [],
  ]);

  const unitMap = new Map(units.map((unit) => [String(unit.id), unit]));

  const departmentMap = new Map(
    departments.map((department) => [
      String(department.id),
      department.name ||
      department.departmentName ||
      `Department #${department.id}`,
    ]),
  );

  const staffMap = new Map(
    staff.map((person) => [
      String(person.id),
      `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
      person.email ||
      `Staff #${person.id}`,
    ]),
  );

  const userMap = new Map(
    users.map((user) => [String(user.id), user.name || "-"]),
  );

  const result = records.map((record) => {
    const unit = record.item
      ? unitMap.get(String(record.item.Unitid)) || null
      : null;

    const displayUnits = Array.isArray(record.item?.DisplayUnitids)
      ? record.item.DisplayUnitids
        .map((id) => unitMap.get(String(id)))
        .filter(Boolean)
      : [];

    return {
      ...record,
      unit,
      displayUnits,
      ...(record.item
        ? {
          item: {
            ...record.item,
            unit,
            displayUnits,
          },
        }
        : {}),
      departmentNames: (record.departmentIds || [])
        .map((id) => departmentMap.get(String(id)))
        .filter(Boolean),
      staffNames: (record.staffIds || [])
        .map((id) => staffMap.get(String(id)))
        .filter(Boolean),
      createdByName: userMap.get(String(record.createby)) || "-",
      updatedByName: userMap.get(String(record.updateby)) || "-",
    };
  });

  return isArray ? result : result[0];
};

const safeLog = async (payload) => {
  try {
    await systemLog(payload);
  } catch (error) {
    console.error("PRODUCTION LOG ERROR (ignored):", error.message);
  }
};

const logProduction = async ({ request, event, production, user }) => {
  if (!production || !user?.id) return;

  await safeLog({
    event,
    userId: String(user.id),
    entityId: String(production.id),
    entityType: "inventory.production",
    description: `Production ${event === "create"
      ? "created"
      : event === "update"
        ? "updated"
        : "deleted"
      }: ${production.item?.ItemName || production.id}`,
    ipAddress: getClientIp(request),
  });
};

// Logs many productions at once.
const logProductionBatch = (request, user, productions, event, describe) =>
  Promise.all(
    productions.map((item) =>
      safeLog({
        event,
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "inventory.production",
        description: describe(item.item?.ItemName || item.id),
        ipAddress: getClientIp(request),
      }),
    ),
  );

// ======================================================
// REFERENCE VALIDATION
// ======================================================
const validateProductionRequiredFields = ({
  itemId,
  shiftId,
  productionDate,
  machineId,
  productionQuantity,
}) => {
  if (!itemId) return "Please select an item.";
  if (!shiftId) return "Please select a shift.";
  if (!productionDate) return "Please select a production date.";
  if (!machineId) return "Please select a machine.";

  if (!validateQuantity(productionQuantity)) {
    return "Production quantity must be greater than 0.";
  }

  return null;
};

const findActive = async (model, id) => {
  try {
    return await model.findFirst({
      where: {
        id,
        status: true,
        deletedAt: null,
      },
      select: { id: true },
    });
  } catch (error) {
    console.warn("REFERENCE CHECK FALLBACK:", error.message);

    return model.findFirst({
      where: { id },
      select: { id: true },
    });
  }
};

// Checks shift, machine and item together. `only` limits the check
// to the fields that changed. Returns an error message or null.
const validateReferences = async (
  { shiftId, machineId, itemId },
  only = null,
) => {
  const checks = [
    ["shiftId", shiftId, prisma.shift, "Selected shift was not found or is inactive."],
    ["machineId", machineId, prisma.machineMaster, "Selected machine was not found or is inactive."],
    ["itemId", itemId, prisma.itemMaster, "Selected item was not found or is inactive."],
  ].filter(([field, value]) => value && (!only || only.includes(field)));

  const results = await Promise.all(
    checks.map(([, value, model]) => findActive(model, value)),
  );

  const missingIndex = results.findIndex((result) => !result);

  return missingIndex === -1 ? null : checks[missingIndex][3];
};

// Active shifts for the dropdown. Falls back to an unfiltered list if
// the shift table has no status / deletedAt column.
const getShiftOptions = async () => {
  const select = { id: true, name: true, inTime: true, outTime: true };

  try {
    return await prisma.shift.findMany({
      where: { status: true, deletedAt: null },
      select,
      orderBy: { name: "asc" },
    });
  } catch (error) {
    console.warn("SHIFT DROPDOWN FALLBACK:", error.message);

    return prisma.shift.findMany({ select, orderBy: { name: "asc" } });
  }
};

// ======================================================
// GET PRODUCTION LIST / DROPDOWNS / STAFF / SINGLE
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("production");

    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");
    // ---------------- DROPDOWNS ----------------

    if (type === "dropdowns") {
      // 1. Fetch Item Groups enabled for Production
      // 1. Fetch active Production parent groups.
      const productionParents = await prisma.itemGroup.findMany({
        where: {
          isProduction: true,
          parentId: null,
          status: true,
          deletedAt: null,
        },
        select: {
          id: true,
          groupName: true,
          parentId: true,
        },
        orderBy: {
          groupName: "asc",
        },
      });

      // 2. Fetch direct child groups of Production parents.
      const productionParentIds = productionParents.map((group) => group.id);

      const productionChildren = productionParentIds.length
        ? await prisma.itemGroup.findMany({
          where: {
            parentId: {
              in: productionParentIds,
            },
            status: true,
            deletedAt: null,
          },
          select: {
            id: true,
            groupName: true,
            parentId: true,
          },
          orderBy: {
            groupName: "asc",
          },
        })
        : [];

      // 3. Keep parent groups first, followed by their children.
      const productionGroups = productionParents.flatMap((parent) => [
        parent,
        ...productionChildren.filter(
          (child) => String(child.parentId) === String(parent.id)
        ),
      ]);

      // 4. Include parent and child group IDs for item filtering.
      const productionGroupIds = productionGroups.map((group) => group.id);

      // 2. Fetch dropdown data
      const [items, machines, units, shifts] = await Promise.all([
        // Items belonging to Production-enabled Item Groups
        prisma.itemMaster.findMany({
          where: {
            ItemGroupid: {
              in: productionGroupIds,
            },
            status: true,
            deletedAt: null,
          },
          select: {
            id: true,
            ItemName: true,
            SKU: true,
            Unitid: true,
            DisplayUnitids: true,
            ItemGroupid: true,
            Machineid: true,
          },
          orderBy: {
            ItemName: "asc",
          },
        }),

        // Active machines
        prisma.machineMaster.findMany({
          where: {
            deletedAt: null,
            status: true,
          },
          select: {
            id: true,
            machineName: true,
            machineCode: true,
            machineNumber: true,
            departmentIds: true,
            staffIds: true,
            itemDetails: {
              where: {
                deletedAt: null,
              },
              select: {
                Selecteditem: true,
                SelectedGroupName: true,
                itemUnit: true,
                itemQty: true,
                itemdescription: true,
              },
              orderBy: {
                createdAt: "asc",
              },
            },
          },
          orderBy: {
            machineName: "asc",
          },
        }),

        // Units
        prisma.unit.findMany({
          where: {
            deletedAt: null,
          },
          select: {
            id: true,
            unitName: true,
            abbreviation: true,
          },
          orderBy: {
            unitName: "asc",
          },
        }),

        // Shifts
        getShiftOptions(),
      ]);

      // Map units to items
      const unitMap = new Map(
        units.map((unit) => [String(unit.id), unit])
      );

      // Format machines
      const formattedMachines = machines.map((machine) => ({
        ...machine,
        departmentIds: Array.isArray(machine.departmentIds)
          ? machine.departmentIds.map(String)
          : [],
        staffIds: Array.isArray(machine.staffIds)
          ? machine.staffIds.map(String)
          : [],
        itemDetails: Array.isArray(machine.itemDetails)
          ? machine.itemDetails
          : [],
      }));

      return NextResponse.json({
        success: true,
        message: "Production dropdowns fetched successfully.",
        data: {
          items: items.map((item) => ({
            ...item,
            unit: unitMap.get(String(item.Unitid)) || null,
          })),
          machines: formattedMachines,
          units,
          shifts,
        },
      });
    }

    // ---------------- STAFF BY DEPARTMENTS ----------------
    // /api/production?type=staff&departmentIds=1,2,3

    if (type === "staff") {
      const departmentIds = (searchParams.get("departmentIds") || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);

      if (!departmentIds.length) {
        return NextResponse.json({
          success: true,
          message: "No departments selected.",
          data: [],
        });
      }

      const departmentType = getModelIdType("Department");

      const staff = await prisma.staffUser.findMany({
        where: {
          isTrashed: false,
          isActive: true,
          OR: [
            // Where the staff API really saves the departments.
            { departmentIds: { hasSome: departmentIds } },

            // Fallback for records linked through the relation.
            {
              departments: {
                some: {
                  id: { in: departmentIds.map((id) => castId(id, departmentType)) },
                },
              },
            },
          ],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          positionId: true,
        },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      });

      return NextResponse.json({
        success: true,
        message: "Staff fetched successfully.",
        data: staff,
      });
    }

    // ---------------- SINGLE PRODUCTION ----------------

    const id = searchParams.get("id");

    if (id) {
      const production = await prisma.production.findFirst({
        where: { id, deletedAt: null },
        select: productionSelect,
      });

      if (!production) {
        return fail("Production not found.", 404);
      }

      return NextResponse.json({
        success: true,
        message: "Production fetched successfully.",
        data: await enrichProductions(production),
      });
    }

    // ---------------- LIST ----------------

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
      Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 10),
    );

    const sort = searchParams.get("sort") || "productionDate";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";

    const keyword = (
      searchParams.get("query") ||
      searchParams.get("search") ||
      ""
    ).trim();

    const filterResult = getProductionWhere(searchParams);

    if (filterResult.error) {
      return fail(filterResult.error, 400);
    }

    const where = { ...filterResult.where };

    // Search production fields, related item / machine / shift,
    // customFields, department names and staff names.
    if (keyword) {
      const contains = { contains: keyword, mode: "insensitive" };

      const [customFieldMatches, departments, staff] = await Promise.all([
        (() => {
          const table = getTableName("Production");

          // Only plain table names are allowed in the query.
          if (!/^[A-Za-z0-9_]+$/.test(table)) return [];

          return prisma.$queryRaw(Prisma.sql`
            SELECT DISTINCT
              p."id"::text AS "id"
            FROM ${Prisma.raw(`"public"."${table}"`)} AS p
            CROSS JOIN LATERAL jsonb_path_query(
              p."customFields"::jsonb,
              '$.**'
            ) AS json_value(value)
            WHERE
              p."deletedAt" IS NULL
              AND p."customFields" IS NOT NULL
              AND jsonb_typeof(json_value.value) IN ('string', 'number', 'boolean')
              AND (json_value.value #>> '{}') ILIKE ${`%${keyword}%`}
          `);
        })(),

        prisma.department
          .findMany({ where: { name: contains }, select: { id: true } })
          .catch(() => []),

        prisma.staffUser
          .findMany({
            where: {
              OR: [
                { firstName: contains },
                { lastName: contains },
                { email: contains },
              ],
            },
            select: { id: true },
          })
          .catch(() => []),
      ]);

      const customFieldIds = customFieldMatches.map((item) => item.id);
      const departmentIds = departments.map((item) => String(item.id));
      const staffIds = staff.map((item) => String(item.id));

      where.OR = [
        { remarks: contains },
        { item: { is: { ItemName: contains } } },
        { item: { is: { SKU: contains } } },
        { machine: { is: { machineName: contains } } },
        { machine: { is: { machineNumber: contains } } },
        { shift: { is: { name: contains } } },
        { id: { in: customFieldIds } },
        ...(departmentIds.length ? [{ departmentIds: { hasSome: departmentIds } }] : []),
        ...(staffIds.length ? [{ staffIds: { hasSome: staffIds } }] : []),
      ];
    }

    const [total, productions] = await Promise.all([
      prisma.production.count({ where }),

      prisma.production.findMany({
        where,
        select: productionSelect,
        orderBy: getOrderBy(sort, dir),
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const data = await enrichProductions(productions);

    return NextResponse.json({
      success: true,
      message: "Productions fetched successfully.",
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("PRODUCTION LIST ERROR", error);

    return fail(error.message || "Failed to fetch productions.", 500);
  }
}

const createBulkProductions = async ({ request, entries, user }) => {
  const bulkEntries = entries;

  if (!Array.isArray(bulkEntries) || bulkEntries.length === 0) {
    return fail("Please provide at least one production entry.");
  }

  if (bulkEntries.length > 500) {
    return fail("A maximum of 500 entries can be submitted at once.");
  }

  const results = [];
  const createdRecords = [];

  // Rows are created one by one, so a repeated row inside the same
  // request is also caught by the database duplicate check below.
  for (let index = 0; index < bulkEntries.length; index++) {
    const body = bulkEntries[index];
    const rowId = body?.rowId ?? null;

    try {
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new Error("Invalid production entry.");
      }

      const productionQuantity = body.productionQuantity;

      const displayQuantities = normalizeDisplayQuantities(
        body.displayQuantities,
      );

      if (displayQuantities === null) {
        throw new Error(DISPLAY_QUANTITIES_ERROR);
      }
      if (body.status !== undefined && typeof body.status !== "boolean") {
        throw new Error("A valid status (true or false) is required.");
      }

      const shiftId = body.shiftId ? String(body.shiftId).trim() : null;
      const machineId = body.machineId ? String(body.machineId).trim() : null;
      const itemId = body.itemId ? String(body.itemId).trim() : null;

      const productionDate = parseProductionDate(body.productionDate);

      const validationError = validateProductionRequiredFields({
        itemId,
        shiftId,
        productionDate,
        machineId,
        productionQuantity,
      });

      if (validationError) {
        throw new Error(validationError);
      }

      for (const [label, value] of [
        ["Shift", shiftId],
        ["Machine", machineId],
        ["Item", itemId],
      ]) {
        if (value && !isValidId(value)) {
          throw new Error(`Invalid ${label} ID.`);
        }
      }

      let submittedCustomFields = {};

      if (body.customFields !== undefined) {
        if (!isValidCustomFields(body.customFields)) {
          throw new Error(CUSTOM_FIELDS_ERROR);
        }

        submittedCustomFields = body.customFields;
      }

      const departmentIds = normalizeIdList(body.departmentIds) ?? [];
      const staffIds = normalizeIdList(body.staffIds) ?? [];

      const [referenceError, duplicate] = await Promise.all([
        validateReferences({ shiftId, machineId, itemId }),
        findDuplicateProduction({
          productionDate,
          shiftId,
          itemId,
          machineId,
        }),
      ]);

      if (referenceError) {
        throw new Error(referenceError);
      }

      if (duplicate) {
        throw new Error(DUPLICATE_PRODUCTION_MESSAGE);
      }

      const created = await prisma.production.create({
        data: {
          productionDate,
          shiftId,
          departmentIds,
          staffIds,
          machineId,
          itemId,
          productionQuantity,
          displayQuantities,
          remarks: body.remarks
            ? String(body.remarks).trim() || null
            : null,
          status: body.status ?? true,
          lastSyncAt: new Date(),
          customFields: submittedCustomFields,
          createby: String(user.id),
        },
        select: productionSelect,
      });

      createdRecords.push(created);

      results.push({
        rowId,
        index,
        success: true,
        data: created,
        message: "Production created successfully.",
      });
    } catch (error) {
      results.push({
        rowId,
        index,
        success: false,
        data: null,
        message: error.message || "Failed to create production.",
      });
    }
  }

  const enrichedRecords = await enrichProductions(createdRecords);

  // Log all successful records without failing the bulk operation.
  await logProductionBatch(
    request,
    user,
    enrichedRecords,
    "create",
    (name) => `Production created: ${name}`,
  );

  const enrichedById = new Map(
    enrichedRecords.map((record) => [String(record.id), record]),
  );

  const finalResults = results.map((result) => ({
    ...result,
    ...(result.success
      ? { data: enrichedById.get(String(result.data.id)) || result.data }
      : {}),
  }));

  const successful = finalResults.filter((item) => item.success).length;
  const failed = finalResults.length - successful;

  return NextResponse.json({
    success: true,
    message:
      failed === 0
        ? "All production entries saved successfully."
        : `${successful} entries saved and ${failed} entries failed.`,
    data: enrichedRecords,
    results: finalResults,
    summary: {
      total: bulkEntries.length,
      successful,
      failed,
    },
    sync: successful > 0,
  });
};

// ======================================================
// CREATE PRODUCTION
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("production");

    if (accessError) return accessError;

    const body = await request.json();

    const user = await getAuthenticatedUser();

    if (!user?.id) return unauthorized();

    // BULK PRODUCTION CREATE
    if (body.bulk === true) {
      return createBulkProductions({
        request,
        entries: body.entries,
        user,
      });
    }
    // ---------------- VALIDATE INPUT (no database) ----------------

    const shiftId = body.shiftId ? String(body.shiftId).trim() : null;
    const machineId = body.machineId ? String(body.machineId).trim() : null;
    const itemId = body.itemId ? String(body.itemId).trim() : null;

    const productionDate = parseProductionDate(body.productionDate);

    const productionQuantity = body.productionQuantity;

    const displayQuantities = normalizeDisplayQuantities(
      body.displayQuantities,
    );

    if (displayQuantities === null) {
      return fail(DISPLAY_QUANTITIES_ERROR);
    }

    const validationError = validateProductionRequiredFields({
      itemId,
      shiftId,
      productionDate,
      machineId,
      productionQuantity,
    });

    if (validationError) {
      return fail(validationError);
    }

    if (body.status !== undefined && typeof body.status !== "boolean") {
      return fail("A valid status (true or false) is required.");
    }

    for (const [label, value] of [
      ["Shift", shiftId],
      ["Machine", machineId],
      ["Item", itemId],
    ]) {
      if (!isValidId(value)) {
        return fail(`Invalid ${label} ID.`);
      }
    }

    // Validate customFields
    let submittedCustomFields = {};

    if (body.customFields !== undefined) {
      if (!isValidCustomFields(body.customFields)) {
        return fail(CUSTOM_FIELDS_ERROR);
      }

      submittedCustomFields = body.customFields;
    }

    // Department and staff are optional.
    const departmentIds = normalizeIdList(body.departmentIds) ?? [];
    const staffIds = normalizeIdList(body.staffIds) ?? [];
    // ---------------- DATABASE CHECKS (run together) ----------------

    const [referenceError, duplicate] = await Promise.all([
      validateReferences({ shiftId, machineId, itemId }),
      findDuplicateProduction({ productionDate, shiftId, itemId, machineId }),
    ]);

    if (referenceError) return fail(referenceError);

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          duplicate: true,
          message: DUPLICATE_PRODUCTION_MESSAGE,
        },
        { status: 409 },
      );
    }

    // ---------------- CREATE ----------------

    const created = await prisma.production.create({
      data: {
        productionDate,
        shiftId,
        departmentIds,
        staffIds,
        machineId,
        itemId,
        productionQuantity,
        displayQuantities,
        remarks: body.remarks ? String(body.remarks).trim() || null : null,
        status: body.status ?? true,
        lastSyncAt: new Date(),
        customFields: submittedCustomFields,
        createby: String(user.id),
      },
      select: productionSelect,
    });

    const production = await enrichProductions(created);

    await logProduction({
      request,
      event: "create",
      production,
      user,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Production created successfully.",
        data: production,
        sync: true,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("PRODUCTION CREATE ERROR", error);

    return fail(error.message || "Failed to create production.", 500);
  }
}

// ======================================================
// UPDATE PRODUCTION
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("production");

    if (accessError) return accessError;

    const body = await request.json();

    if (!body.id) {
      return fail("Production ID is required.");
    }

    const user = await getAuthenticatedUser();

    if (!user?.id) return unauthorized();

    const productionId = String(body.id);

    const existing = await prisma.production.findFirst({
      where: { id: productionId, deletedAt: null },
      select: {
        id: true,
        productionDate: true,
        shiftId: true,
        machineId: true,
        itemId: true,
        productionQuantity: true,
        displayQuantities: true,
        departmentIds: true,
        staffIds: true,
      },
    });

    if (!existing) {
      return fail("Production not found.", 404);
    }

    const updateData = {
      lastSyncAt: new Date(),
      updateby: String(user.id),
      updatedAt: new Date(),
    };

    // Production date
    if (body.productionDate !== undefined) {
      const productionDate = parseProductionDate(body.productionDate);

      if (!productionDate) {
        return fail("A valid production date is required.");
      }

      updateData.productionDate = productionDate;
    }

    // Quantity
    if (body.productionQuantity !== undefined) {
      if (!validateQuantity(body.productionQuantity)) {
        return fail("Production quantity must be greater than 0.");
      }

      updateData.productionQuantity = body.productionQuantity;
    }

    // Display Quantities (optional)
    if (body.displayQuantities !== undefined) {
      const displayQuantities = normalizeDisplayQuantities(
        body.displayQuantities,
      );

      if (displayQuantities === null) {
        return fail(DISPLAY_QUANTITIES_ERROR);
      }

      updateData.displayQuantities = displayQuantities;
    }
    // Remarks
    if (body.remarks !== undefined) {
      updateData.remarks = body.remarks
        ? String(body.remarks).trim() || null
        : null;
    }

    // Status
    if (body.status !== undefined) {
      if (typeof body.status !== "boolean") {
        return fail("A valid status (true or false) is required.");
      }

      updateData.status = body.status;
    }

    // Validate customFields (same as location).
    if (body.customFields !== undefined) {
      if (!isValidCustomFields(body.customFields)) {
        return fail(CUSTOM_FIELDS_ERROR);
      }

      updateData.customFields = body.customFields;
    }

    // References
    const changedReferences = [];

    for (const [field, label] of [
      ["shiftId", "Shift"],
      ["machineId", "Machine"],
      ["itemId", "Item"],
    ]) {
      if (body[field] === undefined) continue;

      const value =
        body[field] === null || body[field] === ""
          ? null
          : String(body[field]).trim();

      if (value !== null && !isValidId(value)) {
        return fail(`Invalid ${label} ID.`);
      }

      updateData[field] = value;

      if (String(existing[field] ?? "") !== String(value ?? "")) {
        changedReferences.push(field);
      }
    }

    const finalReferences = {
      shiftId: updateData.shiftId !== undefined ? updateData.shiftId : existing.shiftId,
      machineId: updateData.machineId !== undefined ? updateData.machineId : existing.machineId,
      itemId: updateData.itemId !== undefined ? updateData.itemId : existing.itemId,
    };

    const finalProductionDate =
      updateData.productionDate ?? existing.productionDate;

    const finalProductionQuantity =
      updateData.productionQuantity ?? existing.productionQuantity;

    const validationError = validateProductionRequiredFields({
      itemId: finalReferences.itemId,
      shiftId: finalReferences.shiftId,
      productionDate: finalProductionDate,
      machineId: finalReferences.machineId,
      productionQuantity: Number(finalProductionQuantity),
    });

    if (validationError) {
      return fail(validationError);
    }

    // Department and staff are optional.
    if (body.departmentIds !== undefined) {
      const departmentIds = normalizeIdList(body.departmentIds);

      if (!departmentIds) {
        return fail("Invalid department IDs.");
      }

      updateData.departmentIds = departmentIds;
    }

    if (body.staffIds !== undefined) {
      const staffIds = normalizeIdList(body.staffIds);

      if (!staffIds) {
        return fail("Invalid staff IDs.");
      }

      updateData.staffIds = staffIds;
    }

    // ---------------- DATABASE CHECKS (run together) ----------------

    // The duplicate check is only needed when the date, shift, item
    // or machine changed.
    const needsDuplicateCheck =
      body.productionDate !== undefined || changedReferences.length > 0;

    const [referenceError, duplicate] = await Promise.all([
      validateReferences(finalReferences, changedReferences),

      needsDuplicateCheck
        ? findDuplicateProduction({
          productionDate: finalProductionDate,
          shiftId: finalReferences.shiftId,
          itemId: finalReferences.itemId,
          machineId: finalReferences.machineId,
          excludeId: productionId,
        })
        : null,
    ]);

    if (referenceError) return fail(referenceError);

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          duplicate: true,
          message: DUPLICATE_PRODUCTION_MESSAGE,
        },
        { status: 409 },
      );
    }

    // ---------------- UPDATE ----------------

    const updatedRecord = await prisma.production.update({
      where: { id: productionId },
      data: updateData,
      select: productionSelect,
    });

    const updated = await enrichProductions(updatedRecord);

    await logProduction({
      request,
      event: "update",
      production: updated,
      user,
    });

    return NextResponse.json({
      success: true,
      message: "Production updated successfully.",
      data: updated,
      sync: true,
    });
  } catch (error) {
    console.error("PRODUCTION UPDATE ERROR", error);

    return fail(error.message || "Failed to update production.", 500);
  }
}

// ======================================================
// PATCH PRODUCTION STATUS
// Supports { id, status } and { ids: [], status }.
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("production");

    if (accessError) return accessError;

    const body = await request.json();

    if (typeof body.status !== "boolean") {
      return fail("A valid status (true or false) is required.");
    }

    const ids = getBodyIds(body);

    if (!ids.length) {
      return fail("At least one Production ID is required.");
    }

    const user = await getAuthenticatedUser();

    if (!user?.id) return unauthorized();

    const existingProductions = await prisma.production.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: {
        id: true,
        item: { select: { ItemName: true } },
      },
    });

    if (!existingProductions.length) {
      return fail("No active productions were found.", 404);
    }

    const updateResult = await prisma.production.updateMany({
      where: {
        id: { in: existingProductions.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        status: body.status,
        updateby: String(user.id),
        updatedAt: new Date(),
        lastSyncAt: new Date(),
      },
    });

    await logProductionBatch(
      request,
      user,
      existingProductions,
      "update",
      (name) =>
        `Production marked ${body.status ? "active" : "inactive"}: ${name}`,
    );

    return NextResponse.json({
      success: true,
      message: `Production(s) marked ${body.status ? "active" : "inactive"}.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("PRODUCTION STATUS UPDATE ERROR", error);

    return fail(error.message || "Failed to update production status.", 500);
  }
}

// ======================================================
// DELETE PRODUCTION(S) - SOFT DELETE
// Supports { id } and { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("production");

    if (accessError) return accessError;

    const body = await request.json();

    const ids = getBodyIds(body);

    if (!ids.length) {
      return fail("At least one Production ID is required.");
    }

    const user = await getAuthenticatedUser();

    if (!user?.id) return unauthorized();

    const existingProductions = await prisma.production.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: {
        id: true,
        item: { select: { ItemName: true } },
      },
    });

    if (!existingProductions.length) {
      return fail("No active productions were found to delete.", 404);
    }

    const now = new Date();

    const deleteResult = await prisma.production.updateMany({
      where: {
        id: { in: existingProductions.map((item) => item.id) },
        deletedAt: null,
      },
      data: {
        deletedAt: now,
        updateby: String(user.id),
        updatedAt: now,
        lastSyncAt: now,
      },
    });

    await logProductionBatch(
      request,
      user,
      existingProductions,
      "delete",
      (name) => `Production deleted: ${name}`,
    );

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Production deleted successfully."
          : `${deleteResult.count} production(s) deleted successfully.`,
      count: deleteResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("PRODUCTION DELETE ERROR", error);

    return fail(error.message || "Failed to delete production(s).", 500);
  }
}