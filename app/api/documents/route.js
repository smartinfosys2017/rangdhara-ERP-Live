import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
    uploadStoredFile,
    deleteStoredFile,
} from "@/lib/file-storage";
import crypto from "crypto";
import { getAuthenticatedUser } from "@/lib/auth-user";
import {
    DOCUMENT_UPLOAD_FOLDER,
    getDocumentUploadUrl,
    getDocumentUploadFileName,
    buildDocumentRelativePath,
} from "@/lib/document/document-files";
import { validateReminder, saveReminder } from "@/lib/document/document-reminder";

// This route uses the file system, so it must run on the Node.js runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILES = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_URL_LENGTH = 2000;

const allowedSortFields = [
    "documentTitle",
    "documentUrl",
    "documentNumber",
    "issueDate",
    "validUntil",
    "status",
    "isDefault",
    "createdAt",
    "updatedAt",
];

const categorySortFields = [
    "groupName",
    "description",
    "status",
    "isDefault",
    "parentId",
    "createdAt",
    "updatedAt",
];

// Fields that live on DocumentVersion (sorted in memory using the current version)
const VERSION_SORT_FIELDS = ["documentNumber", "issueDate", "validUntil"];

/* -------------------------------------------------------------------------- */
/* GENERIC HELPERS                                                            */
/* -------------------------------------------------------------------------- */

const httpError = (message, status = 400) =>
    Object.assign(new Error(message), { status });

const jsonResponse = (data, status = 200) =>
    NextResponse.json(data, { status });

const isValidObject = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value);

const normalizeArray = (value) => (Array.isArray(value) ? value : []);

const normalizeString = (value) =>
    typeof value === "string" ? value.trim() : "";

const normalizeBoolean = (value, fallback = false) => {
    if (typeof value === "boolean") return value;

    if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();

        if (["true", "1", "yes", "active"].includes(normalized)) return true;
        if (["false", "0", "no", "inactive"].includes(normalized)) return false;
    }

    if (typeof value === "number") return value === 1;

    return fallback;
};

// Returns a cleaned http(s) URL, or null when empty. Adds https:// if missing.
const normalizeUrl = (value, label = "Document URL") => {
    let url = normalizeString(value);

    if (!url) return null;

    if (!/^https?:\/\//i.test(url)) {
        url = `https://${url}`;
    }

    if (url.length > MAX_URL_LENGTH) {
        throw httpError(`${label} cannot exceed ${MAX_URL_LENGTH} characters.`);
    }

    let parsed;

    try {
        parsed = new URL(url);
    } catch {
        throw httpError(`${label} must be a valid link.`);
    }

    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname) {
        throw httpError(`${label} must be a valid http(s) link.`);
    }

    return url;
};

const getPagination = (searchParams) => {
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(
        10000,
        Math.max(1, Number(searchParams.get("limit")) || 10)
    );

    return { page, limit, skip: (page - 1) * limit };
};

const getRequiredUserId = async () => {
    const user = await getAuthenticatedUser();

    if (!user?.id) {
        throw httpError("Unauthorized. Please login again.", 401);
    }

    return String(user.id);
};

const parseDate = (value, fieldName = "Date") => {
    if (value === null || value === undefined || value === "") return null;

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw httpError(`${fieldName} is invalid.`);
    }

    return date;
};

// Adds a createdAt / updatedAt style range to a Prisma where object.
const applyDateRange = (where, field, from, to, label) => {
    if (!from && !to) return;

    where[field] = {};

    if (from) {
        const start = parseDate(from, `${label} From`);
        start.setHours(0, 0, 0, 0);
        where[field].gte = start;
    }

    if (to) {
        const end = parseDate(to, `${label} To`);
        end.setHours(23, 59, 59, 999);
        where[field].lte = end;
    }
};
// Date-only values (issue date / valid until) are stored as UTC midnight,
// so the range must be built in UTC too.
const applyDateOnlyRange = (target, field, from, to, label) => {
    if (!from && !to) return;

    const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "");
    const range = {};

    if (from) {
        if (!isDay(from)) throw httpError(`${label} From is invalid.`);
        range.gte = new Date(`${from}T00:00:00.000Z`);
    }

    if (to) {
        if (!isDay(to)) throw httpError(`${label} To is invalid.`);
        range.lte = new Date(`${to}T23:59:59.999Z`);
    }

    target[field] = range;
};

// Converts Prisma errors into readable messages instead of a blind 500.
const mapPrismaError = (error) => {
    const code = error?.code;

    if (code === "P2002") {
        const fields = Array.isArray(error.meta?.target)
            ? error.meta.target.join(", ")
            : "value";
        return { status: 409, message: `A record with this ${fields} already exists.` };
    }

    if (code === "P2003") {
        return { status: 400, message: "A related record does not exist (invalid reference)." };
    }

    if (code === "P2025") {
        return { status: 404, message: "Record not found." };
    }

    if (code === "P2028" || code === "P2024") {
        return { status: 503, message: "The database is busy or timed out. Please try again." };
    }

    if (code === "P2021" || code === "P2022") {
        return {
            status: 500,
            message: "Database table or column is missing. Run your Prisma migration (prisma migrate dev / db push) and restart the server.",
        };
    }

    if (error?.name === "PrismaClientValidationError") {
        const detail = String(error.message || "").split("\n").filter(Boolean).pop();
        return {
            status: 500,
            message: "Database schema mismatch. Run `npx prisma generate`, restart the server and check field names.",
            detail,
        };
    }

    return null;
};

const getErrorResponse = (error, fallbackMessage) => {
    console.error(fallbackMessage, error);

    const isDev = process.env.NODE_ENV !== "production";

    const prismaInfo = mapPrismaError(error);

    if (prismaInfo) {
        return jsonResponse(
            {
                success: false,
                message: prismaInfo.message,
                error: isDev ? prismaInfo.detail || error.message : undefined,
            },
            prismaInfo.status
        );
    }

    const status =
        Number.isInteger(error?.status) &&
            error.status >= 400 &&
            error.status < 600
            ? error.status
            : 500;

    return jsonResponse(
        {
            success: false,
            message:
                status === 500
                    ? isDev
                        ? `${fallbackMessage} (${String(error?.message || "").split("\n").filter(Boolean).pop()})`
                        : fallbackMessage
                    : error.message,
            error: isDev ? error?.message : undefined,
        },
        status
    );
};

