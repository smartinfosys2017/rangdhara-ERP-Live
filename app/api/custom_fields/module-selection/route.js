
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

const ALLOWED_MODULES = ["brand_manufacturer", "item_group", "location", "issue_receipt", "unit", "item_master","item_rate", "machine-master", "transaction_type", "product_type"];

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const moduleKey = String(searchParams.get("moduleKey") || "")
            .trim()
            .toLowerCase();

        if (!ALLOWED_MODULES.includes(moduleKey)) {
            return NextResponse.json(
                { success: false, message: "Invalid moduleKey." },
                { status: 400 },
            );
        }

        const selection = await prisma.customFieldModuleSelection.findUnique({
            where: { moduleKey },
        });

        return NextResponse.json({
            success: true,
            data: selection?.selectedFields || [],
        });
    } catch (error) {
        console.error("CUSTOM FIELD MODULE GET ERROR:", error);

        return NextResponse.json(
            { success: false, message: "Failed to load selected custom fields." },
            { status: 500 },
        );
    }
}

export async function PUT(request) {
    try {
        const body = await request.json();

        const moduleKey = String(body.moduleKey || "")
            .trim()
            .toLowerCase();

        const selectedFields = Array.isArray(body.selectedFields)
            ? [...new Set(body.selectedFields.map(String).filter(Boolean))]
            : [];

        if (!ALLOWED_MODULES.includes(moduleKey)) {
            return NextResponse.json(
                { success: false, message: "Invalid moduleKey." },
                { status: 400 },
            );
        }

        // Only save active custom fields belonging to inventory.
        const validFields = await prisma.customField.findMany({
            where: {
                fieldto: "inventory",
                slug: { in: selectedFields },
                disabled: false,
                deletedAt: null,
            },
            select: { slug: true },
        });

        const validSlugs = validFields.map((field) => field.slug);

        if (validSlugs.length !== selectedFields.length) {
            return NextResponse.json(
                {
                    success: false,
                    message: "One or more selected custom fields are invalid.",
                },
                { status: 400 },
            );
        }

        const selection = await prisma.customFieldModuleSelection.upsert({
            where: { moduleKey },
            create: {
                moduleKey,
                selectedFields: validSlugs,
            },
            update: {
                selectedFields: validSlugs,
            },
        });

        return NextResponse.json({
            success: true,
            message: "Custom field selection saved successfully.",
            data: selection.selectedFields,
        });
    } catch (error) {
        console.error("CUSTOM FIELD MODULE PUT ERROR:", error);

        return NextResponse.json(
            { success: false, message: "Failed to save custom field selection." },
            { status: 500 },
        );
    }
}
