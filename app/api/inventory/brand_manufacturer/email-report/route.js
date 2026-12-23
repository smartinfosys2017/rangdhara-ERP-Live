import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

// =======================================================
// HELPERS
// =======================================================

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatDate(value) {
    if (!value) return "";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? ""
        : date.toLocaleString("en-IN");
}

function parseDate(value, fieldName) {
    if (!value) return null;

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid date provided for ${fieldName}.`);
    }

    return date;
}

function endOfDateExclusive(value, fieldName) {
    const date = parseDate(value, fieldName);

    if (!date) return null;

    date.setDate(date.getDate() + 1);

    return date;
}

function normalizeRecipients(input) {
    const list = Array.isArray(input)
        ? input
        : String(input ?? "").split(",");

    return [
        ...new Set(
            list
                .map((email) => String(email).trim())
                .filter(Boolean)
        ),
    ];
}

function parseCustomFields(value) {
    if (!value) return {};

    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);

            return parsed &&
                typeof parsed === "object" &&
                !Array.isArray(parsed)
                ? parsed
                : {};
        } catch {
            return {};
        }
    }

    return typeof value === "object" && !Array.isArray(value)
        ? value
        : {};
}

function formatCustomFieldLabel(key) {
    return String(key)
        .replace(/([A-Z])/g, " $1")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatCellValue(value) {
    if (value === null || value === undefined || value === "") {
        return "-";
    }

    if (typeof value === "boolean") {
        return value ? "Yes" : "No";
    }

    if (Array.isArray(value)) {
        return value.join(", ");
    }

    if (typeof value === "object") {
        return JSON.stringify(value);
    }

    return String(value);
}

const DEFAULT_VISIBLE_COLUMNS = [
    "id",
    "brandName",
    "manufacturerName",
    "websiteURL",
    "description",
    "status",
    "createdAt",
    "createdByName",
    "updatedAt",
    "updatedByName",
];

const DEFAULT_COLUMN_LABELS = {
    id: "ID",
    brandName: "Brand Name",
    manufacturerName: "Manufacturer Name",
    websiteURL: "Website URL",
    description: "Description",
    status: "Status",
    createdAt: "Created Date",
    createdByName: "Created By",
    createby: "Created By",
    createdBy: "Created By",
    updatedAt: "Updated Date",
    updatedByName: "Updated By",
    updateby: "Updated By",
    updatedBy: "Updated By",
};

const SUPPORTED_STANDARD_COLUMNS = new Set(Object.keys(DEFAULT_COLUMN_LABELS));

function getBrandManufacturerColumnValue(item, columnId) {
    switch (columnId) {
        case "id":
            return item?.id || "-";

        case "brandName":
            return item?.brandName || "-";

        case "manufacturerName":
            return item?.manufacturerName || "-";

        case "websiteURL":
            return item?.websiteURL || "-";

        case "description":
            return item?.description || "-";

        case "status":
            return item?.status ? "Active" : "Inactive";

        case "createdAt":
            return formatDate(item?.createdAt) || "-";

        case "createby":
        case "createdBy":
        case "createdByName":
            return item?.createdByName || "-";

        case "updatedAt":
            return formatDate(item?.updatedAt) || "-";

        case "updateby":
        case "updatedBy":
        case "updatedByName":
            return item?.updatedByName || "-";

        default:
            if (columnId?.startsWith("customFields.")) {
                const key = columnId.slice("customFields.".length);

                return formatCellValue(
                    parseCustomFields(item?.customFields)[key]
                );
            }

            return "-";
    }
}

function getVisibleExportColumns(
    visibleColumns,
    columnLabels,
    brandManufacturers
) {
    const customKeys = new Set();

    brandManufacturers.forEach((item) => {
        Object.keys(parseCustomFields(item?.customFields)).forEach((key) => {
            customKeys.add(key);
        });
    });

    const requestedColumns = Array.isArray(visibleColumns)
        ? visibleColumns
        : [
            ...DEFAULT_VISIBLE_COLUMNS,
            ...[...customKeys]
                .sort((a, b) => a.localeCompare(b))
                .map((key) => `customFields.${key}`),
        ];

    const uniqueColumns = [
        ...new Set(requestedColumns.map((id) => String(id).trim())),
    ].filter(
        (id) =>
            id &&
            id !== "select" &&
            id !== "actions" &&
            (SUPPORTED_STANDARD_COLUMNS.has(id) ||
                id.startsWith("customFields."))
    );

    return uniqueColumns.map((id) => ({
        id,
        label:
            String(columnLabels?.[id] ?? "").trim() ||
            DEFAULT_COLUMN_LABELS[id] ||
            (id.startsWith("customFields.")
                ? formatCustomFieldLabel(id.slice("customFields.".length))
                : formatCustomFieldLabel(id)),
    }));
}

// =======================================================
// POST - EMAIL BRAND / MANUFACTURER REPORT
// =======================================================

export async function POST(request) {
    try {
        // 1. AUTHENTICATION

        const user = await getAuthenticatedUser();

        if (!user) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Unauthorized. Please sign in again.",
                },
                { status: 401 }
            );
        }

        // 2. REQUEST BODY

        const body = await request.json();

        const {
            recipients,
            to,
            subject,
            message = "",
            attachExcel = true,
            selectedIds = [],
            filters = {},
            sorting = [],
            sort,
            dir,
            visibleColumns,
            columnLabels = {},
        } = body;

        const allowedSortFields = [
            "id",
            "brandName",
            "manufacturerName",
            "websiteURL",
            "description",
            "status",
            "createdAt",
            "updatedAt",
        ];

        const requestedSort = Array.isArray(sorting) ? sorting[0] : null;
        const requestedSortField = requestedSort?.id || sort;

        const sortField = allowedSortFields.includes(requestedSortField)
            ? requestedSortField
            : "createdAt";

        const sortDirection = requestedSort?.id
            ? requestedSort.desc
                ? "desc"
                : "asc"
            : dir === "asc"
                ? "asc"
                : "desc";

        // Support both recipients and to.
        const recipientEmails = normalizeRecipients(recipients ?? to);

        if (recipientEmails.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Please provide at least one recipient email address.",
                },
                { status: 400 }
            );
        }

        // Validate email addresses.
        const invalidEmails = recipientEmails.filter(
            (email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        );

        if (invalidEmails.length > 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "One or more recipient email addresses are invalid.",
                    invalidEmails,
                },
                { status: 400 }
            );
        }

        if (!String(subject ?? "").trim()) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Email subject is required.",
                },
                { status: 400 }
            );
        }

        // Validate selected IDs.
        if (
            !Array.isArray(selectedIds) ||
            selectedIds.some(
                (id) => typeof id !== "string" || !id.trim()
            )
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "selectedIds must be an array of valid brand/manufacturer IDs.",
                },
                { status: 400 }
            );
        }

        if (typeof attachExcel !== "boolean") {
            return NextResponse.json(
                {
                    success: false,
                    message: "attachExcel must be true or false.",
                },
                { status: 400 }
            );
        }

        if (
            visibleColumns !== undefined &&
            (!Array.isArray(visibleColumns) ||
                visibleColumns.some((column) => typeof column !== "string"))
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "visibleColumns must be an array of column IDs.",
                },
                { status: 400 }
            );
        }

        if (
            columnLabels === null ||
            typeof columnLabels !== "object" ||
            Array.isArray(columnLabels)
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "columnLabels must be an object.",
                },
                { status: 400 }
            );
        }

        // 3. READ FILTERS

        const query = String(filters?.query ?? filters?.search ?? "").trim();

        const status = String(filters?.status ?? "all")
            .trim()
            .toLowerCase();

        const createdBy = String(filters?.createdBy ?? "").trim();
        const updatedBy = String(filters?.updatedBy ?? "").trim();

        let createdFrom;
        let createdTo;
        let updatedFrom;
        let updatedTo;

        try {
            createdFrom = parseDate(filters?.createdFrom, "createdFrom");
            createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");
            updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");
            updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");
        } catch (error) {
            return NextResponse.json(
                {
                    success: false,
                    message: error.message,
                },
                { status: 400 }
            );
        }

        if (createdFrom && createdTo && createdFrom >= createdTo) {
            return NextResponse.json(
                {
                    success: false,
                    message: "The creation date range is invalid.",
                },
                { status: 400 }
            );
        }

        if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
            return NextResponse.json(
                {
                    success: false,
                    message: "The update date range is invalid.",
                },
                { status: 400 }
            );
        }

        if (!["all", "active", "inactive"].includes(status)) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Status must be all, active, or inactive.",
                },
                { status: 400 }
            );
        }

        // 4. BUILD PRISMA FILTERS

        const where = {
            deletedAt: null,
        };

        // Search brand, manufacturer, website, description, and custom fields.
        if (query) {
            const customFieldMatches = await prisma.$queryRaw`
                SELECT DISTINCT
                    bm."id"::text AS "id"
                FROM public."BrandManufacturer" AS bm
                CROSS JOIN LATERAL jsonb_path_query(
                    bm."customFields"::jsonb,
                    '$.**'
                ) AS json_value(value)
                WHERE
                    bm."deletedAt" IS NULL
                    AND bm."customFields" IS NOT NULL
                    AND jsonb_typeof(json_value.value) IN (
                        'string',
                        'number',
                        'boolean'
                    )
                    AND (json_value.value #>> '{}')
                        ILIKE ${`%${query}%`}
            `;

            const customFieldIds = customFieldMatches.map((item) => item.id);

            where.OR = [
                {
                    brandName: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    manufacturerName: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    websiteURL: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    description: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                ...(customFieldIds.length > 0
                    ? [
                        {
                            id: {
                                in: customFieldIds,
                            },
                        },
                    ]
                    : []),
            ];
        }

        // Status filter.
        if (status === "active") {
            where.status = true;
        } else if (status === "inactive") {
            where.status = false;
        }

        // Selected records.
        if (selectedIds.length > 0) {
            where.id = {
                in: selectedIds,
            };
        }

        // Created / Updated by filters.
        if (createdBy) {
            where.createby = createdBy;
        }

        if (updatedBy) {
            where.updateby = updatedBy;
        }

        // Created date filter.
        if (createdFrom || createdTo) {
            where.createdAt = {};

            if (createdFrom) {
                where.createdAt.gte = createdFrom;
            }

            if (createdTo) {
                where.createdAt.lt = createdTo;
            }
        }

        // Updated date filter.
        if (updatedFrom || updatedTo) {
            where.updatedAt = {};

            if (updatedFrom) {
                where.updatedAt.gte = updatedFrom;
            }

            if (updatedTo) {
                where.updatedAt.lt = updatedTo;
            }
        }

        // 5. FETCH BRAND / MANUFACTURER RECORDS

        const records = await prisma.brandManufacturer.findMany({
            where,
            orderBy: {
                [sortField]: sortDirection,
            },
            select: {
                id: true,
                brandName: true,
                manufacturerName: true,
                websiteURL: true,
                description: true,
                status: true,
                customFields: true,
                createby: true,
                updateby: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (records.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "No brand/manufacturer records match the selected IDs and filters.",
                },
                { status: 404 }
            );
        }

        // Resolve user display names for Created By / Updated By.
        const userIds = [
            ...new Set(
                records
                    .flatMap((item) => [item.createby, item.updateby])
                    .filter(Boolean)
                    .map(String)
            ),
        ];

        const users = userIds.length
            ? await prisma.user.findMany({
                where: {
                    id: {
                        in: userIds,
                    },
                },
                select: {
                    id: true,
                    name: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                },
            })
            : [];

        const userNameById = new Map(
            users.map((u) => [
                String(u.id),
                u.name ||
                    [u.firstName, u.lastName].filter(Boolean).join(" ") ||
                    u.email ||
                    "-",
            ])
        );

        const brandManufacturers = records.map((item) => ({
            ...item,
            createdByName: item.createby
                ? userNameById.get(String(item.createby)) || String(item.createby)
                : "-",
            updatedByName: item.updateby
                ? userNameById.get(String(item.updateby)) || String(item.updateby)
                : "-",
        }));

        // 6. GENERATE EXCEL ATTACHMENT

        let attachments = [];
        let fileName = null;
        let exportedColumns = [];

        if (attachExcel) {
            const exportColumns = getVisibleExportColumns(
                visibleColumns,
                columnLabels,
                brandManufacturers
            );

            if (exportColumns.length === 0) {
                return NextResponse.json(
                    {
                        success: false,
                        message: "Please select at least one column to export.",
                    },
                    { status: 400 }
                );
            }

            exportedColumns = exportColumns.map((column) => column.id);

            const headers = exportColumns.map((column) => column.label);

            const rows = brandManufacturers.map((item) =>
                exportColumns.map((column) =>
                    getBrandManufacturerColumnValue(item, column.id)
                )
            );

            const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);

            worksheet["!cols"] = exportColumns.map((column) => ({
                wch: Math.min(
                    Math.max(String(column.label).length + 4, 18),
                    45
                ),
            }));

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Brand Manufacturers"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            const scope = selectedIds.length > 0 ? "selected" : "all";

            fileName = `inventory-brand-manufacturers-${scope}-${new Date()
                .toISOString()
                .slice(0, 10)}.xlsx`;

            attachments = [
                {
                    filename: fileName,
                    content: excelBuffer,
                    contentType:
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                },
            ];
        }

        // 7. BUILD EMAIL CONTENT

        const plainMessage = String(message || "").trim();

        const defaultMessage =
            "Please find the Brand/Manufacturer report for your review.";

        const emailText = [
            plainMessage || defaultMessage,
            "",
            `Total brand/manufacturer records: ${brandManufacturers.length}`,
            attachExcel
                ? `Attachment: ${fileName}`
                : "No Excel attachment included.",
            "",
            "Regards,",
            "Inventory Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(
            plainMessage || defaultMessage
        ).replace(/\r\n|\r|\n/g, "<br>");

        const emailHtml = `
            <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
                <h2 style="margin-bottom:16px">
                    Brand/Manufacturer Report
                </h2>

                <p>${safeMessage}</p>

                <p>
                    <strong>Total brand/manufacturer records:</strong>
                    ${brandManufacturers.length}
                </p>

                <p>
                    ${
                        attachExcel
                            ? "The Excel report is attached to this email."
                            : "No Excel attachment was requested."
                    }
                </p>

                <p>
                    Regards,<br>
                    Inventory Management Team
                </p>
            </div>
        `;

        // 8. SEND EMAIL

        const result = await sendEmail({
            to: recipientEmails.join(", "),
            subject: String(subject).trim(),
            text: emailText,
            html: emailHtml,
            attachments,
        });

        // 9. RESPONSE

        return NextResponse.json({
            success: true,
            message: result.queued
                ? "Email report added to the queue."
                : "Email report sent successfully.",
            status: result.status,
            queued: result.queued,
            sent: result.sent,
            queueId: result.queueId,
            recipients: recipientEmails,
            brandManufacturerCount: brandManufacturers.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
            exportedColumns,
            sorting: {
                sort: sortField,
                dir: sortDirection,
            },
            filters: {
                query,
                status,
                createdFrom: filters?.createdFrom || "",
                createdTo: filters?.createdTo || "",
                updatedFrom: filters?.updatedFrom || "",
                updatedTo: filters?.updatedTo || "",
                createdBy,
                updatedBy,
            },
        });
    } catch (error) {
        console.error("[BRAND_MANUFACTURER_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the brand/manufacturer report.",
            },
            { status: 500 }
        );
    }
}
