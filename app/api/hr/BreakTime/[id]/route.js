import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { systemLog } from "@/services/system-log";
import { getAuthenticatedUser } from "@/lib/auth-user";

const ENTITY_TYPE = "breakTime";

const getClientIp = (request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

// UPDATE REST/BREAK TIME STATUS
export async function PATCH(request, { params }) {
  try {
    const accessError = await checkMenuAccess("breakTime");
    if (accessError) return accessError;

    const { id } = await params;
    const body = await request.json();

    if (typeof body.status !== "boolean") {
      return NextResponse.json(
        {
          success: false,
          message: "Status must be true or false.",
        },
        { status: 400 },
      );
    }

    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please log in again.",
        },
        { status: 401 },
      );
    }

    const breakTime = await prisma.breakTime.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    });

    if (!breakTime) {
      return NextResponse.json(
        {
          success: false,
          message: "Rest/Break time not found.",
        },
        { status: 404 },
      );
    }

    const updated = await prisma.breakTime.update({
      where: { id },
      data: {
        status: body.status,
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    await systemLog({
      event: "update",
      userId: String(user.id),
      entityId: String(updated.id),
      entityType: ENTITY_TYPE,
      description: `Rest/Break time marked ${
        body.status ? "active" : "inactive"
      }: ${updated.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: `Rest/Break time marked ${
        body.status ? "active" : "inactive"
      }.`,
      data: updated,
      sync: true,
    });
  } catch (error) {
    console.error("BREAK TIME STATUS UPDATE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to update rest/break time status.",
      },
      { status: 500 },
    );
  }
}

// SOFT DELETE REST/BREAK TIME
export async function DELETE(request, { params }) {
  try {
    const accessError = await checkMenuAccess("breakTime");
    if (accessError) return accessError;

    const { id } = await params;
    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized. Please log in again.",
        },
        { status: 401 },
      );
    }

    const breakTime = await prisma.breakTime.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    });

    if (!breakTime) {
      return NextResponse.json(
        {
          success: false,
          message: "Rest/Break time not found.",
        },
        { status: 404 },
      );
    }

    const deleted = await prisma.breakTime.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: false,
        updateby: String(user.id),
        lastSyncAt: new Date(),
      },
    });

    await systemLog({
      event: "delete",
      userId: String(user.id),
      entityId: String(deleted.id),
      entityType: ENTITY_TYPE,
      description: `Rest/Break time deleted: ${deleted.name}`,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      success: true,
      message: "Rest/Break time deleted successfully.",
      sync: true,
    });
  } catch (error) {
    console.error("BREAK TIME DELETE ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to delete rest/break time.",
      },
      { status: 500 },
    );
  }
}
