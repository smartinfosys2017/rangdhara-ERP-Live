import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { randomUUID } from "crypto";

function generateReferenceCode() {
  return `DEPT-${Date.now().toString(36).toUpperCase()}-${randomUUID()
    .split("-")[0]
    .toUpperCase()}`;
}

// ======================================================
// NORMALIZE CUSTOM FIELDS
// ======================================================

function normalizeCustomFields(value) {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;

  if (
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error("Custom fields must be a valid JSON object.");
  }

  return JSON.parse(JSON.stringify(value));
}

// ======================================================
// GET CREATOR / UPDATER / PARENT / ASSIGNED USER NAMES
// ======================================================

const getUserDisplayName = (user) =>
  user?.name?.trim() ||
  [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
  user?.email ||
  "-";

async function attachUserNames(departments) {
  const userIds = [
    ...new Set(
      departments
        .flatMap((item) => [
          item.createby,
          item.updateby,
          ...(Array.isArray(item.assignedUserIds) ? item.assignedUserIds : []),
        ])
        .filter(Boolean)
        .map(String),
    ),
  ];

  const parentIds = [
    ...new Set(
      departments
        .map((item) => item.parentId)
        .filter(Boolean)
        .map(String),
    ),
  ];

  const [users, parents] = await Promise.all([
    userIds.length
      ? prisma.user.findMany({
          where: {
            id: { in: userIds },
          },
          select: {
            id: true,
            name: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        })
      : [],
    parentIds.length
      ? prisma.department.findMany({
          where: {
            id: { in: parentIds },
          },
          select: {
            id: true,
            name: true,
          },
        })
      : [],
  ]);

  const userMap = new Map(
    users.map((user) => [String(user.id), user]),
  );

  const parentMap = new Map(
    parents.map((parent) => [String(parent.id), parent.name || "-"]),
  );

  return departments.map((item) => {
    const assignedUsers = (Array.isArray(item.assignedUserIds)
      ? item.assignedUserIds
      : []
    )
      .map((userId) => {
        const user = userMap.get(String(userId));
        if (!user) return null;
        return {
          id: user.id,
          name: getUserDisplayName(user),
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
        };
      })
      .filter(Boolean)
      .sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          sensitivity: "base",
        }),
      );

    return {
      ...item,
      parentName: item.parentId
        ? parentMap.get(String(item.parentId)) || "-"
        : "Root (No Parent)",
      assignedUsers,
      createdByName: userMap.get(String(item.createby))
        ? getUserDisplayName(userMap.get(String(item.createby)))
        : "-",
      updatedByName: userMap.get(String(item.updateby))
        ? getUserDisplayName(userMap.get(String(item.updateby)))
        : "-",
    };
  });
}

// ======================================================
// VALIDATE PARENT DEPARTMENT (ref: item_group)
// ======================================================

async function validateParentDepartment(tx, parentId, currentId = null) {
  if (!parentId) {
    return { valid: true };
  }

  const parent = await tx.department.findFirst({
    where: {
      id: parentId,
    },
    select: {
      id: true,
      name: true,
    },
  });

  if (!parent) {
    return {
      valid: false,
      message: "Selected parent department does not exist.",
    };
  }

  if (!currentId) {
    return { valid: true };
  }

  if (parentId === currentId) {
    return {
      valid: false,
      message: "A department cannot be its own parent.",
    };
  }

  const allDepartments = await tx.department.findMany({
    select: {
      id: true,
      parentId: true,
    },
  });

  const descendants = new Set();
  const queue = [currentId];

  while (queue.length > 0) {
    const currentParentId = queue.shift();

    const children = allDepartments.filter(
      (department) => department.parentId === currentParentId,
    );

    for (const child of children) {
      if (!descendants.has(child.id)) {
        descendants.add(child.id);
        queue.push(child.id);
      }
    }
  }

  if (descendants.has(parentId)) {
    return {
      valid: false,
      message: "You cannot select a child department as its parent.",
    };
  }

  return { valid: true };
}

// ======================================================
// Replace the GET, POST and PUT handlers in your
// app/api/hr/departments/route.js with the code below.
// Keep your existing imports, helpers (checkMenuAccess,
// attachUserNames, normalizeCustomFields, systemLog,
// generateReferenceCode, getAuthenticatedUser) and DELETE.
// ======================================================

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isValidUUID = (value) => typeof value === "string" && UUID_REGEX.test(value.trim());

