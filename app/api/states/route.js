import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(value || "").trim()
  );
}

// GET /api/states?countryId=<id>&country=<name|iso2|iso3>&query=<search>&limit=500
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const countryIdParam = searchParams.get("countryId")?.trim() || "";
    const countryParam = searchParams.get("country")?.trim() || "";
    const iso2Param = searchParams.get("iso2")?.trim() || "";
    const query = searchParams.get("query")?.trim() || "";
    const limit = Math.min(Math.max(Number(searchParams.get("limit")) || 500, 1), 2000);

    let resolvedCountryId = countryIdParam;

    // Resolve country by name / iso2 / iso3 if countryId is not provided or not a UUID
    if (!resolvedCountryId && (countryParam || iso2Param)) {
      const lookup = iso2Param || countryParam;
      if (isUuid(lookup)) {
        resolvedCountryId = lookup;
      } else {
        const matched = await prisma.country.findFirst({
          where: {
            deletedAt: null,
            OR: [
              { iso2: { equals: lookup, mode: "insensitive" } },
              { iso3: { equals: lookup, mode: "insensitive" } },
              { name: { equals: lookup, mode: "insensitive" } },
            ],
          },
          select: { id: true },
        });
        resolvedCountryId = matched?.id || "";
      }
    }

    // If a country filter was passed but no matching country exists, return empty list
    if ((countryIdParam || countryParam || iso2Param) && !resolvedCountryId) {
      return NextResponse.json({ success: true, data: [] });
    }

    let states = [];

    if (prisma.state && typeof prisma.state.findMany === "function") {
      states = await prisma.state.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          ...(resolvedCountryId ? { countryId: resolvedCountryId } : {}),
          ...(query
            ? {
                OR: [
                  { name: { contains: query, mode: "insensitive" } },
                  { code: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          name: true,
          code: true,
          countryId: true,
        },
        orderBy: { name: "asc" },
        take: limit,
      });
    } else {
      // Safe SQL fallback in case the running dev server has a pre-migration Prisma singleton
      const conditions = [`"deletedAt" IS NULL`, `"isActive" = true`];
      const params = [];

      if (resolvedCountryId) {
        params.push(resolvedCountryId);
        conditions.push(`"countryId" = $${params.length}`);
      }
      if (query) {
        params.push(`%${query}%`);
        conditions.push(
          `("name" ILIKE $${params.length} OR COALESCE("code", '') ILIKE $${params.length})`
        );
      }
      params.push(limit);
      const sql = `SELECT "id", "name", "code", "countryId" FROM "states" WHERE ${conditions.join(
        " AND "
      )} ORDER BY "name" ASC LIMIT $${params.length}`;
      states = await prisma.$queryRawUnsafe(sql, ...params);
    }

    return NextResponse.json({
      success: true,
      data: states,
    });
  } catch (error) {
    console.error("GET STATES ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch states.",
      },
      { status: 500 }
    );
  }
}
