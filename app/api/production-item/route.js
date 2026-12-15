import { createItemHandlers } from "@/lib/item-api-handlers";

const handlers = createItemHandlers({
    moduleKey: "production",
    menuKey: "production",
    entityType: "production.item",
    label: "Production",
    singular: "Production item",
    plural: "Production items",
});

export const GET = handlers.GET;
export const POST = handlers.POST;
export const PUT = handlers.PUT;
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;