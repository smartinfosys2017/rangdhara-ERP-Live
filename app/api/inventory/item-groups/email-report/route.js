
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
            module: moduleName = "item-group",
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
        } = body;

        const allowedSortFields = [
            "id",
            "groupName",
            "description",
            "status",
            "isDefault",
            "parentId",
            "isProduction",
            "isDocument",
            "createdAt",
            "updatedAt",
        ];

        const requestedSort = Array.isArray(sorting) ? sorting[0] : null;

        const sortField = allowedSortFields.includes(
            requestedSort?.id || sort
        )
            ? requestedSort?.id || sort
            : "createdAt";

        const sortDirection =
            requestedSort?.id
                ? requestedSort.desc
                    ? "desc"
                    : "asc"
                : dir === "asc"
                    ? "asc"
                    : "desc";

        const isDocumentGroup = moduleName === "document-group";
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
                    message: "selectedIds must be an array of item group IDs.",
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
            where.OR = [
                {
                    groupName: {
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

        // 5. Fetch item groups.
        const itemGroups = await prisma.ItemGroup.findMany({
            where,
            orderBy: {
                [sortField]: sortDirection,
            },
            select: {
                id: true,
                groupName: true,
                parentId: true,
                description: true,
                status: true,
                isDefault: true,
                isProduction: true,
                isDocument: true,
                createby: true,
                updateby: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (itemGroups.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No item groups match the selected IDs and filters.",
                },
                { status: 404 }
            );
        }
        const parentIds = [
            ...new Set(
                itemGroups.map((item) => item.parentId).filter((id) => id != null)
            ),
        ];

        const parents = parentIds.length
            ? await prisma.ItemGroup.findMany({
                where: { id: { in: parentIds } },
                select: { id: true, groupName: true },
            })
            : [];

        const parentNameById = new Map(
            parents.map((parent) => [String(parent.id), parent.groupName])
        );

        const getParentName = (item) =>
            item.parentId != null
                ? parentNameById.get(String(item.parentId)) || "-"
                : "Root (No Parent)";

        const userIds = [
            ...new Set(
                itemGroups
                    .flatMap((item) => [item.createby, item.updateby])
                    .filter(Boolean)
            ),
        ];

        const users = userIds.length
            ? await prisma.user.findMany({
                where: { id: { in: userIds } },
                select: { id: true, name: true, firstName: true, lastName: true, email: true },
            })
            : [];

        const userNameById = new Map(
            users.map((u) => [
                String(u.id),
                u.name ||
                [u.firstName, u.lastName].filter(Boolean).join(" ") ||
                u.email,
            ])
        );

        const getUserName = (id) =>
            id ? userNameById.get(String(id)) || String(id) : "-";

        // 6. Generate Excel attachment when requested.
        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const rows = itemGroups.map((item) => ({
                ID: item.id,
                "Group Name": item.groupName ?? "",
                "Parent Category": getParentName(item),
                "Is Production Group": item.isProduction ? "True" : "False",
                "Is Document Group": item.isDocument ? "True" : "False",
                Description: item.description ?? "",
                Status: item.status ? "Active" : "Inactive",
                "Default Group": item.isDefault ? "Yes" : "No",
                "Created Date": formatDate(item.createdAt),
                "Created By": getUserName(item.createby),
                "Updated Date": formatDate(item.updatedAt),
                "Updated By": getUserName(item.updateby),
            }));

            const worksheet = XLSX.utils.json_to_sheet(rows);

            worksheet["!cols"] = [
                { wch: 38 },
                { wch: 28 },
                { wch: 25 },
                { wch: 22 },
                { wch: 22 },
                { wch: 45 },
                { wch: 16 },
                { wch: 18 },
                { wch: 24 },
                { wch: 25 },
                { wch: 24 },
                { wch: 25 },
            ];

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                isDocumentGroup ? "Document Groups" : "Item Groups"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            const baseName = isDocumentGroup
                ? "document-groups"
                : "inventory-item-groups";

            const scope = selectedIds.length > 0 ? "selected" : "all";

            fileName = `${baseName}-${scope}-${new Date().toISOString().slice(0, 10)}.xlsx`;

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

        const reportLabel = isDocumentGroup ? "Document Groups" : "Item Groups";
        const reportLabelLower = isDocumentGroup ? "document groups" : "item groups";

        const emailText = [
            plainMessage ||
            `Please find the ${reportLabel} report for your review.`,
            "",
            `Total ${reportLabelLower}: ${itemGroups.length}`,
            attachExcel ? `Attachment: ${fileName}` : "No Excel attachment included.",
            "",
            "Regards,",
            "Inventory Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(
            plainMessage ||
            `Please find the ${reportLabel} report for your review.`
        ).replace(/\r\n|\r|\n/g, "<br>");

        const emailHtml = `
            <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
                <h2 style="margin-bottom:16px">${reportLabel} Report</h2>

                <p>${safeMessage}</p>

                <p>
                <strong>Total ${reportLabelLower}:</strong>
                ${itemGroups.length}
                </p>

                <p>
                ${attachExcel
                ? "The Excel report is attached to this email."
                : "No Excel attachment was requested."
            }
                </p>

                <p>Regards,<br>Inventory Management Team</p>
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
            itemGroupCount: itemGroups.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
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
            },
        });
    } catch (error) {
        console.error("[ITEM_GROUP_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the item groups report.",
            },
            { status: 500 }
        );
    }
}
