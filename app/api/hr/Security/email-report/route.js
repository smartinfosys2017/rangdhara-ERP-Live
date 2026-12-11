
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

    const input = String(value).trim();
    if (!input) return null;

    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(input);
    const date = isDateOnly
        ? new Date(`${input}T00:00:00.000+05:30`)
        : new Date(input);

    if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid date provided for ${fieldName}.`);
    }

    if (
        isDateOnly &&
        date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) !== input
    ) {
        throw new Error(`Invalid date provided for ${fieldName}.`);
    }

    return date;
}

function endOfDateExclusive(value, fieldName) {
    const date = parseDate(value, fieldName);

    if (!date) return null;

    return new Date(date.getTime() + 24 * 60 * 60 * 1000);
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
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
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

function formatCustomFieldValue(value) {
    if (value === null || value === undefined || value === "") {
        return "";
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
        } = body;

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
                    !["string", "number"].includes(typeof id)
            )
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "selectedIds must be an array of Employment Bond/Security Deposit IDs.",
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

        // 3. Read filters
        const query = String(filters?.query ?? "").trim();
        const status = String(filters?.status ?? "all")
            .trim()
            .toLowerCase();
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

        // 4. Build Prisma filters.
        // This assumes deletedAt exists and null means not deleted.
        const where = {
            deletedAt: null,
        };

        if (query) {
            const searchConditions = [
                {
                    securityName: {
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

            const customFieldCol = await prisma.$queryRaw`
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'security'
                  AND column_name = 'customFields'
                LIMIT 1
            `;

            if (customFieldCol.length > 0) {
                const customRows = await prisma.$queryRaw`
                    SELECT s."id"
                    FROM "security" AS s
                    WHERE s."deletedAt" IS NULL
                      AND s."customFields" IS NOT NULL
                      AND CAST(s."customFields" AS TEXT) ILIKE ${`%${query}%`}
                `;
                const customIds = customRows.map((row) => row.id);
                if (customIds.length > 0) {
                    searchConditions.push({ id: { in: customIds } });
                }
            }

            where.OR = searchConditions;
        }

        // Assumes status is a Boolean field.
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

        if (createdBy) {
            where.createby = createdBy;
        }

        if (updatedBy) {
            where.updateby = updatedBy;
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

        // 5. Fetch Employment Bond/Security Deposit.
        const rawSecurity = await prisma.Security.findMany({
            where,
            orderBy: {
                createdAt: "desc",
            },
            select: {
                id: true,
                securityName: true,
                description: true,
                status: true,
                isDefault: true,
                createby: true,
                updateby: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (rawSecurity.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No Employment Bond/Security Deposit records match the selected IDs and filters.",
                },
                { status: 404 }
            );
        }

        const customFieldCol = await prisma.$queryRaw`
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'security'
              AND column_name = 'customFields'
            LIMIT 1
        `;

        let security = rawSecurity;
        if (customFieldCol.length > 0) {
            const ids = rawSecurity.map((item) => item.id);
            const cfRows = await prisma.$queryRaw`
                SELECT "id", "customFields"
                FROM "security"
                WHERE "id" = ANY(${ids})
            `;
            const cfMap = new Map(cfRows.map((row) => [row.id, row.customFields ?? {}]));
            security = rawSecurity.map((item) => ({
                ...item,
                customFields: cfMap.get(item.id) ?? {},
            }));
        }

        const userIds = [
            ...new Set(
                security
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
                    email: true,
                },
            })
            : [];

        const userMap = new Map(
            users.map((u) => [String(u.id), u.name || u.email || "-"])
        );

        // 6. Generate Excel attachment when requested.
        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const customFieldKeys = new Set();
            security.forEach((item) => {
                const cf = parseCustomFields(item.customFields);
                Object.keys(cf).forEach((key) => customFieldKeys.add(key));
            });

            const rows = security.map((item) => {
                const customFields = parseCustomFields(item.customFields);

                const row = {
                    ID: item.id,
                    "Employment Bond/Security Deposit": item.securityName ?? "",
                    Description: item.description ?? "",
                    Status: item.status ? "Active" : "Inactive",
                    Default: item.isDefault ? "Yes" : "No",
                };

                customFieldKeys.forEach((key) => {
                    row[formatCustomFieldLabel(key)] = formatCustomFieldValue(
                        customFields[key]
                    );
                });

                row["Created Date"] = formatDate(item.createdAt);
                row["Created By"] = userMap.get(String(item.createby)) || "-";
                row["Updated Date"] = formatDate(item.updatedAt);
                row["Updated By"] = userMap.get(String(item.updateby)) || "-";

                return row;
            });

            const worksheet = XLSX.utils.json_to_sheet(rows);

            worksheet["!cols"] = [
                { wch: 38 },
                { wch: 34 },
                { wch: 45 },
                { wch: 16 },
                { wch: 14 },
                ...Array.from(customFieldKeys).map(() => ({ wch: 22 })),
                { wch: 24 },
                { wch: 24 },
                { wch: 24 },
                { wch: 24 },
            ];

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Employment Bond Security"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            fileName = `employment-bond-security-deposit-${new Date()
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

        // 7. Build email content.
        const plainMessage = String(message || "").trim();

        const emailText = [
            plainMessage ||
            "Please find the Employment Bond/Security Deposit report for your review.",
            "",
            `Total records: ${security.length}`,
            attachExcel ? `Attachment: ${fileName}` : "No Excel attachment included.",
            "",
            "Regards,",
            "HR Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(
            plainMessage ||
            "Please find the Employment Bond/Security Deposit report for your review."
        ).replace(/\r\n|\r|\n/g, "<br>");

        const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Employment Bond/Security Deposit Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total records:</strong>
          ${security.length}
        </p>

        <p>
          ${attachExcel
                ? "The Excel report is attached to this email."
                : "No Excel attachment was requested."
            }
        </p>

        <p>Regards,<br>HR Management Team</p>
      </div>
    `;

        // 8. Send using your existing SMTP/queue helper.
        const result = await sendEmail({
            to: recipientEmails.join(", "),
            subject: String(subject).trim(),
            text: emailText,
            html: emailHtml,
            attachments,
        });

        // 9. Return result.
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
            securityCount: security.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
            filters: {
                query,
                status,
                createdBy,
                updatedBy,
                createdFrom: filters?.createdFrom || "",
                createdTo: filters?.createdTo || "",
                updatedFrom: filters?.updatedFrom || "",
                updatedTo: filters?.updatedTo || "",
            },
        });
    } catch (error) {
        console.error("[Security_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the Employment Bond/Security Deposit report.",
            },
            { status: 500 }
        );
    }
}