// Longer timeouts: remote databases easily exceed Prisma's 5s default.
const runTransaction = (callback) =>
    prisma.$transaction(callback, { maxWait: 10000, timeout: 30000 });

/* -------------------------------------------------------------------------- */
/* VALIDATION                                                                 */
/* -------------------------------------------------------------------------- */

const validateDocumentNumber = (documentNumber) => {
    if (!documentNumber) {
        throw httpError("Document number is required.");
    }

    if (documentNumber.length > 100) {
        throw httpError("Document number cannot exceed 100 characters.");
    }
};

// Valid Until cannot be earlier than Issue Date.
const validateDocumentDates = (issueDate, validUntil) => {
    if (
        issueDate &&
        validUntil &&
        validUntil.getTime() < issueDate.getTime()
    ) {
        throw httpError("Valid Until cannot be earlier than Issue Date.");
    }
};

// undefined = the form did not send a reminder, so leave the saved one alone
const checkReminder = (reminder, validUntil, isLifetime) => {
    if (reminder === undefined) return;

    const errors = validateReminder(reminder, {
        validUntil: validUntil ? validUntil.toISOString().slice(0, 10) : "",
        isLifetime,
    });
    const [message] = Object.values(errors);
    if (message) throw httpError(message);
};

/*
 * Renewal rule:
 */
const validateAgainstPreviousVersions = (previousVersions, next) => {
    if (!previousVersions.length) return;

    // If any previous version was lifetime, the next must also be lifetime.
    const hasLifetimeVersion = previousVersions.some(
        (version) => version.isLifetime
    );

    if (hasLifetimeVersion && !next.isLifetime) {
        throw httpError(
            "A previous version is lifetime, so the new version must also be lifetime."
        );
    }

    if (next.isLifetime || !next.validUntil) return;

    // Find the latest Valid Until from all previous non-lifetime versions.
    const latestValidUntil = previousVersions
        .filter((version) => version.validUntil)
        .reduce((latest, version) => {
            if (!latest || version.validUntil > latest) {
                return version.validUntil;
            }

            return latest;
        }, null);

    if (
        latestValidUntil &&
        next.validUntil.getTime() < latestValidUntil.getTime()
    ) {
        throw httpError(
            "Valid Until cannot be earlier than the Valid Until of any previous version."
        );
    }
};

/* -------------------------------------------------------------------------- */
/* FORM DATA / JSON REQUEST BODY                                              */
/* -------------------------------------------------------------------------- */

const parseRequestBody = async (request) => {
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
        const formData = await request.formData();
        const raw = formData.get("data");

        let body = {};

        try {
            body = raw ? JSON.parse(String(raw)) : {};
        } catch {
            throw httpError("Invalid form data.");
        }

        if (!isValidObject(body)) {
            throw httpError("Invalid request data.");
        }

        const files = formData
            .getAll("attachments")
            .filter((file) => typeof file !== "string" && file.size > 0);

        return { body, files };
    }

    let body;

    try {
        body = await request.json();
    } catch {
        throw httpError("Invalid JSON request body.");
    }

    if (!isValidObject(body)) {
        throw httpError("Invalid request data.");
    }

    return { body, files: [] };
};

/* -------------------------------------------------------------------------- */
/* FILE HELPERS                                                               */
/* -------------------------------------------------------------------------- */


const deleteFiles = async (attachments = []) => {
    const results = await Promise.allSettled(
        attachments.map((file) =>
            deleteStoredFile({
                storageProvider: file?.storageProvider,
                storageBucket: file?.storageBucket,
                storageEndpoint: file?.storageEndpoint,
                path: file?.path,
                url: file?.url,
            })
        )
    );

    results.forEach((result) => {
        if (result.status === "rejected") {
            console.error(
                "Document attachment delete error:",
                result.reason
            );
        }
    });
};


// ctx = { categoryName, documentNumber, documentTitle }
const resolveStamp = (value, fallback) => {
    const n = Number(value);
    // Accept the client's timestamp only if it is a recent integer.
    return Number.isInteger(n) && Math.abs(Date.now() - n) < 24 * 60 * 60 * 1000
        ? n
        : fallback;
};


const saveFiles = async (files, ctx = {}) => {
    if (!files.length) return [];

    if (files.length > MAX_FILES) {
        throw httpError(`You can attach up to ${MAX_FILES} files.`);
    }

    const saved = [];

    try {
        for (const [index, file] of files.entries()) {
            if (file.size > MAX_FILE_SIZE) {
                throw httpError(`${file.name} is larger than 10 MB.`);
            }

            const relativePath = buildDocumentRelativePath({
                categoryName: ctx.categoryName,
                documentNumber: ctx.documentNumber,
                documentTitle: ctx.documentTitle,
                originalName: file.name,
                stamp: resolveStamp(
                    ctx.stamps?.[index],
                    Date.now() + index
                ),
            });

            const storedFile = await uploadStoredFile({
                file,
                relativePath,
            });

            saved.push({
                id: crypto.randomUUID(),
                name: file.name,
                url: storedFile.url,
                path: storedFile.path,
                size: file.size,
                type: file.type || "application/octet-stream",
                storageProvider: storedFile.storageProvider,
                ...(storedFile.storageBucket
                    ? { storageBucket: storedFile.storageBucket }
                    : {}),
                ...(storedFile.storageEndpoint
                    ? { storageEndpoint: storedFile.storageEndpoint }
                    : {}),
            });
        }

        return saved;
    } catch (error) {
        await deleteFiles(saved);
        throw error;
    }
};


// Ids of the Documents root group(s) and every descendant group.
const getDocumentGroupIds = async (db = prisma) => {
    const groups = await db.itemGroup.findMany({
        where: { deletedAt: null },
        select: { id: true, parentId: true, isDocument: true },
    });

    const included = new Set(
        groups
            .filter((group) => !group.parentId && group.isDocument === true)
            .map((group) => String(group.id))
    );

    const queue = [...included];

    while (queue.length > 0) {
        const parentId = queue.shift();

        for (const group of groups) {
            const id = String(group.id);

            if (
                group.parentId &&
                String(group.parentId) === parentId &&
                !included.has(id)
            ) {
                included.add(id);
                queue.push(id);
            }
        }
    }

    return [...included];
};
/* -------------------------------------------------------------------------- */
/* ITEM GROUP CATEGORY HELPERS                                                */
/* -------------------------------------------------------------------------- */

