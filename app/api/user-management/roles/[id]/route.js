import { NextResponse } from "next/server";

import { getServerSession } from "next-auth/next";
import { getClientIP } from "@/lib/api";
import { isUnique } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { systemLog } from "@/services/system-log";
import { RoleSchema } from "@/app/(protected)/user-management/roles/forms/role-schema";
import authOptions from "@/app/api/auth/[...nextauth]/auth-options";

// GET: Fetch a specific role by ID
export async function GET(request, { params }) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { message: "Unauthorized request" },
        { status: 401 }
      );
    }

    const { id } = await params;

    const role = await prisma.userRole.findUnique({
      where: { id },
      include: {
        permissions: {
          include: {
            permission: true,
          },
        },
        currencyid: true,
        Taxid: true,
      },
    });

    if (!role) {
      return NextResponse.json(
        { message: "Role not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...role,
      permissions: role.permissions.map((item) => item.permission),
      currencyid: role.currencyid.map((item) => String(item.id)),
      Taxid: role.Taxid.map((item) => String(item.id)),
    });
  } catch (error) {
    console.error("Fetch role error:", error);

    return NextResponse.json(
      { message: "Unable to fetch role." },
      { status: 500 }
    );
  }
}


export async function PUT(request, context) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { message: "Unauthorized request" },
        { status: 401 }
      );
    }

    const { id } = await context.params;

    if (!id) {
      return NextResponse.json(
        { message: "Invalid role ID." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsedData = RoleSchema.safeParse(body);

    if (!parsedData.success) {
      return NextResponse.json(
        {
          message: "Invalid input. Please check your data and try again.",
          errors: parsedData.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      name,
      slug,
      description,
      permissions = [],
      currencyid = [],
      Taxid = [],
      status = true,
      parentId = null,
      customFields = {},
    } = parsedData.data;

    // Check existing role
    const existingRole = await prisma.userRole.findUnique({
      where: { id },
    });

    if (!existingRole || existingRole.deletedAt || existingRole.isTrashed) {
      return NextResponse.json(
        { message: "Role not found." },
        { status: 404 }
      );
    }

    // Check duplicate name/slug
    const duplicateRole = await prisma.userRole.findFirst({
      where: {
        id: { not: id },
        deletedAt: null,
        isTrashed: false,
        OR: [{ name }, { slug }],
      },
    });

    if (duplicateRole) {
      return NextResponse.json(
        { message: "Name or slug must be unique." },
        { status: 400 }
      );
    }

    // Prevent selecting itself as parent
    if (parentId === id) {
      return NextResponse.json(
        { message: "A role cannot be its own parent." },
        { status: 400 }
      );
    }

    // Normalize IDs
    const permissionIds = [...new Set(permissions.map(String))];
    const currencyIds = [...new Set(currencyid.map(Number))];
    const taxIds = [...new Set(Taxid.map(Number))];

    // Validate numeric IDs
    if (
      currencyIds.some((item) => !Number.isInteger(item) || item <= 0) ||
      taxIds.some((item) => !Number.isInteger(item) || item <= 0)
    ) {
      return NextResponse.json(
        { message: "Invalid currency or tax ID." },
        { status: 400 }
      );
    }

    const updatedRole = await prisma.$transaction(async (tx) => {
      // Validate parent
      if (parentId) {
        const parent = await tx.userRole.findFirst({
          where: {
            id: parentId,
            deletedAt: null,
            isTrashed: false,
          },
          select: { id: true },
        });

        if (!parent) {
          throw new Error("SELECTED_PARENT_NOT_FOUND");
        }
      }

      // Validate selected currencies exist
      if (currencyIds.length > 0) {
        const existingCurrencies = await tx.currency.findMany({
          where: {
            id: { in: currencyIds },
          },
          select: { id: true },
        });

        if (existingCurrencies.length !== currencyIds.length) {
          throw new Error("CURRENCY_NOT_FOUND");
        }
      }

      // Validate selected taxes exist
      if (taxIds.length > 0) {
        const existingTaxes = await tx.tax.findMany({
          where: {
            id: { in: taxIds },
          },
          select: { id: true },
        });

        if (existingTaxes.length !== taxIds.length) {
          throw new Error("TAX_NOT_FOUND");
        }
      }

      // Update role details and relations
      await tx.userRole.update({
        where: { id },
        data: {
          name,
          slug,
          description: description || null,
          status,
          parentId: parentId || null,
          
          // Audit fields
          updateby: session.user.id,

          // Save custom fields
          customFields: body.customFields ?? {},

          // Replace currency assignments
          currencyid: {
            set: currencyIds.map((currencyId) => ({
              id: currencyId,
            })),
          },

          // Replace tax assignments
          Taxid: {
            set: taxIds.map((taxId) => ({
              id: taxId,
            })),
          },
        },
      });

      // Replace permissions
      await tx.userRolePermission.deleteMany({
        where: { roleId: id },
      });

      if (permissionIds.length > 0) {
        await tx.userRolePermission.createMany({
          data: permissionIds.map((permissionId) => ({
            roleId: id,
            permissionId,
          })),
          skipDuplicates: true,
        });
      }

      // Return updated role
      return tx.userRole.findUnique({
        where: { id },
        include: {
          permissions: {
            include: {
              permission: true,
            },
          },
          currencyid: true,
          Taxid: true,
        },
      });
    });

    return NextResponse.json({
      ...updatedRole,
      permissions: updatedRole.permissions.map(
        (item) => item.permission
      ),
      currencyid: updatedRole.currencyid.map(
        (item) => String(item.id)
      ),
      Taxid: updatedRole.Taxid.map(
        (item) => String(item.id)
      ),
    });
  } catch (error) {
    console.error("Update role error:", error);

    const messages = {
      SELECTED_PARENT_NOT_FOUND:
        "Selected parent role does not exist.",
      CURRENCY_NOT_FOUND:
        "One or more selected currencies do not exist.",
      TAX_NOT_FOUND:
        "One or more selected tax rates do not exist.",
    };

    return NextResponse.json(
      {
        message:
          messages[error.message] ||
          "Oops! Something went wrong. Please try again in a moment.",
      },
      {
        status: messages[error.message] ? 400 : 500,
      }
    );
  }
}

// DELETE: Remove a specific role by ID
export async function DELETE(request, { params }) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { message: "Unauthorized request" },
        { status: 401 }
      );
    }

    const clientIp = getClientIP(request);
    const { id } = await params;

    if (!id) {
      return NextResponse.json(
        { message: "Invalid input." },
        { status: 400 }
      );
    }

    // Check if role exists and is not already deleted
    const role = await prisma.userRole.findFirst({
      where: {
        id,
        deletedAt: null,
        isTrashed: false,
      },
    });

    if (!role) {
      return NextResponse.json(
        { message: "Role not found or already deleted." },
        { status: 404 }
      );
    }

    // Prevent deletion of protected roles
    if (role.isProtected) {
      return NextResponse.json(
        { message: "Cannot delete a protected role." },
        { status: 403 }
      );
    }

    // Check whether role is assigned to users
    const roleAssignedToUsers = await prisma.user.count({
      where: {
        roleId: id,
      },
    });

    if (roleAssignedToUsers > 0) {
      return NextResponse.json(
        {
          message: "Role is assigned to users and cannot be deleted.",
        },
        { status: 403 }
      );
    }

    // Soft delete role
    await prisma.$transaction(async (tx) => {
      await tx.userRole.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          isTrashed: true,
          updateby: session.user.id,
        },
      });

      // Log the event
      await systemLog(
        {
          event: "delete",
          userId: session.user.id,
          entityId: id,
          entityType: "user.role",
          description: "User role moved to trash.",
          ipAddress: clientIp,
        },
        tx
      );
    });

    return NextResponse.json({
      success: true,
      message: "Role moved to trash successfully.",
    });
  } catch (error) {
    console.error("Delete role error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Oops! Something went wrong. Please try again in a moment.",
      },
      { status: 500 }
    );
  }
}
