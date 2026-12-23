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
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
                ? parsed
                : {};
        } catch {
            return {};
        }
    }
    return typeof value === "object" && !Array.isArray(value) ? value : {};
}

function formatCustomFieldLabel(key) {
    return String(key)
        .replace(/([A-Z])/g, " $1")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatCustomFieldValue(value) {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "object") return JSON.stringify(value);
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
            visibleColumns,
            columnLabels = {},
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

        const requestedSort = Array.isArray(sorting)
            ? sorting[0]
            : null;

        const requestedSortField =
            requestedSort?.id || sort;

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

        const isDocumentGroup = moduleName === "document-group";

        if (!["item-group", "document-group"].includes(moduleName)) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Invalid item group report module.",
                },
                { status: 400 }
            );
        }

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
        // 4. Build Prisma filters
        const where = {
            deletedAt: null,
        };

        // For Document Groups, include document roots and all their descendants.
        if (isDocumentGroup) {
            const allGroups = await prisma.ItemGroup.findMany({
                where: {
                    deletedAt: null,
                },
                select: {
                    id: true,
                    parentId: true,
                    isDocument: true,
                },
            });

            const childrenByParent = new Map();

            allGroups.forEach((group) => {
                const parentKey = String(group.parentId ?? "");

                if (!childrenByParent.has(parentKey)) {
                    childrenByParent.set(parentKey, []);
                }

                childrenByParent.get(parentKey).push(group.id);
            });

            const documentGroupIds = new Set(
                allGroups
                    .filter((group) => group.isDocument)
                    .map((group) => String(group.id))
            );

            const queue = [...documentGroupIds];

            while (queue.length > 0) {
                const parentId = queue.shift();
                const children = childrenByParent.get(parentId) || [];

                children.forEach((childId) => {
                    const childKey = String(childId);

                    if (!documentGroupIds.has(childKey)) {
                        documentGroupIds.add(childKey);
                        queue.push(childKey);
                    }
                });
            }

            where.id = {
                in: [...documentGroupIds].map((id) => {
                    const group = allGroups.find(
                        (item) => String(item.id) === id
                    );

                    return group.id;
                }),
            };
        }

        // Search filter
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

        // Status filter
        if (status === "active") {
            where.status = true;
        } else if (status === "inactive") {
            where.status = false;
        }

        // Explicitly selected records
        if (selectedIds.length > 0) {
            where.id = {
                in: selectedIds,
            };
        }

        // Created date filter
        if (createdFrom || createdTo) {
            where.createdAt = {};

            if (createdFrom) {
                where.createdAt.gte = createdFrom;
            }

            if (createdTo) {
                where.createdAt.lt = createdTo;
            }
        }

        // Updated date filter
        if (updatedFrom || updatedTo) {
            where.updatedAt = {};

            if (updatedFrom) {
                where.updatedAt.gte = updatedFrom;
            }

            if (updatedTo) {
                where.updatedAt.lt = updatedTo;
            }
        }

        // 5. Fetch item groups (add customFields: true)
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
                customFields: true,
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

        // 6. Parent names
        const parentIds = [
            ...new Set(
                itemGroups
                    .map((item) => item.parentId)
                    .filter((id) => id != null)
            ),
        ];

        const parents = parentIds.length
            ? await prisma.ItemGroup.findMany({
                where: {
                    id: {
                        in: parentIds,
                    },
                },
                select: {
                    id: true,
                    groupName: true,
                },
            })
            : [];

        const parentNameById = new Map(
            parents.map((parent) => [
                String(parent.id),
                parent.groupName,
            ])
        );

        const getParentName = (item) =>
            item.parentId != null
                ? parentNameById.get(String(item.parentId)) || "-"
                : "Root (No Parent)";

        // 7. User names
        const userIds = [
            ...new Set(
                itemGroups
                    .flatMap((item) => [
                        item.createby,
                        item.updateby,
                    ])
                    .filter(Boolean)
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
                [u.firstName, u.lastName]
                    .filter(Boolean)
                    .join(" ") ||
                u.email,
            ])
        );

        const getUserName = (id) =>
            id
                ? userNameById.get(String(id)) || String(id)
                : "-";

        // 8. Export column definitions
        const exportColumnDefinitions = {
            id: { label: "ID", value: (item) => item.id, width: 18 },
            groupName: { label: "Group Name", value: (item) => item.groupName ?? "", width: 28 },
            parentId: { label: "Parent Category", value: (item) => getParentName(item), width: 25 },
            parentName: { label: "Parent Category", value: (item) => getParentName(item), width: 25 },
            isProduction: { label: "Is Production Group", value: (item) => (item.isProduction ? "True" : "False"), width: 22 },
            isDocument: { label: "Is Document Group", value: (item) => (item.isDocument ? "True" : "False"), width: 22 },
            description: { label: "Description", value: (item) => item.description ?? "", width: 45 },
            status: { label: "Status", value: (item) => (item.status ? "Active" : "Inactive"), width: 16 },
            isDefault: { label: "Default Group", value: (item) => (item.isDefault ? "Yes" : "No"), width: 18 },
            createdAt: { label: "Created Date", value: (item) => formatDate(item.createdAt), width: 24 },
            createdByName: {
                label: "Created By",
                value: (item) => getUserName(item.createby),
                width: 25,
            },
            updatedAt: { label: "Updated Date", value: (item) => formatDate(item.updatedAt), width: 24 },
            updatedByName: {
                label: "Updated By",
                value: (item) => getUserName(item.updateby),
                width: 25,
            },
        };

        // 9. Resolve only currently visible columns (including customFields.*)
        const requestedColumnIds = Array.isArray(visibleColumns)
            ? [...new Set(visibleColumns)]
            : [];

        const exportColumns = requestedColumnIds
            .filter(
                (columnId) =>
                    typeof columnId === "string" &&
                    columnId !== "select" &&
                    columnId !== "actions" &&
                    (Boolean(exportColumnDefinitions[columnId]) ||
                        columnId.startsWith("customFields.")),
            )
            .map((columnId) => {
                if (columnId.startsWith("customFields.")) {
                    const fieldKey = columnId.slice("customFields.".length);
                    const fallbackLabel = formatCustomFieldLabel(fieldKey);

                    return {
                        id: columnId,
                        label: columnLabels?.[columnId] || fallbackLabel,
                        width: Math.max(18, Math.min(fallbackLabel.length + 6, 35)),
                        value: (item) => {
                            const customFields = parseCustomFields(item.customFields);
                            return formatCustomFieldValue(customFields[fieldKey]);
                        },
                    };
                }

                const definition = exportColumnDefinitions[columnId];
                return {
                    id: columnId,
                    label: columnLabels?.[columnId] || definition.label,
                    value: definition.value,
                    width: definition.width,
                };
            });

        // 10. Generate Excel attachment using selected columns
        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const rows = itemGroups.map((item) => {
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
                isDocumentGroup
                    ? "Document Groups"
                    : "Item Groups"
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            const baseName = isDocumentGroup
                ? "document-groups"
                : "inventory-item-groups";

            const scope = selectedIds.length > 0
                ? "selected"
                : "all";

            fileName = `${baseName}-${scope}-${new Date()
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

        // 11. Build email content
        const plainMessage = String(message || "").trim();

        const reportLabel = isDocumentGroup
            ? "Document Groups"
            : "Item Groups";

        const reportLabelLower = isDocumentGroup
            ? "document groups"
            : "item groups";

        const emailText = [
            plainMessage ||
            `Please find the ${reportLabel} report for your review.`,
            "",
            `Total ${reportLabelLower}: ${itemGroups.length}`,
            attachExcel
                ? `Attachment: ${fileName}`
                : "No Excel attachment included.",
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

        // 12. Send email
        const result = await sendEmail({
            to: recipientEmails.join(", "),
            subject: String(subject).trim(),
            text: emailText,
            html: emailHtml,
            attachments,
        });

        // 13. Return result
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
            exportedColumns: exportColumns.map(
                (column) => column.id
            ),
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