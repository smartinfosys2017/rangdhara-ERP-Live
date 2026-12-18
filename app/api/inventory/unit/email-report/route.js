import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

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
            list.map((email) => String(email).trim()).filter(Boolean)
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
    "unitName",
    "abbreviation",
    "status",
    "createdAt",
    "createby",
    "updatedAt",
    "updateby",
];

function getUnitColumnValue(unit, columnId) {
    switch (columnId) {
        case "id":
            return unit?.id || "-";

        case "unitName":
            return unit?.unitName || "-";

        case "abbreviation":
            return unit?.abbreviation || "-";

        case "status":
            return unit?.status ? "Active" : "Inactive";

        case "createdAt":
            return formatDate(unit?.createdAt) || "-";

        case "createby":
        case "createdByName":
            return unit?.createdByName ||
                unit?.createdBy?.name ||
                "-";

        case "updatedAt":
            return formatDate(unit?.updatedAt) || "-";

        case "updateby":
        case "updatedByName":
            return unit?.updatedByName ||
                unit?.updatedBy?.name ||
                "-";

        default:
            if (columnId?.startsWith("customFields.")) {
                const key = columnId.slice("customFields.".length);

                return formatCellValue(
                    parseCustomFields(unit?.customFields)[key]
                );
            }

            return "-";
    }
}

function getVisibleExportColumns(
    visibleColumns,
    columnLabels,
    units
) {
    const requestedColumns =
        Array.isArray(visibleColumns) && visibleColumns.length > 0
            ? visibleColumns
            : DEFAULT_VISIBLE_COLUMNS;

    const allowedColumns = new Set(DEFAULT_VISIBLE_COLUMNS);

    const customKeys = new Set();

    units.forEach((unit) => {
        Object.keys(
            parseCustomFields(unit?.customFields)
        ).forEach((key) => {
            customKeys.add(key);
        });
    });

    customKeys.forEach((key) => {
        allowedColumns.add(`customFields.${key}`);
    });

    const uniqueColumns = [
        ...new Set(
            requestedColumns.map((id) => String(id))
        ),
    ].filter((id) => allowedColumns.has(id));

    return uniqueColumns.map((id) => ({
        id,
        label:
            String(columnLabels?.[id] ?? "").trim() ||
            (id.startsWith("customFields.")
                ? formatCustomFieldLabel(
                    id.slice("customFields.".length)
                )
                : formatCustomFieldLabel(id)),
    }));
}

export async function POST(request) {
    try {
        // 1. Authentication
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

        // 2. Request body
        const body = await request.json();

        const {
            recipients,
            to,
            subject,
            message = "",
            attachExcel = true,
            selectedIds = [],
            visibleColumns = [],
            columnLabels = {},
            filters = {},
        } = body;

        const recipientEmails = normalizeRecipients(
            recipients ?? to
        );

        if (recipientEmails.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Please provide at least one recipient email address.",
                },
                { status: 400 }
            );
        }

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

        if (
            !Array.isArray(selectedIds) ||
            selectedIds.some(
                (id) =>
                    id === null ||
                    id === undefined ||
                    typeof id !== "string"
            )
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "selectedIds must be an array of unit IDs.",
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

        if (!Array.isArray(visibleColumns)) {
            return NextResponse.json(
                {
                    success: false,
                    message: "visibleColumns must be an array.",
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

        // 3. Read filters
        const query = String(filters?.query ?? "").trim();

        const status = String(filters?.status ?? "all")
            .trim()
            .toLowerCase();

        const createdFrom = parseDate(
            filters?.createdFrom,
            "createdFrom"
        );

        const createdTo = endOfDateExclusive(
            filters?.createdTo,
            "createdTo"
        );

        const updatedFrom = parseDate(
            filters?.updatedFrom,
            "updatedFrom"
        );

        const updatedTo = endOfDateExclusive(
            filters?.updatedTo,
            "updatedTo"
        );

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

        // 4. Build Prisma filters
        const where = {};

        if (query) {
            where.OR = [
                {
                    unitName: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    abbreviation: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
            ];
        }

        if (status === "active") {
            where.status = true;
        } else if (status === "inactive") {
            where.status = false;
        }

        if (selectedIds.length > 0) {
            where.id = {
                in: selectedIds,
            };
        }

        if (createdFrom || createdTo) {
            where.createdAt = {};

            if (createdFrom) {
                where.createdAt.gte = createdFrom;
            }

            if (createdTo) {
                where.createdAt.lt = createdTo;
            }
        }

        if (updatedFrom || updatedTo) {
            where.updatedAt = {};

            if (updatedFrom) {
                where.updatedAt.gte = updatedFrom;
            }

            if (updatedTo) {
                where.updatedAt.lt = updatedTo;
            }
        }

        // 5. Fetch Units
        const units = await prisma.unit.findMany({
            where,
            orderBy: {
                createdAt: "desc",
            },
        });

        if (units.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No units match the selected IDs and filters.",
                },
                { status: 404 }
            );
        }

        // 6. Generate Excel attachment
        let attachments = [];
        let fileName = null;
        let exportedColumns = [];

        if (attachExcel) {
            const exportColumns = getVisibleExportColumns(
                visibleColumns,
                columnLabels,
                units
            );

            exportedColumns = exportColumns.map(
                (column) => column.id
            );

            const headers = exportColumns.map(
                (column) => column.label
            );

            const rows = units.map((unit) =>
                exportColumns.map((column) =>
                    getUnitColumnValue(unit, column.id)
                )
            );

            const worksheet = XLSX.utils.aoa_to_sheet([
                headers,
                ...rows,
            ]);

            worksheet["!cols"] = exportColumns.map((column) => ({
                wch: Math.min(
                    Math.max(String(column.label).length + 4, 16),
                    45
                ),
            }));

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Units"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            fileName = `inventory-units-${new Date()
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

        // 7. Build email content
        const plainMessage = String(message || "").trim();

        const emailText = [
            plainMessage ||
                "Please find the Unit report for your review.",
            "",
            `Total units: ${units.length}`,
            attachExcel
                ? `Attachment: ${fileName}`
                : "No Excel attachment included.",
            "",
            "Regards,",
            "Inventory Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(
            plainMessage ||
                "Please find the Unit report for your review."
        ).replace(/\r\n|\r|\n/g, "<br>");

        const emailHtml = `
            <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
                <h2 style="margin-bottom:16px">Unit Report</h2>

                <p>${safeMessage}</p>

                <p>
                    <strong>Total units:</strong>
                    ${units.length}
                </p>

                <p>
                    ${
                        attachExcel
                            ? "The Excel report is attached to this email."
                            : "No Excel attachment was requested."
                    }
                </p>

                <p>Regards,<br>Inventory Management Team</p>
            </div>
        `;

        // 8. Send email
        const result = await sendEmail({
            to: recipientEmails.join(", "),
            subject: String(subject).trim(),
            text: emailText,
            html: emailHtml,
            attachments,
        });

        // 9. Return result
        return NextResponse.json({
            success: true,
            message: result.queued
                ? "Unit report added to the queue."
                : "Unit report sent successfully.",
            status: result.status,
            queued: result.queued,
            sent: result.sent,
            queueId: result.queueId,
            recipients: recipientEmails,
            unitCount: units.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
            exportedColumns,
            filters: {
                query,
                status,
                createdFrom: filters?.createdFrom || "",
                createdTo: filters?.createdTo || "",
                updatedFrom: filters?.updatedFrom || "",
                updatedTo: filters?.updatedTo || "",
            },
        });
    } catch (error) {
        console.error("[UNIT_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the Unit report.",
            },
            { status: 500 }
        );
    }
}