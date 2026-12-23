import { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

export const ALLOWED_ENTRY_STATUSES = ["Approved", "Unapproved"];

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const isValidUUID = (value) =>
  typeof value === "string" && UUID_REGEX.test(value.trim());

export const textOrNull = (value) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export const hasKey = (obj, key) =>
  Object.prototype.hasOwnProperty.call(obj || {}, key);

export function generateReferenceCode() {
  return `EAE-${Date.now().toString(36).toUpperCase()}-${randomUUID()
    .split("-")[0]
    .toUpperCase()}`;
}

export function normalizeEntryStatus(value, fallback = "Approved") {
  if (value === undefined || value === null || String(value).trim() === "") {
    return fallback;
  }

  const raw = String(value).trim().toLowerCase();
  if (raw === "approved") return "Approved";
  if (raw === "unapproved") return "Unapproved";
  return null;
}

export function parseEntryDate(value) {
  if (!value) return null;

  const raw =
    value instanceof Date
      ? value.toISOString().slice(0, 10)
      : String(value).trim().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return null;
  }

  const [year, month, day] = raw.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

export function formatEntryDateOnly(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function normalizeEntryTime(value) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }

  const trimmed = String(value).trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (!match) return undefined;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return undefined;
  }

  const normalized = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return TIME_REGEX.test(normalized) ? normalized : undefined;
}

export function formatDisplayTime(value) {
  if (!value) return "-";
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value).trim());
  if (!match) return String(value);

  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12;
  return `${String(hour12).padStart(2, "0")}:${minutes} ${period}`;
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

/**
 * Parse a YYYY-MM-DD date range for DATE columns stored at UTC midnight.
 */
export function getUtcDateOnlyRange(from, to, label) {
  const range = {};

  if (from) {
    const start = parseEntryDate(from);
    if (!start) throw new Error(`Invalid ${label} start date.`);
    range.gte = start;
  }

  if (to) {
    const end = parseEntryDate(to);
    if (!end) throw new Error(`Invalid ${label} end date.`);
    range.lte = end;
  }

  if (range.gte && range.lte && range.gte > range.lte) {
    throw new Error(`The ${label} date range is invalid.`);
  }

  return Object.keys(range).length ? range : undefined;
}