const getCategoryNames = async (categoryIds) => {
    if (!categoryIds.length) return {};

    const allowedIds = await getDocumentGroupIds();
    const ids = categoryIds.filter((id) => allowedIds.includes(String(id)));

    if (!ids.length) return {};

    const categories = await prisma.itemGroup.findMany({
        where: {
            id: { in: ids },
            deletedAt: null,
        },
        select: { id: true, groupName: true },
    });

    return Object.fromEntries(
        categories.map((category) => [category.id, category.groupName])
    );
};

const validateCategory = async (categoryId) => {
    if (!categoryId) {
        throw httpError("Document category is required.");
    }

    const allowedIds = await getDocumentGroupIds();

    if (!allowedIds.includes(String(categoryId))) {
        throw httpError(
            "Selected document category is not part of the Documents group."
        );
    }

    const category = await prisma.itemGroup.findFirst({
        where: {
            id: categoryId,
            deletedAt: null,
            status: true,
        },
        select: { id: true, groupName: true },
    });

    if (!category) {
        throw httpError(
            "Selected document category was not found or is inactive."
        );
    }

    return category;
};

/* -------------------------------------------------------------------------- */
/* ITEM GROUP CATEGORY LIST                                                   */
/* -------------------------------------------------------------------------- */

const getDocumentCategories = async (searchParams) => {
    const { page, limit, skip } = getPagination(searchParams);

    const query = searchParams.get("query")?.trim() || "";
    const status = searchParams.get("status");
    const createdBy = searchParams.get("createdBy");
    const updatedBy = searchParams.get("updatedBy");
    const requestedSort = searchParams.get("sort");

    const sort = categorySortFields.includes(requestedSort)
        ? requestedSort
        : "groupName";

    const dir =
        searchParams.get("dir")?.toLowerCase() === "desc" ? "desc" : "asc";

    const documentGroupIds = await getDocumentGroupIds();

    const where = { deletedAt: null, id: { in: documentGroupIds } };

    if (status === "active") where.status = true;
    else if (status === "inactive") where.status = false;

    if (createdBy) where.createby = createdBy;
    if (updatedBy) where.updateby = updatedBy;

    applyDateRange(
        where,
        "createdAt",
        searchParams.get("createdFrom"),
        searchParams.get("createdTo"),
        "Created"
    );

    applyDateRange(
        where,
        "updatedAt",
        searchParams.get("updatedFrom"),
        searchParams.get("updatedTo"),
        "Updated"
    );

    if (query) {
        where.OR = [
            { groupName: { contains: query, mode: "insensitive" } },
            { description: { contains: query, mode: "insensitive" } },
        ];
    }

    const [total, categories] = await Promise.all([
        prisma.itemGroup.count({ where }),
        prisma.itemGroup.findMany({
            where,
            orderBy: { [sort]: dir },
            skip,
            take: limit,
        }),
    ]);

    const parentIds = [
        ...new Set(categories.map((c) => c.parentId).filter(Boolean)),
    ];

    const parents = parentIds.length
        ? await prisma.itemGroup.findMany({
            where: { id: { in: parentIds } },
            select: { id: true, groupName: true },
        })
        : [];

    const parentMap = new Map(
        parents.map((parent) => [parent.id, parent.groupName || "-"])
    );

    const data = categories.map((category) => ({
        ...category,
        categoryName: category.groupName,
        parentName: category.parentId
            ? parentMap.get(category.parentId) || "-"
            : "",
    }));

    return jsonResponse({
        success: true,
        message: "Document categories fetched successfully.",
        data,
        pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        },
    });
};

/* -------------------------------------------------------------------------- */
/* DOCUMENT / VERSION HELPERS                                                 */
/* -------------------------------------------------------------------------- */

const CURRENT_VERSION_INCLUDE = {
    versions: {
        where: {
            isCurrent: true,
            deletedAt: null,
        },
        take: 1,
        include: { reminder: true },
    },
    _count: {
        select: {
            versions: {
                where: {
                    deletedAt: null,
                },
            },
        },
    },
};

const getCurrentVersion = (document) => document?.versions?.[0] || null;

/* -------------------------------------------------------------------------- */
/* USER NAMES (createby / updateby store user ids)                            */
/* -------------------------------------------------------------------------- */

// Prisma models searched (in order) to turn an id into a display name.
// Change this list if your users live in a differently named model.
const USER_MODEL_CANDIDATES = ["user", "staff"];

const getDisplayName = (record) => {
    const fullName = [record.firstName, record.lastName]
        .filter(Boolean)
        .join(" ");

    return (
        record.name ||
        record.fullName ||
        record.displayName ||
        fullName ||
        record.username ||
        record.email ||
        ""
    );
};

const getUserNames = async (ids) => {
    const unique = [...new Set(normalizeArray(ids).filter(Boolean).map(String))];
    const names = {};

    if (!unique.length) return names;

    for (const modelName of USER_MODEL_CANDIDATES) {
        const missing = unique.filter((id) => !names[id]);

        if (!missing.length) break;

        const model = prisma[modelName];

        if (!model?.findMany) continue;

        const attempts = [missing];

        const numeric = missing.map(Number).filter(Number.isInteger);
        if (numeric.length) attempts.push(numeric);

        for (const idList of attempts) {
            try {
                const records = await model.findMany({
                    where: { id: { in: idList } },
                });

                records.forEach((record) => {
                    const name = getDisplayName(record);
                    if (name) names[String(record.id)] = name;
                });

                break;
            } catch {
                // wrong id type for this model, try the next attempt
            }
        }
    }

    return names;
};

// Category names + user names for one or many documents.
const getLookups = async (records) => {
    const list = (Array.isArray(records) ? records : [records]).filter(Boolean);

    const categoryIds = [
        ...new Set(list.map((record) => record.categoryId).filter(Boolean)),
    ];

    const userIds = list.flatMap((record) => [record.createby, record.updateby]);

    const [categoryNames, userNames] = await Promise.all([
        getCategoryNames(categoryIds),
        getUserNames(userIds),
    ]);

    return { categoryNames, userNames };
};

/*
 * Response shape used by the list:
 *   documentUrl          -> document-level URL            (Document.documentUrl)
 *   description          -> document-level description    (Document.documentDescription)
 *   versionDocumentUrl   -> current version URL           (DocumentVersion.documentUrl)
 *   documentDescription  -> current version description
 *   documentNumber, issueDate, validUntil, isLifetime, attachments
 *                        -> current version fields
 */
