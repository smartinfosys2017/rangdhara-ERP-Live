
import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import prisma from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";
import {
    getDocumentUploadUrl,
} from "@/lib/document/document-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ===================================================
// HELPERS
// ===================================================

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? "-"
        : date.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
}

function formatValidUntil(item) {
    return item?.isLifetime
        ? "Lifetime"
        : formatDate(item?.validUntil);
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
            list.map((email) => String(email).trim()).filter(Boolean),
        ),
    ];
}

function toArray(value) {
    return Array.isArray(value) ? value : [];
}

function formatAttachmentLinks(attachments, requestUrl) {
    const baseUrl = new URL(requestUrl).origin;

    return toArray(attachments)
        .map((file) => {
            const storedUrl =
                typeof file === "string"
                    ? file
                    : file?.url ||
                    file?.fileUrl ||
                    file?.documentUrl ||
                    file?.path ||
                    file?.filePath ||
                    "";

            if (!storedUrl) return "";

            const relativeUrl = getDocumentUploadUrl(storedUrl);

            return relativeUrl
                ? `${baseUrl}${relativeUrl}`
                : "";
        })
        .filter(Boolean)
        .join("\n") || "-";
}

// ===================================================
// CUSTOM FIELDS
// ===================================================

const parseCustomFields = (value) => {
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
};

const formatCustomFieldLabel = (key) =>
    String(key)
        .replace(/([A-Z])/g, " $1")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "object") return JSON.stringify(value);

    return String(value);
};

const getCustomFieldKeys = (items) => {
    const keys = new Set();

    items.forEach((item) =>
        Object.keys(parseCustomFields(item.customFields)).forEach((key) =>
            keys.add(key),
        ),
    );

    return [...keys];
};

// ===================================================
// USER NAMES
// ===================================================

const CREATED_BY_FIELD = "createby";
const UPDATED_BY_FIELD = "updateby";

