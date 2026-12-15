// app/api/production/email-report/route.js

import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/sendemail";
import { getAuthenticatedUser } from "@/lib/auth-user";

export const runtime = "nodejs";

// ---------------------------------------------------
// HELPERS
// ---------------------------------------------------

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
    const list = Array.isArray(input) ? input : String(input ?? "").split(",");

    return [
        ...new Set(list.map((email) => String(email).trim()).filter(Boolean)),
    ];
}

// Same output as the list page (shift, machine, item, unit).
const getShiftName = (item) => item?.shift?.name || "-";
const getMachineName = (item) => item?.machine?.machineName || "-";
const getMachineNumber = (item) => item?.machine?.machineNumber || "-";
const getItemName = (item) => item?.item?.ItemName || "-";

// ---------------------------------------------------
// CUSTOM FIELDS (same helpers as the list page)
// ---------------------------------------------------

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

    return typeof value === "object" && !Array.isArray(value) ? value : {};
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

// ---------------------------------------------------
// ID TYPE HELPERS (department / staff ids can be text or number)
// ---------------------------------------------------

const getDataModelModels = () => {
    if (Prisma?.dmmf?.datamodel?.models) return Prisma.dmmf.datamodel.models;

    const runtime = prisma._runtimeDataModel?.models;

    return runtime
        ? Object.entries(runtime).map(([name, model]) => ({
            name,
            fields: model.fields,
        }))
        : [];
};

const getModelIdType = (modelName) =>
    getDataModelModels()
        .find((model) => model.name.toLowerCase() === modelName.toLowerCase())
        ?.fields?.find((field) => field.isId)?.type || "String";

const castId = (value, type) => {
    if (type === "Int" || type === "Float") return Number(value);
    if (type === "BigInt") return BigInt(value);
    return value;
};

// ---------------------------------------------------
// USER NAMES
// ---------------------------------------------------

const CREATED_BY_FIELD = "createby";
const UPDATED_BY_FIELD = "updateby";

function getUserDisplayName(u) {
    return (
        u?.name ||
        u?.fullName ||
        [u?.firstName, u?.lastName].filter(Boolean).join(" ") ||
        u?.username ||
        u?.email ||
        ""
    );
}

async function buildUserNameMap(records) {
    const ids = [
        ...new Set(
            records
                .flatMap((r) => [r?.[CREATED_BY_FIELD], r?.[UPDATED_BY_FIELD]])
                .filter(Boolean)
                .map(String),
        ),
    ];

    if (ids.length === 0) return new Map();

    const users = await prisma.user.findMany({
        where: { id: { in: ids } },
    });

    return new Map(users.map((u) => [String(u.id), getUserDisplayName(u)]));
}

// ---------------------------------------------------
// DEPARTMENT, STAFF AND UNIT NAMES
// ---------------------------------------------------

async function buildLookups(records) {
    const collect = (getValues) => [
        ...new Set(records.flatMap(getValues).filter(Boolean).map(String)),
    ];

    const departmentIds = collect((r) => r.departmentIds || []);
    const staffIds = collect((r) => r.staffIds || []);
    const unitIds = collect((r) => [r.item?.Unitid]);

    const departmentType = getModelIdType("Department");
    const staffType = getModelIdType("StaffUser");

    const [departments, staff, units] = await Promise.all([
        departmentIds.length
            ? prisma.department.findMany({
                where: {
                    id: { in: departmentIds.map((id) => castId(id, departmentType)) },
                },
            })
            : [],

        staffIds.length
            ? prisma.staffUser.findMany({
                where: {
                    id: { in: staffIds.map((id) => castId(id, staffType)) },
                },
                select: { id: true, firstName: true, lastName: true, email: true },
            })
            : [],

        unitIds.length
            ? prisma.unit.findMany({
                where: { id: { in: unitIds } },
                select: { id: true, unitName: true, abbreviation: true },
            })
            : [],
    ]);

    return {
        departmentMap: new Map(
            departments.map((department) => [
                String(department.id),
                department.name ||
                department.departmentName ||
                `Department #${department.id}`,
            ]),
        ),

        staffMap: new Map(
            staff.map((person) => [
                String(person.id),
                `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
                person.email ||
                `Staff #${person.id}`,
            ]),
        ),

        unitMap: new Map(units.map((unit) => [String(unit.id), unit])),
    };
}

// ---------------------------------------------------
// SEARCH HELPERS (same as the list page)
// ---------------------------------------------------

