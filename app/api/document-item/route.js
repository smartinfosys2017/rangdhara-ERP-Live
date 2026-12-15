import { createItemHandlers } from "@/lib/item-api-handlers";

const handlers = createItemHandlers({
    moduleKey: "documents",
    menuKey: "document-group",
    entityType: "documents.document-group",
    label: "Document",
    singular: "Document item",
    plural: "Document items",
});

export const GET = handlers.GET;
export const POST = handlers.POST;
export const PUT = handlers.PUT;
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;