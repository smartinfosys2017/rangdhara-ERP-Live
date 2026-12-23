export const DOCUMENT_UPLOAD_FOLDER = "uploads/documents";

const isAbsoluteUrl = (value) => /^https?:\/\//i.test(value);

// Accepts a stored file name, a relative path like "Category/DOC-1/2026-12/file.pdf",
// or an already complete URL. Returns a URL that keeps the folder slashes.
export const getDocumentUploadUrl = (value) => {
    const raw = String(value ?? "").trim();

    if (!raw) return "";
    if (isAbsoluteUrl(raw)) return raw;

    const clean = raw.replace(/^\/+/, "");

    if (clean.startsWith(`${DOCUMENT_UPLOAD_FOLDER}/`)) return `/${clean}`;

    return `/${DOCUMENT_UPLOAD_FOLDER}/${clean}`;
};

// Returns the path under the documents folder ("file.pdf" for old files,
// "Category/DOC-1/2026-12/file.pdf" for new ones). Empty string if none.
export const getDocumentUploadFileName = (url) => {
    let raw = String(url ?? "").trim();

    if (!raw) return "";

    if (isAbsoluteUrl(raw)) {
        try {
            raw = new URL(raw).pathname;
        } catch {
            return "";
        }
    }

    raw = raw.split("?")[0].replace(/^\/+/, "");

    try {
        raw = decodeURIComponent(raw);
    } catch {
        // keep the raw value
    }

    if (raw.startsWith(`${DOCUMENT_UPLOAD_FOLDER}/`)) {
        raw = raw.slice(DOCUMENT_UPLOAD_FOLDER.length + 1);
    }

    return raw;
};

const safeSegment = (value, fallback) =>
    String(value ?? "")
        .normalize("NFKD")
        .replace(/[^\w\s.-]/g, "")
        .trim()
        .replace(/\s+/g, "_")
        .replace(/\.{2,}/g, ".")
        .replace(/^\.+/, "")
        .slice(0, 80) || fallback;

const pad = (n) => String(n).padStart(2, "0");

// Same result on the client and the server for the same inputs.
export const buildDocumentRelativePath = ({
    categoryName,
    documentNumber,
    documentTitle,
    originalName,
    stamp = Date.now(),
}) => {
    const d = new Date(stamp);
    const month = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
    const date = `${month}-${pad(d.getUTCDate())}`;
    const ext = (String(originalName ?? "").match(/\.[^./\\]+$/)?.[0] || "")
        .toLowerCase()
        .replace(/[^.a-z0-9]/g, "");

    const dir = [
        safeSegment(categoryName, "uncategorized"),
        safeSegment(documentNumber, "no-number"),
        month,
    ].join("/");

    return `${dir}/${safeSegment(documentTitle, "document")}_${date}_${stamp}${ext}`;
};