// Ids of productions whose customFields contain the keyword.
async function findCustomFieldMatchIds(keyword) {
    try {
        const rows = await prisma.$queryRaw`
            SELECT DISTINCT
                p."id"::text AS "id"
            FROM public.production AS p
            CROSS JOIN LATERAL jsonb_path_query(
                p."customFields"::jsonb,
                '$.**'
            ) AS json_value(value)
            WHERE
                p."deletedAt" IS NULL
                AND p."customFields" IS NOT NULL
                AND jsonb_typeof(json_value.value) IN (
                    'string',
                    'number',
                    'boolean'
                )
                AND (json_value.value #>> '{}')
                    ILIKE ${`%${keyword}%`}
        `;

        return rows.map((row) => row.id);
    } catch (error) {
        console.error("[PRODUCTION_EMAIL_REPORT] custom field search:", error.message);

        return [];
    }
}

// Ids of departments and staff whose name matches the keyword.
async function findDepartmentStaffMatchIds(keyword) {
    const contains = { contains: keyword, mode: "insensitive" };

    const [departments, staff] = await Promise.all([
        prisma.department
            .findMany({ where: { name: contains }, select: { id: true } })
            .catch(() => []),
        prisma.staffUser
            .findMany({
                where: {
                    OR: [
                        { firstName: contains },
                        { lastName: contains },
                        { email: contains },
                    ],
                },
                select: { id: true },
            })
            .catch(() => []),
    ]);

    return {
        departmentIds: departments.map((item) => String(item.id)),
        staffIds: staff.map((item) => String(item.id)),
    };
}