const formatDocument = (document, lookups = {}) => {
    const categoryNames = lookups.categoryNames || {};
    const userNames = lookups.userNames || {};
    const currentVersion = getCurrentVersion(document);

    const { versions, _count, ...documentData } = document;

    return {
        ...documentData,

        categoryName: document.categoryId
            ? categoryNames[document.categoryId] || ""
            : "",

        // Document-level
        documentUrl: document.documentUrl || "",
        description: document.documentDescription || "",

        versionId: currentVersion?.id || null,
        versionNumber: currentVersion?.versionNumber || 0,
        versionCount: _count?.versions || 0,

        // Current-version level
        documentNumber: currentVersion?.documentNumber || "",
        versionDocumentUrl: currentVersion?.documentUrl || "",
        documentDescription: currentVersion?.documentDescription || "",
        issueDate: currentVersion?.issueDate || null,
        validUntil: currentVersion?.isLifetime
            ? null
            : currentVersion?.validUntil || null,
        isLifetime: currentVersion?.isLifetime || false,
        attachments: normalizeArray(currentVersion?.attachments),

        tags: normalizeArray(document.tags),
        customFields: document.customFields || {},
        reminder: currentVersion?.reminder?.deletedAt ? null : currentVersion?.reminder || null,
        createdByName:
            userNames[String(document.createby)] || document.createby || "",
        updatedByName:
            userNames[String(document.updateby)] || document.updateby || "",
    };
};

const compareValues = (a, b, direction = "asc") => {
    const multiplier = direction === "desc" ? -1 : 1;

    if (a === null || a === undefined) {
        return b === null || b === undefined ? 0 : 1;
    }

    if (b === null || b === undefined) return -1;

    const first = a instanceof Date ? a.getTime() : a;
    const second = b instanceof Date ? b.getTime() : b;

    if (typeof first === "string") {
        return (
            first.localeCompare(String(second), undefined, {
                sensitivity: "base",
            }) * multiplier
        );
    }

    return (first < second ? -1 : first > second ? 1 : 0) * multiplier;
};

/* -------------------------------------------------------------------------- */
/* VERSION HISTORY                                                            */
/* -------------------------------------------------------------------------- */

const getDocumentVersions = async (searchParams) => {
    const documentId = searchParams.get("documentId");

    if (!documentId) {
        throw httpError("Document ID is required.");
    }

    const versions = await prisma.documentVersion.findMany({
        where: {
            documentId,
            deletedAt: null,
        },
        orderBy: { versionNumber: "desc" },
        include: { reminder: true },
    });

    const userNames = await getUserNames(
        versions.flatMap((version) => [version.createby, version.updateby])
    );

    return jsonResponse({
        success: true,
        data: versions.map((version) => ({
            ...version,
            versionDocumentUrl: version.documentUrl || "",
            attachments: normalizeArray(version.attachments),
            createdByName:
                userNames[String(version.createby)] || version.createby || "",
            updatedByName:
                userNames[String(version.updateby)] || version.updateby || "",
        })),
    });
};

/* -------------------------------------------------------------------------- */
/* GET: DOCUMENTS / CATEGORIES / VERSIONS                                     */
/* -------------------------------------------------------------------------- */

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);

        const type = searchParams.get("type") || "documents";

        if (type === "categories") {
            return await getDocumentCategories(searchParams);
        }

        if (type === "versions") {
            return await getDocumentVersions(searchParams);
        }

        const query = searchParams.get("query")?.trim() || "";
        const status = searchParams.get("status");
        const createdBy = searchParams.get("createdBy");
        const updatedBy = searchParams.get("updatedBy");

        const { page, limit, skip } = getPagination(searchParams);

        const requestedSort = searchParams.get("sort");

        const sort = allowedSortFields.includes(requestedSort)
            ? requestedSort
            : "createdAt";

        const dir =
            searchParams.get("dir")?.toLowerCase() === "asc" ? "asc" : "desc";

        const where = { deletedAt: null, isCategory: false };

        if (status === "active") where.status = true;
        else if (status === "inactive") where.status = false;

        if (createdBy) where.createby = createdBy;
        if (updatedBy) where.updateby = updatedBy;

        applyDateRange(
            where,
            "createdAt",
            searchParams.get("createdFrom"),
            searchParams.get("createdTo"),
            "Created"
        );

        applyDateRange(
            where,
            "updatedAt",
            searchParams.get("updatedFrom"),
            searchParams.get("updatedTo"),
            "Updated"
        );
        // Issue Date and Valid Until filters (current version only)
        const currentVersionWhere = { isCurrent: true, deletedAt: null };

        applyDateOnlyRange(
            currentVersionWhere,
            "issueDate",
            searchParams.get("issueDateFrom"),
            searchParams.get("issueDateTo"),
            "Issue Date"
        );

        applyDateOnlyRange(
            currentVersionWhere,
            "validUntil",
            searchParams.get("validUntilFrom"),
            searchParams.get("validUntilTo"),
            "Valid Until"
        );

        if (currentVersionWhere.issueDate || currentVersionWhere.validUntil) {
            where.versions = { some: currentVersionWhere };
        }
        if (query) {
            const matchingAttachmentVersions = await prisma.documentVersion.findMany({
                where: {
                    isCurrent: true,
                    deletedAt: null,
                },
                select: {
                    documentId: true,
                    attachments: true,
                },
            });

            const searchTerm = query.toLowerCase();

            const attachmentDocumentIds = [
                ...new Set(
                    matchingAttachmentVersions
                        .filter((version) =>
                            normalizeArray(version.attachments).some((file) => {
                                const savedPath = String(file?.path || file?.url || "");
                                const savedFileName = decodeURIComponent(
                                    savedPath.split("/").pop() || "",
                                );

                                return savedFileName.toLowerCase().includes(searchTerm);
                            }),
                        )
                        .map((version) => version.documentId),
                ),
            ];

            where.OR = [
                { documentTitle: { contains: query, mode: "insensitive" } },
                { documentUrl: { contains: query, mode: "insensitive" } },
                {
                    documentDescription: {
                        contains: query,
                        mode: "insensitive",
                    },
                },
                {
                    versions: {
                        some: {
                            isCurrent: true,
                            deletedAt: null,
                            OR: [
                                {
                                    documentNumber: {
                                        contains: query,
                                        mode: "insensitive",
                                    },
                                },
                                {
                                    documentUrl: {
                                        contains: query,
                                        mode: "insensitive",
                                    },
                                },
                                {
                                    documentDescription: {
                                        contains: query,
                                        mode: "insensitive",
                                    },
                                },
                            ],
                        },
                    },
                },
                ...(attachmentDocumentIds.length
                    ? [{ id: { in: attachmentDocumentIds } }]
                    : []),
            ];
        }

        let records;
        let total;

        if (VERSION_SORT_FIELDS.includes(sort)) {
            // Version fields belong to a one-to-many relation, so sort in memory
            // using the current version and then paginate.
            const allRecords = await prisma.document.findMany({
                where,
                include: CURRENT_VERSION_INCLUDE,
            });

            allRecords.sort((a, b) =>
                compareValues(
                    getCurrentVersion(a)?.[sort] ?? null,
                    getCurrentVersion(b)?.[sort] ?? null,
                    dir
                )
            );

            total = allRecords.length;
            records = allRecords.slice(skip, skip + limit);
        } else {
            [records, total] = await Promise.all([
                prisma.document.findMany({
                    where,
                    orderBy: { [sort]: dir },
                    skip,
                    take: limit,
                    include: CURRENT_VERSION_INCLUDE,
                }),
                prisma.document.count({ where }),
            ]);
        }

        const lookups = await getLookups(records);

        return jsonResponse({
            success: true,
            data: records.map((record) => formatDocument(record, lookups)),
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return getErrorResponse(error, "Failed to fetch documents.");
    }
}