function getUserDisplayName(user) {
    return (
        user?.name ||
        user?.fullName ||
        [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
        user?.username ||
        user?.email ||
        ""
    );
}

async function buildUserNameMap(records) {
    const ids = [
        ...new Set(
            records
                .flatMap((record) => [
                    record?.[CREATED_BY_FIELD],
                    record?.[UPDATED_BY_FIELD],
                ])
                .filter(Boolean)
                .map(String),
        ),
    ];

    if (!ids.length) return new Map();

    const users = await prisma.user.findMany({
        where: {
            id: { in: ids },
        },
    });

    return new Map(
        users.map((user) => [
            String(user.id),
            getUserDisplayName(user),
        ]),
    );
}

// ===================================================
// CATEGORY LOOKUP
// ===================================================

async function buildCategoryMap(records) {
    const categoryIds = [
        ...new Set(
            records
                .map((record) => record.categoryId)
                .filter(Boolean)
                .map(String),
        ),
    ];

    if (!categoryIds.length) return new Map();

    const categories = await prisma.itemGroup.findMany({
        where: {
            id: { in: categoryIds },
            isDocument: true,
            deletedAt: null,
        },
        select: {
            id: true,
            groupName: true,
        },
    });

    return new Map(
        categories.map((category) => [
            String(category.id),
            category.groupName || "-",
        ]),
    );
}

// ===================================================
// POST
// ===================================================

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
                { status: 401 },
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

        const recipientEmails = normalizeRecipients(recipients ?? to);

        if (!recipientEmails.length) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Please provide at least one recipient email address.",
                },
                { status: 400 },
            );
        }

        const invalidEmails = recipientEmails.filter(
            (email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
        );

        if (invalidEmails.length) {
            return NextResponse.json(
                {
                    success: false,
                    message: "One or more recipient email addresses are invalid.",
                    invalidEmails,
                },
                { status: 400 },
            );
        }

        if (!String(subject ?? "").trim()) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Email subject is required.",
                },
                { status: 400 },
            );
        }

        if (
            !Array.isArray(selectedIds) ||
            selectedIds.some((id) => typeof id !== "string")
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "selectedIds must be an array of document IDs.",
                },
                { status: 400 },
            );
        }

        if (typeof attachExcel !== "boolean") {
            return NextResponse.json(
                {
                    success: false,
                    message: "attachExcel must be true or false.",
                },
                { status: 400 },
            );
        }

        // ===================================================
        // 3. READ FILTERS
        // ===================================================

        const query = String(filters?.query ?? "").trim();

        const status = String(filters?.status ?? "all")
            .trim()
            .toLowerCase();

        const createdBy = String(filters?.createdBy ?? "").trim();
        const updatedBy = String(filters?.updatedBy ?? "").trim();

        const createdFrom = parseDate(
            filters?.createdFrom,
            "createdFrom",
        );

        const createdTo = endOfDateExclusive(
            filters?.createdTo,
            "createdTo",
        );

        const updatedFrom = parseDate(
            filters?.updatedFrom,
            "updatedFrom",
        );

        const updatedTo = endOfDateExclusive(
            filters?.updatedTo,
            "updatedTo",
        );

        const issueDateFrom = parseDate(
            filters?.issueDateFrom,
            "issueDateFrom",
        );

        const issueDateTo = endOfDateExclusive(
            filters?.issueDateTo,
            "issueDateTo",
        );

        const validUntilFrom = parseDate(
            filters?.validUntilFrom,
            "validUntilFrom",
        );

        const validUntilTo = endOfDateExclusive(
            filters?.validUntilTo,
            "validUntilTo",
        );

        const dateRanges = [
            [createdFrom, createdTo, "creation"],
            [updatedFrom, updatedTo, "update"],
            [issueDateFrom, issueDateTo, "issue date"],
            [validUntilFrom, validUntilTo, "valid-until date"],
        ];

        for (const [from, to, label] of dateRanges) {
            if (from && to && from >= to) {
                return NextResponse.json(
                    {
                        success: false,
                        message: `The ${label} date range is invalid.`,
                    },
                    { status: 400 },
                );
            }
        }

        if (!["all", "active", "inactive"].includes(status)) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Status must be all, active, or inactive.",
                },
                { status: 400 },
            );
        }

        // ===================================================
        // 4. BUILD PRISMA FILTERS
        // ===================================================

        const where = {
            deletedAt: null,
            isCategory: false,
        };

        const andConditions = [];

        // Search document title, document description,
        // current version number and version description.
        if (query) {
            const contains = {
                contains: query,
                mode: "insensitive",
            };

            andConditions.push({
                OR: [
                    {
                        documentTitle: contains,
                    },
                    {
                        documentDescription: contains,
                    },
                    {
                        versions: {
                            some: {
                                isCurrent: true,
                                OR: [
                                    {
                                        documentNumber: contains,
                                    },
                                    {
                                        documentDescription: contains,
                                    },
                                ],
                            },
                        },
                    },
                ],
            });
        }

        // Status
        if (status === "active") {
            where.status = true;
        } else if (status === "inactive") {
            where.status = false;
        }

        // Selected documents
        if (selectedIds.length > 0) {
            where.id = { in: selectedIds };
        }

        // Created / updated by
        if (createdBy) {
            where[CREATED_BY_FIELD] = createdBy;
        }

        if (updatedBy) {
            where[UPDATED_BY_FIELD] = updatedBy;
        }

        // Created date
        if (createdFrom || createdTo) {
            where.createdAt = {};

            if (createdFrom) where.createdAt.gte = createdFrom;
            if (createdTo) where.createdAt.lt = createdTo;
        }

        // Updated date
        if (updatedFrom || updatedTo) {
            where.updatedAt = {};

            if (updatedFrom) where.updatedAt.gte = updatedFrom;
            if (updatedTo) where.updatedAt.lt = updatedTo;
        }

        // Issue date - current version only
        if (issueDateFrom || issueDateTo) {
            const versionFilter = {
                isCurrent: true,
            };

            if (issueDateFrom || issueDateTo) {
                versionFilter.issueDate = {};

                if (issueDateFrom) {
                    versionFilter.issueDate.gte = issueDateFrom;
                }

                if (issueDateTo) {
                    versionFilter.issueDate.lt = issueDateTo;
                }
            }

            andConditions.push({
                versions: {
                    some: versionFilter,
                },
            });
        }

        // Valid until - lifetime documents are excluded
        // because they do not have an expiry date.
        if (validUntilFrom || validUntilTo) {
            const versionFilter = {
                isCurrent: true,
                isLifetime: false,
                validUntil: {},
            };

            if (validUntilFrom) {
                versionFilter.validUntil.gte = validUntilFrom;
            }

            if (validUntilTo) {
                versionFilter.validUntil.lt = validUntilTo;
            }

            andConditions.push({
                versions: {
                    some: versionFilter,
                },
            });
        }

        if (andConditions.length) {
            where.AND = andConditions;
        }

        // ===================================================
        // 5. FETCH DOCUMENTS WITH CURRENT VERSION
        // ===================================================

        const documents = await prisma.document.findMany({
            where,
            orderBy: [
                { createdAt: "desc" },
                { id: "asc" },
            ],
            include: {
                versions: {
                    where: {
                        isCurrent: true,
                    },
                    take: 1,
                },
            },
        });

        if (!documents.length) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No documents match the selected IDs and filters.",
                },
                { status: 404 },
            );
        }

        // ===================================================
        // 6. BUILD LOOKUPS
        // ===================================================

        const [userNames, categoryMap] = await Promise.all([
            buildUserNameMap(documents),
            buildCategoryMap(documents),
        ]);

        const resolveUser = (value) =>
            value
                ? userNames.get(String(value)) || String(value)
                : "-";

        // Flatten Document + current DocumentVersion
        const reportDocuments = documents.map((document) => {
            const currentVersion = document.versions?.[0] || {};

            return {
                categoryName:
                    categoryMap.get(String(document.categoryId)) || "-",
                documentTitle: document.documentTitle || "-",
                documentUrl: document.documentUrl || "",
                versionDocumentUrl: currentVersion.documentUrl || "",
                description: document.documentDescription || "",
                documentNumber: currentVersion.documentNumber || "",
                documentDescription:
                    currentVersion.documentDescription || "",
                issueDate: currentVersion.issueDate || null,
                validUntil: currentVersion.validUntil || null,
                isLifetime: Boolean(currentVersion.isLifetime),
                attachments: toArray(currentVersion.attachments),
                tags: toArray(document.tags),
                customFields: parseCustomFields(document.customFields),
                status: Boolean(document.status),
                createdAt: document.createdAt,
                createdByName: resolveUser(document[CREATED_BY_FIELD]),
                updatedAt: document.updatedAt,
                updatedByName: resolveUser(document[UPDATED_BY_FIELD]),
            };
        });

        // ===================================================
        // 7. GENERATE EXCEL ATTACHMENT
        // ===================================================

        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const customKeys = getCustomFieldKeys(reportDocuments);

            // Keep this order identical to the Documents
            // print and export columns in DocumentList.
            const rows = reportDocuments.map((document) => {
                const customFields = parseCustomFields(
                    document.customFields
                );

                const customFieldColumns = Object.fromEntries(
                    customKeys.map((key) => [
                        formatCustomFieldLabel(key),
                        formatCustomFieldValue(customFields[key]),
                    ])
                );

                return {
                    "Document Category": document.categoryName || "-",
                    "Document Title": document.documentTitle || "-",
                    "Document URL": document.documentUrl || "-",
                    Description: document.description || "-",
                    "Document Number": document.documentNumber || "-",
                    "Version Document URL": document.versionDocumentUrl || "-",
                    "Document Description": document.documentDescription || "-",
                    "Issue Date": formatDate(document.issueDate),
                    "Valid Until": formatValidUntil(document),

                    // Same formatting as DocumentList
                    Attachments: formatAttachmentLinks(
                        document.attachments,
                        request.url
                    ),

                    Tags: toArray(document.tags).join(", ") || "-",

                    ...customFieldColumns,

                    Status: document.status ? "Active" : "Inactive",
                    "Created Date": formatDate(document.createdAt),
                    "Created By": document.createdByName || "-",
                    "Updated Date": formatDate(document.updatedAt),
                    "Updated By": document.updatedByName || "-",
                };
            });

            const worksheet = XLSX.utils.json_to_sheet(rows);
            const headers = Object.keys(rows[0] || {});

            worksheet["!cols"] = headers.map((header) => ({
                wch: Math.min(
                    40,
                    Math.max(15, header.length + 5)
                ),
            }));

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Documents"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            fileName = `documents-report-${new Date()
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

        // ===================================================
        // 8. BUILD EMAIL CONTENT
        // ===================================================

        const plainMessage = String(message || "").trim();

        const defaultMessage =
            "Please find the Documents report for your review.";

        const emailText = [
            plainMessage || defaultMessage,
            "",
            `Total document records: ${reportDocuments.length}`,
            attachExcel
                ? `Attachment: ${fileName}`
                : "No Excel attachment included.",
            "",
            "Regards,",
            "Document Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(
            plainMessage || defaultMessage,
        ).replace(/\r\n|\r|\n/g, "<br>");

        const emailHtml = `
            <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
                <h2 style="margin-bottom:16px">Documents Report</h2>

                <p>${safeMessage}</p>

                <p>
                    <strong>Total document records:</strong>
                    ${reportDocuments.length}
                </p>

                <p>
                    ${attachExcel
                ? "The Excel report is attached to this email."
                : "No Excel attachment was requested."
            }
                </p>

                <p>Regards,<br>Document Management Team</p>
            </div>
        `;

        // ===================================================
        // 9. SEND EMAIL
        // ===================================================

        const result = await sendEmail({
            to: recipientEmails.join(", "),
            subject: String(subject).trim(),
            text: emailText,
            html: emailHtml,
            attachments,
        });

        // ===================================================
        // 10. RETURN RESULT
        // ===================================================

        return NextResponse.json({
            success: true,

            message: result.queued
                ? "Documents report email added to the queue."
                : "Documents report email sent successfully.",

            status: result.status,
            queued: result.queued,
            sent: result.sent,
            queueId: result.queueId,

            recipients: recipientEmails,

            documentCount: reportDocuments.length,

            attachmentIncluded: attachments.length > 0,

            fileName,

            filters: {
                query,
                status,
                createdFrom: filters?.createdFrom || "",
                createdTo: filters?.createdTo || "",
                updatedFrom: filters?.updatedFrom || "",
                updatedTo: filters?.updatedTo || "",
                issueDateFrom: filters?.issueDateFrom || "",
                issueDateTo: filters?.issueDateTo || "",
                validUntilFrom: filters?.validUntilFrom || "",
                validUntilTo: filters?.validUntilTo || "",
                createdBy,
                updatedBy,
            },
        });
    } catch (error) {
        console.error("[DOCUMENT_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the documents report.",
            },
            { status: 500 },
        );
    }
}
