// Server only. New files use the selected storage; existing files are read and
// deleted from the storage recorded on the attachment.
import path from "node:path";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { DOCUMENT_UPLOAD_FOLDER, getDocumentUploadFileName } from "@/lib/document/document-files";
import { getStorageConfig, getSettingsMap, getProviderConfig } from "@/lib/storage/settings";

const UPLOAD_DIR = path.resolve(process.cwd(), "public", ...DOCUMENT_UPLOAD_FOLDER.split("/"));

const normalizeKey = (value) => {
    const key = String(value || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!key || key.split("/").some((s) => !s || s === "." || s === "..")) {
        throw new Error("Invalid storage file path.");
    }
    return key;
};

const localPath = (key) => path.join(UPLOAD_DIR, ...key.split("/"));

const publicUrl = (config, key) => {
    const encoded = key.split("/").map(encodeURIComponent).join("/");
    if (config.bucketUrl) return `${config.bucketUrl.replace(/\/+$/, "")}/${encoded}`;
    const url = new URL(config.endpoint);
    url.hostname = `${config.bucket}.${url.hostname}`;
    url.pathname = `/${encoded}`;
    return url.toString();
};

const clients = new Map();
const s3 = (config) => {
    const id = JSON.stringify([config.endpoint, config.region, config.accessKey, config.secretKey]);
    if (!clients.has(id)) {
        clients.set(id, new S3Client({
            region: config.region,
            endpoint: config.endpoint,
            credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
        }));
    }
    return clients.get(id);
};

const adapters = {
    local: {
        async upload(config, key, body) {
            await mkdir(path.dirname(localPath(key)), { recursive: true });
            await writeFile(localPath(key), body);
            return { url: `/${DOCUMENT_UPLOAD_FOLDER}/${key}` };
        },
        read: (config, key) => readFile(localPath(key)),
        async remove(config, key) {
            await unlink(localPath(key)).catch((e) => { if (e.code !== "ENOENT") throw e; });
        },
    },
    s3: {
        async upload(config, key, body, type) {
            await s3(config).send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: body, ContentType: type }));
            return { url: publicUrl(config, key), storageBucket: config.bucket, storageEndpoint: config.endpoint };
        },
        async read(config, key) {
            const result = await s3(config).send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
            return Buffer.from(await result.Body.transformToByteArray());
        },
        async remove(config, key) {
            await s3(config).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
        },
    },
};

export const uploadStoredFile = async ({ file, relativePath }) => {
    const config = await getStorageConfig();
    const key = normalizeKey(relativePath);
    const stored = await adapters[config.adapter].upload(
        config, key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream"
    );
    return { ...stored, path: key, storageProvider: config.provider };
};

// Finds where an existing attachment lives.
const locate = async (file) => {
    let provider = file?.storageProvider;
    // Old attachments with no provider are local, unless they are remote URLs.
    if (!provider) {
        if (!file?.path && /^https?:\/\//i.test(file?.url || "")) return null;
        provider = "local";
    }
    const raw = file.path || getDocumentUploadFileName(file.url);
    if (!raw) return null;
    const key = normalizeKey(raw);
    if (provider === "local") return { key, config: {}, adapter: adapters.local };

    const config = getProviderConfig(provider, await getSettingsMap());
    config.bucket = file.storageBucket || config.bucket;
    config.endpoint = file.storageEndpoint || config.endpoint;
    return { key, config, adapter: adapters[config.adapter] };
};

export const readStoredFile = async (file) => {
    const found = await locate(file);
    if (!found) throw new Error("Attachment location is unknown.");
    return found.adapter.read(found.config, found.key);
};

export const deleteStoredFile = async (file) => {
    const found = await locate(file);
    if (found) await found.adapter.remove(found.config, found.key);
};