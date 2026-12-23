import { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

export const PAYHEAD_ENTRY_TYPES = [
  "User Defined Value",
  "Flat Rate",
  "On Attendance",
  "On Production",
  "On Formula",
  "On Adjustment",
];

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isValidUUID = (value) =>
  typeof value === "string" && UUID_REGEX.test(value.trim());

export const textOrNull = (value) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export const hasKey = (obj, key) =>
  Object.prototype.hasOwnProperty.call(obj || {}, key);

export function generateReferenceCode() {
  return `PH-${Date.now().toString(36).toUpperCase()}-${randomUUID()
    .split("-")[0]
    .toUpperCase()}`;
}

export function normalizePayHeadEntryType(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  const match = PAYHEAD_ENTRY_TYPES.find(
    (option) => option.toLowerCase() === raw.toLowerCase(),
  );
  return match || null;
}

export function formatUnitLabel(unit) {
  if (!unit) return "-";
  const name = unit.unitName ? String(unit.unitName).trim() : "";
  const abbr = unit.abbreviation ? String(unit.abbreviation).trim() : "";
  if (name && abbr) return `${name} (${abbr})`;
  return name || abbr || "-";
}

export const parseIdList = (values) => {
  const list = Array.isArray(values) ? values : [values];
  return [
    ...new Set(
      list
        .flatMap((value) => String(value ?? "").split(","))
        .map((value) => value.trim())
        .filter((value) => value && value !== "all"),
    ),
  ];
};

export const parseStringList = (values) => {
  const list = Array.isArray(values) ? values : [values];
  return [
    ...new Set(
      list
        .flatMap((value) => String(value ?? "").split(","))
        .map((value) => value.trim())
        .filter((value) => value && value.toLowerCase() !== "all"),
    ),
  ];
};

export function normalizeCustomFields(value) {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;

  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Custom fields must be a valid JSON object.");
  }

  return JSON.parse(JSON.stringify(value));
}

export function parseCustomFields(value) {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function formatCustomFieldLabel(key) {
  return String(key)
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatCustomFieldValue(value) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * Parse a YYYY-MM-DD date range in IST (UTC+05:30).
 */
export function getIstDateRange(from, to, label) {
  const parseDate = (value, type) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new Error(`Invalid ${label} ${type} date.`);
    }

    const date = new Date(`${value}T00:00:00+05:30`);
    const formattedIst = Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

    if (Number.isNaN(date.getTime()) || formattedIst !== value) {
      throw new Error(`Invalid ${label} ${type} date.`);
    }

    return date;
  };

  const range = {};

  if (from) range.gte = parseDate(from, "start");

  if (to) {
    const endDate = parseDate(to, "end");
    endDate.setTime(endDate.getTime() + 24 * 60 * 60 * 1000);
    range.lt = endDate;
  }

  if (range.gte && range.lt && range.gte >= range.lt) {
    throw new Error(`The ${label} date range is invalid.`);
  }

  return Object.keys(range).length ? range : undefined;
}

export const payHeadInclude = {
  payHeadType: {
    select: {
      id: true,
      name: true,
      effectOnTotalSalary: true,
      isDefault: true,
      status: true,
    },
  },
  unit: {
    select: {
      id: true,
      unitName: true,
      abbreviation: true,
      status: true,
    },
  },
};

export async function attachUserNames(items) {
  const userIds = [
    ...new Set(
      items
        .flatMap((item) => [item.createby, item.updateby])
        .filter(Boolean)
        .map(String),
    ),
  ];

  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, email: true },
      })
    : [];

  const userMap = new Map(
    users.map((user) => [String(user.id), user.name || user.email || "-"]),
  );

  return items.map((item) => ({
    ...item,
    payHeadTypeName: item.payHeadType?.name || "-",
    unitName: item.unit?.unitName || "-",
    unitAbbreviation: item.unit?.abbreviation || "",
    unitLabel: formatUnitLabel(item.unit),
    createdByName: userMap.get(String(item.createby)) || "-",
    updatedByName: userMap.get(String(item.updateby)) || "-",
  }));
}

