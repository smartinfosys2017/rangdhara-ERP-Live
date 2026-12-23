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
            list
                .map((email) => String(email).trim())
                .filter(Boolean)
        ),
    ];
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
            filters = {},
            visibleColumns,
            columnLabels = {},
        } = body;

        // Support both recipients and to.
        const recipientEmails = normalizeRecipients(
            recipients ?? to
        );

        if (recipientEmails.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "Please provide at least one recipient email address.",
                },
                { status: 400 }
            );
        }

        const invalidEmails = recipientEmails.filter(
            (email) =>
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        );

        if (invalidEmails.length > 0) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "One or more recipient email addresses are invalid.",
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
                    !["string", "number"].includes(typeof id)
            )
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "selectedIds must be an array of Item Condition IDs.",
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
            !Array.isArray(visibleColumns)
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "visibleColumns must be an array.",
                },
                { status: 400 }
            );
        }

        // 3. Read filters
        const query = String(filters?.query ?? "").trim();

        const status = String(filters?.status ?? "all")
            .trim()
            .toLowerCase();

        let createdFrom;
        let createdTo;
        let updatedFrom;
        let updatedTo;

        try {
            createdFrom = parseDate(
                filters?.createdFrom,
                "createdFrom"
            );

            createdTo = endOfDateExclusive(
                filters?.createdTo,
                "createdTo"
            );

            updatedFrom = parseDate(
                filters?.updatedFrom,
                "updatedFrom"
            );

            updatedTo = endOfDateExclusive(
                filters?.updatedTo,
                "updatedTo"
            );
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
                    message:
                        "Status must be all, active, or inactive.",
                },
                { status: 400 }
            );
        }

        // 4. Build Prisma filters
        const where = {
            deletedAt: null,
        };

        if (query) {
            where.OR = [
                {
                    ProductType: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    Description: {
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

        // 5. Fetch Item Conditions
        const productTypes = await prisma.ptoductType.findMany({
            where,
            orderBy: {
                createdAt: "desc",
            },
            select: {
                id: true,
                ProductType: true,
                Description: true,
                status: true,
                isDefault: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (productTypes.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "No Item Conditions match the selected IDs and filters.",
                },
                { status: 404 }
            );
        }

        // 6. Define export columns
        const exportColumnDefinitions = {
            id: {
                label: "ID",
                value: (item) => item.id,
                width: 18,
            },

            ProductType: {
                label: "Item Condition",
                value: (item) => item.ProductType ?? "",
                width: 30,
            },

            Description: {
                label: "Description",
                value: (item) => item.Description ?? "",
                width: 45,
            },

            status: {
                label: "Status",
                value: (item) =>
                    item.status ? "Active" : "Inactive",
                width: 16,
            },

            isDefault: {
                label: "Default Item Condition",
                value: (item) =>
                    item.isDefault ? "Yes" : "No",
                width: 26,
            },

            createdAt: {
                label: "Created Date",
                value: (item) => formatDate(item.createdAt),
                width: 24,
            },

            updatedAt: {
                label: "Updated Date",
                value: (item) => formatDate(item.updatedAt),
                width: 24,
            },
        };

        // 7. Resolve selected columns
        const defaultColumnIds = [
            "id",
            "ProductType",
            "Description",
            "status",
            "isDefault",
            "createdAt",
            "updatedAt",
        ];

        const requestedColumnIds = Array.isArray(visibleColumns)
            ? [...new Set(visibleColumns)]
            : defaultColumnIds;

        const exportColumns = requestedColumnIds
            .filter(
                (columnId) =>
                    typeof columnId === "string" &&
                    columnId !== "select" &&
                    columnId !== "actions" &&
                    exportColumnDefinitions[columnId]
            )
            .map((columnId) => {
                const definition =
                    exportColumnDefinitions[columnId];

                return {
                    id: columnId,
                    label:
                        columnLabels?.[columnId] ||
                        definition.label,
                    value: definition.value,
                    width: definition.width,
                };
            });

        if (attachExcel && exportColumns.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "Please select at least one column to export.",
                },
                { status: 400 }
            );
        }

        // 8. Generate Excel attachment using selected columns
        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const rows = productTypes.map((item) => {
                const row = {};

                exportColumns.forEach((column) => {
                    row[column.label] = column.value(item);
                });

                return row;
            });

            const worksheet = XLSX.utils.json_to_sheet(rows, {
                header: exportColumns.map(
                    (column) => column.label
                ),
            });

            worksheet["!cols"] = exportColumns.map(
                (column) => ({
                    wch: column.width || 20,
                })
            );

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Item Conditions"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            const scope = selectedIds.length > 0
                ? "selected"
                : "all";

            fileName = `inventory-item-conditions-${scope}-${new Date()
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

        // 9. Build email content
        const plainMessage = String(message || "").trim();

        const emailText = [
            plainMessage ||
                "Please find the Item Conditions report for your review.",
            "",
            `Total Item Conditions: ${productTypes.length}`,
            attachExcel
                ? `Attachment: ${fileName}`
                : "No Excel attachment included.",
            "",
            "Regards,",
            "Inventory Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(
            plainMessage ||
                "Please find the Item Conditions report for your review."
        ).replace(/\r\n|\r|\n/g, "<br>");

        const emailHtml = `
            <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
                <h2 style="margin-bottom:16px">Item Conditions Report</h2>

                <p>${safeMessage}</p>

                <p>
                    <strong>Total Item Conditions:</strong>
                    ${productTypes.length}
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

        // 10. Send email
        const result = await sendEmail({
            to: recipientEmails.join(", "),
            subject: String(subject).trim(),
            text: emailText,
            html: emailHtml,
            attachments,
        });

        // 11. Return result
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
            productTypeCount: productTypes.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
            exportedColumns: exportColumns.map(
                (column) => column.id
            ),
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
        console.error("[PRODUCT_TYPE_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the Item Conditions report.",
            },
            { status: 500 }
        );
    }
}