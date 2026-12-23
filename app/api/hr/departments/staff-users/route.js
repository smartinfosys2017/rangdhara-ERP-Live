import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";

const getDisplayName = (user) =>
  user?.name?.trim() ||
  [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
  user?.email ||
  "Staff user";

export async function GET() {
  try {
    const accessError = await checkMenuAccess("department");
    if (accessError) return accessError;

    const users = await prisma.user.findMany({
      where: {
        isTrashed: false,
        UserRole: {
          slug: {
            equals: "staff",
            mode: "insensitive",
          },
        },
      },
      orderBy: [
        { name: "asc" },
        { firstName: "asc" },
        { lastName: "asc" },
        { email: "asc" },
      ],
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
      },
    });

    const data = users
      .map((user) => ({
        ...user,
        displayName: getDisplayName(user),
      }))
      .sort((a, b) =>
        a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: "base",
        }),
      );

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("GET DEPARTMENT STAFF USERS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch staff users.",
      },
      { status: 500 },
    );
  }
}