/* -------------------------------------------------------------------------- */
/* POST: ADD VERSION (RENEWAL)                                                */
/* body.action === "addVersion"                                               */
/* -------------------------------------------------------------------------- */

const handleAddVersion = async (request, body, files) => {
    let uploaded = [];

    try {
        const userId = await getRequiredUserId();

        const documentId = body.documentId || body.id;

        if (!documentId) {
            throw httpError("Document ID is required.");
        }

        const documentNumber = normalizeString(body.documentNumber);
        validateDocumentNumber(documentNumber);

        const versionDocumentUrl = normalizeUrl(
            body.versionDocumentUrl,
            "Version document URL"
        );

        const versionDescription =
            normalizeString(body.documentDescription) || null;

        const issueDate = parseDate(body.issueDate, "Issue Date");
        // validateIssueDate(issueDate);

        const isLifetime = normalizeBoolean(body.isLifetime, false);

        const validUntil = isLifetime
            ? null
            : parseDate(body.validUntil, "Valid Until");

        validateDocumentDates(issueDate, validUntil);
        checkReminder(body.reminder, validUntil, isLifetime);

        const parent = await prisma.document.findFirst({
            where: { id: documentId, isCategory: false, deletedAt: null },
            select: { documentTitle: true, categoryId: true },
        });

        if (!parent) throw httpError("Document not found.", 404);

        const categoryNames = await getCategoryNames([parent.categoryId]);

        uploaded = await saveFiles(files, {
            categoryName: categoryNames[parent.categoryId],
            documentNumber,
            documentTitle: parent.documentTitle,
            stamps: body.attachmentStamps,
        });

        const document = await runTransaction(async (tx) => {
            const existing = await tx.document.findFirst({
                where: { id: documentId, isCategory: false, deletedAt: null },
                include: CURRENT_VERSION_INCLUDE,
            });

            if (!existing) {
                throw httpError("Document not found.", 404);
            }

            const previousVersions = await tx.documentVersion.findMany({
                where: {
                    documentId,
                    deletedAt: null,
                },
                select: {
                    isLifetime: true,
                    validUntil: true,
                },
            });

            validateAgainstPreviousVersions(previousVersions, {
                isLifetime,
                validUntil,
            });

            const aggregate = await tx.documentVersion.aggregate({
                where: { documentId },
                _max: { versionNumber: true },
            });

            await tx.documentVersion.updateMany({
                where: {
                    documentId,
                    isCurrent: true,
                    deletedAt: null,
                },
                data: {
                    isCurrent: false,
                    updateby: userId,
                    updatedAt: new Date(),
                },
            });

            const created = await tx.documentVersion.create({
                data: {
                    documentId,
                    versionNumber: (aggregate._max.versionNumber || 0) + 1,
                    documentNumber,
                    documentUrl: versionDocumentUrl,
                    documentDescription: versionDescription,
                    issueDate,
                    validUntil,
                    isLifetime,
                    attachments: uploaded,
                    isCurrent: true,
                    createby: userId,
                },
            });

            if (body.reminder !== undefined) {
                await saveReminder(tx, created.id, body.reminder, { isLifetime }, userId);
            }

            await tx.document.update({
                where: { id: documentId },
                data: { updateby: userId, updatedAt: new Date() },
            });

            return tx.document.findUnique({
                where: { id: documentId },
                include: CURRENT_VERSION_INCLUDE,
            });
        });

        uploaded = [];

        const lookups = await getLookups([document]);

        return jsonResponse(
            {
                success: true,
                message: `Version ${getCurrentVersion(document)?.documentNumber} added successfully.`,
                data: formatDocument(document, lookups),
            },
            201
        );
    } catch (error) {
        if (uploaded.length) await deleteFiles(uploaded);

        return getErrorResponse(error, "Failed to add document version.");
    }
};

/* -------------------------------------------------------------------------- */
/* POST: CREATE DOCUMENT + FIRST VERSION                                      */
/* -------------------------------------------------------------------------- */

