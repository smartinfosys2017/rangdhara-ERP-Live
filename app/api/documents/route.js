import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { writeFile, mkdir, unlink } from "fs/promises";
import path from "path";
import crypto from "crypto";

const UPLOAD_DIR = path.join(
    process.cwd(),
    "public",
    "uploads",
    "documents"
);

const MAX_FILES = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const allowedSortFields = [
    "documentTitle",
    "documentNumber",
    "issueDate",
    "validUntil",
    "status",
    "isDefault",
    "createdAt",
    "updatedAt",
];

const httpError = (message, status = 400) =>
    Object.assign(new Error(message), { status });

const jsonResponse = (data, status = 200) =>
    NextResponse.json(data, { status });

const isValidObject = (value) =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);

const normalizeArray = (value) =>
    Array.isArray(value) ? value : [];

const normalizeString = (value) =>
    typeof value === "string" ? value.trim() : "";

const normalizeBoolean = (value, fallback = false) => {
    if (typeof value === "boolean") return value;

    if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();

        if (["true", "1", "yes", "active"].includes(normalized)) {
            return true;
        }

        if (["false", "0", "no", "inactive"].includes(normalized)) {
            return false;
        }
    }

    if (typeof value === "number") {
        return value === 1;
    }

    return fallback;
};

const getPagination = (searchParams) => {
    const page = Math.max(
        1,
        Number(searchParams.get("page")) || 1
    );

    const limit = Math.min(
        10000,
        Math.max(1, Number(searchParams.get("limit")) || 10)
    );

    return {
        page,
        limit,
        skip: (page - 1) * limit,
    };
};

const getUserId = (request) => {
    return request.headers.get("x-user-id") || null;
};

const parseDate = (value, fieldName = "Date") => {
    if (!value) return null;

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw httpError(`${fieldName} is invalid.`);
    }

    return date;
};

const validateDocumentDates = (issueDate, validUntil) => {
    if (issueDate && validUntil) {
        const issue = new Date(issueDate);
        const valid = new Date(validUntil);

        if (
            Number.isNaN(issue.getTime()) ||
            Number.isNaN(valid.getTime())
        ) {
            throw httpError("Please provide valid document dates.");
        }

        if (valid < issue) {
            throw httpError(
                "Valid Until cannot be earlier than Issue Date."
            );
        }
    }
};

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
            .filter(
                (file) =>
                    typeof file !== "string" &&
                    file.size > 0
            );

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

    return {
        body,
        files: [],
    };
};

/* -------------------------------------------------------------------------- */
/* FILE HELPERS                                                               */
/* -------------------------------------------------------------------------- */

const saveFiles = async (files) => {
    if (!files.length) return [];

    if (files.length > MAX_FILES) {
        throw httpError(
            `You can attach up to ${MAX_FILES} files.`
        );
    }

    await mkdir(UPLOAD_DIR, { recursive: true });

    const saved = [];

    try {
        for (const file of files) {
            if (file.size > MAX_FILE_SIZE) {
                throw httpError(
                    `${file.name} is larger than 10 MB.`
                );
            }

            const ext = path
                .extname(file.name)
                .toLowerCase()
                .replace(/[^.a-z0-9]/g, "");

            const storedName = `${crypto.randomUUID()}${ext}`;

            const filePath = path.join(
                UPLOAD_DIR,
                storedName
            );

            await writeFile(
                filePath,
                Buffer.from(await file.arrayBuffer())
            );

            saved.push({
                id: crypto.randomUUID(),
                name: file.name,
                url: `/uploads/documents/${storedName}`,
                size: file.size,
                type:
                    file.type ||
                    "application/octet-stream",
            });
        }

        return saved;
    } catch (error) {
        // Remove files already uploaded if a later file fails.
        await deleteFiles(saved);
        throw error;
    }
};

const deleteFiles = async (attachments) => {
    const files = normalizeArray(attachments);

    await Promise.all(
        files.map(async (file) => {
            const url = file?.url;

            if (
                typeof url !== "string" ||
                !url.startsWith("/uploads/documents/")
            ) {
                return;
            }

            const filename = path.basename(url);

            if (!filename) return;

            const filePath = path.join(
                UPLOAD_DIR,
                filename
            );

            try {
                await unlink(filePath);
            } catch (error) {
                if (error.code !== "ENOENT") {
                    console.error(
                        "Document attachment delete error:",
                        error
                    );
                }
            }
        })
    );
};

