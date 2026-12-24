// Server only.
import archiver from "archiver";
import path from "path";
import { Readable } from "stream";
import { readStoredFile } from "@/lib/file-storage";

export const safeName = (value) =>
    String(value || "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "-").replace(/^\.+/, "").trim().slice(0, 150) || "file";

export function getZipEntries(versions) {
    const used = new Set();
    return versions.flatMap((version) => {
        const folder = safeName(version.documentNumber);
        const files = Array.isArray(version.attachments) ? version.attachments : [];
        return files.map((file) => {
            const original = safeName(path.posix.basename(file.path || file.url || file.name || ""));
            let name = `${folder}/${original}`;
            for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${folder}/${n}_${original}`;
            used.add(name.toLowerCase());
            return { file, name };
        });
    });
}

// Returns only the files that could be read; the route compares the counts.
export async function loadEntries(entries) {
    const loaded = [];
    for (const { file, name } of entries) {
        try {
            loaded.push({ name, data: await readStoredFile(file) });
        } catch (error) {
            console.error("DOCUMENT READ ERROR:", name, error);
        }
    }
    return loaded;
}

export function createZipStream(entries) {
    const archive = archiver("zip", { zlib: { level: 5 } });
    archive.on("error", (error) => console.error("DOCUMENT ZIP ERROR:", error));
    entries.forEach(({ data, name }) => archive.append(data, { name }));
    archive.finalize();
    return Readable.toWeb(archive);
}