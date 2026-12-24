import { toast } from "sonner";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

// ======================================================
// SHARED CONSTANTS
// ======================================================

export const QUESTIONNAIRE_GROUP_API = "/api/hr/QuestionnaireCategory";
export const QUESTIONNAIRE_GROUP_ROUTE = "/hr/questionnaire/questionnaire-group";
export const QUESTIONNAIRE_GROUP_QUERY_KEY = "questionnaire-groups";
export const ROOT_PARENT_LABEL = "Root (No Parent)";

// ======================================================
// TOAST HELPERS (matching /hr/setup/holiday)
// ======================================================

export const showSuccessToast = (message, id) => {
  toast.custom(
    () => (
      <Alert variant="mono" icon="success" close={false}>
        <AlertIcon>
          <RiCheckboxCircleFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { ...(id ? { id } : {}), position: "top-center" },
  );
};

export const showErrorToast = (message, id) => {
  toast.custom(
    (t) => (
      <Alert
        variant="mono"
        icon="destructive"
        close={true}
        onClose={() => toast.dismiss(t)}
      >
        <AlertIcon>
          <RiErrorWarningFill />
        </AlertIcon>
        <AlertTitle>{message}</AlertTitle>
      </Alert>
    ),
    { ...(id ? { id } : {}), position: "top-center" },
  );
};

// ======================================================
// HIERARCHY / TREE HELPERS (matching /inventory/item_group)
// ======================================================

/**
 * Recursively build a parent-child tree from a flat list of groups.
 */
export const buildGroupTree = (groups, parentId = null, visited = new Set()) =>
  groups
    .filter(
      (group) =>
        (group.parentId || null) === parentId && !visited.has(group.id),
    )
    .map((group) => {
      const nextVisited = new Set(visited);
      nextVisited.add(group.id);
      return {
        ...group,
        children: buildGroupTree(groups, group.id, nextVisited),
      };
    });

/**
 * Flatten a recursive group tree into ordered dropdown options with depth level.
 */
export const flattenGroupTree = (nodes, level = 0) =>
  nodes.flatMap((node) => [
    {
      id: node.id,
      categoryName: node.categoryName,
      level,
    },
    ...flattenGroupTree(node.children || [], level + 1),
  ]);

/**
 * Collect all descendant IDs of a given group to prevent circular references.
 */
export const getDescendantIds = (groups, parentId, visited = new Set()) => {
  if (!parentId || visited.has(parentId)) return [];

  visited.add(parentId);

  const children = groups.filter((group) => group.parentId === parentId);
  return children.flatMap((child) => [
    child.id,
    ...getDescendantIds(groups, child.id, visited),
  ]);
};

// ======================================================
// FORMATTING HELPERS
// ======================================================

export const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
};

export const formatDateTime = (value) => {
  if (!value) return "-";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("en-IN");
};

export const normalizeMultiValues = (value) => {
  if (Array.isArray(value)) {
    return value.map(String).filter((item) => item && item !== "all");
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "all") return [];

    return trimmed
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item && item !== "all");
  }

  return [];
};

export const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