/* -------------------------------------------------------------------------- */
/* CATEGORY HELPERS                                                           */
/* -------------------------------------------------------------------------- */

const getCategoryNames = async (categoryIds) => {
    if (!categoryIds.length) return {};

    const categories = await prisma.document.findMany({
        where: {
            id: {
                in: categoryIds,
            },
            isCategory: true,
            deletedAt: null,
        },
        select: {
            id: true,
            categoryName: true,
        },
    });

    return Object.fromEntries(
        categories.map((category) => [
            category.id,
            category.categoryName,
        ])
    );
};

const validateCategory = async (categoryId) => {
    if (!categoryId) return null;

    const category = await prisma.document.findFirst({
        where: {
            id: categoryId,
            isCategory: true,
            deletedAt: null,
            status: true,
        },
        select: {
            id: true,
            categoryName: true,
        },
    });

    if (!category) {
        throw httpError(
            "Selected document category was not found or is inactive."
        );
    }

    return category;
};

const validateCategoryParent = async (
    parentId,
    currentCategoryId = null
) => {
    if (!parentId) return null;

    if (currentCategoryId && parentId === currentCategoryId) {
        throw httpError(
            "A category cannot be its own parent."
        );
    }

    const parent = await prisma.document.findFirst({
        where: {
            id: parentId,
            isCategory: true,
            deletedAt: null,
        },
        select: {
            id: true,
        },
    });

    if (!parent) {
        throw httpError(
            "Selected parent category was not found."
        );
    }

    if (currentCategoryId) {
        const categories = await prisma.document.findMany({
            where: {
                isCategory: true,
                deletedAt: null,
            },
            select: {
                id: true,
                parentId: true,
            },
        });

        const categoryMap = new Map(
            categories.map((category) => [
                category.id,
                category.parentId,
            ])
        );

        let currentParentId = parentId;
        const visited = new Set();

        while (currentParentId) {
            if (currentParentId === currentCategoryId) {
                throw httpError(
                    "A category cannot be moved under its own child category."
                );
            }

            if (visited.has(currentParentId)) {
                break;
            }

            visited.add(currentParentId);
            currentParentId =
                categoryMap.get(currentParentId) || null;
        }
    }

    return parent;
};

const formatDocument = (document, categoryNames = {}) => ({
    ...document,

    categoryName: document.categoryId
        ? categoryNames[document.categoryId] || ""
        : "",

    attachments: normalizeArray(document.attachments),
    tags: normalizeArray(document.tags),
    customFields: document.customFields || {},

    createdByName: document.createby || "",
    updatedByName: document.updateby || "",
});

const getErrorResponse = (
    error,
    fallbackMessage
) => {
    console.error(fallbackMessage, error);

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
                    ? fallbackMessage
                    : error.message,
            error: error.message,
        },
        status
    );
};