export async function POST(request) {
    let uploaded = [];

    try {
        const { body, files } = await parseRequestBody(request);

        if (body.action === "addVersion") {
            return await handleAddVersion(request, body, files);
        }

        const userId = await getRequiredUserId();

        if (normalizeBoolean(body.isCategory, false)) {
            throw httpError(
                "Document categories must be created in Item Group with the Document option enabled."
            );
        }

        if (
            body.customFields !== undefined &&
            !isValidObject(body.customFields)
        ) {
            throw httpError("Custom fields must be a valid object.");
        }

        const documentTitle = normalizeString(body.documentTitle);

        if (!documentTitle) {
            throw httpError("Document title is required.");
        }

        if (documentTitle.length > 255) {
            throw httpError("Document title cannot exceed 255 characters.");
        }

        // Document-level URL (optional)
        const documentUrl = normalizeUrl(body.documentUrl, "Document URL");

        // Document-level description is required.
        const description = normalizeString(body.description);

        if (!description) {
            throw httpError("Description is required.");
        }

        const categoryId = body.categoryId || null;
        const category = await validateCategory(categoryId);

        // Version-level fields
        const documentNumber = normalizeString(body.documentNumber);
        validateDocumentNumber(documentNumber);

        const versionDocumentUrl = normalizeUrl(
            body.versionDocumentUrl,
            "Version document URL"
        );

        const versionDescription =
            normalizeString(body.documentDescription) || null;

        const issueDate = parseDate(body.issueDate, "Issue Date");
        // validateIssueDate(issueDate);

        const isLifetime = normalizeBoolean(body.isLifetime, false);

        const validUntil = isLifetime
            ? null
            : parseDate(body.validUntil, "Valid Until");

        validateDocumentDates(issueDate, validUntil);
        checkReminder(body.reminder, validUntil, isLifetime);

        const status = normalizeBoolean(body.status, true);
        const isDefault = normalizeBoolean(body.isDefault, false);

        uploaded = await saveFiles(files, {
            categoryName: category.groupName,
            documentNumber,
            documentTitle,
            stamps: body.attachmentStamps,
        });

        const document = await runTransaction(async (tx) => {
            if (isDefault) {
                await tx.document.updateMany({
                    where: {
                        isCategory: false,
                        isDefault: true,
                        deletedAt: null,
                    },
                    data: {
                        isDefault: false,
                        updateby: userId,
                        updatedAt: new Date(),
                    },
                });
            }

            const created = await tx.document.create({
                data: {
                    isCategory: false,
                    documentTitle,
                    documentUrl,
                    documentDescription: description,
                    categoryId,
                    customFields: body.customFields || {},
                    tags: normalizeArray(body.tags),
                    status,
                    isDefault,
                    createby: userId,

                    versions: {
                        create: {
                            versionNumber: 1,
                            documentNumber,
                            documentUrl: versionDocumentUrl,
                            documentDescription: versionDescription,
                            issueDate,
                            validUntil,
                            isLifetime,
                            attachments: uploaded,
                            isCurrent: true,
                            createby: userId,
                        },
                    },
                },
                include: CURRENT_VERSION_INCLUDE,
            });

            if (body.reminder !== undefined) {
                await saveReminder(tx, created.versions[0].id, body.reminder, { isLifetime }, userId);
            }
            return created;

        });

        uploaded = [];

        const lookups = await getLookups([document]);

        return jsonResponse(
            {
                success: true,
                message: "Document created successfully.",
                data: formatDocument(document, lookups),
            },
            201
        );
    } catch (error) {
        if (uploaded.length) await deleteFiles(uploaded);

        return getErrorResponse(error, "Failed to create document.");
    }
}
const handleEditVersion = async (body, files) => {
    let uploaded = [];

    try {
        const userId = await getRequiredUserId();
        const { id, versionId } = body;

        if (!id) throw httpError("Record ID is required.");
        if (!versionId) throw httpError("Version ID is required.");

        const version = await prisma.documentVersion.findFirst({
            where: {
                id: versionId,
                documentId: id,
                deletedAt: null,
            },
        });

        if (!version) {
            throw httpError("Document version not found.", 404);
        }

        const documentNumber = normalizeString(body.documentNumber);
        validateDocumentNumber(documentNumber);

        const versionDocumentUrl = normalizeUrl(
            body.versionDocumentUrl,
            "Version document URL"
        );

        const issueDate = parseDate(body.issueDate, "Issue Date");
        const isLifetime = normalizeBoolean(body.isLifetime, false);

        const validUntil = isLifetime
            ? null
            : parseDate(body.validUntil, "Valid Until");

        validateDocumentDates(issueDate, validUntil);
        checkReminder(body.reminder, validUntil, isLifetime);

        const versionDescription =
            normalizeString(body.documentDescription) || null;

        const currentFiles = normalizeArray(version.attachments);

        const attachmentListProvided = Array.isArray(
            body.existingAttachments
        );

        const keepUrls = attachmentListProvided
            ? new Set(
                body.existingAttachments
                    .map((file) => file?.url)
                    .filter((url) => typeof url === "string")
            )
            : null;

        const kept = attachmentListProvided
            ? currentFiles.filter((file) => keepUrls.has(file.url))
            : currentFiles;

        const removed = attachmentListProvided
            ? currentFiles.filter((file) => !keepUrls.has(file.url))
            : [];

        const parent = await prisma.document.findFirst({
            where: { id, deletedAt: null },
            select: { documentTitle: true, categoryId: true },
        });

        const categoryNames = await getCategoryNames([parent?.categoryId]);

        uploaded = await saveFiles(files, {
            categoryName: categoryNames[parent?.categoryId],
            documentNumber,
            documentTitle: parent?.documentTitle,
            stamps: body.attachmentStamps,
        });

        const nextAttachments = [...kept, ...uploaded];

        if (nextAttachments.length > MAX_FILES) {
            throw httpError(`You can attach up to ${MAX_FILES} files.`);
        }

        const updatedVersion = await runTransaction(async (tx) => {
            const updated = await tx.documentVersion.update({
                where: { id: versionId },
                data: {
                    documentNumber,
                    documentUrl: versionDocumentUrl,
                    documentDescription: versionDescription,
                    issueDate,
                    validUntil,
                    isLifetime,
                    attachments: nextAttachments,
                    updateby: userId,
                    updatedAt: new Date(),
                },
            });

            await tx.document.update({
                where: { id },
                data: {
                    updateby: userId,
                    updatedAt: new Date(),
                },
            });

            if (body.reminder !== undefined) {
                await saveReminder(tx, versionId, body.reminder, { isLifetime }, userId);
            }

            return updated;
        });

        uploaded = [];

        if (removed.length) {
            await deleteFiles(removed);
        }

        return jsonResponse({
            success: true,
            message: `Version v${updatedVersion.documentNumber} updated successfully.`,
            data: {
                ...updatedVersion,
                versionDocumentUrl: updatedVersion.documentUrl || "",
                attachments: normalizeArray(updatedVersion.attachments),
            },
        });
    } catch (error) {
        if (uploaded.length) await deleteFiles(uploaded);

        throw error;
    }
};
/* -------------------------------------------------------------------------- */
/* PUT: EDIT DOCUMENT (CORRECTS THE CURRENT VERSION IN PLACE)                 */
/* Renewals must use POST { action: "addVersion" }.                           */
/* -------------------------------------------------------------------------- */
const handleSaveReminder = async ({ id, versionId, reminder }) => {
    const userId = await getRequiredUserId();
    if (!id || !versionId || !reminder) throw httpError("Version and reminder are required.");

    const version = await prisma.documentVersion.findFirst({
        where: { id: versionId, documentId: id, deletedAt: null },
    });
    if (!version) throw httpError("Document version not found.", 404);

    checkReminder(reminder, version.validUntil, version.isLifetime);
    await runTransaction((tx) =>
        saveReminder(tx, versionId, reminder, { isLifetime: version.isLifetime }, userId)
    );

    return jsonResponse({ success: true, message: "Reminder saved." });
};

