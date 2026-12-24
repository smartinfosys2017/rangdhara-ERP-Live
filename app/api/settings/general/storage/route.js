import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { STORAGE_PROVIDERS, DEFAULT_PROVIDER, settingKey, hasFlag } from "@/lib/storage/providers";
import { STORAGE_GROUP, getSettingsMap, encryptSecret } from "@/lib/storage/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (success, message, status = 200, extra = {}) =>
    NextResponse.json({ success, message, ...extra }, { status });

export async function GET() {
    try {
        // Also check your admin/settings permission here.
        if (!(await getAuthenticatedUser())) return reply(false, "Unauthorized.", 401);
        const settings = await getSettingsMap();

        const providers = Object.fromEntries(
            Object.entries(STORAGE_PROVIDERS).map(([id, { fields }]) => {
                const values = {};
                for (const field of fields) {
                    const saved = settings[settingKey(id, field.name)] || "";
                    values[field.name] = field.secret ? "" : saved;
                    if (field.secret) values[hasFlag(field.name)] = !!saved;
                }
                return [id, values];
            })
        );

        return reply(true, "OK", 200, {
            data: {
                provider: settings.storage_provider || DEFAULT_PROVIDER,
                localEnabled: settings.storage_local_enabled === "true",
                providers,
            },
        });
    } catch (error) {
        console.error("Failed to load storage settings:", error);
        return reply(false, "Failed to load storage settings.", 500);
    }
}

export async function POST(request) {
    try {
        // Also check your admin/settings permission here.
        if (!(await getAuthenticatedUser())) return reply(false, "Unauthorized.", 401);
        const input = (await request.json())?.storageSettings;
        const id = input?.provider || DEFAULT_PROVIDER;
        const definition = STORAGE_PROVIDERS[id];
        if (!input || !definition) return reply(false, "Invalid storage configuration.", 400);

        const existing = await getSettingsMap();
        const toSave = {
            storage_provider: id,
            storage_local_enabled: String(!!input.localEnabled),
        };

        for (const field of definition.fields) {
            const key = settingKey(id, field.name);
            const value = String(input.providers?.[id]?.[field.name] || "").trim();

            // A blank secret keeps the saved one.
            if (field.secret && !value) {
                if (!input.localEnabled && field.required && !existing[key]) {
                    return reply(false, `${field.label} is required.`, 400);
                }
                continue;
            }
            if (!input.localEnabled && field.required && !value) {
                return reply(false, `${field.label} is required.`, 400);
            }
            if (field.url && value && !/^https?:\/\/[^\s/]+/i.test(value)) {
                return reply(false, `${field.label} must be an http(s) URL.`, 400);
            }
            toSave[key] = field.secret ? encryptSecret(value) : value;
        }

        await prisma.$transaction(
            Object.entries(toSave).map(([key, value]) =>
                prisma.setting.upsert({
                    where: { key },
                    update: { group: STORAGE_GROUP, value },
                    create: { group: STORAGE_GROUP, key, value },
                })
            )
        );
        return reply(true, "Storage settings saved successfully.");
    } catch (error) {
        console.error("Failed to save storage settings:", error);
        return reply(false, "Failed to save storage settings.", 500);
    }
}