/**
 * Build a Prisma `where` clause for PayHead list & email-report endpoints.
 */
export async function buildPayHeadWhere(filters = {}) {
  const query = String(filters.query ?? "").trim();
  const description = String(filters.description ?? "").trim();
  const payHeadTypeIds = parseIdList(filters.payHeadTypeId ?? []).filter(
    isValidUUID,
  );
  const unitIds = parseIdList(filters.unitId ?? []).filter(isValidUUID);
  const rawEntryTypes = parseStringList(filters.payHeadEntryType ?? []);
  const entryTypes = [];
  for (const raw of rawEntryTypes) {
    const normalized = normalizePayHeadEntryType(raw);
    if (!normalized) {
      throw new Error(`Invalid PayHead Entry Type filter: ${raw}`);
    }
    entryTypes.push(normalized);
  }

  const status = String(filters.status ?? "all").trim().toLowerCase();
  const createdByIds = parseIdList(filters.createdBy ?? []);
  const updatedByIds = parseIdList(filters.updatedBy ?? []);
  const createdFrom = String(filters.createdFrom ?? "").trim();
  const createdTo = String(filters.createdTo ?? "").trim();
  const updatedFrom = String(filters.updatedFrom ?? "").trim();
  const updatedTo = String(filters.updatedTo ?? "").trim();

  const where = {
    deletedAt: null,
  };

  if (query) {
    const matchingCustomFieldRows = await prisma.$queryRaw`
      SELECT p."id"
      FROM "payhead" AS p
      WHERE p."deletedAt" IS NULL
        AND p."customFields" IS NOT NULL
        AND CAST(p."customFields" AS TEXT) ILIKE ${`%${query}%`}
    `;

    const matchingCustomFieldIds = matchingCustomFieldRows.map((row) => row.id);

    where.OR = [
      { name: { contains: query, mode: "insensitive" } },
      { payHeadEntryType: { contains: query, mode: "insensitive" } },
      { description: { contains: query, mode: "insensitive" } },
      { payHeadType: { name: { contains: query, mode: "insensitive" } } },
      { unit: { unitName: { contains: query, mode: "insensitive" } } },
      { unit: { abbreviation: { contains: query, mode: "insensitive" } } },
      ...(matchingCustomFieldIds.length
        ? [{ id: { in: matchingCustomFieldIds } }]
        : []),
    ];
  }

  if (description) {
    where.description = { contains: description, mode: "insensitive" };
  }

  if (payHeadTypeIds.length === 1) {
    where.payHeadTypeId = payHeadTypeIds[0];
  } else if (payHeadTypeIds.length > 1) {
    where.payHeadTypeId = { in: payHeadTypeIds };
  }

  if (unitIds.length === 1) {
    where.unitId = unitIds[0];
  } else if (unitIds.length > 1) {
    where.unitId = { in: unitIds };
  }

  if (entryTypes.length === 1) {
    where.payHeadEntryType = entryTypes[0];
  } else if (entryTypes.length > 1) {
    where.payHeadEntryType = { in: entryTypes };
  }

  if (status === "active") {
    where.status = true;
  } else if (status === "inactive") {
    where.status = false;
  }

  if (createdByIds.length === 1) {
    where.createby = createdByIds[0];
  } else if (createdByIds.length > 1) {
    where.createby = { in: createdByIds };
  }

  if (updatedByIds.length === 1) {
    where.updateby = updatedByIds[0];
  } else if (updatedByIds.length > 1) {
    where.updateby = { in: updatedByIds };
  }

  const createdAtRange = getIstDateRange(createdFrom, createdTo, "created");
  if (createdAtRange) where.createdAt = createdAtRange;

  const updatedAtRange = getIstDateRange(updatedFrom, updatedTo, "updated");
  if (updatedAtRange) where.updatedAt = updatedAtRange;

  return {
    where,
    normalizedFilters: {
      query,
      description,
      payHeadTypeId: payHeadTypeIds,
      unitId: unitIds,
      payHeadEntryType: entryTypes,
      status,
      createdBy: createdByIds,
      updatedBy: updatedByIds,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
    },
  };
}
