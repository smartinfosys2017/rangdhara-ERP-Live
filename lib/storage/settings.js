// Server only.
import prisma from "@/lib/prisma";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { STORAGE_PROVIDERS, settingKey } from "./providers";

export const STORAGE_GROUP = "storage";

const encryptionKey = () => {
    if (!process.env.CRON_SECRET) throw new Error("CRON_SECRET is not configured.");
    return createHash("sha256").update(process.env.CRON_SECRET).digest();
};

export const encryptSecret = (value) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
    const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return ["enc:v1", iv.toString("hex"), cipher.getAuthTag().toString("hex"), data.toString("hex")].join(":");
};

const decryptSecret = (value) => {
    if (!value) return "";
    const [enc, v, iv, tag, data] = value.split(":");
    if (enc !== "enc" || v !== "v1" || !data) throw new Error("Invalid encrypted storage credential.");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "hex"));
    decipher.setAuthTag(Buffer.from(tag, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(data, "hex")), decipher.final()]).toString("utf8");
};

export const getSettingsMap = async () => {
    const rows = await prisma.setting.findMany({ where: { group: STORAGE_GROUP } });
    return Object.fromEntries(rows.map(({ key, value }) => [key, value || ""]));
};

export const getProviderConfig = (provider, settings) => {
    const definition = STORAGE_PROVIDERS[provider];
    if (!definition) throw new Error(`Unsupported storage provider: ${provider}`);

    const config = { provider, adapter: definition.adapter };
    for (const field of definition.fields) {
        const raw = settings[settingKey(provider, field.name)] || "";
        config[field.name] = field.secret ? decryptSecret(raw) : raw;
        if (field.required && !config[field.name]) {
            throw new Error(`${definition.label}: ${field.label} is not configured.`);
        }
    }
    return config;
};

// The storage used for NEW uploads.
export const getStorageConfig = async () => {
    const settings = await getSettingsMap();
    if (settings.storage_local_enabled === "true") return { provider: "local", adapter: "local" };
    if (!settings.storage_provider) throw new Error("Storage provider is not configured.");
    return getProviderConfig(settings.storage_provider, settings);
};