const parseIdList = (values) => [
  ...new Set(
    values
      .flatMap((value) => String(value ?? "").split(","))
      .map((value) => value.trim())
      .filter((value) => value && value !== "all"),
  ),
];
// Relations returned to the list / edit dialog
const departmentInclude = {
  roles: { select: { id: true, name: true } },
  staff: {
    select: {
      id: true,
      userId: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  },
  _count: { select: { roles: true, staff: true } },
};

// ======================================================
// HELPER - VALIDATE + NORMALIZE BODY
// ======================================================

const text = (value) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const hasKey = (body, key) =>
  Object.prototype.hasOwnProperty.call(body, key);

async function parseDepartmentBody(body, { isUpdate = false } = {}) {
  const name = typeof body.name === "string" ? body.name.trim() : "";

  if (!name) return { error: "Department name is required." };
  if (name.length > 255) {
    return { error: "Department name cannot exceed 255 characters." };
  }

  const departmentEmail = text(body.departmentEmail);
  const departmentMobile = text(body.departmentMobile);
  const departmentWhatsapp = text(body.departmentWhatsapp);

  if (departmentEmail && !EMAIL_REGEX.test(departmentEmail)) {
    return { error: "Enter a valid department email address." };
  }
  if (departmentMobile && !PHONE_REGEX.test(departmentMobile)) {
    return { error: "Enter a valid department mobile number." };
  }
  if (departmentWhatsapp && !PHONE_REGEX.test(departmentWhatsapp)) {
    return { error: "Enter a valid department WhatsApp number." };
  }

  // Scalar fields. On update, only touch fields that were sent.
  const data = { name };

  const scalar = {
    description: text(body.description),
    departmentEmail,
    departmentMobile,
    departmentWhatsapp,
  };

  Object.entries(scalar).forEach(([key, value]) => {
    if (!isUpdate || hasKey(body, key)) data[key] = value;
  });

  if (!isUpdate || hasKey(body, "status")) {
    if (
      hasKey(body, "status") &&
      typeof body.status !== "boolean" &&
      body.status !== "true" &&
      body.status !== "false"
    ) {
      return { error: "A valid status (true or false) is required." };
    }

    data.status = hasKey(body, "status")
      ? body.status === true || body.status === "true"
      : true;
  }

  if (!isUpdate || hasKey(body, "isDefault")) {
    data.isDefault = body.isDefault === true || body.isDefault === "true";
  }

  if (!isUpdate || hasKey(body, "enableNameInTicketSection")) {
    data.enableNameInTicketSection = Boolean(body.enableNameInTicketSection);
  }

  // ------------------------------------------------
  // PARENT DEPARTMENT -> Department.parentId
  // ------------------------------------------------
  if (!isUpdate || hasKey(body, "parentId")) {
    const parentId = text(body.parentId);

    if (parentId && !isValidUUID(parentId)) {
      return { error: "Selected parent department ID is invalid." };
    }

    data.parentId = parentId || null;
  }

  // ------------------------------------------------
  // ASSIGN USERS (staff role) -> Department.assignedUserIds
  // ------------------------------------------------
  if (!isUpdate || hasKey(body, "assignedUserIds")) {
    const requestedUsers = Array.isArray(body.assignedUserIds)
      ? [
          ...new Set(
            body.assignedUserIds
              .map((value) => String(value ?? "").trim())
              .filter(Boolean),
          ),
        ]
      : [];

    if (requestedUsers.length > 0) {
      const validUsers = await prisma.user.findMany({
        where: {
          id: { in: requestedUsers },
          isTrashed: false,
          UserRole: {
            slug: {
              equals: "staff",
              mode: "insensitive",
            },
          },
        },
        select: { id: true },
      });

      data.assignedUserIds = validUsers.map((user) => user.id);
    } else {
      data.assignedUserIds = [];
    }
  }

  // ------------------------------------------------
  // ROLE (single) -> Department.roles
  // ------------------------------------------------
  let roleIds; // undefined = leave untouched (update only)

  if (!isUpdate || hasKey(body, "roleId")) {
    const roleId = text(body.roleId);

    if (roleId) {
      const role = await prisma.userRole.findFirst({
        where: { id: roleId, isTrashed: false },
        select: { id: true },
      });

      if (!role) return { error: "Selected role was not found." };

      roleIds = [role.id];
    } else {
      roleIds = [];
    }
  }

  // ------------------------------------------------
  // STAFF (multiple) -> Department.staff
  // Accepts StaffUser ids OR the linked User ids.
  // ------------------------------------------------
  let staffIds; // undefined = leave untouched (update only)

  if (!isUpdate || hasKey(body, "staffIds")) {
    const requested = Array.isArray(body.staffIds)
      ? [...new Set(body.staffIds.map(String).filter(Boolean))]
      : [];

    if (requested.length > 0) {
      const matches = await prisma.staffUser.findMany({
        where: {
          OR: [{ id: { in: requested } }, { userId: { in: requested } }],
        },
        select: { id: true, userId: true, isTrashed: true },
      });

      const active = matches.filter((member) => !member.isTrashed);

      if (active.length === 0) {
        console.error("DEPARTMENT STAFF LOOKUP:", { requested, matches });

        return {
          error:
            matches.length > 0
              ? "Selected staff members are trashed."
              : "Selected users are not linked to a staff record.",
        };
      }

      staffIds = active.map((member) => member.id);
    } else {
      staffIds = [];
    }

    // Staff require a role
    if (staffIds.length > 0 && roleIds !== undefined && roleIds.length === 0) {
      return { error: "Select a role for the chosen staff." };
    }
  }

  return { data, roleIds, staffIds };
}

// ======================================================
// GET - FETCH DEPARTMENTS
// ======================================================

export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("department");
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);

    const id = searchParams.get("id");

    const page = Math.max(Number(searchParams.get("page") || 1), 1);

    const limit = Math.min(
      Math.max(Number(searchParams.get("limit") || 10), 1),
      10000,
    );

    const sort = searchParams.get("sort") || "name";
    const dir = searchParams.get("dir") === "desc" ? "desc" : "asc";
    const query = searchParams.get("query")?.trim() || "";

    const createdByIds = parseIdList(searchParams.getAll("createdBy"));
    const updatedByIds = parseIdList(searchParams.getAll("updatedBy"));

    const description = searchParams.get("description")?.trim() || "";
    const departmentEmail = searchParams.get("departmentEmail")?.trim() || "";
    const departmentMobile = searchParams.get("departmentMobile")?.trim() || "";
    const departmentWhatsapp = searchParams.get("departmentWhatsapp")?.trim() || "";
    const roleId = searchParams.get("roleId")?.trim() || "";
    const staffId = searchParams.get("staffId")?.trim() || "";
    const parentId = searchParams.get("parentId")?.trim() || "";
    const assignedUserId = searchParams.get("assignedUserId")?.trim() || "";
    const isDefault = searchParams.get("isDefault")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "all";
    const enableNameInTicketSection =
      searchParams.get("enableNameInTicketSection")?.trim() || "";

    const createdFrom = searchParams.get("createdFrom")?.trim() || "";
    const createdTo = searchParams.get("createdTo")?.trim() || "";
    const updatedFrom = searchParams.get("updatedFrom")?.trim() || "";
    const updatedTo = searchParams.get("updatedTo")?.trim() || "";

    // ---------------- DATE RANGE (IST, UTC+05:30) ----------------

    const getDateRange = (from, to, label) => {
      const range = {};

      const parseDate = (value, type) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          throw new Error(`Invalid ${label} ${type} date.`);
        }

        const date = new Date(`${value}T00:00:00+05:30`);

        if (
          Number.isNaN(date.getTime()) ||
          date.toLocaleDateString("en-CA", {
            timeZone: "Asia/Kolkata",
          }) !== value
        ) {
          throw new Error(`Invalid ${label} ${type} date.`);
        }

        return date;
      };

      if (from) range.gte = parseDate(from, "start");

      if (to) {
        const endDate = parseDate(to, "end");
        endDate.setTime(endDate.getTime() + 24 * 60 * 60 * 1000);
        range.lt = endDate;
      }

      return Object.keys(range).length ? range : undefined;
    };

    // ---------------- SINGLE DEPARTMENT ----------------

    if (id) {
      const departmentId = id.trim();

      if (!isValidUUID(departmentId)) {
        return NextResponse.json(
          { success: false, message: "Valid department ID is required." },
          { status: 400 },
        );
      }

      const department = await prisma.department.findUnique({
        where: { id: departmentId },
        include: departmentInclude,
      });

      if (!department) {
        return NextResponse.json(
          { success: false, message: "Department not found." },
          { status: 404 },
        );
      }

      const [data] = await attachUserNames([department]);

      return NextResponse.json({ success: true, data });
    }

    // ---------------- WHERE ----------------

    const where = {};

    if (query) {
      const matchingCustomFieldRows = await prisma.$queryRaw`
        SELECT d."id"
        FROM "Department" AS d
        WHERE d."customFields" IS NOT NULL
          AND CAST(d."customFields" AS TEXT) ILIKE ${`%${query}%`}
      `;

      const matchingCustomFieldIds = matchingCustomFieldRows.map(
        (row) => row.id,
      );

      where.OR = [
        { name: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
        { departmentEmail: { contains: query, mode: "insensitive" } },
        { departmentMobile: { contains: query, mode: "insensitive" } },
        { departmentWhatsapp: { contains: query, mode: "insensitive" } },
        { id: { in: matchingCustomFieldIds } },
      ];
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

    if (description) {
      where.description = { contains: description, mode: "insensitive" };
    }
    if (departmentEmail) {
      where.departmentEmail = { contains: departmentEmail, mode: "insensitive" };
    }
    if (departmentMobile) {
      where.departmentMobile = { contains: departmentMobile, mode: "insensitive" };
    }
    if (departmentWhatsapp) {
      where.departmentWhatsapp = {
        contains: departmentWhatsapp,
        mode: "insensitive",
      };
    }
    if (roleId) {
      where.roles = { some: { id: roleId } };
    }
    if (staffId) {
      where.staff = {
        some: {
          OR: [{ id: staffId }, { userId: staffId }],
        },
      };
    }
    if (parentId) {
      if (parentId === "root" || parentId === "none") {
        where.parentId = null;
      } else if (isValidUUID(parentId)) {
        where.parentId = parentId;
      }
    }
    if (assignedUserId) {
      where.assignedUserIds = { has: assignedUserId };
    }
    if (status === "active") {
      where.status = true;
    } else if (status === "inactive") {
      where.status = false;
    }
    if (isDefault === "true" || isDefault === "false") {
      where.isDefault = isDefault === "true";
    }
    if (
      enableNameInTicketSection === "true" ||
      enableNameInTicketSection === "false"
    ) {
      where.enableNameInTicketSection =
        enableNameInTicketSection === "true";
    }

    const createdAtRange = getDateRange(createdFrom, createdTo, "created");
    if (createdAtRange) where.createdAt = createdAtRange;

    const updatedAtRange = getDateRange(updatedFrom, updatedTo, "updated");
    if (updatedAtRange) where.updatedAt = updatedAtRange;

    // ---------------- SORT ----------------

    const allowedSortFields = [
      "id",
      "name",
      "description",
      "parentId",
      "departmentEmail",
      "departmentMobile",
      "departmentWhatsapp",
      "status",
      "isDefault",
      "enableNameInTicketSection",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort) ? sort : "name";

    const orderBy = { [sortField]: dir };

    // ---------------- FETCH ----------------

    const [total, departments] = await Promise.all([
      prisma.department.count({ where }),

      prisma.department.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: departmentInclude,
      }),
    ]);

    const data = await attachUserNames(departments);

    return NextResponse.json({
      success: true,
      data,

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },

      filters: {
        query,
        description,
        departmentEmail,
        departmentMobile,
        departmentWhatsapp,
        roleId,
        staffId,
        parentId,
        assignedUserId,
        status,
        isDefault,
        enableNameInTicketSection,
        createdBy: createdByIds,
        updatedBy: updatedByIds,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
      },

      sorting: { sort: sortField, dir },
    });
  } catch (error) {
    console.error("GET DEPARTMENT ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch departments.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// POST - CREATE DEPARTMENT
// ======================================================

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("department");
    if (accessError) return accessError;

    const body = await request.json();

    const parsed = await parseDepartmentBody(body);

    if (parsed.error) {
      return NextResponse.json(
        { success: false, message: parsed.error },
        { status: 400 },
      );
    }

    const { data, roleIds, staffIds } = parsed;

    const user = await getAuthenticatedUser();

    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    // DUPLICATE NAME
    const existingDepartment = await prisma.department.findFirst({
      where: { name: { equals: data.name, mode: "insensitive" } },
    });

    if (existingDepartment) {
      return NextResponse.json(
        {
          success: false,
          message: "A department with this name already exists.",
        },
        { status: 409 },
      );
    }

    const customFields = normalizeCustomFields(body.customFields);

    // CREATE (only one default department allowed)
    const department = await prisma.$transaction(async (tx) => {
      if (data.parentId) {
        const parentValidation = await validateParentDepartment(tx, data.parentId);
        if (!parentValidation.valid) {
          throw new Error(parentValidation.message);
        }
      }

      if (data.isDefault) {
        await tx.department.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.department.create({
        data: {
          ...data,
          ...(customFields !== undefined && { customFields }),

          roles: { connect: roleIds.map((roleId) => ({ id: roleId })) },
          staff: { connect: staffIds.map((staffId) => ({ id: staffId })) },

          createby: String(user.id),
          lastSyncAt: new Date(),
        },
        include: departmentInclude,
      });
    });

    const [enrichedDepartment] = await attachUserNames([department]);

    await systemLog({
      event: "create",
      userId: String(user.id),
      entityId: String(department.id),
      entityType: "hr.department",
      referenceCode: generateReferenceCode(),
      description: `Department created: ${department.name}`,
      ipAddress:
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        null,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Department created successfully.",
        data: enrichedDepartment,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("CREATE DEPARTMENT ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to create department.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PUT - UPDATE DEPARTMENT
// ======================================================

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("department");
    if (accessError) return accessError;

    const body = await request.json();

    const id = String(body.id || "").trim();

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { success: false, message: "Valid department ID is required." },
        { status: 400 },
      );
    }

    const parsed = await parseDepartmentBody(body, { isUpdate: true });

    if (parsed.error) {
      return NextResponse.json(
        { success: false, message: parsed.error },
        { status: 400 },
      );
    }

    const { data, roleIds, staffIds } = parsed;

    const user = await getAuthenticatedUser();

    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existingDepartment = await prisma.department.findUnique({
      where: { id },
    });

    if (!existingDepartment) {
      return NextResponse.json(
        { success: false, message: "Department not found." },
        { status: 404 },
      );
    }

    // DUPLICATE NAME
    const duplicate = await prisma.department.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        NOT: { id },
      },
    });

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: "Another department with this name already exists.",
        },
        { status: 409 },
      );
    }

    const updateData = {
      ...data,
      updateby: String(user.id),
      lastSyncAt: new Date(),
    };

    if (hasKey(body, "customFields")) {
      updateData.customFields = normalizeCustomFields(body.customFields);
    }

    // `set` replaces the whole relation, so removed roles/staff are disconnected
    if (roleIds !== undefined) {
      updateData.roles = { set: roleIds.map((roleId) => ({ id: roleId })) };
    }

    if (staffIds !== undefined) {
      updateData.staff = {
        set: staffIds.map((staffId) => ({ id: staffId })),
      };
    }

    const department = await prisma.$transaction(async (tx) => {
      if (hasKey(body, "parentId")) {
        const parentValidation = await validateParentDepartment(
          tx,
          data.parentId,
          id,
        );
        if (!parentValidation.valid) {
          throw new Error(parentValidation.message);
        }
      }

      if (data.isDefault) {
        await tx.department.updateMany({
          where: { isDefault: true, NOT: { id } },
          data: { isDefault: false },
        });
      }

      return tx.department.update({
        where: { id },
        data: updateData,
        include: departmentInclude,
      });
    });

    const [enrichedDepartment] = await attachUserNames([department]);

    await systemLog({
      event: "update",
      userId: String(user.id),
      entityId: String(department.id),
      entityType: "hr.department",
      referenceCode: generateReferenceCode(),
      description: `Department updated: ${department.name}`,
      ipAddress:
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        null,
    });

    return NextResponse.json({
      success: true,
      message: "Department updated successfully.",
      data: enrichedDepartment,
    });
  } catch (error) {
    console.error("UPDATE DEPARTMENT ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update department.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// PATCH - UPDATE DEPARTMENT STATUS (SINGLE / BULK)
// ======================================================

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("department");
    if (accessError) return accessError;

    const body = await request.json();

    if (typeof body.status !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "A valid status (true or false) is required.",
        },
        { status: 400 },
      );
    }

    const rawIds = Array.isArray(body.ids)
      ? body.ids
      : body.id !== undefined && body.id !== null
        ? [body.id]
        : [];

    const ids = [
      ...new Set(
        rawIds
          .map((value) => String(value).trim())
          .filter(isValidUUID),
      ),
    ];

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one valid department ID is required.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();

    if (!user?.id) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Please log in again." },
        { status: 401 },
      );
    }

    const existingDepartments = await prisma.department.findMany({
      where: {
        id: { in: ids },
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (!existingDepartments.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No departments were found.",
        },
        { status: 404 },
      );
    }

    const updateResult = await prisma.department.updateMany({
      where: {
        id: { in: existingDepartments.map((item) => item.id) },
      },
      data: {
        status: body.status,
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    for (const item of existingDepartments) {
      await systemLog({
        event: "update",
        userId: String(user.id),
        entityId: String(item.id),
        entityType: "hr.department",
        referenceCode: generateReferenceCode(),
        description: `Department marked ${body.status ? "active" : "inactive"}: ${item.name}`,
        ipAddress:
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          null,
      });
    }

    return NextResponse.json({
      success: true,
      message: `Department(s) marked ${body.status ? "active" : "inactive"}.`,
      count: updateResult.count,
      sync: true,
    });
  } catch (error) {
    console.error("UPDATE DEPARTMENT STATUS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update department status.",
      },
      { status: 500 },
    );
  }
}

// ======================================================
// DELETE - DELETE DEPARTMENT(S)
// Supports ?id=... and JSON { id } / { ids: [] }.
// ======================================================

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("department");
    if (accessError) return accessError;

    const { searchParams } = new URL(request.url);
    const queryId = searchParams.get("id");

    let body = {};
    try {
      const rawBody = await request.text();
      if (rawBody) {
        body = JSON.parse(rawBody);
      }
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid JSON request body.",
        },
        { status: 400 },
      );
    }

    const rawIds = [
      ...(Array.isArray(body?.ids) ? body.ids : []),
      ...(body?.id !== undefined && body?.id !== null ? [body.id] : []),
      ...(queryId !== null ? [queryId] : []),
    ];

    const ids = [
      ...new Set(
        rawIds
          .map((value) => String(value).trim())
          .filter(isValidUUID),
      ),
    ];

    if (!ids.length) {
      return NextResponse.json(
        {
          success: false,
          message: "Valid department ID is required.",
        },
        { status: 400 },
      );
    }

    const existingDepartments = await prisma.department.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });

    if (existingDepartments.length !== ids.length) {
      return NextResponse.json(
        {
          success: false,
          message:
            ids.length === 1
              ? "Department not found."
              : "One or more departments were not found.",
        },
        { status: 404 },
      );
    }
    const departmentIdStrings = existingDepartments.map((department) =>
      String(department.id),
    );

    // Production.departmentIds is a String[], so match with hasSome
    const productions = await prisma.production.findMany({
      where: {
        deletedAt: null,
        departmentIds: { hasSome: departmentIdStrings },
      },
      select: { departmentIds: true },
    });

    if (productions.length > 0) {
      const usedIds = new Set(
        productions.flatMap((production) => production.departmentIds),
      );

      const usedDepartments = existingDepartments
        .filter((department) => usedIds.has(String(department.id)))
        .map((department) => department.name);

      return NextResponse.json(
        {
          success: false,
          message:
            usedDepartments.length === 1
              ? `Cannot delete department because it is already used in Production. Please remove or update the associated Production first.`
              : `Cannot delete department because it is already used in Production. Please remove or update the associated Production first: ${usedDepartments
                .map((name) => `"${name}"`)
                .join(", ")}.`,
          usedDepartments,
        },
        { status: 409 },
      );
    }
    const deleteResult = await prisma.department.deleteMany({
      where: { id: { in: existingDepartments.map((item) => item.id) } },
    });

    const user = await getAuthenticatedUser();

    for (const department of existingDepartments) {
      await systemLog({
        event: "delete",
        userId: user?.id ? String(user.id) : null,
        entityId: String(department.id),
        entityType: "hr.department",
        referenceCode: generateReferenceCode(),
        description: `Department deleted: ${department.name}`,
        ipAddress:
          request.headers
            .get("x-forwarded-for")
            ?.split(",")[0]
            ?.trim() || null,
      });
    }

    return NextResponse.json({
      success: true,
      message:
        deleteResult.count === 1
          ? "Department deleted successfully."
          : `${deleteResult.count} department(s) deleted successfully.`,
      count: deleteResult.count,
      deletedCount: deleteResult.count,
      deletedIds: existingDepartments.map((item) => item.id),
    });
  } catch (error) {
    console.error("DELETE DEPARTMENT ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to delete department.",
      },
      { status: 500 },
    );
  }
}