/* -------------------------------------------------------------------------- */
/* GET: LIST DOCUMENTS OR CATEGORIES                                          */
/* -------------------------------------------------------------------------- */

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);

        const type =
            searchParams.get("type") || "documents";

        const isCategory = type === "categories";

        const query =
            searchParams.get("query")?.trim() || "";

        const status = searchParams.get("status");

        const createdBy = searchParams.get("createdBy");
        const updatedBy = searchParams.get("updatedBy");

        const createdFrom =
            searchParams.get("createdFrom");

        const createdTo =
            searchParams.get("createdTo");

        const updatedFrom =
            searchParams.get("updatedFrom");

        const updatedTo =
            searchParams.get("updatedTo");

        const { page, limit, skip } =
            getPagination(searchParams);

        const requestedSort =
            searchParams.get("sort");

        const sort = allowedSortFields.includes(
            requestedSort
        )
            ? requestedSort
            : "createdAt";

        const dir =
            searchParams.get("dir")?.toLowerCase() === "asc"
                ? "asc"
                : "desc";

        const where = {
            deletedAt: null,
            isCategory,
        };

        if (status === "active") {
            where.status = true;
        } else if (status === "inactive") {
            where.status = false;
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
                const startDate = parseDate(
                    createdFrom,
                    "Created From"
                );

                startDate.setHours(0, 0, 0, 0);
                where.createdAt.gte = startDate;
            }

            if (createdTo) {
                const endDate = parseDate(
                    createdTo,
                    "Created To"
                );

                endDate.setHours(23, 59, 59, 999);
                where.createdAt.lte = endDate;
            }
        }

        if (updatedFrom || updatedTo) {
            where.updatedAt = {};

            if (updatedFrom) {
                const startDate = parseDate(
                    updatedFrom,
                    "Updated From"
                );

                startDate.setHours(0, 0, 0, 0);
                where.updatedAt.gte = startDate;
            }

            if (updatedTo) {
                const endDate = parseDate(
                    updatedTo,
                    "Updated To"
                );

                endDate.setHours(23, 59, 59, 999);
                where.updatedAt.lte = endDate;
            }
        }

        if (query) {
            where.OR = isCategory
                ? [
                      {
                          categoryName: {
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
                  ]
                : [
                      {
                          documentTitle: {
                              contains: query,
                              mode: "insensitive",
                          },
                      },
                      {
                          documentNumber: {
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
                  ];
        }

        const [records, total] = await Promise.all([
            prisma.document.findMany({
                where,
                orderBy: {
                    [sort]: dir,
                },
                skip,
                take: limit,
            }),

            prisma.document.count({
                where,
            }),
        ]);

        const pagination = {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };

        if (isCategory) {
            return jsonResponse({
                success: true,
                data: records,
                pagination,
            });
        }

        const categoryIds = [
            ...new Set(
                records
                    .map((record) => record.categoryId)
                    .filter(Boolean)
            ),
        ];

        const categoryNames =
            await getCategoryNames(categoryIds);

        return jsonResponse({
            success: true,

            data: records.map((record) =>
                formatDocument(record, categoryNames)
            ),

            pagination,
        });
    } catch (error) {
        return getErrorResponse(
            error,
            "Failed to fetch documents."
        );
    }
}

/* -------------------------------------------------------------------------- */
/* POST: CREATE CATEGORY OR DOCUMENT                                          */
/* -------------------------------------------------------------------------- */

export async function POST(request) {
    let uploaded = [];

    try {
        const { body, files } =
            await parseRequestBody(request);

        const userId = getUserId(request);

        const isCategory = body.isCategory === true;

        if (
            body.customFields !== undefined &&
            !isValidObject(body.customFields)
        ) {
            throw httpError(
                "Custom fields must be a valid object."
            );
        }

        const status = normalizeBoolean(
            body.status,
            true
        );

        const isDefault = normalizeBoolean(
            body.isDefault,
            false
        );

        /* ---------------------------- CATEGORY ---------------------------- */

        if (isCategory) {
            const categoryName = normalizeString(
                body.categoryName
            );

            if (!categoryName) {
                throw httpError(
                    "Category name is required."
                );
            }

            const existingCategory =
                await prisma.document.findFirst({
                    where: {
                        isCategory: true,
                        deletedAt: null,
                        categoryName: {
                            equals: categoryName,
                            mode: "insensitive",
                        },
                    },
                });

            if (existingCategory) {
                throw httpError(
                    "This category already exists.",
                    409
                );
            }

            await validateCategoryParent(
                body.parentId || null
            );

            const category =
                await prisma.$transaction(async (tx) => {
                    if (isDefault) {
                        await tx.document.updateMany({
                            where: {
                                isCategory: true,
                                isDefault: true,
                                deletedAt: null,
                            },
                            data: {
                                isDefault: false,
                            },
                        });
                    }

                    return tx.document.create({
                        data: {
                            isCategory: true,
                            categoryName,
                            description:
                                normalizeString(
                                    body.description
                                ) || null,
                            parentId:
                                body.parentId || null,
                            status,
                            isDefault,
                            customFields:
                                body.customFields || {},
                            createby: userId,
                        },
                    });
                });

            return jsonResponse(
                {
                    success: true,
                    message:
                        "Category created successfully.",
                    data: category,
                },
                201
            );
        }

        /* ---------------------------- DOCUMENT --------------------------- */

        const documentTitle = normalizeString(
            body.documentTitle
        );

        if (!documentTitle) {
            throw httpError(
                "Document title is required."
            );
        }

        if (documentTitle.length > 255) {
            throw httpError(
                "Document title cannot exceed 255 characters."
            );
        }

        const documentNumber =
            normalizeString(body.documentNumber);

        if (documentNumber.length > 100) {
            throw httpError(
                "Document number cannot exceed 100 characters."
            );
        }

        await validateCategory(
            body.categoryId || null
        );

        const issueDate = parseDate(
            body.issueDate,
            "Issue Date"
        );

        const validUntil = parseDate(
            body.validUntil,
            "Valid Until"
        );

        validateDocumentDates(
            issueDate,
            validUntil
        );

        uploaded = await saveFiles(files);

        let document;

        try {
            document = await prisma.$transaction(
                async (tx) => {
                    if (isDefault) {
                        await tx.document.updateMany({
                            where: {
                                isCategory: false,
                                isDefault: true,
                                deletedAt: null,
                            },
                            data: {
                                isDefault: false,
                            },
                        });
                    }

                    return tx.document.create({
                        data: {
                            isCategory: false,

                            documentTitle,

                            documentNumber:
                                documentNumber || null,

                            documentDescription:
                                normalizeString(
                                    body.documentDescription
                                ) || null,

                            categoryId:
                                body.categoryId || null,

                            issueDate,
                            validUntil,

                            attachments: uploaded,

                            tags: normalizeArray(
                                body.tags
                            ),

                            customFields:
                                body.customFields || {},

                            status,
                            isDefault,

                            createby: userId,
                        },
                    });
                }
            );
        } catch (error) {
            await deleteFiles(uploaded);
            uploaded = [];
            throw error;
        }

        const categoryNames =
            await getCategoryNames(
                document.categoryId
                    ? [document.categoryId]
                    : []
            );

        return jsonResponse(
            {
                success: true,
                message:
                    "Document created successfully.",
                data: formatDocument(
                    document,
                    categoryNames
                ),
            },
            201
        );
    } catch (error) {
        // Clean up uploaded files if creation fails.
        if (uploaded.length) {
            await deleteFiles(uploaded);
        }

        return getErrorResponse(
            error,
            "Failed to create document."
        );
    }
}

/* -------------------------------------------------------------------------- */
/* PUT: UPDATE CATEGORY OR DOCUMENT                                           */
/* -------------------------------------------------------------------------- */

export async function PUT(request) {
    let uploaded = [];

    try {
        const { body, files } =
            await parseRequestBody(request);

        const id = body.id;

        if (!id) {
            throw httpError(
                "Record ID is required."
            );
        }

        const existing =
            await prisma.document.findFirst({
                where: {
                    id,
                    deletedAt: null,
                },
            });

        if (!existing) {
            throw httpError(
                "Record not found.",
                404
            );
        }

        const userId = getUserId(request);

        if (
            body.customFields !== undefined &&
            !isValidObject(body.customFields)
        ) {
            throw httpError(
                "Custom fields must be a valid object."
            );
        }

        /* ---------------------------- CATEGORY ---------------------------- */

        if (existing.isCategory) {
            const categoryName =
                body.categoryName !== undefined
                    ? normalizeString(body.categoryName)
                    : existing.categoryName;

            if (!categoryName) {
                throw httpError(
                    "Category name is required."
                );
            }

            const duplicate =
                await prisma.document.findFirst({
                    where: {
                        id: {
                            not: id,
                        },
                        isCategory: true,
                        deletedAt: null,
                        categoryName: {
                            equals: categoryName,
                            mode: "insensitive",
                        },
                    },
                });

            if (duplicate) {
                throw httpError(
                    "Category already exists.",
                    409
                );
            }

            const parentId =
                body.parentId !== undefined
                    ? body.parentId || null
                    : existing.parentId;

            await validateCategoryParent(
                parentId,
                id
            );

            const isDefault =
                body.isDefault !== undefined
                    ? normalizeBoolean(
                          body.isDefault,
                          existing.isDefault
                      )
                    : existing.isDefault;

            const category =
                await prisma.$transaction(async (tx) => {
                    if (isDefault) {
                        await tx.document.updateMany({
                            where: {
                                id: {
                                    not: id,
                                },
                                isCategory: true,
                                isDefault: true,
                                deletedAt: null,
                            },
                            data: {
                                isDefault: false,
                            },
                        });
                    }

                    return tx.document.update({
                        where: {
                            id,
                        },

                        data: {
                            categoryName,

                            description:
                                body.description !== undefined
                                    ? normalizeString(
                                          body.description
                                      ) || null
                                    : existing.description,

                            parentId,

                            status:
                                body.status !== undefined
                                    ? normalizeBoolean(
                                          body.status,
                                          existing.status
                                      )
                                    : existing.status,

                            isDefault,

                            customFields:
                                body.customFields !== undefined
                                    ? body.customFields
                                    : existing.customFields,

                            updateby: userId,
                        },
                    });
                });

            return jsonResponse({
                success: true,
                message:
                    "Category updated successfully.",
                data: category,
            });
        }

        /* ---------------------------- DOCUMENT --------------------------- */

        const documentTitle =
            body.documentTitle !== undefined
                ? normalizeString(body.documentTitle)
                : existing.documentTitle;

        if (!documentTitle) {
            throw httpError(
                "Document title is required."
            );
        }

        if (documentTitle.length > 255) {
            throw httpError(
                "Document title cannot exceed 255 characters."
            );
        }

        const documentNumber =
            body.documentNumber !== undefined
                ? normalizeString(body.documentNumber)
                : existing.documentNumber || "";

        if (documentNumber.length > 100) {
            throw httpError(
                "Document number cannot exceed 100 characters."
            );
        }

        const categoryId =
            body.categoryId !== undefined
                ? body.categoryId || null
                : existing.categoryId;

        await validateCategory(categoryId);

        const issueDate =
            body.issueDate !== undefined
                ? parseDate(
                      body.issueDate,
                      "Issue Date"
                  )
                : existing.issueDate;

        const validUntil =
            body.validUntil !== undefined
                ? parseDate(
                      body.validUntil,
                      "Valid Until"
                  )
                : existing.validUntil;

        validateDocumentDates(
            issueDate,
            validUntil
        );

        const status =
            body.status !== undefined
                ? normalizeBoolean(
                      body.status,
                      existing.status
                  )
                : existing.status;

        const isDefault =
            body.isDefault !== undefined
                ? normalizeBoolean(
                      body.isDefault,
                      existing.isDefault
                  )
                : existing.isDefault;

        const currentFiles = normalizeArray(
            existing.attachments
        );

        const attachmentListProvided =
            Array.isArray(body.existingAttachments);

        const keepUrls = attachmentListProvided
            ? new Set(
                  body.existingAttachments
                      .map((file) => file?.url)
                      .filter(Boolean)
              )
            : null;

        const kept = attachmentListProvided
            ? currentFiles.filter((file) =>
                  keepUrls.has(file.url)
              )
            : currentFiles;

        const removed = attachmentListProvided
            ? currentFiles.filter(
                  (file) => !keepUrls.has(file.url)
              )
            : [];

        uploaded = await saveFiles(files);

        let document;

        try {
            document = await prisma.$transaction(
                async (tx) => {
                    if (isDefault) {
                        await tx.document.updateMany({
                            where: {
                                id: {
                                    not: id,
                                },
                                isCategory: false,
                                isDefault: true,
                                deletedAt: null,
                            },
                            data: {
                                isDefault: false,
                            },
                        });
                    }

                    return tx.document.update({
                        where: {
                            id,
                        },

                        data: {
                            documentTitle,

                            documentNumber:
                                documentNumber || null,

                            documentDescription:
                                body.documentDescription !== undefined
                                    ? normalizeString(
                                          body.documentDescription
                                      ) || null
                                    : existing.documentDescription,

                            categoryId,

                            issueDate,
                            validUntil,

                            attachments: [
                                ...kept,
                                ...uploaded,
                            ],

                            tags:
                                body.tags !== undefined
                                    ? normalizeArray(body.tags)
                                    : normalizeArray(
                                          existing.tags
                                      ),

                            customFields:
                                body.customFields !== undefined
                                    ? body.customFields
                                    : existing.customFields,

                            status,
                            isDefault,

                            updateby: userId,
                        },
                    });
                }
            );
        } catch (error) {
            await deleteFiles(uploaded);
            uploaded = [];
            throw error;
        }

        // Delete removed physical files only after DB update succeeds.
        await deleteFiles(removed);

        const categoryNames =
            await getCategoryNames(
                document.categoryId
                    ? [document.categoryId]
                    : []
            );

        return jsonResponse({
            success: true,
            message:
                "Document updated successfully.",
            data: formatDocument(
                document,
                categoryNames
            ),
        });
    } catch (error) {
        if (uploaded.length) {
            await deleteFiles(uploaded);
        }

        return getErrorResponse(
            error,
            "Failed to update document."
        );
    }
}

/* -------------------------------------------------------------------------- */
/* PATCH: SINGLE OR BULK STATUS UPDATE                                        */
/* -------------------------------------------------------------------------- */

export async function PATCH(request) {
    try {
        const { body } =
            await parseRequestBody(request);

        const userId = getUserId(request);

        if (
            body.status !== true &&
            body.status !== false
        ) {
            throw httpError(
                "A valid status is required."
            );
        }

        const ids = Array.isArray(body.ids)
            ? [
                  ...new Set(
                      body.ids.filter(
                          (id) =>
                              typeof id === "string" &&
                              id.trim()
                      )
                  ),
              ]
            : body.id
              ? [body.id]
              : [];

        if (!ids.length) {
            throw httpError(
                "At least one record ID is required."
            );
        }

        const result =
            await prisma.document.updateMany({
                where: {
                    id: {
                        in: ids,
                    },
                    deletedAt: null,
                },

                data: {
                    status: body.status,
                    updateby: userId,
                },
            });

        return jsonResponse({
            success: true,
            message: `${result.count} record(s) updated successfully.`,
            count: result.count,
        });
    } catch (error) {
        return getErrorResponse(
            error,
            "Failed to update document status."
        );
    }
}

/* -------------------------------------------------------------------------- */
/* DELETE: SINGLE OR BULK SOFT DELETE                                         */
/* -------------------------------------------------------------------------- */

export async function DELETE(request) {
    try {
        const { body } =
            await parseRequestBody(request);

        const ids = Array.isArray(body.ids)
            ? [
                  ...new Set(
                      body.ids.filter(
                          (id) =>
                              typeof id === "string" &&
                              id.trim()
                      )
                  ),
              ]
            : body.id
              ? [body.id]
              : [];

        if (!ids.length) {
            throw httpError(
                "At least one record ID is required."
            );
        }

        const records =
            await prisma.document.findMany({
                where: {
                    id: {
                        in: ids,
                    },
                    deletedAt: null,
                },

                select: {
                    id: true,
                    isCategory: true,
                },
            });

        const categoryIds = records
            .filter((record) => record.isCategory)
            .map((record) => record.id);

        if (categoryIds.length) {
            const [childCategories, linkedDocuments] =
                await Promise.all([
                    prisma.document.count({
                        where: {
                            isCategory: true,
                            parentId: {
                                in: categoryIds,
                            },
                            id: {
                                notIn: ids,
                            },
                            deletedAt: null,
                        },
                    }),

                    prisma.document.count({
                        where: {
                            isCategory: false,
                            categoryId: {
                                in: categoryIds,
                            },
                            id: {
                                notIn: ids,
                            },
                            deletedAt: null,
                        },
                    }),
                ]);

            if (childCategories > 0) {
                throw httpError(
                    "Cannot delete this category because it contains child categories. Delete or move the child categories first.",
                    409
                );
            }

            if (linkedDocuments > 0) {
                throw httpError(
                    "Cannot delete this category because documents are assigned to it. Move or delete those documents first.",
                    409
                );
            }
        }

        const result =
            await prisma.document.updateMany({
                where: {
                    id: {
                        in: ids,
                    },
                    deletedAt: null,
                },

                data: {
                    deletedAt: new Date(),
                    status: false,
                },
            });

        return jsonResponse({
            success: true,
            message: `${result.count} record(s) deleted successfully.`,
            count: result.count,
        });
    } catch (error) {
        return getErrorResponse(
            error,
            "Failed to delete document(s)."
        );
    }
}