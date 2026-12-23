
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { getClientIP } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcrypt";
import { systemLog } from "@/services/system-log";
import { UserAddSchema } from "@/app/(protected)/user-management/users/forms/user-add-schema";
import authOptions from "@/app/api/auth/[...nextauth]/auth-options";

import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

// ---------------------------------------------------
// GET USERS - SEARCH + ADVANCED FILTERS
// ---------------------------------------------------

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);

    const page = Math.max(
      1,
      parseInt(searchParams.get("page") || "1", 10) || 1
    );

    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get("limit") || "10", 10) || 10)
    );

    // Search and basic filters
    const query = searchParams.get("query")?.trim() || "";
    const statusParam = searchParams.get("status");

    const status =
      statusParam && statusParam !== "all"
        ? statusParam.toUpperCase()
        : null;
    const roleId = searchParams.get("roleId");

    // Advanced date filters
    const createdFrom = searchParams.get("createdFrom");
    const createdTo = searchParams.get("createdTo");
    const updatedFrom = searchParams.get("updatedFrom");
    const updatedTo = searchParams.get("updatedTo");

    // Created by / Updated by user IDs
    const createdBy = searchParams.get("createdBy");
    const updatedBy = searchParams.get("updatedBy");

    // Sorting
    const sortField = searchParams.get("sort") || "createdAt";
    const requestedDirection = searchParams.get("dir") || "desc";

    const sortDirection =
      requestedDirection === "desc" || requestedDirection === "des"
        ? "desc"
        : "asc";

    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { message: "Unauthorized request" },
        { status: 401 }
      );
    }

    // Safely parse date values
    const parseDate = (value) => {
      if (!value) return null;

      const date = new Date(value);

      return Number.isNaN(date.getTime()) ? null : date;
    };

    const createdFromDate = parseDate(createdFrom);
    const createdToDate = parseDate(createdTo);
    const updatedFromDate = parseDate(updatedFrom);
    const updatedToDate = parseDate(updatedTo);

    // Use exclusive next-day boundary for "to" dates
    const getNextDay = (date) => {
      if (!date) return null;

      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);

      return nextDay;
    };

    const createdAtFilter = {};
    if (createdFromDate) {
      createdAtFilter.gte = createdFromDate;
    }
    if (createdToDate) {
      createdAtFilter.lt = getNextDay(createdToDate);
    }

    const updatedAtFilter = {};
    if (updatedFromDate) {
      updatedAtFilter.gte = updatedFromDate;
    }
    if (updatedToDate) {
      updatedAtFilter.lt = getNextDay(updatedToDate);
    }

    const conditions = [];

    // Status filter
    if (status) {
      conditions.push({ status });
    }

    // Role filter
    if (roleId && roleId !== "all") {
      conditions.push({ roleId });
    }

    // Search filter
    if (query) {
      conditions.push({
        OR: [
          {
            name: {
              contains: query,
              mode: "insensitive",
            },
          },
          {
            firstName: {
              contains: query,
              mode: "insensitive",
            },
          },
          {
            lastName: {
              contains: query,
              mode: "insensitive",
            },
          },
          {
            email: {
              contains: query,
              mode: "insensitive",
            },
          },
        ],
      });
    }

    // Created date filter
    if (Object.keys(createdAtFilter).length > 0) {
      conditions.push({ createdAt: createdAtFilter });
    }

    // Updated date filter
    if (Object.keys(updatedAtFilter).length > 0) {
      conditions.push({ updatedAt: updatedAtFilter });
    }

    // Created by filter
    if (createdBy && createdBy !== "all") {
      conditions.push({ createby: createdBy });
    }

    // Updated by filter
    if (updatedBy && updatedBy !== "all") {
      conditions.push({ updateby: updatedBy });
    }

    const where = {
      AND: conditions,
    };

    // Whitelist supported sorting fields
    const sortMap = {
      name: { name: sortDirection },
      email: { email: sortDirection },
      role_name: {
        UserRole: { name: sortDirection },
      },
      status: { status: sortDirection },
      createdAt: { createdAt: sortDirection },
      updatedAt: { updatedAt: sortDirection },
      lastSignInAt: { lastSignInAt: sortDirection },
    };

    const orderBy = sortMap[sortField] || {
      createdAt: sortDirection,
    };

    const [totalCount, users] = await Promise.all([
      prisma.user.count({ where }),

      prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy,
        select: {
          id: true,
          isTrashed: true,
          avatar: true,
          name: true,
          firstName: true,
          lastName: true,
          country: true,
          email: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          lastSignInAt: true,
          createby: true,
          updateby: true,
          customFields: true,
          customer: {
            select: {
              id: true,
              company: true,
            },
          },
          UserRole: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
    ]);

    // ---------------------------------------------------
    // FETCH CREATED BY / UPDATED BY USER DETAILS
    // ---------------------------------------------------

    const userIds = [
      ...new Set(
        users
          .flatMap((user) => [
            user.createby,
            user.updateby,
          ])
          .filter(Boolean)
          .map(String)
      ),
    ];

    const auditUsers = userIds.length
      ? await prisma.user.findMany({
        where: {
          id: {
            in: userIds,
          },
        },
        select: {
          id: true,
          name: true,
        },
      })
      : [];

    const userMap = new Map(
      auditUsers.map((user) => [
        String(user.id),
        user.name || "-",
      ])
    );

    // ---------------------------------------------------
    // FORMAT USER DATA
    // ---------------------------------------------------

    const formattedUsers = users.map(({ UserRole, customer, customFields, ...user }) => {
      const meta =
        customFields && typeof customFields === "object" && !Array.isArray(customFields)
          ? customFields
          : {};
      return {
        ...user,

        // Role details
        role: UserRole,

        // Linked company name (from Customer/Vendor or saved customFields)
        companyName: customer?.company || meta.companyName || "-",

        // Created / Updated user names
        createdByName: userMap.get(String(user.createby)) || "-",
        updatedByName: userMap.get(String(user.updateby)) || "-",
      };
    });

    return NextResponse.json({
      success: true,
      message: "Users fetched successfully.",
      data: formattedUsers,
      pagination: {
        total: totalCount,
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit),
      },
      empty: totalCount === 0,
    });
  } catch (error) {
    console.error("GET users API error:", error);

    return NextResponse.json(
      {
        message: "Unable to fetch users.",
        ...(process.env.NODE_ENV === "development"
          ? {
            error:
              error instanceof Error
                ? error.message
                : String(error),
          }
          : {}),
      },
      { status: 500 }
    );
  }
}