export async function PUT(request) {
    let uploaded = [];

    try {
        const { body, files } = await parseRequestBody(request);

        if (body.action === "editVersion") {
            return await handleEditVersion(body, files);
        }
        if (body.action === "saveReminder") return await handleSaveReminder(body);
        const id = body.id;

        if (!id) {
            throw httpError("Record ID is required.");
        }

        const existing = await prisma.document.findFirst({
            where: { id, isCategory: false, deletedAt: null },
            include: CURRENT_VERSION_INCLUDE,
        });

        if (!existing) {
            throw httpError("Document not found.", 404);
        }

        const userId = await getRequiredUserId();

        if (
            body.customFields !== undefined &&
            !isValidObject(body.customFields)
        ) {
            throw httpError("Custom fields must be a valid object.");
        }

        const currentVersion = getCurrentVersion(existing);

        /* ---------------- Document-level fields ---------------- */

        const documentTitle =
            body.documentTitle !== undefined
                ? normalizeString(body.documentTitle)
                : existing.documentTitle;

        if (!documentTitle) {
            throw httpError("Document title is required.");
        }

        if (documentTitle.length > 255) {
            throw httpError("Document title cannot exceed 255 characters.");
        }

        const documentUrl =
            body.documentUrl !== undefined
                ? normalizeUrl(body.documentUrl, "Document URL")
                : existing.documentUrl || null;

        const categoryId =
            body.categoryId !== undefined
                ? body.categoryId || null
                : existing.categoryId;

        const category = await validateCategory(categoryId);

        const description =
            body.description !== undefined
                ? normalizeString(body.description)
                : existing.documentDescription || "";

        if (!description) {
            throw httpError("Description is required.");
        }

        const status =
            body.status !== undefined
                ? normalizeBoolean(body.status, existing.status)
                : existing.status;

        const isDefault =
            body.isDefault !== undefined
                ? normalizeBoolean(body.isDefault, existing.isDefault)
                : existing.isDefault;

        const tags =
            body.tags !== undefined
                ? normalizeArray(body.tags)
                : normalizeArray(existing.tags);

        const customFields =
            body.customFields !== undefined
                ? body.customFields
                : existing.customFields || {};

        /* ---------------- Current-version fields ---------------- */

        const documentNumber =
            body.documentNumber !== undefined
                ? normalizeString(body.documentNumber)
                : currentVersion?.documentNumber || "";

        validateDocumentNumber(documentNumber);

        const versionDocumentUrl =
            body.versionDocumentUrl !== undefined
                ? normalizeUrl(body.versionDocumentUrl, "Version document URL")
                : currentVersion?.documentUrl || null;

        const versionDescription =
            body.documentDescription !== undefined
                ? normalizeString(body.documentDescription) || null
                : currentVersion?.documentDescription || null;

        const issueDate =
            body.issueDate !== undefined
                ? parseDate(body.issueDate, "Issue Date")
                : currentVersion?.issueDate || null;
        // validateIssueDate(issueDate);

        const isLifetime =
            body.isLifetime !== undefined
                ? normalizeBoolean(
                    body.isLifetime,
                    currentVersion?.isLifetime || false
                )
                : currentVersion?.isLifetime || false;

        const validUntil = isLifetime
            ? null
            : body.validUntil !== undefined
                ? parseDate(body.validUntil, "Valid Until")
                : currentVersion?.validUntil || null;

        validateDocumentDates(issueDate, validUntil);
        checkReminder(body.reminder, validUntil, isLifetime);

        // The edited valid-until must still respect the previous version.
        if (currentVersion) {
            const previousVersions = await prisma.documentVersion.findMany({
                where: {
                    documentId: id,
                    id: { not: currentVersion.id },
                    deletedAt: null,
                },
                select: {
                    isLifetime: true,
                    validUntil: true,
                },
            });

            validateAgainstPreviousVersions(previousVersions, {
                isLifetime,
                validUntil,
            });
        }

        /* ---------------- Attachments ---------------- */

        const currentFiles = normalizeArray(currentVersion?.attachments);

        const attachmentListProvided = Array.isArray(body.existingAttachments);

        const keepUrls = attachmentListProvided
            ? new Set(
                body.existingAttachments
                    .map((file) => file?.url)
                    .filter((url) => typeof url === "string")
            )
            : null;

        const kept = attachmentListProvided
            ? currentFiles.filter((file) => keepUrls.has(file.url))
            : currentFiles;

        const removed = attachmentListProvided
            ? currentFiles.filter((file) => !keepUrls.has(file.url))
            : [];

        uploaded = await saveFiles(files, {
            categoryName: category.groupName,
            documentNumber,
            documentTitle,
            stamps: body.attachmentStamps,
        });

        const nextAttachments = [...kept, ...uploaded];

        const document = await runTransaction(async (tx) => {
            if (isDefault) {
                await tx.document.updateMany({
                    where: {
                        id: { not: id },
                        isCategory: false,
                        isDefault: true,
                        deletedAt: null,
                    },
                    data: { isDefault: false },
                });
            }

            await tx.document.update({
                where: { id },
                data: {
                    documentTitle,
                    documentUrl,
                    documentDescription: description,
                    categoryId,
                    tags,
                    customFields,
                    status,
                    isDefault,
                    updateby: userId,
                    updatedAt: new Date(),
                },
            });

            const versionData = {
                documentNumber,
                documentUrl: versionDocumentUrl,
                documentDescription: versionDescription,
                issueDate,
                validUntil,
                isLifetime,
                attachments: nextAttachments,
            };

            let savedVersionId = currentVersion?.id;
            if (currentVersion) {
                await tx.documentVersion.update({
                    where: { id: currentVersion.id },
                    data: {
                        ...versionData,
                        updateby: userId,
                        updatedAt: new Date(),
                    },
                });
            } else {
                // Legacy document without any version: create version 1.
                const created = await tx.documentVersion.create({
                    data: {
                        documentId: id,
                        versionNumber: 1,
                        ...versionData,
                        isCurrent: true,
                        createby: userId,
                    },
                });
                savedVersionId = created.id;
            }
            if (body.reminder !== undefined) {
                await saveReminder(tx, savedVersionId, body.reminder, { isLifetime }, userId);
            }
            return tx.document.findUnique({
                where: { id },
                include: CURRENT_VERSION_INCLUDE,
            });
        });

        uploaded = [];

        // Files removed from the current version belong only to that version.
        if (removed.length) {
            await deleteFiles(removed);
        }

        const lookups = await getLookups([document]);

        return jsonResponse({
            success: true,
            message: "Document updated successfully.",
            data: formatDocument(document, lookups),
        });
    } catch (error) {
        if (uploaded.length) await deleteFiles(uploaded);

        return getErrorResponse(error, "Failed to update document.");
    }
}

