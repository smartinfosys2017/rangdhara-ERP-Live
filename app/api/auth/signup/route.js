import crypto from "crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import prisma from "@/lib/prisma";
import { verifyRecaptchaToken } from "@/lib/recaptcha";
import { sendTemplateEmail } from "@/lib/email-template";
import { getSignupSchema } from "@/app/(auth)/forms/signup-schema";
import { UserStatus } from "@/app/models/user";

// =====================================================
// GET - PUBLIC SIGNUP OPTIONS (COUNTRIES + DEFAULT ROLE)
// =====================================================

export async function GET() {
  try {
    const [countries, defaultRole] = await Promise.all([
      prisma.country.findMany({
        where: {
          deletedAt: null,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          iso2: true,
        },
        orderBy: {
          name: "asc",
        },
      }),
      prisma.userRole.findFirst({
        where: {
          isDefault: true,
          isTrashed: false,
        },
        select: {
          id: true,
          name: true,
          slug: true,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        countries,
        defaultRole,
      },
    });
  } catch (error) {
    console.error("SIGNUP OPTIONS ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to load signup options.",
      },
      { status: 500 },
    );
  }
}

// =====================================================
// SEND VERIFICATION EMAIL
// =====================================================

async function sendVerificationEmail(user) {
  // Generate secure verification token
  const token = crypto.randomBytes(32).toString("hex");

  // Store verification token
  await prisma.verificationToken.create({
    data: {
      identifier: String(user.id),
      token,
      expires: new Date(Date.now() + 1 * 60 * 60 * 1000),
    },
  });

  // Create verification URL
  const verificationUrl = `${process.env.NEXTAUTH_URL}/verify-email?token=${token}`;

  // Send email using Email Template
  await sendTemplateEmail({
    templateSlug: "signup",
    data: {
      user_name: user.name || [user.firstName, user.lastName].filter(Boolean).join(" "),
      customer_email: user.email,
      email: user.email,
      verification_link: verificationUrl,
    },
  });
}

// =====================================================
// POST - REGISTER USER
// =====================================================

export async function POST(req) {
  try {
    // ==========================================
    // RECAPTCHA
    // ==========================================

    const recaptchaToken = req.headers.get("x-recaptcha-token");

    if (!recaptchaToken) {
      return NextResponse.json(
        {
          message: "reCAPTCHA verification required",
        },
        { status: 400 },
      );
    }

    const isValidToken = await verifyRecaptchaToken(recaptchaToken);

    if (!isValidToken) {
      return NextResponse.json(
        {
          message: "reCAPTCHA verification failed",
        },
        { status: 400 },
      );
    }

    // ==========================================
    // REQUEST BODY & VALIDATION
    // ==========================================

    const body = await req.json();
    const result = getSignupSchema().safeParse(body);

    if (!result.success) {
      const firstIssue = result.error.issues?.[0]?.message;
      return NextResponse.json(
        {
          message:
            firstIssue || "Invalid input. Please check your data and try again.",
        },
        { status: 400 },
      );
    }

    const firstName = result.data.firstName.trim();
    const lastName = result.data.lastName.trim();
    const fullName = `${firstName} ${lastName}`.trim();
    const email = result.data.email.trim().toLowerCase();
    const rawCountry = result.data.country.trim();
    const password = result.data.password;

    // Resolve and validate country from database (stores iso2 matching existing User.country)
    const countryRecord = await prisma.country.findFirst({
      where: {
        deletedAt: null,
        isActive: true,
        OR: [
          { iso2: { equals: rawCountry, mode: "insensitive" } },
          { id: rawCountry },
          { name: { equals: rawCountry, mode: "insensitive" } },
        ],
      },
      select: {
        iso2: true,
        name: true,
      },
    });

    if (!countryRecord) {
      return NextResponse.json(
        {
          message: "Please select a valid country.",
        },
        { status: 400 },
      );
    }

    // ==========================================
    // FIND EXISTING USER
    // ==========================================

    const existingUser = await prisma.user.findUnique({
      where: {
        email,
      },
      include: {
        UserRole: true,
      },
    });

    if (existingUser) {
      if (existingUser.status === UserStatus.INACTIVE) {
        await prisma.verificationToken.deleteMany({
          where: {
            identifier: String(existingUser.id),
          },
        });

        // Send new verification email
        await sendVerificationEmail(existingUser);

        return NextResponse.json(
          {
            message: "Verification email resent. Please check your email.",
          },
          { status: 200 },
        );
      }

      return NextResponse.json(
        {
          message: "Email is already registered.",
        },
        { status: 409 },
      );
    }

    // ==========================================
    // DEFAULT ROLE FROM DATABASE
    // ==========================================

    const defaultRole = await prisma.userRole.findFirst({
      where: {
        isDefault: true,
        isTrashed: false,
      },
    });

    if (!defaultRole) {
      return NextResponse.json(
        {
          message: "Default role not found. Unable to create a new user.",
        },
        { status: 500 },
      );
    }

    // ==========================================
    // CREATE USER (HASHED PASSWORD)
    // ==========================================

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        firstName,
        lastName,
        name: fullName,
        country: countryRecord.iso2,
        email,
        password: hashedPassword,
        status: UserStatus.INACTIVE,
        roleId: defaultRole.id,
      },
      include: {
        UserRole: true,
      },
    });

    // ==========================================
    // SEND VERIFICATION EMAIL
    // ==========================================

    await sendVerificationEmail(user);

    return NextResponse.json(
      {
        message:
          "Registration successful. Check your email to verify your account.",
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("================ SIGNUP CRASH LOG ================");
    console.error(error);
    console.error("==================================================");

    return NextResponse.json(
      {
        message: "Registration failed.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}