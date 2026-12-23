// lib/document/document-zip.js  (server only; reusable for share links later)
import archiver from "archiver";
import { existsSync } from "fs";
import path from "path";
import { Readable } from "stream";
import {
    DOCUMENT_UPLOAD_FOLDER,
    getDocumentUploadFileName,
} from "@/lib/document/document-files";

const UPLOAD_DIR = path.resolve(process.cwd(), "public", ...DOCUMENT_UPLOAD_FOLDER.split("/"));

export const safeName = (value) =>
    String(value || "")
        .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
        .replace(/^\.+/, "")
        .trim()
        .slice(0, 150) || "file";

// One folder per document number: DOC-001/file.pdf
export function getZipEntries(versions) {
    const used = new Set(); // shared by all versions

    return versions.flatMap((version) => {
        const folder = safeName(version.documentNumber);
        const files = Array.isArray(version.attachments) ? version.attachments : [];

        return files.flatMap((file) => {
            const relative = file?.path || getDocumentUploadFileName(file?.url);
            if (!relative) return [];

            const filePath = path.resolve(UPLOAD_DIR, relative);
            // Never read outside the documents folder.
            if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !existsSync(filePath)) return [];

            const original = safeName(path.basename(filePath));
            let name = `${folder}/${original}`;

            // Same number and file name: file.pdf, 2_file.pdf, 3_file.pdf
            for (let n = 2; used.has(name.toLowerCase()); n += 1) {
                name = `${folder}/${n}_${original}`;
            }
            used.add(name.toLowerCase());

            return [{ filePath, name }];
        });
    });
}

// Streams the ZIP, so large files are not all held in server memory.
export function createZipStream(entries) {
    const archive = archiver("zip", { zlib: { level: 5 } });
    archive.on("error", (error) => console.error("DOCUMENT ZIP ERROR:", error));
    entries.forEach((entry) => archive.file(entry.filePath, { name: entry.name }));
    archive.finalize();

    return Readable.toWeb(archive);
}