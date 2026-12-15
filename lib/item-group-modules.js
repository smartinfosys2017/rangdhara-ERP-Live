
// ======================================================
// ITEM GROUP MODULE CONFIGURATION
// Client-safe: do not add Prisma, auth, or server imports.
// ======================================================

export const ITEM_GROUP_MODULES = {
    production: {
        flag: "isProduction",
        label: "Production",
    },
    documents: {
        flag: "isDocument",
        label: "Documents",
    },

    // Future modules:
    // transactions: {
    //     flag: "isTransaction",
    //     label: "Transactions",
    // },
};

const MODULES = Object.entries(ITEM_GROUP_MODULES).map(
    ([key, module]) => ({
        key,
        ...module,
    }),
);

export const SYSTEM_FLAGS = MODULES.map(
    (module) => module.flag,
);

export const isSystemGroup = (group) =>
    Boolean(
        group &&
        SYSTEM_FLAGS.some((flag) => group[flag] === true),
    );

export const getSystemModuleLabels = (group) =>
    MODULES
        .filter((module) => group?.[module.flag] === true)
        .map((module) => module.label);

export const systemFlagsSelect = Object.fromEntries(
    SYSTEM_FLAGS.map((flag) => [flag, true]),
);

export const systemFlagsFalse = Object.fromEntries(
    SYSTEM_FLAGS.map((flag) => [flag, false]),
);

export const pickSystemFlags = (body = {}) =>
    Object.fromEntries(
        SYSTEM_FLAGS
            .filter((flag) => body[flag] !== undefined)
            .map((flag) => [flag, Boolean(body[flag])]),
    );

export const getModuleConfig = (moduleKey) =>
    ITEM_GROUP_MODULES[moduleKey] || null;