export function formatEmployeeName(employee) {
  if (!employee) return "-";
  const fullName = [
    employee.firstName,
    employee.middleName,
    employee.lastName,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
  return fullName || employee.empcode || "-";
}

export function formatEmployeeDetails(employee) {
  if (!employee) return null;

  const professional = employee.professionalDetail || null;

  return {
    id: employee.id,
    empcode: employee.empcode || "-",
    fullName: formatEmployeeName(employee),
    firstName: employee.firstName || "",
    middleName: employee.middleName || "",
    lastName: employee.lastName || "",
    emailId: employee.emailId || "-",
    mobile: employee.mobile || "-",
    status: employee.status || "-",
    department: professional?.department || "-",
    designation: professional?.designation || "-",
    shift: professional?.shift || "-",
    breakTime: professional?.breakTime || "-",
    jobLocation: professional?.jobLocation || "-",
    jobType: professional?.jobType || "-",
    employmentStatus: professional?.employmentStatus || "-",
    joinDate: professional?.joinDate || null,
  };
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

export async function enrichAttendanceEntries(items) {
  const withUsers = await attachUserNames(items);

  return withUsers.map((item) => {
    const employeeDetails = formatEmployeeDetails(item.employee);

    return {
      ...item,
      entryDateStr: formatEntryDateOnly(item.entryDate),
      employeeName: employeeDetails?.fullName || "-",
      employeeCode: employeeDetails?.empcode || "-",
      employeeDepartment: employeeDetails?.department || "-",
      employeeDesignation: employeeDetails?.designation || "-",
      employeeShift: employeeDetails?.shift || "-",
      employeeEmail: employeeDetails?.emailId || "-",
      employeeMobile: employeeDetails?.mobile || "-",
      employeeDetails,
      entryTypeName: item.entryType?.name || "-",
      entryTypeEffectOnSalary: item.entryType?.effectOnSalary || null,
    };
  });
}

export const entryInclude = {
  employee: {
    select: {
      id: true,
      empcode: true,
      firstName: true,
      middleName: true,
      lastName: true,
      emailId: true,
      mobile: true,
      status: true,
      professionalDetail: {
        select: {
          department: true,
          designation: true,
          shift: true,
          breakTime: true,
          jobLocation: true,
          jobType: true,
          employmentStatus: true,
          joinDate: true,
        },
      },
    },
  },
  entryType: {
    select: {
      id: true,
      name: true,
      effectOnSalary: true,
      approved: true,
      unapproved: true,
      status: true,
    },
  },
};

/**
 * Build a Prisma `where` clause for EmployeeAttendanceEntry list & email-report endpoints.
 */
export async function buildEmployeeAttendanceEntryWhere(filters = {}) {
  const query = String(filters.query ?? "").trim();
  const employeeIds = parseIdList(filters.employeeId ?? filters.employeeIds ?? []);
  const entryTypeIds = parseIdList(
    filters.entryTypeId ?? filters.entryTypeIds ?? [],
  );
  const rawStatus = String(filters.status ?? "all").trim();
  const comment = String(filters.comment ?? "").trim();
  const entryDateFrom = String(filters.entryDateFrom ?? "").trim();
  const entryDateTo = String(filters.entryDateTo ?? "").trim();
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
      SELECT e."id"
      FROM "employee_attendance_entry" AS e
      WHERE e."deletedAt" IS NULL
        AND e."customFields" IS NOT NULL
        AND CAST(e."customFields" AS TEXT) ILIKE ${`%${query}%`}
    `;

    const matchingCustomFieldIds = matchingCustomFieldRows.map((row) => row.id);

    where.OR = [
      { comment: { contains: query, mode: "insensitive" } },
      { status: { contains: query, mode: "insensitive" } },
      { entryTime: { contains: query, mode: "insensitive" } },
      { employee: { is: { empcode: { contains: query, mode: "insensitive" } } } },
      { employee: { is: { firstName: { contains: query, mode: "insensitive" } } } },
      { employee: { is: { middleName: { contains: query, mode: "insensitive" } } } },
      { employee: { is: { lastName: { contains: query, mode: "insensitive" } } } },
      { employee: { is: { emailId: { contains: query, mode: "insensitive" } } } },
      { employee: { is: { mobile: { contains: query, mode: "insensitive" } } } },
      {
        employee: {
          is: {
            professionalDetail: {
              is: { department: { contains: query, mode: "insensitive" } },
            },
          },
        },
      },
      {
        employee: {
          is: {
            professionalDetail: {
              is: { designation: { contains: query, mode: "insensitive" } },
            },
          },
        },
      },
      { entryType: { is: { name: { contains: query, mode: "insensitive" } } } },
      ...(matchingCustomFieldIds.length
        ? [{ id: { in: matchingCustomFieldIds } }]
        : []),
    ];
  }

  if (employeeIds.length === 1) {
    where.employeeId = employeeIds[0];
  } else if (employeeIds.length > 1) {
    where.employeeId = { in: employeeIds };
  }

  if (entryTypeIds.length === 1) {
    where.entryTypeId = entryTypeIds[0];
  } else if (entryTypeIds.length > 1) {
    where.entryTypeId = { in: entryTypeIds };
  }

  if (rawStatus && rawStatus.toLowerCase() !== "all") {
    const normalizedStatus = normalizeEntryStatus(rawStatus, null);
    if (!normalizedStatus) {
      throw new Error("Status must be Approved or Unapproved.");
    }
    where.status = normalizedStatus;
  }

  if (comment) {
    where.comment = { contains: comment, mode: "insensitive" };
  }

  const entryDateRange = getUtcDateOnlyRange(
    entryDateFrom,
    entryDateTo,
    "entry",
  );
  if (entryDateRange) {
    where.entryDate = entryDateRange;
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
      employeeId: employeeIds,
      entryTypeId: entryTypeIds,
      status: rawStatus,
      comment,
      entryDateFrom,
      entryDateTo,
      createdBy: createdByIds,
      updatedBy: updatedByIds,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
    },
  };
}