/* -------------------------------------------------------------------------- */
/* PATCH: SINGLE OR BULK STATUS UPDATE                                        */
/* -------------------------------------------------------------------------- */

const extractIds = (body) =>
    Array.isArray(body.ids)
        ? [
            ...new Set(
                body.ids.filter(
                    (id) => typeof id === "string" && id.trim()
                )
            ),
        ]
        : body.id
            ? [body.id]
            : [];

export async function PATCH(request) {
    try {
        const { body } = await parseRequestBody(request);

        const userId = await getRequiredUserId();

        if (body.status !== true && body.status !== false) {
            throw httpError("A valid status is required.");
        }

        const ids = extractIds(body);

        if (!ids.length) {
            throw httpError("At least one record ID is required.");
        }

        const result = await prisma.document.updateMany({
            where: { id: { in: ids }, isCategory: false, deletedAt: null },
            data: {
                status: body.status,
                updateby: userId,
                updatedAt: new Date(),
            },
        });

        return jsonResponse({
            success: true,
            message: `${result.count} document(s) updated successfully.`,
            count: result.count,
        });
    } catch (error) {
        return getErrorResponse(error, "Failed to update document status.");
    }
}

/* -------------------------------------------------------------------------- */
/* DELETE: SINGLE OR BULK SOFT DELETE                                         */
/* -------------------------------------------------------------------------- */

export async function DELETE(request) {
    try {
        const { body } = await parseRequestBody(request);
        const userId = await getRequiredUserId();

        // --------------------------------------------------
        // DELETE SINGLE VERSION
        // --------------------------------------------------
        if (body.versionId) {
            const versionId = body.versionId;
            const now = new Date();

            const deletedVersion = await runTransaction(async (tx) => {
                const version = await tx.documentVersion.findFirst({
                    where: {
                        id: versionId,
                        deletedAt: null,
                    },
                });

                if (!version) {
                    throw httpError("Version not found.", 404);
                }

                const activeVersionCount =
                    await tx.documentVersion.count({
                        where: {
                            documentId: version.documentId,
                            deletedAt: null,
                        },
                    });

                if (activeVersionCount <= 1) {
                    throw httpError(
                        "The only version of a document cannot be deleted."
                    );
                }

                await tx.documentVersion.update({
                    where: { id: versionId },
                    data: {
                        deletedAt: now,
                        isCurrent: false,
                        updateby: userId,
                        updatedAt: now,
                    },
                });
                await tx.documentReminder.updateMany({
                    where: { documentVersionId: versionId, deletedAt: null },
                    data: { deletedAt: now, updatedAt: now, updateby: userId },
                });

                // If the deleted version was current, promote
                // the latest remaining version.
                if (version.isCurrent) {
                    const latestVersion =
                        await tx.documentVersion.findFirst({
                            where: {
                                documentId: version.documentId,
                                deletedAt: null,
                            },
                            orderBy: {
                                versionNumber: "desc",
                            },
                        });

                    if (latestVersion) {
                        await tx.documentVersion.update({
                            where: { id: latestVersion.id },
                            data: {
                                isCurrent: true,
                                updateby: userId,
                                updatedAt: now,
                            },
                        });
                    }
                }

                await tx.document.update({
                    where: { id: version.documentId },
                    data: {
                        updateby: userId,
                        updatedAt: now,
                    },
                });

                return version;
            });

            // Delete physical attachment files after transaction succeeds.
            if (deletedVersion.attachments) {
                await deleteFiles(
                    normalizeArray(deletedVersion.attachments)
                );
            }

            return jsonResponse({
                success: true,
                message: "Document version deleted successfully.",
            });
        }

        // --------------------------------------------------
        // EXISTING DOCUMENT DELETE (SINGLE / BULK)
        // --------------------------------------------------
        const ids = extractIds(body);

        if (!ids.length) {
            throw httpError("At least one record ID is required.");
        }

        const now = new Date();

        const result = await runTransaction(async (tx) => {
            const records = await tx.document.findMany({
                where: {
                    id: { in: ids },
                    isCategory: false,
                    deletedAt: null,
                },
                select: { id: true },
            });

            if (!records.length) {
                throw httpError("No active documents were found.", 404);
            }

            const documentIds = records.map((record) => record.id);

            await tx.documentReminder.updateMany({
                where: { version: { documentId: { in: documentIds } }, deletedAt: null },
                data: { deletedAt: now, updatedAt: now, updateby: userId },
            });

            await tx.documentVersion.updateMany({
                where: {
                    documentId: { in: documentIds },
                    deletedAt: null,
                },
                data: {
                    deletedAt: now,
                    isCurrent: false,
                    updateby: userId,
                    updatedAt: now,
                },
            });

            return tx.document.updateMany({
                where: {
                    id: { in: documentIds },
                    isCategory: false,
                    deletedAt: null,
                },
                data: {
                    deletedAt: now,
                    status: false,
                    updateby: userId,
                    updatedAt: now,
                },
            });
        });

        return jsonResponse({
            success: true,
            message: `${result.count} document(s) deleted successfully.`,
            count: result.count,
        });
    } catch (error) {
        return getErrorResponse(error, "Failed to delete document(s).");
    }
}