// ---------------------------------------------------
// POST
// ---------------------------------------------------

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

        if (
            !Array.isArray(selectedIds) ||
            selectedIds.some((id) => typeof id !== "string")
        ) {
            return NextResponse.json(
                {
                    success: false,
                    message: "selectedIds must be an array of production IDs.",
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

        // 3. Read filters
        const query = String(filters?.query ?? "").trim();

        const status = String(filters?.status ?? "all")
            .trim()
            .toLowerCase();

        const createdBy = String(filters?.createdBy ?? "").trim();
        const updatedBy = String(filters?.updatedBy ?? "").trim();

        const createdFrom = parseDate(filters?.createdFrom, "createdFrom");
        const createdTo = endOfDateExclusive(filters?.createdTo, "createdTo");
        const updatedFrom = parseDate(filters?.updatedFrom, "updatedFrom");
        const updatedTo = endOfDateExclusive(filters?.updatedTo, "updatedTo");

        if (createdFrom && createdTo && createdFrom >= createdTo) {
            return NextResponse.json(
                { success: false, message: "The creation date range is invalid." },
                { status: 400 },
            );
        }

        if (updatedFrom && updatedTo && updatedFrom >= updatedTo) {
            return NextResponse.json(
                { success: false, message: "The update date range is invalid." },
                { status: 400 },
            );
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

        // 4. Build Prisma filters
        const where = {
            deletedAt: null,
        };

        // Same search as the list page: production fields, item, machine,
        // shift, custom fields, department names and staff names.
        if (query) {
            const [customFieldIds, matches] = await Promise.all([
                findCustomFieldMatchIds(query),
                findDepartmentStaffMatchIds(query),
            ]);

            const contains = { contains: query, mode: "insensitive" };

            where.OR = [
                { remarks: contains },
                { item: { is: { ItemName: contains } } },
                { item: { is: { SKU: contains } } },
                { machine: { is: { machineName: contains } } },
                { shift: { is: { name: contains } } },
                ...(customFieldIds.length ? [{ id: { in: customFieldIds } }] : []),
                ...(matches.departmentIds.length
                    ? [{ departmentIds: { hasSome: matches.departmentIds } }]
                    : []),
                ...(matches.staffIds.length
                    ? [{ staffIds: { hasSome: matches.staffIds } }]
                    : []),
            ];
        }

        if (status === "active") {
            where.status = true;
        } else if (status === "inactive") {
            where.status = false;
        }

        if (selectedIds.length > 0) {
            where.id = { in: selectedIds };
        }

        if (createdBy) where[CREATED_BY_FIELD] = createdBy;
        if (updatedBy) where[UPDATED_BY_FIELD] = updatedBy;

        if (createdFrom || createdTo) {
            where.createdAt = {};
            if (createdFrom) where.createdAt.gte = createdFrom;
            if (createdTo) where.createdAt.lt = createdTo;
        }

        if (updatedFrom || updatedTo) {
            where.updatedAt = {};
            if (updatedFrom) where.updatedAt.gte = updatedFrom;
            if (updatedTo) where.updatedAt.lt = updatedTo;
        }

        // 5. Fetch productions
        const productions = await prisma.production.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            include: {
                shift: { select: { name: true } },
                machine: { select: { machineName: true, machineNumber: true } },
                item: { select: { ItemName: true, SKU: true, Unitid: true } },
            },
        });

        if (productions.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    message: "No production records match the selected IDs and filters.",
                },
                { status: 404 },
            );
        }

        const [userNames, lookups] = await Promise.all([
            buildUserNameMap(productions),
            buildLookups(productions),
        ]);

        const resolveUser = (value) =>
            value ? userNames.get(String(value)) || String(value) : "-";

        const getDepartmentNames = (item) => {
            const names = (item.departmentIds || [])
                .map((id) => lookups.departmentMap.get(String(id)))
                .filter(Boolean);

            return names.length ? names.join(", ") : "-";
        };

        const getStaffNames = (item) => {
            const names = (item.staffIds || [])
                .map((id) => lookups.staffMap.get(String(id)))
                .filter(Boolean);

            return names.length ? names.join(", ") : "-";
        };

        const getUnitAbbreviation = (item) =>
            lookups.unitMap.get(String(item.item?.Unitid))?.abbreviation || "";

        // 6. Generate Excel attachment (same columns as the list page export)
        let attachments = [];
        let fileName = null;

        if (attachExcel) {
            const customKeys = getCustomFieldKeys(productions);

            const rows = productions.map((item) => {
                const customFields = parseCustomFields(item.customFields);

                const customFieldColumns = Object.fromEntries(
                    customKeys.map((key) => [
                        formatCustomFieldLabel(key),
                        formatCustomFieldValue(customFields[key]),
                    ]),
                );

                return {
                    // ID: item.id,
                    "Production Date": formatDate(item.productionDate),
                    Shift: getShiftName(item),
                    "Machine": getMachineName(item),
                    "Machine Number": getMachineNumber(item),
                    "Item": getItemName(item),
                    "Production Quantity": item.productionQuantity + " " + getUnitAbbreviation(item) ?? "",
                    // Unit: getUnitAbbreviation(item) || "-",
                    Department: getDepartmentNames(item),
                    Staff: getStaffNames(item),
                    Remarks: item.remarks ?? "",

                    // All custom field columns have a separate prefix
                    ...customFieldColumns,

                    Status: item.status ? "Active" : "Inactive",
                    "Created Date": formatDate(item.createdAt),
                    "Created By": resolveUser(item[CREATED_BY_FIELD]),
                    "Updated Date": formatDate(item.updatedAt),
                    "Updated By": resolveUser(item[UPDATED_BY_FIELD]),
                };
            });

            // Create worksheet only after final row data is logged.
            const worksheet = XLSX.utils.json_to_sheet(rows);

            const headers = Object.keys(rows[0] || {});

            worksheet["!cols"] = headers.map((header) => ({
                wch: Math.min(
                    40,
                    Math.max(
                        12,
                        header.length + 2,
                        ...rows.map((row) => String(row[header] ?? "").length + 2),
                    ),
                ),
            }));

            const workbook = XLSX.utils.book_new();

            XLSX.utils.book_append_sheet(workbook, worksheet, "Production");

            const excelBuffer = XLSX.write(workbook, {
                type: "buffer",
                bookType: "xlsx",
            });

            fileName = `production-report-${new Date()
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

        const defaultMessage = "Please find the Production report for your review.";

        const emailText = [
            plainMessage || defaultMessage,
            "",
            `Total production records: ${productions.length}`,
            attachExcel ? `Attachment: ${fileName}` : "No Excel attachment included.",
            "",
            "Regards,",
            "Production Management Team",
        ].join("\n");

        const safeMessage = escapeHtml(plainMessage || defaultMessage).replace(
            /\r\n|\r|\n/g,
            "<br>",
        );

        const emailHtml = `
      <div style="font-family:Arial,sans-serif;color:#333;line-height:1.7">
        <h2 style="margin-bottom:16px">Production Report</h2>

        <p>${safeMessage}</p>

        <p>
          <strong>Total production records:</strong>
          ${productions.length}
        </p>

        <p>
          ${attachExcel
                ? "The Excel report is attached to this email."
                : "No Excel attachment was requested."
            }
        </p>

        <p>Regards,<br>Production Management Team</p>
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
                ? "Production report email added to the queue."
                : "Production report email sent successfully.",
            status: result.status,
            queued: result.queued,
            sent: result.sent,
            queueId: result.queueId,
            recipients: recipientEmails,
            productionCount: productions.length,
            attachmentIncluded: attachments.length > 0,
            fileName,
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
        console.error("[PRODUCTION_EMAIL_REPORT]", error);

        return NextResponse.json(
            {
                success: false,
                message:
                    error.message || "Failed to generate or send the production report.",
            },
            { status: 500 },
        );
    }
}