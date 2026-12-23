// app/api/documents/[id]/download/route.js
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth-user";
import { createZipStream, getZipEntries, safeName } from "@/lib/document/document-zip";
import { createReadStream } from "fs";
import path from "path";
import { Readable } from "stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (message, status) =>
    NextResponse.json({ success: false, message }, { status });

export async function GET(request, { params }) {
    try {
        const user = await getAuthenticatedUser();
        if (!user?.id) return fail("Unauthorized. Please login again.", 401);
        // Also check the "documents.view" permission here, the way your app does it.

        const { id } = await params;
        const document = await prisma.document.findFirst({
            where: { id, isCategory: false, deletedAt: null },
            select: {
                documentTitle: true,
                versions: { where: { deletedAt: null }, orderBy: { versionNumber: "asc" } },
            },
        });
        if (!document) return fail("Document not found.", 404);

        const entries = getZipEntries(document.versions);
        if (!entries.length) return fail("This document has no attachments to download.", 404);

        const single = entries.length === 1;

        const fileName = single
            ? path.basename(entries[0].name)
            : `${safeName(document.documentTitle)}.zip`;

        const body = single
            ? Readable.toWeb(createReadStream(entries[0].filePath))
            : createZipStream(entries);

        return new Response(body, {
            headers: {
                "Content-Type": single ? "application/octet-stream" : "application/zip",
                "Content-Disposition": `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
                "Cache-Control": "no-store",
            },
        });
    } catch (error) {
        console.error("DOCUMENT DOWNLOAD ERROR:", error);
        return fail("Failed to download attachments.", 500);
    }
}