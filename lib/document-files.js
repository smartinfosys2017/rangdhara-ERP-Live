
// Change this one value if the document upload folder changes.
export const DOCUMENT_UPLOAD_FOLDER = "uploads/documents";

export const DOCUMENT_UPLOAD_URL_PREFIX =
    `/${DOCUMENT_UPLOAD_FOLDER}/`;

export const getDocumentUploadUrl = (fileName) => {
    if (!fileName) return "";

    const cleanName = String(fileName)
        .split(/[\\/]/)
        .pop()
        .split("?")[0]
        .split("#")[0];

    return cleanName
        ? `${DOCUMENT_UPLOAD_URL_PREFIX}${cleanName}`
        : "";
};

export const getDocumentUploadFileName = (url) => {
    if (typeof url !== "string" || !url) return "";

    const normalized = url.split("?")[0].split("#")[0];

    // Support both the current folder and previously stored URLs.
    const filename = normalized.split("/").pop();

    return filename || "";
};
