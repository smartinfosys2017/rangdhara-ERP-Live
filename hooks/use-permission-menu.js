"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";

import { can } from "@/lib/permissions";

/** Roles that bypass permission checks */
const FULL_ACCESS_ROLES = ["superadmin"];

function normalizeRole(role) {
  return String(role || "")
    .toLowerCase()
    .replace(/[\s_-]/g, ""); // "super-admin" / "Super Admin" -> "superadmin"
}

function isMenuInactive(item) {
  if (!item) return true;

  return (
    item.status === false ||
    item.status === 0 ||
    item.status === "false" ||
    item.status === "0"
  );
}

/** SUPERADMIN: status filtering only */
function filterMenuByStatus(items) {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      if (!item || isMenuInactive(item)) return null;

      if (Array.isArray(item.children)) {
        return { ...item, children: filterMenuByStatus(item.children) };
      }

      return item;
    })
    .filter(Boolean);
}

/** ADMIN / STAFF: status + permission filtering */
function filterMenuByPermissions(items, permissions) {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      if (!item || isMenuInactive(item)) return null;

      // Separator
      if (item.menuType === "separator" || item.separator) {
        return item;
      }

      // Parent permission gates the whole branch
      // e.g. "setup.list" hides Setup and all its children
      if (item.permission && !can(item.permission, permissions)) {
        return null;
      }

      const filteredChildren = Array.isArray(item.children)
        ? filterMenuByPermissions(item.children, permissions)
        : [];

      // Heading: show only if it has visible children
      if (item.menuType === "heading" || item.heading) {
        return filteredChildren.length > 0
          ? { ...item, children: filteredChildren }
          : null;
      }

      // Menu with children
      if (Array.isArray(item.children) && item.children.length > 0) {
        if (filteredChildren.length > 0) {
          return { ...item, children: filteredChildren };
        }

        // No visible children: keep as a plain link only if it has a path
        return item.path ? { ...item, children: [] } : null;
      }

      // Normal item
      return item;
    })
    .filter(Boolean);
}

export function usePermissionMenu() {
  const { data: session, status } = useSession();

  const [menus, setMenus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const roleSlug = normalizeRole(session?.user?.roleSlug);
  const hasFullAccess = FULL_ACCESS_ROLES.includes(roleSlug);

  const permissions = useMemo(
    () => session?.user?.permissions || [],
    [session],
  );

  useEffect(() => {
    if (status === "loading") return; // wait for the session

    if (status !== "authenticated") {
      setMenus([]);
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadMenus() {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch("/api/menu", {
          method: "GET",
          cache: "no-store",
        });

        if (!response.ok) throw new Error("Failed to load menus");

        const data = await response.json();

        if (!cancelled) {
          setMenus(Array.isArray(data?.menus) ? data.menus : []);
        }
      } catch (err) {
        console.error("MENU LOAD ERROR:", err);
        if (!cancelled) {
          setMenus([]);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadMenus();

    return () => {
      cancelled = true;
    };
  }, [status]);

  // One filtered menu, reused for all three names
  const filteredMenu = useMemo(() => {
    if (status !== "authenticated") return [];

    return hasFullAccess
      ? filterMenuByStatus(menus)
      : filterMenuByPermissions(menus, permissions);
  }, [menus, permissions, status, hasFullAccess]);

  return {
    menuSidebar: filteredMenu,
    menuSidebarCustom: filteredMenu,
    menuSidebarCompact: filteredMenu,
    menus,
    permissions,
    roleSlug,
    isSuperAdmin: hasFullAccess,
    isAdmin: roleSlug === "superadmin",
    status,
    loading,
    error,
  };
}