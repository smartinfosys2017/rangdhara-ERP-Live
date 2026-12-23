import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth-user";

const MODULE_FIELD_MAP = {
  // INVENTORY
  brand_manufacturer: "inventory",
  item_group: "inventory",
  location: "inventory",
  issue_receipt: "inventory",
  unit: "inventory",
  item_master: "inventory",
  item_rate: "inventory",
  "machine-master": "inventory",
  transaction_type: "inventory",
  product_type: "inventory",

  // HUMAN RESOURCE
  department: "human_resource",
  shift: "human_resource",
  "break-time": "human_resource",
  holiday: "human_resource",
  position: "human_resource",
  security: "human_resource",
  "payhead-type": "human_resource",
  payhead: "human_resource",
  "attendance-entry-type": "human_resource",
  "employee-attendance-entry": "human_resource",

  // PRODUCTION
  production: "production",

  // COMPANY
  company: "company",

  // ROLES AND USERS
  roles: "roles",
  users: "users",

  // DOCUMENTS
  documents: "documents",
};

const ROLE_MODULES = ["roles"];

const normalizeSlugs = (list) => [
  ...new Set(
    (Array.isArray(list) ? list : [])
      .map((item) => String(item ?? "").trim())
      .filter(Boolean)
  ),
];

const getModuleKey = (value) =>
  String(value || "").trim().toLowerCase();

const getRoleId = (moduleKey, rawRoleId) => {
  if (!ROLE_MODULES.includes(moduleKey)) return "";

  return String(rawRoleId ?? "").trim();
};

const getSelectionWhere = (moduleKey, roleId) => ({
  moduleKey,
  recordKey: "",
  roleId,
});

const fail = (message, status = 400, extra = {}) =>
  NextResponse.json(
    {
      success: false,
      message,
      ...extra,
    },
    { status }
  );

// ======================================================
// GET - FETCH SELECTED AND REQUIRED CUSTOM FIELDS
// ======================================================

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    const moduleKey = getModuleKey(searchParams.get("moduleKey"));

    if (!Object.prototype.hasOwnProperty.call(MODULE_FIELD_MAP, moduleKey)) {
      return fail("Invalid moduleKey.");
    }

    const roleId = getRoleId(moduleKey, searchParams.get("roleId"));

    if (ROLE_MODULES.includes(moduleKey) && !roleId) {
      return fail("roleId is required.");
    }

    const where = getSelectionWhere(moduleKey, roleId);

    const selection = await prisma.customFieldModuleSelection.findUnique({
      where: {
        moduleKey_recordKey_roleId: where,
      },
      select: {
        selectedFields: true,
        requiredFields: true,
      },
    });

    const selectedFields = selection?.selectedFields || [];
    const requiredFields = (selection?.requiredFields || []).filter((slug) =>
      selectedFields.includes(slug)
    );

    return NextResponse.json({
      success: true,
      message: "Custom field selection fetched successfully.",
      moduleKey,
      roleId,
      moduleField: MODULE_FIELD_MAP[moduleKey],

      // All modules receive the same response structure.
      data: {
        selectedFields,
        requiredFields,
      },
    });
  } catch (error) {
    console.error("CUSTOM FIELD MODULE GET ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to load selected custom fields.",
      },
      { status: 500 }
    );
  }
}

// ======================================================
// PUT - SAVE SELECTED AND REQUIRED CUSTOM FIELDS
// ======================================================

export async function PUT(request) {
  try {
    const body = await request.json();

    const moduleKey = getModuleKey(body.moduleKey);
    const moduleField = MODULE_FIELD_MAP[moduleKey];

    if (!moduleField) {
      return fail("Invalid moduleKey.");
    }

    const roleId = getRoleId(moduleKey, body.roleId);

    if (ROLE_MODULES.includes(moduleKey) && !roleId) {
      return fail("roleId is required.");
    }

    if (!Array.isArray(body.selectedFields)) {
      return fail("selectedFields must be an array.");
    }

    if (
      body.requiredFields !== undefined &&
      !Array.isArray(body.requiredFields)
    ) {
      return fail("requiredFields must be an array.");
    }

    // Preserve the frontend selection order.
    const selectedFields = normalizeSlugs(body.selectedFields);

    // Required fields are supported for EVERY module.
    const requiredFields = normalizeSlugs(body.requiredFields);

    // Required fields must also be selected.
    const invalidRequiredFields = requiredFields.filter(
      (slug) => !selectedFields.includes(slug)
    );

    if (invalidRequiredFields.length > 0) {
      return fail(
        "Required fields must also be selected.",
        400,
        { invalidRequiredFields }
      );
    }

    const user = await getAuthenticatedUser();

    if (!user?.id) {
      return fail("Unauthorized. Please log in again.", 401);
    }

    // Validate selected custom fields against their module category.
    const validFields = selectedFields.length
      ? await prisma.customField.findMany({
          where: {
            fieldto: moduleField,
            slug: { in: selectedFields },
            disabled: false,
            deletedAt: null,
          },
          select: {
            slug: true,
          },
        })
      : [];

    const validSet = new Set(validFields.map((field) => field.slug));

    // Preserve the original selection order.
    const orderedSlugs = selectedFields.filter((slug) =>
      validSet.has(slug)
    );

    if (orderedSlugs.length !== selectedFields.length) {
      return fail(
        "One or more selected custom fields are invalid.",
        400,
        {
          moduleKey,
          moduleField,
          requestedFields: selectedFields,
          validFields: orderedSlugs,
        }
      );
    }

    // Save only required fields that are selected and valid.
    const orderedRequiredFields = requiredFields.filter((slug) =>
      orderedSlugs.includes(slug)
    );

    const where = getSelectionWhere(moduleKey, roleId);

    const selection = await prisma.customFieldModuleSelection.upsert({
      where: {
        moduleKey_recordKey_roleId: where,
      },

      create: {
        ...where,
        selectedFields: orderedSlugs,
        requiredFields: orderedRequiredFields,
        createdBy: String(user.id),
        updatedBy: String(user.id),
      },

      update: {
        selectedFields: orderedSlugs,
        requiredFields: orderedRequiredFields,
        updatedBy: String(user.id),
      },

      select: {
        selectedFields: true,
        requiredFields: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Custom field configuration saved successfully.",
      moduleKey,
      roleId,
      moduleField,
      data: {
        selectedFields: selection.selectedFields,
        requiredFields: selection.requiredFields,
      },
    });
  } catch (error) {
    console.error("CUSTOM FIELD MODULE PUT ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error?.message || "Failed to save custom field configuration.",
      },
      { status: 500 }
    );
  }
}