import { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

export const ALLOWED_EFFECT_VALUES = ["+", "-", "neutral"];

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isValidUUID = (value) =>
  typeof value === "string" && UUID_REGEX.test(value.trim());

export const textOrNull = (value) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export const hasKey = (obj, key) =>
  Object.prototype.hasOwnProperty.call(obj || {}, key);

export function generateReferenceCode() {
  return `PHT-${Date.now().toString(36).toUpperCase()}-${randomUUID()
    .split("-")[0]
    .toUpperCase()}`;
}

export function normalizeEffectOnTotalSalary(value) {
  if (value === undefined || value === null || value === "") return "+";
  const raw = String(value).trim();
  if (raw === "+" || raw === "-") return raw;
  if (raw.toLowerCase() === "neutral") return "neutral";
  return null;
}

export function formatEffectOnTotalSalary(value) {
  if (value === "+") return "+";
  if (value === "-") return "-";
  if (String(value || "").toLowerCase() === "neutral") return "Neutral";
  return value ? String(value) : "-";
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
    createdByName: userMap.get(String(item.createby)) || "-",
    updatedByName: userMap.get(String(item.updateby)) || "-",
  }));
}

/**
 * Build a Prisma `where` clause for PayHeadType list & email-report endpoints.
 */
export async function buildPayHeadTypeWhere(filters = {}) {
  const query = String(filters.query ?? "").trim();
  const description = String(filters.description ?? "").trim();
  const rawEffect = String(filters.effectOnTotalSalary ?? "").trim();
  const status = String(filters.status ?? "all").trim().toLowerCase();
  const isDefault = String(filters.isDefault ?? "").trim();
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
      FROM "payhead_type" AS p
      WHERE p."deletedAt" IS NULL
        AND p."customFields" IS NOT NULL
        AND CAST(p."customFields" AS TEXT) ILIKE ${`%${query}%`}
    `;

    const matchingCustomFieldIds = matchingCustomFieldRows.map((row) => row.id);

    where.OR = [
      { name: { contains: query, mode: "insensitive" } },
      { description: { contains: query, mode: "insensitive" } },
      { effectOnTotalSalary: { contains: query, mode: "insensitive" } },
      ...(matchingCustomFieldIds.length
        ? [{ id: { in: matchingCustomFieldIds } }]
        : []),
    ];
  }

  if (description) {
    where.description = { contains: description, mode: "insensitive" };
  }

  if (rawEffect && rawEffect !== "all") {
    const normalizedEffect = normalizeEffectOnTotalSalary(rawEffect);
    if (!normalizedEffect) {
      throw new Error("Effect On Total Salary must be +, -, or neutral.");
    }
    where.effectOnTotalSalary = normalizedEffect;
  }

  if (status === "active") {
    where.status = true;
  } else if (status === "inactive") {
    where.status = false;
  }

  if (isDefault === "true" || isDefault === "false") {
    where.isDefault = isDefault === "true";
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
      effectOnTotalSalary: rawEffect,
      status,
      isDefault,
      createdBy: createdByIds,
      updatedBy: updatedByIds,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
    },
  };
}