// ---------------------------------------------------
// POST - CREATE USER
// ---------------------------------------------------

export async function POST(request) {
  let uploadedAvatarPath = null;

  try {
    // ---------------------------------------------------
    // VALIDATE SESSION
    // ---------------------------------------------------

    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { message: "Unauthorized request" },
        { status: 401 }
      );
    }

    const clientIp = getClientIP(request);

    // ---------------------------------------------------
    // READ FORM DATA
    // ---------------------------------------------------

    const formData = await request.formData();

    const firstName = String(formData.get("firstName") || "").trim();
    const lastName = String(formData.get("lastName") || "").trim();
    const country = String(formData.get("country") || "").trim();
    const email = String(formData.get("email") || "").trim().toLowerCase();
    const password = String(formData.get("password") || "");
    const confirmPassword = String(
      formData.get("confirmPassword") || ""
    );
    const roleId = String(formData.get("roleId") || "").trim();

    const avatarFile = formData.get("avatar");
    const customFields = String(formData.get("customFields") || "").trim();
    // ---------------------------------------------------
    // VALIDATE INPUT
    // ---------------------------------------------------

    const body = {
      firstName,
      lastName,
      country,
      email,
      password,
      confirmPassword,
      roleId,
      avatar: avatarFile,
      customFields,
    };

    const parsedData = UserAddSchema.safeParse(body);

    if (!parsedData.success) {
      return NextResponse.json(
        {
          message: "Invalid input.",
          error: "Invalid input.",
          details: parsedData.error.flatten(),
        },
        { status: 400 }
      );
    }

    // ---------------------------------------------------
    // PASSWORD VALIDATION
    // ---------------------------------------------------

    if (password !== confirmPassword) {
      return NextResponse.json(
        { message: "Passwords do not match." },
        { status: 400 }
      );
    }

    // ---------------------------------------------------
    // PREPARE FULL NAME
    // ---------------------------------------------------

    const fullName = `${firstName} ${lastName}`.trim();

    const normalizedEmail = email;

    // ---------------------------------------------------
    // CHECK EXISTING USER
    // ---------------------------------------------------

    const existingUser = await prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    if (existingUser) {
      return NextResponse.json(
        { message: "Email is already registered." },
        { status: 409 }
      );
    }

    // ---------------------------------------------------
    // CHECK ROLE
    // ---------------------------------------------------

    const existingRole = await prisma.userRole.findUnique({
      where: {
        id: roleId,
      },
    });

    if (
      !existingRole ||
      !existingRole.status ||
      existingRole.isTrashed
    ) {
      return NextResponse.json(
        {
          message:
            "Selected role does not exist or is inactive.",
        },
        { status: 404 }
      );
    }

    const roleSlug = existingRole.slug?.toLowerCase();

    // ---------------------------------------------------
    // VALIDATE AVATAR
    // ---------------------------------------------------

    let avatarPath = null;

    if (
      avatarFile &&
      typeof avatarFile === "object" &&
      typeof avatarFile.arrayBuffer === "function" &&
      avatarFile.size > 0
    ) {
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
      ];

      const maxFileSize = 5 * 1024 * 1024;

      if (!allowedTypes.includes(avatarFile.type)) {
        return NextResponse.json(
          {
            message: "Only JPG, PNG and WEBP images are allowed.",
          },
          { status: 400 }
        );
      }

      if (avatarFile.size > maxFileSize) {
        return NextResponse.json(
          {
            message: "Avatar image must not exceed 5MB.",
          },
          { status: 400 }
        );
      }

      const extensionMap = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
      };

      const fileName = `${randomUUID()}${extensionMap[avatarFile.type]}`;

      const uploadDirectory = path.join(
        process.cwd(),
        "public",
        "uploads",
        "users"
      );

      await mkdir(uploadDirectory, { recursive: true });

      const fileBuffer = Buffer.from(
        await avatarFile.arrayBuffer()
      );

      const filePath = path.join(uploadDirectory, fileName);

      await writeFile(filePath, fileBuffer);

      avatarPath = `/uploads/users/${fileName}`;
      uploadedAvatarPath = filePath;
    }

    // ---------------------------------------------------
    // HASH PASSWORD
    // ---------------------------------------------------

    const hashedPassword = await bcrypt.hash(password, 12);

    // ---------------------------------------------------
    // CREATE USER + CUSTOMER / STAFF
    // ---------------------------------------------------

    const result = await prisma.$transaction(async (tx) => {
      // -----------------------------------------------
      // 1. CREATE USER
      // -----------------------------------------------

      const user = await tx.user.create({
        data: {
          firstName,
          lastName,
          name: fullName,
          country,
          email: normalizedEmail,
          password: hashedPassword,
          avatar: avatarPath,
          status: "ACTIVE",
          roleId,
          createby: session.user.id,
          customFields: customFields ?? {},
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          name: true,
          country: true,
          email: true,
          avatar: true,
          status: true,
          roleId: true,
          createdAt: true,
        },
      });

      let customer = null;
      let staff = null;

      // -----------------------------------------------
      // 2. CUSTOMER ROLE
      // -----------------------------------------------

      if (roleSlug === "customer") {
        customer = await tx.customer.create({
          data: {
            userId: user.id,
            company: fullName,
            email: normalizedEmail,
            active: true,
          },
        });
      }

      // -----------------------------------------------
      // 3. STAFF ROLE
      // -----------------------------------------------

      if (roleSlug === "staff") {
        staff = await tx.staffUser.create({
          data: {
            userId: user.id,
            email: normalizedEmail,
            password: hashedPassword,
            firstName,
            lastName,
            isActive: true,
            sendWelcomeEmail: true,
            isAdministrator: false,
            isNotStaff: false,
          },
        });
      }

      // -----------------------------------------------
      // 4. SYSTEM LOG
      // -----------------------------------------------

      await systemLog(
        {
          event: "create",
          userId: session.user.id,
          entityId: user.id,
          entityType: "user",
          description:
            roleSlug === "customer"
              ? "Customer user added with customer information."
              : roleSlug === "staff"
                ? "Staff user added with staff information."
                : "User added by user.",
          ipAddress: clientIp,
        },
        tx
      );

      return {
        user,
        customer,
        staff,
      };
    });

    // ---------------------------------------------------
    // RESPONSE
    // ---------------------------------------------------

    return NextResponse.json(
      {
        message: "User successfully added.",
        user: result.user,
        customer: result.customer,
        staff: result.staff,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("CREATE USER ERROR:", error);

    if (error?.code === "P2002") {
      return NextResponse.json(
        { message: "Email is already registered." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        message:
          error?.message ||
          "Oops! Something went wrong. Please try again in a moment.",
      },
      { status: 500 }
    );
  }
}