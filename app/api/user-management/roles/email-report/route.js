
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

function getRelationNames(items, possibleFields = []) {
    if (!Array.isArray(items)) return "";

    return items
        .map((item) => {
            if (typeof item === "string") return item;

            for (const field of possibleFields) {
                if (item?.[field]) {
                    return String(item[field]);
                }
            }

            return item?.id ? String(item.id) : "";
        })
        .filter(Boolean)
        .join(", ");
}

function getPermissionNames(items) {
    if (!Array.isArray(items)) return "";

    return items
        .map((item) => {
            return (
                item?.permission?.slug ||
                item?.permission?.name ||
                item?.slug ||
                item?.name ||
                item?.permissionId ||
                ""
            );
        })
        .filter(Boolean)
        .join(", ");
}

// =======================================================
// POST - EMAIL ROLE REPORT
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

        // Validate email addresses.

        const invalidEmails = recipientEmails.filter(
            (email) =>
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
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
                (id) =>
                    typeof id !== "string" ||
                    !id.trim()
            )
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "selectedIds must be an array of valid role IDs.",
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

        // 3. READ FILTERS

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

        if (createdFrom && createdTo && createdFrom >= createdTo) {
            return NextResponse.json(
                {
                    success: false,
                    message: "The creation date range is invalid.",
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
            isTrashed: false,
        };

        // Search role name, slug and description.

        if (query) {
            where.OR = [
                {
                    name: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    slug: {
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

        // 5. FETCH ROLES

        const roles = await prisma.userRole.findMany({
            where,
            orderBy: {
                createdAt: "desc",
            },
            include: {
                currencyid: true,
                Taxid: true,
                permissions: true,
            },
        });

        if (roles.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No role records match the selected IDs and filters.",
                },
                { status: 404 }
            );
        }

        // 6. FETCH PARENT ROLE NAMES

        const parentIds = [
            ...new Set(
                roles
                    .map((role) => role.parentId)
                    .filter(Boolean)
            ),
        ];

        const parentRoles = parentIds.length
            ? await prisma.userRole.findMany({
                where: {
                    id: {
                        in: parentIds,
                    },
                },
                select: {
                    id: true,
                    name: true,
                },
            })
            : [];

        const parentRoleMap = new Map(
            parentRoles.map((role) => [
                String(role.id),
                role.name,
            ])
        );

        // 7. PREPARE REPORT DATA

        const reportRows = roles.map((role) => ({
            ID: role.id,
            "Role Name": role.name ?? "",
            Slug: role.slug ?? "",
            Description: role.description ?? "",
            "Parent Role": role.parentId
                ? parentRoleMap.get(String(role.parentId)) || ""
                : "",
            Currencies: getRelationNames(
                role.currencyid,
                ["name", "currencyName", "currencyCode", "code"]
            ),
            "Tax Rates": getRelationNames(
                role.Taxid,
                ["name", "taxName", "taxRate", "rate"]
            ),
            Permissions: getPermissionNames(role.permissions),
            Status: role.status ? "Active" : "Inactive",
            Protected: role.isProtected ? "Yes" : "No",
            Default: role.isDefault ? "Yes" : "No",
            "Created By": role.createdByUserId ?? "",
            "Created Date": formatDate(role.createdAt),
        }));

        // 8. GENERATE EXCEL ATTACHMENT

        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const worksheet = XLSX.utils.json_to_sheet(reportRows);

            worksheet["!cols"] = [
                { wch: 38 },
                { wch: 25 },
                { wch: 25 },
                { wch: 40 },
                { wch: 25 },
                { wch: 35 },
                { wch: 25 },
                { wch: 45 },
                { wch: 16 },
                { wch: 14 },
                { wch: 14 },
                { wch: 38 },
                { wch: 24 },
            ];

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Roles"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            fileName = `user-roles-report-${new Date()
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

        // 9. BUILD EMAIL CONTENT

        const plainMessage = String(message || "").trim();

        const defaultMessage =
            "Please find the User Roles report for your review.";

        const emailText = [
            plainMessage || defaultMessage,
            "",
            `Total roles: ${roles.length}`,
            attachExcel
                ? `Attachment: ${fileName}`
                : "No Excel attachment included.",
            "",
            "Regards,",
            "Administration Team",
        ].join("\n");

        const safeMessage = escapeHtml(
            plainMessage || defaultMessage
        ).replace(/\r\n|\r|\n/g, "<br>");

        const emailHtml = `
            <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
                <h2 style="margin-bottom:16px">
                    User Roles Report
                </h2>

                <p>${safeMessage}</p>

                <p>
                    <strong>Total roles:</strong>
                    ${roles.length}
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
                    Administration Team
                </p>
            </div>
        `;

        // 10. SEND EMAIL

        const result = await sendEmail({
            to: recipientEmails.join(", "),
            subject: String(subject).trim(),
            text: emailText,
            html: emailHtml,
            attachments,
        });

        // 11. RESPONSE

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
            roleCount: roles.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
            filters: {
                query,
                status,
                createdFrom: filters?.createdFrom || "",
                createdTo: filters?.createdTo || "",
            },
        });
    } catch (error) {
        console.error(
            "[USER_ROLE_EMAIL_REPORT]",
            error
        );

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the user roles report.",
            },
            { status: 500 }
        );
    }
}
