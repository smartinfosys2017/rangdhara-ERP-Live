
import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { prisma } from "@/lib/prisma";
import { checkMenuAccess } from "@/lib/module-access";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

// ======================================================
// HELPERS
// ======================================================

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
    })[char]);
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

    if (typeof value !== "string") {
        throw new Error(`Invalid date provided for ${fieldName}.`);
    }

    const input = value.trim();

    if (!input) return null;

    // Date-only values are interpreted in India timezone.
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(input);

    const date = isDateOnly
        ? new Date(`${input}T00:00:00.000+05:30`)
        : new Date(input);

    if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid date provided for ${fieldName}.`);
    }

    if (
        isDateOnly &&
        date.toLocaleDateString("en-CA", {
            timeZone: "Asia/Kolkata",
        }) !== input
    ) {
        throw new Error(`Invalid date provided for ${fieldName}.`);
    }

    return date;
}

function endOfDateExclusive(value, fieldName) {
    if (!value) return null;

    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())
    ) {
        throw new Error(`Invalid date provided for ${fieldName}.`);
    }

    const input = value.trim();
    const [year, month, day] = input.split("-").map(Number);

    // Next calendar day in India timezone.
    const nextDay = new Date(Date.UTC(year, month - 1, day + 1));

    const nextDateString = [
        nextDay.getUTCFullYear(),
        String(nextDay.getUTCMonth() + 1).padStart(2, "0"),
        String(nextDay.getUTCDate()).padStart(2, "0"),
    ].join("-");

    return parseDate(nextDateString, fieldName);
}

function parseUserIdFilter(value) {
    const list = Array.isArray(value)
        ? value
        : String(value ?? "").split(",");

    return [
        ...new Set(
            list
                .map((item) => String(item).trim())
                .filter((item) => item && item !== "all"),
        ),
    ];
}

function normalizeRecipients(input) {
    const list = Array.isArray(input)
        ? input
        : String(input ?? "").split(",");

    return [
        ...new Set(
            list
                .map((email) => String(email).trim())
                .filter(Boolean),
        ),
    ];
}

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeSelectedIds(input) {
    if (!Array.isArray(input)) {
        throw new Error("selectedIds must be an array of department IDs.");
    }

    const cleaned = input.map((id) => String(id ?? "").trim());

    if (cleaned.some((id) => !id || !UUID_REGEX.test(id))) {
        throw new Error("One or more department IDs are invalid.");
    }

    return [...new Set(cleaned)];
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

// ======================================================
// POST /api/hr/departments/email-report
// ======================================================

export async function POST(request) {
    try {
        // 0. Check module access.
        const accessError = await checkMenuAccess("department");
        if (accessError) {
            return accessError;
        }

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
            visibleColumns,
            columnLabels = {},
        } = body;

        // 3. Validate recipients
        const recipientEmails = normalizeRecipients(recipients ?? to);

        if (recipientEmails.length === 0) {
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

        if (invalidEmails.length > 0) {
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

        if (typeof attachExcel !== "boolean") {
            return NextResponse.json(
                {
                    success: false,
                    message: "attachExcel must be true or false.",
                },
                { status: 400 },
            );
        }

        if (visibleColumns !== undefined && !Array.isArray(visibleColumns)) {
            return NextResponse.json(
                {
                    success: false,
                    message: "visibleColumns must be an array.",
                },
                { status: 400 },
            );
        }

        // 4. Validate selected department IDs
        const normalizedIds = normalizeSelectedIds(selectedIds);

        // 5. Read filters
        const query = String(filters?.query ?? "").trim();
        const description = String(filters?.description ?? "").trim();
        const departmentEmail = String(filters?.departmentEmail ?? "").trim();
        const departmentMobile = String(filters?.departmentMobile ?? "").trim();
        const departmentWhatsapp = String(filters?.departmentWhatsapp ?? "").trim();
        const roleId = String(filters?.roleId ?? "").trim();
        const staffId = String(filters?.staffId ?? "").trim();
        const parentId = String(filters?.parentId ?? "").trim();
        const assignedUserId = String(filters?.assignedUserId ?? "").trim();
        const status = String(filters?.status ?? "all").trim();
        const isDefault = String(filters?.isDefault ?? "").trim();
        const enableNameInTicketSection = String(
            filters?.enableNameInTicketSection ?? "",
        ).trim();

        const createdBy = parseUserIdFilter(filters?.createdBy);
        const updatedBy = parseUserIdFilter(filters?.updatedBy);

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

        if (createdFrom && createdTo && createdFrom >= createdTo) {
            return NextResponse.json(
                {
                    success: false,
                    message: "The creation date range is invalid.",
                },
                { status: 400 },
            );
        }

        if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
            return NextResponse.json(
                {
                    success: false,
                    message: "The update date range is invalid.",
                },
                { status: 400 },
            );
        }

        // 6. Build Department Prisma filters
        const where = {};

        // Search department name and custom fields.
        if (query) {
            const matchingCustomFieldRows = await prisma.$queryRaw`
                SELECT d."id"
                FROM "Department" AS d
                WHERE d."customFields" IS NOT NULL
                    AND CAST(d."customFields" AS TEXT) ILIKE ${`%${query}%`}
                `;

            const matchingCustomFieldIds = matchingCustomFieldRows.map(
                (row) => String(row.id),
            );

            where.OR = [
                {
                    name: {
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
                {
                    departmentEmail: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    departmentMobile: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    departmentWhatsapp: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                ...(matchingCustomFieldIds.length > 0
                    ? [
                        {
                            id: {
                                in: matchingCustomFieldIds,
                            },
                        },
                    ]
                    : []),
            ];
        }

        if (description) {
            where.description = { contains: description, mode: "insensitive" };
        }

        if (departmentEmail) {
            where.departmentEmail = {
                contains: departmentEmail,
                mode: "insensitive",
            };
        }

        if (departmentMobile) {
            where.departmentMobile = {
                contains: departmentMobile,
                mode: "insensitive",
            };
        }

        if (departmentWhatsapp) {
            where.departmentWhatsapp = {
                contains: departmentWhatsapp,
                mode: "insensitive",
            };
        }

        if (roleId) {
            where.roles = { some: { id: roleId } };
        }

        if (staffId) {
            where.staff = {
                some: {
                    OR: [{ id: staffId }, { userId: staffId }],
                },
            };
        }

        if (parentId) {
            if (parentId === "root" || parentId === "none") {
                where.parentId = null;
            } else if (UUID_REGEX.test(parentId)) {
                where.parentId = parentId;
            }
        }

        if (assignedUserId) {
            where.assignedUserIds = { has: assignedUserId };
        }

        if (status === "active") {
            where.status = true;
        } else if (status === "inactive") {
            where.status = false;
        }

        if (isDefault === "true" || isDefault === "false") {
            where.isDefault = isDefault === "true";
        }

        if (
            enableNameInTicketSection === "true" ||
            enableNameInTicketSection === "false"
        ) {
            where.enableNameInTicketSection =
                enableNameInTicketSection === "true";
        }

        // Created By filter
        if (createdBy.length === 1) {
            where.createby = createdBy[0];
        } else if (createdBy.length > 1) {
            where.createby = { in: createdBy };
        }

        // Updated By filter
        if (updatedBy.length === 1) {
            where.updateby = updatedBy[0];
        } else if (updatedBy.length > 1) {
            where.updateby = { in: updatedBy };
        }

        // Created Date filter
        if (createdFrom || createdTo) {
            where.createdAt = {
                ...(createdFrom ? { gte: createdFrom } : {}),
                ...(createdTo ? { lt: createdTo } : {}),
            };
        }

        // Updated Date filter
        if (updatedFrom || updatedTo) {
            where.updatedAt = {
                ...(updatedFrom ? { gte: updatedFrom } : {}),
                ...(updatedTo ? { lt: updatedTo } : {}),
            };
        }

        // Selected departments filter
        if (normalizedIds.length > 0) {
            where.id = {
                in: normalizedIds,
            };
        }

        // 7. Fetch departments
        const departments = await prisma.department.findMany({
            where,
            orderBy: {
                createdAt: "desc",
            },
            select: {
                id: true,
                name: true,
                description: true,
                parentId: true,
                assignedUserIds: true,
                departmentEmail: true,
                departmentMobile: true,
                departmentWhatsapp: true,
                status: true,
                isDefault: true,
                enableNameInTicketSection: true,
                roles: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
                staff: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        email: true,
                    },
                },
                customFields: true,
                createby: true,
                updateby: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (departments.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No departments match the selected IDs and filters.",
                },
                { status: 404 },
            );
        }

        // Fetch creator, updater, assigned user, and parent department details
        const userIds = [
            ...new Set(
                departments
                    .flatMap((department) => [
                        department.createby,
                        department.updateby,
                        ...(Array.isArray(department.assignedUserIds)
                            ? department.assignedUserIds
                            : []),
                    ])
                    .filter(Boolean)
                    .map(String)
            ),
        ];

        const parentIds = [
            ...new Set(
                departments
                    .map((department) => department.parentId)
                    .filter(Boolean)
                    .map(String)
            ),
        ];

        const [users, parentDepartments] = await Promise.all([
            userIds.length
                ? prisma.user.findMany({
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
                : [],
            parentIds.length
                ? prisma.department.findMany({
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
                : [],
        ]);

        const userMap = new Map(
            users.map((user) => [
                String(user.id),
                user.name?.trim() ||
                    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
                    user.email ||
                    "-",
            ])
        );

        const parentMap = new Map(
            parentDepartments.map((parent) => [
                String(parent.id),
                parent.name || "-",
            ])
        );

        // 8. Resolve visible columns & generate Excel attachment
        const formatDepartmentRoles = (department) =>
            (department?.roles || [])
                .map((role) => role?.name)
                .filter(Boolean)
                .join(", ") || "-";

        const formatDepartmentStaff = (department) =>
            (department?.staff || [])
                .map(
                    (person) =>
                        [person?.firstName, person?.lastName]
                            .filter(Boolean)
                            .join(" ") || person?.email,
                )
                .filter(Boolean)
                .join(", ") || "-";

        const formatAssignedUsers = (department) =>
            (Array.isArray(department?.assignedUserIds)
                ? department.assignedUserIds
                : []
            )
                .map((id) => userMap.get(String(id)))
                .filter(Boolean)
                .sort((a, b) =>
                    String(a).localeCompare(String(b), undefined, {
                        sensitivity: "base",
                    }),
                )
                .join(", ") || "-";

        const columnDefs = {
            id: {
                label: "ID",
                width: 36,
                value: (department) => department.id ?? "",
            },
            name: {
                label: "Department",
                width: 28,
                value: (department) => department.name ?? "",
            },
            parentName: {
                label: "Parent Department",
                width: 26,
                value: (department) =>
                    department.parentId
                        ? parentMap.get(String(department.parentId)) || "-"
                        : "Root (No Parent)",
            },
            description: {
                label: "Description",
                width: 36,
                value: (department) => department.description ?? "",
            },
            assignedUsers: {
                label: "Assign Users",
                width: 32,
                value: (department) => formatAssignedUsers(department),
            },
            departmentEmail: {
                label: "Department Email",
                width: 28,
                value: (department) => department.departmentEmail ?? "",
            },
            departmentMobile: {
                label: "Department Mobile",
                width: 22,
                value: (department) => department.departmentMobile ?? "",
            },
            departmentWhatsapp: {
                label: "Department WhatsApp",
                width: 22,
                value: (department) => department.departmentWhatsapp ?? "",
            },
            roles: {
                label: "Role",
                width: 24,
                value: (department) => formatDepartmentRoles(department),
            },
            staff: {
                label: "Staff",
                width: 32,
                value: (department) => formatDepartmentStaff(department),
            },
            status: {
                label: "Status",
                width: 14,
                value: (department) => (department.status ? "Active" : "Inactive"),
            },
            isDefault: {
                label: "Default",
                width: 14,
                value: (department) => (department.isDefault ? "Yes" : "No"),
            },
            enableNameInTicketSection: {
                label: "Show in Ticket Section",
                width: 24,
                value: (department) =>
                    department.enableNameInTicketSection ? "Yes" : "No",
            },
            createdAt: {
                label: "Created Date",
                width: 24,
                value: (department) => formatDate(department.createdAt),
            },
            createdByName: {
                label: "Created By",
                width: 24,
                value: (department) =>
                    userMap.get(String(department.createby)) || "-",
            },
            updatedAt: {
                label: "Updated Date",
                width: 24,
                value: (department) => formatDate(department.updatedAt),
            },
            updatedByName: {
                label: "Updated By",
                width: 24,
                value: (department) =>
                    userMap.get(String(department.updateby)) || "-",
            },
        };

        const defaultColumnIds = [
            "id",
            "name",
            "parentName",
            "description",
            "departmentEmail",
            "departmentMobile",
            "departmentWhatsapp",
            "assignedUsers",
            "roles",
            "staff",
            "status",
            "isDefault",
            "enableNameInTicketSection",
            "createdAt",
            "createdByName",
            "updatedAt",
            "updatedByName",
        ];

        const requestedColumnIds = Array.isArray(visibleColumns)
            ? [...new Set(visibleColumns)]
            : defaultColumnIds;

        const exportColumns = requestedColumnIds
            .filter(
                (colId) =>
                    typeof colId === "string" &&
                    colId !== "select" &&
                    colId !== "actions",
            )
            .map((colId) => {
                if (colId.startsWith("customFields.")) {
                    const cfKey = colId.slice("customFields.".length);
                    return {
                        id: colId,
                        label: columnLabels?.[colId] || formatCustomFieldLabel(cfKey),
                        width: 24,
                        value: (department) =>
                            formatCustomFieldValue(
                                parseCustomFields(department.customFields)[cfKey],
                            ),
                    };
                }

                const def = columnDefs[colId];
                if (!def) return null;

                return {
                    id: colId,
                    label: columnLabels?.[colId] || def.label,
                    width: def.width,
                    value: def.value,
                };
            })
            .filter(Boolean);

        if (attachExcel && exportColumns.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Please select at least one column to export.",
                },
                { status: 400 },
            );
        }

        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const rows = departments.map((department) => {
                const row = {};
                exportColumns.forEach((col) => {
                    row[col.label] = col.value(department);
                });
                return row;
            });

            const worksheet = XLSX.utils.json_to_sheet(rows, {
                header: exportColumns.map((col) => col.label),
            });

            worksheet["!cols"] = exportColumns.map((col) => ({
                wch: col.width || 20,
            }));

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(
                workbook,
                worksheet,
                "Departments",
            );

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            fileName = `departments-${new Date()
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
        const plainMessage = String(message ?? "").trim();

        const emailMessage =
            plainMessage || "Please find the Department report for your review.";

        const emailText = [
            emailMessage,
            "",
            `Total departments: ${departments.length}`,
            attachExcel
                ? `Attachment: ${fileName}`
                : "No Excel attachment included.",
            "",
            "Regards,",
            "HR Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(emailMessage).replace(
            /\r\n|\r|\n/g,
            "<br>",
        );

        const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Department Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total departments:</strong>
          ${departments.length}
        </p>

        <p>
          ${attachExcel
                ? "The Excel department report is attached to this email."
                : "No Excel attachment was requested."
            }
        </p>

        <p>Regards,<br>HR Management Team</p>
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

        // 11. Return response
        return NextResponse.json({
            success: true,
            message: result.queued
                ? "Department email report added to the queue."
                : "Department email report sent successfully.",
            status: result.status,
            queued: result.queued,
            sent: result.sent,
            queueId: result.queueId,
            recipients: recipientEmails,
            departmentCount: departments.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
            exportedColumns: exportColumns.map((col) => col.id),
            filters: {
                query,
                status,
                createdBy,
                updatedBy,
                createdFrom: filters?.createdFrom || "",
                createdTo: filters?.createdTo || "",
                updatedFrom: filters?.updatedFrom || "",
                updatedTo: filters?.updatedTo || "",
                selectedIds: normalizedIds,
            },
        });
    } catch (error) {
        console.error("[DEPARTMENT_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message ||
                    "Failed to generate or send the department report.",
            },
            { status: 500 },
        );
    }
}
