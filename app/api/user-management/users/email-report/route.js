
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

// =======================================================
// POST - EMAIL USER REPORT
// =======================================================

export async function POST(request) {
    try {
        // 1. AUTHENTICATION

        const authenticatedUser = await getAuthenticatedUser();

        if (!authenticatedUser) {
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
                (id) => typeof id !== "string" || !id.trim()
            )
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "selectedIds must be an array of valid user IDs.",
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
            .toUpperCase();

        const roleId = String(filters?.roleId ?? "").trim();
        const createdBy = String(filters?.createdBy ?? "").trim();
        const updatedBy = String(filters?.updatedBy ?? "").trim();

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

        if (!["ALL", "ACTIVE", "INACTIVE"].includes(status)) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Status must be all, active, or inactive.",
                },
                { status: 400 }
            );
        }

        if (
            (createdFrom && createdTo && createdFrom >= createdTo) ||
            (updatedFrom && updatedTo && updatedFrom >= updatedTo)
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "The selected date range is invalid.",
                },
                { status: 400 }
            );
        }

        // 4. BUILD PRISMA FILTERS

        const conditions = [
            {
                isTrashed: false,
            },
        ];

        // Search users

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

        // Status

        if (status !== "ALL") {
            conditions.push({
                status,
            });
        }

        // Role

        if (roleId && roleId !== "all") {
            conditions.push({
                roleId,
            });
        }

        // Selected users

        if (selectedIds.length > 0) {
            conditions.push({
                id: {
                    in: selectedIds,
                },
            });
        }

        // Created date

        if (createdFrom || createdTo) {
            const createdAt = {};

            if (createdFrom) {
                createdAt.gte = createdFrom;
            }

            if (createdTo) {
                createdAt.lt = createdTo;
            }

            conditions.push({ createdAt });
        }

        // Updated date

        if (updatedFrom || updatedTo) {
            const updatedAt = {};

            if (updatedFrom) {
                updatedAt.gte = updatedFrom;
            }

            if (updatedTo) {
                updatedAt.lt = updatedTo;
            }

            conditions.push({ updatedAt });
        }

        // Created By

        if (createdBy && createdBy !== "all") {
            conditions.push({
                createby: createdBy,
            });
        }

        // Updated By

        if (updatedBy && updatedBy !== "all") {
            conditions.push({
                updateby: updatedBy,
            });
        }

        const where = {
            AND: conditions,
        };

        // 5. FETCH USERS

        const users = await prisma.user.findMany({
            where,
            orderBy: {
                createdAt: "desc",
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                name: true,
                email: true,
                country: true,
                status: true,
                roleId: true,
                createdAt: true,
                updatedAt: true,
                lastSignInAt: true,
                createby: true,
                updateby: true,
                UserRole: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
        });

        if (users.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No user records match the selected filters.",
                },
                { status: 404 }
            );
        }

        // 6. FETCH CREATOR / UPDATER NAMES

        const auditUserIds = [
            ...new Set(
                users
                    .flatMap((user) => [
                        user.createby,
                        user.updateby,
                    ])
                    .filter(Boolean)
            ),
        ];

        const auditUsers = auditUserIds.length
            ? await prisma.user.findMany({
                where: {
                    id: {
                        in: auditUserIds,
                    },
                },
                select: {
                    id: true,
                    name: true,
                    firstName: true,
                    lastName: true,
                },
            })
            : [];

        const auditUserMap = new Map(
            auditUsers.map((user) => [
                String(user.id),
                user.name ||
                    [user.firstName, user.lastName]
                        .filter(Boolean)
                        .join(" ") ||
                    "",
            ])
        );

        // 7. PREPARE REPORT DATA

        const reportRows = users.map((user) => ({
            ID: user.id,
            "User Name":
                user.name ||
                [user.firstName, user.lastName]
                    .filter(Boolean)
                    .join(" ") ||
                "",
            "First Name": user.firstName || "",
            "Last Name": user.lastName || "",
            Email: user.email || "",
            Country: user.country || "",
            Role: user.UserRole?.name || "",
            Status: user.status === "ACTIVE" ? "Active" : "Inactive",
            "Created By": user.createby
                ? auditUserMap.get(String(user.createby)) || ""
                : "",
            "Created Date": formatDate(user.createdAt),
            "Updated By": user.updateby
                ? auditUserMap.get(String(user.updateby)) || ""
                : "",
            "Updated Date": formatDate(user.updatedAt),
            "Last Sign In": formatDate(user.lastSignInAt),
        }));

        // 8. GENERATE EXCEL ATTACHMENT

        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const worksheet = XLSX.utils.json_to_sheet(reportRows);

            worksheet["!cols"] = [
                { wch: 38 },
                { wch: 25 },
                { wch: 20 },
                { wch: 20 },
                { wch: 35 },
                { wch: 20 },
                { wch: 22 },
                { wch: 14 },
                { wch: 25 },
                { wch: 24 },
                { wch: 25 },
                { wch: 24 },
                { wch: 24 },
            ];

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Users"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            fileName = `users-report-${new Date()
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
            "Please find the Users report for your review.";

        const emailText = [
            plainMessage || defaultMessage,
            "",
            `Total users: ${users.length}`,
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
                    Users Report
                </h2>

                <p>${safeMessage}</p>

                <p>
                    <strong>Total users:</strong>
                    ${users.length}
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
                : "User report sent successfully.",
            status: result.status,
            queued: result.queued,
            sent: result.sent,
            queueId: result.queueId,
            recipients: recipientEmails,
            userCount: users.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
            filters: {
                query,
                status,
                roleId,
                createdFrom: filters?.createdFrom || "",
                createdTo: filters?.createdTo || "",
                updatedFrom: filters?.updatedFrom || "",
                updatedTo: filters?.updatedTo || "",
                createdBy,
                updatedBy,
            },
        });
    } catch (error) {
        console.error("[USER_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the user report.",
            },
            { status: 500 }
        );
    }
}
