"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import * as XLSX from "xlsx";
import {
    CheckCircle,
    Copy,
    Ellipsis,
    Eye,
    Funnel,
    Mail,
    Pencil,
    Plus,
    Info,
    RefreshCw,
    Search,
    Trash2,
    Settings2,
    X,
    FileSpreadsheet,
    XCircle,
    ShieldAlert,
    FilePlus2, History,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardFooter, CardHeader, CardTable } from "@/components/ui/card";
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { DataGridColumnVisibility } from "@/components/ui/data-grid-column-visibility";
import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogBody,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";

import DocumentAddDialog, { UrlField, getUrlError } from "./document-add-dialog";
import DocumentEditDialog from "./document-edit-dialog";
import DocumentViewDialog from "./document-view-dialog";
import DocumentVersionDialog from "./document-version-dialog";
import DocumentDeleteDialog from "./document-delete-dialog";
import { DocumentFiltersSheet } from "./sheet/filters-sheet";
import DocumentsActiveDialog from "./documents-active-dialog";
import DocumentsInactiveDialog from "./documents-inactive-dialog";
import DocumentsDeleteDialog from "./documents-delete-dialog";
import { getDocumentUploadUrl } from "@/lib/document-files";

const API_URL = "/api/documents";
const SYNC_URL = "/api/sync/document-local"; // change if your sync route is different
const PAGE_URL = "/documents";
const QUERY_KEY = "documents";
const VERSIONS_QUERY_KEY = "document-versions";
const MAX_FILES = 10;
const TEMPORARILY_DISABLE_SYNC = true;
// ===================================================
// HELPERS
// ===================================================

const showSuccessToast = (message, id) =>
    toast.custom(
        () => (
            <Alert variant="mono" icon="success" close={false}>
                <AlertIcon>
                    <RiCheckboxCircleFill />
                </AlertIcon>
                <AlertTitle>{message}</AlertTitle>
            </Alert>
        ),
        { id, position: "top-center" },
    );

const showErrorToast = (message, id) =>
    toast.custom(
        () => (
            <Alert variant="mono" icon="error" close={false}>
                <AlertIcon>
                    <RiErrorWarningFill />
                </AlertIcon>
                <AlertTitle>{message}</AlertTitle>
            </Alert>
        ),
        { id, position: "top-center" },
    );

const createDocumentNotification = async ({
    action,
    title,
    message,
    documentId = null,
    documentName = null,
}) => {
    try {
        const response = await fetch("/api/notifications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                module: "documents",
                action,
                title,
                message,
                entityId:
                    documentId !== null && documentId !== undefined
                        ? String(documentId)
                        : null,
                entityType: "document",
                entityName: documentName || "Document",
                url: PAGE_URL,
            }),
            cache: "no-store",
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || !result?.success) {
            throw new Error(result?.message || "Notification failed");
        }

        if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("notifications-refresh"));
            window.dispatchEvent(
                new CustomEvent("notifications-received", {
                    detail: result.notification ? [result.notification] : [],
                }),
            );
        }

        return result;
    } catch (error) {
        console.error("DOCUMENT NOTIFICATION ERROR", error);
        return null;
    }
};

const formatDate = (value) => {
    if (!value) return "-";

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString();
};

// yyyy-mm-dd for <input type="date" />
const toDateInput = (value) => {
    if (!value) return "";

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

// Shows "Lifetime" instead of a date for lifetime documents / versions.
const formatValidUntil = (item) =>
    item?.isLifetime ? "Lifetime" : formatDate(item?.validUntil);

// Returns { label, className } when expired or expiring within 30 days.
const getExpiryState = (item) => {
    if (!item || item.isLifetime || !item.validUntil) return null;

    const end = new Date(item.validUntil);

    if (Number.isNaN(end.getTime())) return null;

    end.setHours(23, 59, 59, 999);

    const days = Math.ceil((end.getTime() - Date.now()) / 86400000);

    if (days < 0) {
        return {
            label: "Expired",
            className: "border-red-300 text-red-600",
        };
    }

    if (days <= 30) {
        return {
            label: `${days}d left`,
            className: "border-amber-300 text-amber-600",
        };
    }

    return null;
};

const parseCustomFields = (value) => {
    if (!value) return {};

    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);

            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
                ? parsed
                : {};
        } catch {
            return {};
        }
    }

    return typeof value === "object" && !Array.isArray(value) ? value : {};
};

const formatCustomFieldLabel = (key) =>
    String(key)
        .replace(/([A-Z])/g, " $1")
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

const formatCustomFieldValue = (value) => {
    if (value === null || value === undefined || value === "") return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.join(", ");
    if (typeof value === "object") return JSON.stringify(value);

    return String(value);
};

const formatAttachmentLinks = (attachments) => {
    const baseUrl =
        typeof window !== "undefined" ? window.location.origin : "";

    return toArray(attachments)
        .map((file) => {
            const storedUrl =
                typeof file === "string"
                    ? file
                    : file?.url ||
                    file?.fileUrl ||
                    file?.documentUrl ||
                    file?.path ||
                    file?.filePath ||
                    "";

            if (!storedUrl) return "";

            const relativeUrl = getDocumentUploadUrl(storedUrl);

            return relativeUrl
                ? `${baseUrl}${relativeUrl}`
                : "";
        })
        .filter(Boolean)
        .join("\n") || "-";
};

const toArray = (value) => (Array.isArray(value) ? value : []);

// Clickable URL for table cells. Shows "-" when there is no URL.
const UrlLink = ({ href }) => {
    if (!href) return <span>-</span>;

    return (
        <a
            href={href}
            target="_blank"
            rel="noreferrer"
            title={href}
            className="block max-w-[220px] truncate text-primary underline"
            onClick={(event) => event.stopPropagation()}
        >
            {href}
        </a>
    );
};

// ===================================================
// COMPONENT
// ===================================================

const DocumentList = () => {
    const queryClient = useQueryClient();
    const { data: session } = useSession();

    const userPermissions = useMemo(
        () => session?.user?.permissions || [],
        [session?.user?.permissions],
    );

    const canView = can("documents.view", userPermissions);
    const canManage = can("documents.manage", userPermissions);
    const canEdit = can("documents.edit", userPermissions);
    const canDelete = can("documents.delete", userPermissions);

    // Table state
    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [sorting, setSorting] = useState([{ id: "documentNumber", desc: true }]);

    // Search and filters
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [statusFilter, setStatusFilter] = useState("all");
    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");
    const [updatedFrom, setUpdatedFrom] = useState("");
    const [updatedTo, setUpdatedTo] = useState("");
    const [createdByFilter, setCreatedByFilter] = useState("");
    const [updatedByFilter, setUpdatedByFilter] = useState("");
    // Selection and bulk actions
    const [selectedIds, setSelectedIds] = useState([]);
    const [bulkLoading, setBulkLoading] = useState(false);
    // Right-click row context menu
    const [contextMenu, setContextMenu] = useState(null); // { x, y, item }
    const [issueDateFrom, setIssueDateFrom] = useState("");
    const [issueDateTo, setIssueDateTo] = useState("");

    const [validUntilFrom, setValidUntilFrom] = useState("");
    const [validUntilTo, setValidUntilTo] = useState("");
    // Connection state
    const [isOnline, setIsOnline] = useState(
        typeof navigator === "undefined" ? true : navigator.onLine,
    );
    const [dbStatus, setDbStatus] = useState({
        env: "local",
        online: false,
        loading: true,
    });
    const [checkingDb, setCheckingDb] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const syncingRef = useRef(false);

    // CRUD dialogs
    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [editDialogOpen, setEditDialogOpen] = useState(false);
    const [viewDialogOpen, setViewDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [selectedDocument, setSelectedDocument] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);

    // Versioning dialogs
    const [versionDialogOpen, setVersionDialogOpen] = useState(false);
    const [historyDialogOpen, setHistoryDialogOpen] = useState(false);

    // Email report
    const [emailDialogOpen, setEmailDialogOpen] = useState(false);
    const [emailSubject, setEmailSubject] = useState("");
    const [emailMessage, setEmailMessage] = useState("");
    const [staffList, setStaffList] = useState([]);
    const [staffLoading, setStaffLoading] = useState(false);
    const [selectedRecipientEmails, setSelectedRecipientEmails] = useState([]);
    const [attachExcel, setAttachExcel] = useState(true);
    const [emailSending, setEmailSending] = useState(false);

    // Bulk confirmation dialogs
    const [activeDialogOpen, setActiveDialogOpen] = useState(false);
    const [inactiveDialogOpen, setInactiveDialogOpen] = useState(false);
    const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);

    // Copy dialog
    const [copyDialogOpen, setCopyDialogOpen] = useState(false);
    const [copySourceItem, setCopySourceItem] = useState(null);
    const [copyTitle, setCopyTitle] = useState("");
    const [copyNumber, setCopyNumber] = useState("");
    const [copyDescription, setCopyDescription] = useState("");
    const [copyLoading, setCopyLoading] = useState(false);

    const refreshDocuments = useCallback(async () => {
        await queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
    }, [queryClient]);

    const syncDocuments = useCallback(async () => {
        // Temporarily disable synchronization
        if (TEMPORARILY_DISABLE_SYNC) {
            console.log("Document synchronization is temporarily disabled.");
            return null;
        }

        if (typeof navigator !== "undefined" && !navigator.onLine) {
            setIsOnline(false);
            return null;
        }

        if (syncingRef.current) return null;

        try {
            syncingRef.current = true;
            setSyncing(true);

            const response = await fetch(SYNC_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                cache: "no-store",
            });

            const result = await response.json().catch(() => ({}));

            if (!response.ok || !result.success) {
                throw new Error(result?.message || "Document sync failed");
            }

            window.dispatchEvent(new CustomEvent("notifications-refresh"));
            return result;
        } catch (error) {
            console.error("DOCUMENT SYNC ERROR", error);
            showErrorToast(error?.message || "Document sync failed");
            return null;
        } finally {
            syncingRef.current = false;
            setSyncing(false);
        }
    }, []);

    // Unique custom field keys across a list of production records.
    const getCustomFieldKeys = (items) => {
        const keys = new Set();

        items.forEach((item) =>
            Object.keys(parseCustomFields(item.customFields)).forEach((key) =>
                keys.add(key),
            ),
        );

        return [...keys];
    };

    const checkDbStatus = useCallback(async () => {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
            setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
            return;
        }

        try {
            setCheckingDb(true);

            const response = await fetch("/api/settings/toggle", {
                cache: "no-store",
            });

            if (!response.ok) throw new Error("Database check failed");

            const result = await response.json();

            setDbStatus({
                env: result?.activeEnv || "local",
                online: true,
                loading: false,
            });
        } catch (error) {
            console.error("DATABASE STATUS ERROR", error);
            setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
        } finally {
            setCheckingDb(false);
        }
    }, []);


    // Shared filter params (used by list, export, print and copy checks)
    const buildParams = useCallback(
        (overrides = {}) =>
            new URLSearchParams({
                page: String(pagination.pageIndex + 1),
                limit: String(pagination.pageSize),
                query: searchQuery || "",
                status: statusFilter || "all",
                createdFrom: createdFrom || "",
                createdTo: createdTo || "",
                updatedFrom: updatedFrom || "",
                updatedTo: updatedTo || "",
                createdBy: createdByFilter || "",
                updatedBy: updatedByFilter || "",
                issueDateFrom: issueDateFrom || "",
                issueDateTo: issueDateTo || "",
                validUntilFrom: validUntilFrom || "",
                validUntilTo: validUntilTo || "",
                sort: sorting?.[0]?.id || "documentNumber",
                dir: sorting?.[0]?.desc ? "desc" : "asc",
                ...overrides,
            }),
        [
            pagination.pageIndex,
            pagination.pageSize,
            searchQuery,
            statusFilter,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            createdByFilter,
            updatedByFilter,
            issueDateFrom,
            issueDateTo,
            validUntilFrom,
            validUntilTo,
            sorting,
        ],
    );

    const fetchDocuments = useCallback(async () => {
        const response = await apiFetch(`${API_URL}?${buildParams().toString()}`);
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed loading documents");
        }

        return result;
    }, [buildParams]);

    const { data, isLoading } = useQuery({
        queryKey: [
            QUERY_KEY,
            pagination.pageIndex,
            pagination.pageSize,
            sorting,
            searchQuery,
            statusFilter,
            createdFrom,
            createdTo,
            updatedFrom,
            updatedTo,
            issueDateFrom,
            issueDateTo,
            validUntilFrom,
            validUntilTo,
            createdByFilter,
            updatedByFilter,
        ],
        queryFn: fetchDocuments,
        staleTime: 0,
    });

    // API returns only real documents (isCategory = false), each flattened with
    // its current version.
    const documents = data?.data || [];
    const totalRecords = Number(data?.pagination?.total || 0);

    // ===================================================
    // DYNAMIC CUSTOM FIELD KEYS
    // ===================================================

    const customFieldKeys = useMemo(
        () => getCustomFieldKeys(documents),
        [documents],
    );

    const currentPageIds = useMemo(
        () => documents.map((document) => String(document.id)),
        [documents],
    );

    // Protected (system) documents cannot be deleted.
    const deletableSelectedIds = useMemo(() => {
        const selectedSet = new Set(selectedIds.map(String));

        return documents
            .filter(
                (document) =>
                    selectedSet.has(String(document.id)) && !document.isProduction,
            )
            .map((document) => String(document.id));
    }, [documents, selectedIds]);

    const allCurrentPageSelected =
        currentPageIds.length > 0 &&
        currentPageIds.every((id) => selectedIds.includes(id));

    // ===================================================
    // REPORT (EXPORT / PRINT / EMAIL)
    // ===================================================

    // Selected rows on the current page, or all rows matching the filters.
    const getDocumentReportRows = useCallback(async () => {
        if (selectedIds.length > 0) {
            const selectedSet = new Set(selectedIds.map(String));
            return documents.filter((document) =>
                selectedSet.has(String(document.id)),
            );
        }

        const response = await apiFetch(
            `${API_URL}?${buildParams({ page: "1", limit: "10000" }).toString()}`,
        );
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Failed to load documents");
        }

        return result.data || [];
    }, [selectedIds, documents, buildParams]);


    const buildDocumentExcel = useCallback((items) => {
        const columns = getDocumentReportColumns(items);

        const rows = items.map((item) =>
            Object.fromEntries(
                columns.map((column) => [
                    column.label,
                    column.value(item),
                ]),
            ),
        );

        const worksheet = XLSX.utils.json_to_sheet(rows);

        worksheet["!cols"] = columns.map((column) => ({
            wch: Math.min(
                40,
                Math.max(15, column.label.length + 5),
            ),
        }));

        const workbook = XLSX.utils.book_new();

        XLSX.utils.book_append_sheet(
            workbook,
            worksheet,
            "Documents",
        );

        return workbook;
    }, []);


    const downloadDocumentExcel = useCallback(
        (items, filename = "documents.xlsx") => {
            if (!items.length) {
                toast.error("No documents to export");
                return false;
            }

            XLSX.writeFile(buildDocumentExcel(items), filename);
            return true;
        },
        [buildDocumentExcel],
    );

    const handleExportExcel = useCallback(async () => {
        try {
            toast.loading("Preparing Excel export...", { id: "document-export" });

            const items = await getDocumentReportRows();

            if (!items.length) {
                toast.error("No documents to export", { id: "document-export" });
                return;
            }

            downloadDocumentExcel(items);
            showSuccessToast(`${items.length} document(s) exported.`, "document-export");
        } catch (error) {
            console.error("DOCUMENT EXPORT ERROR", error);
            showErrorToast(error.message || "Document export failed.", "document-export");
        }
    }, [getDocumentReportRows, downloadDocumentExcel]);

    const getDocumentReportColumns = (items) => {
        const customKeys = getCustomFieldKeys(items);

        return [
            {
                key: "categoryName",
                label: "Document Category",
                value: (item) => item.categoryName || "-",
            },
            {
                key: "documentTitle",
                label: "Document Title",
                value: (item) => item.documentTitle || "-",
            },
            {
                key: "documentUrl",
                label: "Document URL",
                value: (item) => item.documentUrl || "-",
            },
            {
                key: "description",
                label: "Description",
                value: (item) => item.description || "-",
            },
            {
                key: "documentNumber",
                label: "Document Number",
                value: (item) => item.documentNumber || "-",
            },
            {
                key: "versionDocumentUrl",
                label: "Version Document URL",
                value: (item) => item.versionDocumentUrl || "-",
            },
            {
                key: "documentDescription",
                label: "Document Description",
                value: (item) => item.documentDescription || "-",
            },
            {
                key: "issueDate",
                label: "Issue Date",
                value: (item) => formatDate(item.issueDate),
            },
            {
                key: "validUntil",
                label: "Valid Until",
                value: (item) => formatValidUntil(item),
            },
            {
                key: "attachments",
                label: "Attachments",
                value: (item) => formatAttachmentLinks(item.attachments),
            },
            {
                key: "tags",
                label: "Tags",
                value: (item) => toArray(item.tags).join(", ") || "-",
            },

            // Dynamic custom fields
            ...customKeys.map((key) => ({
                key: `custom_${key}`,
                label: formatCustomFieldLabel(key),
                value: (item) => {
                    const customFields = parseCustomFields(item.customFields);
                    return formatCustomFieldValue(customFields[key]);
                },
            })),

            {
                key: "status",
                label: "Status",
                value: (item) => item.status ? "Active" : "Inactive",
            },
            {
                key: "createdAt",
                label: "Created Date",
                value: (item) => formatDate(item.createdAt),
            },
            {
                key: "createdByName",
                label: "Created By",
                value: (item) => item.createdByName || "-",
            },
            {
                key: "updatedAt",
                label: "Updated Date",
                value: (item) => formatDate(item.updatedAt),
            },
            {
                key: "updatedByName",
                label: "Updated By",
                value: (item) => item.updatedByName || "-",
            },
        ];
    };


    const handlePrintDocuments = useCallback(async () => {
        try {
            const items = await getDocumentReportRows();

            if (!items.length) {
                toast.error("No documents to print");
                return;
            }

            const escapeHtml = (value) =>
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

            const columns = getDocumentReportColumns(items);

            const headers = columns
                .map(
                    (column) =>
                        `<th>${escapeHtml(column.label)}</th>`,
                )
                .join("");

            const rows = items
                .map((item) => {
                    const cells = columns
                        .map((column) => {
                            const value = column.value(item);

                            return `<td>${escapeHtml(value)}</td>`;
                        })
                        .join("");

                    return `<tr>${cells}</tr>`;
                })
                .join("");

            const printWindow = window.open(
                "",
                "_blank",
                "width=1200,height=800",
            );

            if (!printWindow) {
                toast.error("Please allow pop-ups to print the report");
                return;
            }

            printWindow.document.write(`
            <!doctype html>
            <html>
                <head>
                    <title>Documents Report</title>
                    <meta charset="utf-8">

                    <style>
                        body {
                            font-family: Arial, sans-serif;
                            padding: 24px;
                            color: #222;
                        }

                        h1 {
                            font-size: 22px;
                            margin-bottom: 6px;
                        }

                        p {
                            color: #555;
                            font-size: 12px;
                        }

                        table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-top: 20px;
                        }

                        th, td {
                            border: 1px solid #ccc;
                            padding: 6px;
                            text-align: left;
                            font-size: 10px;
                            word-break: break-word;
                        }

                        th {
                            background: #f2f2f2;
                        }

                        tr {
                            break-inside: avoid;
                        }

                        @media print {
                            body {
                                padding: 0;
                            }
                        }
                    </style>
                </head>

                <body>
                    <h1>Documents Report</h1>

                    <p>
                        Generated: ${escapeHtml(new Date().toLocaleString())}
                    </p>

                    <p>Total records: ${items.length}</p>

                    <table>
                        <thead>
                            <tr>${headers}</tr>
                        </thead>

                        <tbody>
                            ${rows}
                        </tbody>
                    </table>

                    <script>
                        window.onload = function () {
                            window.focus();
                            window.print();
                        };
                    </script>
                </body>
            </html>
        `);

            printWindow.document.close();
        } catch (error) {
            console.error("DOCUMENT PRINT ERROR", error);
            showErrorToast(error.message || "Document print failed.");
        }
    }, [getDocumentReportRows]);

    const handleOpenEmailDialog = useCallback(() => {
        setSelectedRecipientEmails([]);
        setAttachExcel(true);
        setEmailSubject("Documents Report");
        setEmailMessage(
            [
                "Dear Team,",
                "",
                "Please find the Documents report for your review.",
                "",
                "The report includes the document title, category, URLs, number, version, issue and expiry dates, tags, status, and creation and update details.",
                "",
                "Please review the information and let us know if any corrections are required.",
            ].join("\n"),
        );
        setEmailDialogOpen(true);
    }, []);

    const handleSendEmail = useCallback(async () => {
        if (selectedRecipientEmails.length === 0) {
            toast.error("Please select at least one recipient.");
            return;
        }

        if (!emailSubject.trim() || !emailMessage.trim()) {
            toast.error("Please enter the email subject and message.");
            return;
        }

        try {
            setEmailSending(true);

            const response = await fetch(`${API_URL}/email-report`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    recipients: selectedRecipientEmails,
                    subject: emailSubject.trim(),
                    message: emailMessage.trim(),
                    attachExcel,
                    selectedIds,
                    filters: {
                        query: searchQuery,
                        status: statusFilter,
                        createdFrom,
                        createdTo,
                        updatedFrom,
                        updatedTo,
                        issueDateFrom,
                        issueDateTo,
                        validUntilFrom,
                        validUntilTo,
                        createdBy: createdByFilter,
                        updatedBy: updatedByFilter,
                    },
                }),
            });
            const result = await response.json();

            if (!response.ok || result.success === false) {
                throw new Error(
                    result.error || result.message || "Failed to send email.",
                );
            }

            showSuccessToast(
                attachExcel
                    ? "Email sent successfully with the Excel attachment."
                    : "Email sent successfully.",
                "document-email",
            );
            setEmailDialogOpen(false);
        } catch (error) {
            console.error("EMAIL REPORT ERROR", error);
            showErrorToast(error.message || "Failed to send email.");
        } finally {
            setEmailSending(false);
        }
    }, [
        selectedRecipientEmails,
        emailSubject,
        emailMessage,
        attachExcel,
        selectedIds,
        searchQuery,
        statusFilter,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        issueDateFrom,
        issueDateTo,
        validUntilFrom,
        validUntilTo,
        createdByFilter,
        updatedByFilter,
    ]);

    // Support the shared header buttons by ID.
    useEffect(() => {
        const handleReportButtonClick = (event) => {
            if (!(event.target instanceof Element)) return;

            const button = event.target.closest("#Print, #Export, #Email");

            if (!button) return;

            // Prevent these handlers from running on unrelated pages.
            if (!window.location.pathname.includes("/documents")) return;

            switch (button.id) {
                case "Print":
                    event.preventDefault();
                    void handlePrintDocuments();
                    break;

                case "Export":
                    event.preventDefault();
                    void handleExportExcel();
                    break;

                case "Email":
                    event.preventDefault();
                    handleOpenEmailDialog();
                    break;

                default:
                    break;
            }
        };

        document.addEventListener("click", handleReportButtonClick);

        return () => {
            document.removeEventListener("click", handleReportButtonClick);
        };
    }, [handlePrintDocuments, handleExportExcel, handleOpenEmailDialog]);

    // Load staff recipients only while the email dialog is open.
    useEffect(() => {
        if (!emailDialogOpen) return;

        let cancelled = false;

        const loadStaff = async () => {
            try {
                setStaffLoading(true);

                const response = await apiFetch("/api/staff?limit=10000");
                const result = await response.json();

                if (!response.ok || result.success === false) {
                    throw new Error(result.message || "Failed to load staff");
                }

                const staff = Array.isArray(result)
                    ? result
                    : Array.isArray(result.data)
                        ? result.data
                        : Array.isArray(result.data?.staff)
                            ? result.data.staff
                            : [];

                if (!cancelled) {
                    setStaffList(
                        staff
                            .map((person) => ({
                                id: person.id,
                                name:
                                    person.name ||
                                    person.fullName ||
                                    [person.firstName, person.lastName]
                                        .filter(Boolean)
                                        .join(" ") ||
                                    person.username ||
                                    person.email ||
                                    "Staff member",
                                email: person.email || person.workEmail || "",
                            }))
                            .filter((person) => person.email),
                    );
                }
            } catch (error) {
                console.error("STAFF RECIPIENT LOAD ERROR", error);

                if (!cancelled) {
                    setStaffList([]);
                    showErrorToast(error.message || "Failed to load staff");
                }
            } finally {
                if (!cancelled) setStaffLoading(false);
            }
        };

        void loadStaff();

        return () => {
            cancelled = true;
        };
    }, [emailDialogOpen]);

    // ===================================================
    // SEARCH, PAGINATION AND SELECTION RESET
    // ===================================================

    const handleSearch = useCallback((value) => {
        setSearchInput(value);
        setPagination((prev) => ({ ...prev, pageIndex: 0 }));
        setSearchQuery(value.trim());
    }, []);

    useEffect(() => {
        setPagination((prev) =>
            prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
        );
    }, [
        statusFilter,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        issueDateFrom,
        issueDateTo,
        validUntilFrom,
        validUntilTo,
        createdByFilter,
        updatedByFilter,
        searchQuery,
    ]);

    useEffect(() => {
        setSelectedIds([]);
    }, [
        pagination.pageIndex,
        pagination.pageSize,
        searchQuery,
        statusFilter,
        createdFrom,
        createdTo,
        updatedFrom,
        updatedTo,
        issueDateFrom,
        issueDateTo,
        validUntilFrom,
        validUntilTo,
        createdByFilter,
        updatedByFilter,
    ]);

    const toggleRowSelection = useCallback((id) => {
        const normalizedId = String(id);

        setSelectedIds((prev) =>
            prev.includes(normalizedId)
                ? prev.filter((value) => value !== normalizedId)
                : [...prev, normalizedId],
        );
    }, []);

    const toggleCurrentPageSelection = useCallback(() => {
        setSelectedIds((prev) => {
            if (allCurrentPageSelected) {
                return prev.filter((id) => !currentPageIds.includes(id));
            }

            return [...new Set([...prev, ...currentPageIds])];
        });
    }, [allCurrentPageSelected, currentPageIds]);

    // ===================================================
    // SINGLE DELETE
    // ===================================================

    const handleDelete = useCallback((document) => {
        setSelectedDocument(document);
        setDeleteDialogOpen(true);
    }, []);

    const handleDeleteConfirm = useCallback(async () => {
        if (!selectedDocument?.id) return;

        try {
            setDeleteLoading(true);

            const response = await apiFetch(API_URL, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: selectedDocument.id }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Delete failed");
            }

            showSuccessToast("Document deleted successfully");

            await createDocumentNotification({
                action: "deleted",
                title: "Document Deleted",
                message: `${selectedDocument.documentTitle} document has been deleted.`,
                documentId: selectedDocument.id,
                documentName: selectedDocument.documentTitle,
            });

            setDeleteDialogOpen(false);
            setSelectedIds((prev) =>
                prev.filter((id) => id !== String(selectedDocument.id)),
            );
            setSelectedDocument(null);

            await syncDocuments();
            await refreshDocuments();
        } catch (error) {
            console.error("DOCUMENT DELETE ERROR", error);
            showErrorToast(error.message || "Delete failed");
        } finally {
            setDeleteLoading(false);
        }
    }, [selectedDocument, refreshDocuments, syncDocuments]);

    // ===================================================
    // COPY
    // ===================================================

    const getExistingDocumentTitles = useCallback(async () => {
        const params = new URLSearchParams({
            page: "1",
            limit: "10000",
            sort: "documentNumber",
            dir: "desc",
        });

        const response = await apiFetch(`${API_URL}?${params.toString()}`);
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Unable to check existing document titles.",
            );
        }

        return new Set(
            (result.data || []).map((document) =>
                String(document.documentTitle || "")
                    .trim()
                    .toLowerCase(),
            ),
        );
    }, []);

    const handleCopyDocument = useCallback(
        async (document) => {
            try {
                const originalTitle = String(document.documentTitle || "").trim();

                if (!originalTitle) {
                    toast.error("The original document title is empty.");
                    return;
                }

                const existingTitles = await getExistingDocumentTitles();
                let copiedTitle = `${originalTitle} (Copy)`;
                let counter = 2;

                while (existingTitles.has(copiedTitle.toLowerCase())) {
                    copiedTitle = `${originalTitle} (Copy ${counter})`;
                    counter += 1;
                }

                setCopySourceItem(document);
                setCopyTitle(copiedTitle);
                // Document numbers are normally unique, so start blank.
                setCopyNumber("");
                // Document-level description.
                setCopyDescription(document.description || "");
                setCopyDialogOpen(true);
            } catch (error) {
                console.error("OPEN COPY DIALOG ERROR", error);
                showErrorToast(error.message);
            }
        },
        [getExistingDocumentTitles],
    );

    const resetCopyState = useCallback(() => {
        setCopySourceItem(null);
        setCopyTitle("");
        setCopyNumber("");
        setCopyDescription("");
    }, []);

    const handleConfirmCopyDocument = useCallback(async () => {
        if (!copySourceItem?.id) {
            toast.error("Please select a document to copy.");
            return;
        }

        const finalTitle = copyTitle.trim();

        if (!finalTitle) {
            toast.error("Please enter a document title.");
            return;
        }

        if (!copyNumber.trim()) {
            toast.error("Please enter a document number.");
            return;
        }

        if (!copyDescription.trim()) {
            toast.error("Please enter a description.");
            return;
        }

        try {
            setCopyLoading(true);

            const existingTitles = await getExistingDocumentTitles();

            if (existingTitles.has(finalTitle.toLowerCase())) {
                toast.error("This document title already exists. Please use another title.");
                return;
            }

            const response = await apiFetch(API_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    // Document level
                    documentTitle: finalTitle,
                    documentUrl: copySourceItem.documentUrl || null,
                    categoryId: copySourceItem.categoryId ?? null,
                    description: copyDescription.trim(),
                    tags: toArray(copySourceItem.tags),
                    customFields: parseCustomFields(copySourceItem.customFields),
                    status: Boolean(copySourceItem.status),
                    isDefault: false,
                    // First version
                    documentNumber: copyNumber.trim(),
                    versionDocumentUrl: copySourceItem.versionDocumentUrl || null,
                    documentDescription: copySourceItem.documentDescription || "",
                    issueDate: copySourceItem.issueDate || null,
                    isLifetime: Boolean(copySourceItem.isLifetime),
                    validUntil: copySourceItem.isLifetime
                        ? null
                        : copySourceItem.validUntil || null,
                    // Attachments are intentionally not copied.
                }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Failed to copy document.");
            }

            showSuccessToast("Document copied successfully.");

            await createDocumentNotification({
                action: "created",
                title: "Document Copied",
                message: `${finalTitle} was copied from ${copySourceItem.documentTitle}.`,
                documentId: result.data?.id,
                documentName: finalTitle,
            });

            setCopyDialogOpen(false);
            resetCopyState();

            // await syncDocuments();
            await refreshDocuments();
        } catch (error) {
            console.error("DOCUMENT COPY ERROR", error);
            showErrorToast(error.message);
        } finally {
            setCopyLoading(false);
        }
    }, [
        copySourceItem,
        copyTitle,
        copyNumber,
        copyDescription,
        getExistingDocumentTitles,
        resetCopyState,
        refreshDocuments,
        syncDocuments,
    ]);

    // ===================================================
    // STATUS
    // ===================================================

    const handleToggleDocumentStatus = useCallback(
        async (document) => {
            const nextStatus = !Boolean(document.status);

            try {
                const response = await apiFetch(API_URL, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: document.id, status: nextStatus }),
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(result.message || "Status update failed");
                }

                showSuccessToast(
                    `${document.documentTitle} marked ${nextStatus ? "active" : "inactive"}`,
                    "document-status",
                );

                // await syncDocuments();
                await refreshDocuments();
            } catch (error) {
                console.error("DOCUMENT STATUS ERROR", error);
                showErrorToast(error.message);
            }
        },
        [refreshDocuments, syncDocuments],
    );

    const handleBulkStatus = useCallback(
        async (status) => {
            if (!selectedIds.length) {
                toast.error("Select at least one document");
                return;
            }

            if (!(canManage || canEdit)) {
                toast.error("You do not have permission to change document status");
                return;
            }

            const idsToUpdate = [...selectedIds];

            try {
                setBulkLoading(true);

                const response = await apiFetch(API_URL, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ids: idsToUpdate, status }),
                });
                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.message ||
                        "Bulk status update failed. Check your API route.",
                    );
                }

                showSuccessToast(
                    `${result.count ?? idsToUpdate.length} document(s) marked ${status ? "active" : "inactive"}`,
                    "document-status-update",
                );

                setActiveDialogOpen(false);
                setInactiveDialogOpen(false);
                setSelectedIds([]);

                // await syncDocuments();
                await refreshDocuments();
            } catch (error) {
                console.error("BULK STATUS ERROR", error);
                showErrorToast(error.message);
            } finally {
                setBulkLoading(false);
            }
        },
        [selectedIds, canManage, canEdit, refreshDocuments, syncDocuments],
    );

    // ===================================================
    // BULK DELETE
    // ===================================================

    const handleBulkDelete = useCallback(() => {
        if (!selectedIds.length) {
            toast.error("Select at least one document");
            return;
        }

        if (!canDelete) {
            toast.error("You do not have permission to delete documents");
            return;
        }

        if (deletableSelectedIds.length === 0) {
            toast.error("System documents cannot be deleted.");
            return;
        }

        if (deletableSelectedIds.length < selectedIds.length) {
            toast.error("System documents will be excluded from bulk deletion.");
        }

        setBulkDeleteDialogOpen(true);
    }, [selectedIds, canDelete, deletableSelectedIds]);

    const handleConfirmBulkDelete = useCallback(async () => {
        if (!selectedIds.length || bulkLoading) return;

        const idsToDelete = [...deletableSelectedIds];

        if (!idsToDelete.length) {
            toast.error("No deletable documents selected.");
            return;
        }

        try {
            setBulkLoading(true);

            const response = await apiFetch(API_URL, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: idsToDelete }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message ||
                    "Bulk delete failed. Your API route must support ids.",
                );
            }

            showSuccessToast(
                `${result.count ?? idsToDelete.length} document(s) deleted`,
                "document-delete",
            );

            setBulkDeleteDialogOpen(false);
            setSelectedIds([]);

            // await syncDocuments();
            await refreshDocuments();
        } catch (error) {
            console.error("BULK DELETE ERROR", error);
            showErrorToast(error.message);
        } finally {
            setBulkLoading(false);
        }
    }, [
        selectedIds,
        bulkLoading,
        deletableSelectedIds,
        refreshDocuments,
        syncDocuments,
    ]);

    // ===================================================
    // ONLINE / DB STATUS
    // ===================================================

    useEffect(() => {
        const handleOnline = async () => {
            setIsOnline(true);
            await checkDbStatus();
            await syncDocuments();
            await refreshDocuments();
        };

        const handleOffline = () => {
            setIsOnline(false);
            setDbStatus((prev) => ({ ...prev, online: false, loading: false }));
        };

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);

        return () => {
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
        };
    }, [checkDbStatus, syncDocuments, refreshDocuments]);

    useEffect(() => {
        void checkDbStatus();
        const interval = setInterval(() => void checkDbStatus(), 30000);

        return () => clearInterval(interval);
    }, [checkDbStatus]);
    // Shared menu items: used by both the "..." button menu and the right-click menu
    const renderRowActionItems = useCallback(
        (document) => (
            <>
                {canView && (
                    <DropdownMenuItem
                        onClick={() => {
                            setSelectedDocument(document);
                            setViewDialogOpen(true);
                        }}
                    >
                        <Eye className="mr-2 size-4" />
                        View
                    </DropdownMenuItem>
                )}

                {/* {canView && (
                                    <DropdownMenuItem
                                        onClick={() => {
                                            setSelectedDocument(document);
                                            setHistoryDialogOpen(true);
                                        }}
                                    >
                                        <History className="mr-2 size-4" />
                                        Version History
                                    </DropdownMenuItem>
                                )} */}

                {canEdit && (
                    <DropdownMenuItem
                        onClick={() => {
                            setSelectedDocument(document);
                            setEditDialogOpen(true);
                        }}
                    >
                        <Pencil className="mr-2 size-4" />
                        Edit
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        disabled={Boolean(document.isLifetime)}
                        onClick={() => {
                            setSelectedDocument(document);
                            setVersionDialogOpen(true);
                        }}
                    >
                        <FilePlus2 className="mr-2 size-4" />
                        Add Version
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() => void handleCopyDocument(document)}
                    >
                        <Copy className="mr-2 size-4" />
                        Copy
                    </DropdownMenuItem>
                )}

                {(canManage || canEdit) && (
                    <DropdownMenuItem
                        onClick={() => void handleToggleDocumentStatus(document)}
                    >
                        {document.status ? (
                            <XCircle className="mr-2 size-4" />
                        ) : (
                            <CheckCircle className="mr-2 size-4" />
                        )}
                        Mark {document.status ? "Inactive" : "Active"}
                    </DropdownMenuItem>
                )}

                {canDelete && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            className="text-destructive"
                            // disabled={Boolean(document.isProduction)}
                            onClick={() => handleDelete(document)}
                        >
                            <Trash2 className="mr-2 size-4" />
                            Delete
                        </DropdownMenuItem>
                    </>
                )}
            </>
        ),
        [
            canView,
            canEdit,
            canManage,
            canDelete,
            handleDelete,
            handleCopyDocument,
            handleToggleDocumentStatus,
        ],
    );
    // ===================================================
    // COLUMNS
    // ===================================================

    const columns = useMemo(
        () => [
            {
                id: "select",
                header: () => (
                    <Checkbox
                        aria-label="Select all rows on this page"
                        checked={allCurrentPageSelected}
                        onClick={(event) => event.stopPropagation()}
                        onCheckedChange={toggleCurrentPageSelection}
                        disabled={!documents.length || bulkLoading}
                    />
                ),
                cell: ({ row }) => {
                    const document = row.original;
                    const id = String(document.id);

                    return (
                        <Checkbox
                            aria-label={`Select ${document.documentTitle}`}
                            checked={selectedIds.includes(id)}
                            onClick={(event) => event.stopPropagation()}
                            onCheckedChange={() => toggleRowSelection(id)}
                            disabled={bulkLoading}
                        />
                    );
                },
                size: 48,
                enableSorting: false,
                enableHiding: false,
            },
            {
                accessorKey: "categoryName",
                id: "categoryName",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Document Category"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => (
                    <span className="font-medium">
                        {row.original.categoryName || "-"}
                    </span>
                ),
                size: 200,
                enableSorting: true,
            },
            {
                accessorKey: "documentTitle",
                id: "documentTitle",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Title"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => (
                    <div className="flex items-center flex-wrap gap-2">
                        <span className="font-medium">
                            {row.original.documentTitle || "-"}
                        </span>

                        {/* {row.original.isProduction && (
                            <Badge variant="outline">
                                <ShieldAlert className="text-destructive" />
                                System
                            </Badge>
                        )} */}
                    </div>
                ),
                size: 250,
            },
            {
                // Document-level URL
                accessorKey: "documentUrl",
                id: "documentUrl",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Document URL"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => <UrlLink href={row.original.documentUrl} />,
                size: 240,
                enableSorting: true,
                meta: { headerTitle: "Document URL" },
            },
            {
                // Document-level description
                accessorKey: "description",
                id: "description",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Description"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => (
                    <span
                        className="block max-w-[300px] truncate"
                        title={row.original.description || ""}
                    >
                        {row.original.description || "-"}
                    </span>
                ),
                size: 280,
                enableSorting: true,
            },
            {
                accessorKey: "documentNumber",
                id: "documentNumber",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Document Number"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => <span>{row.original.documentNumber || "-"}</span>,
                size: 180,
            },
            {
                // Version-level URL (current version)
                accessorKey: "versionDocumentUrl",
                id: "versionDocumentUrl",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Version Document URL"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => (
                    <UrlLink href={row.original.versionDocumentUrl} />
                ),
                size: 240,
                enableSorting: true,
                meta: { headerTitle: "Version Document URL" },
            },
            {
                // Version-level description
                accessorKey: "documentDescription",
                id: "documentDescription",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Document Description"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => (
                    <span
                        className="block max-w-[300px] truncate"
                        title={row.original.documentDescription || ""}
                    >
                        {row.original.documentDescription || "-"}
                    </span>
                ),
                size: 280,
                enableSorting: true,
            },
            {
                accessorKey: "issueDate",
                id: "issueDate",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Issue Date"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => formatDate(row.original.issueDate),
                size: 140,
                meta: {
                    headerTitle: "Issue Date",
                    skeleton: <Skeleton className="h-7 w-24" />,
                },
            },
            {
                accessorKey: "validUntil",
                id: "validUntil",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Valid Until"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => {
                    const expiry = getExpiryState(row.original);

                    return (
                        <div className="flex items-center gap-2">
                            <span>{formatValidUntil(row.original)}</span>

                            {row.original.isLifetime && (
                                <Badge variant="outline">Lifetime</Badge>
                            )}

                            {expiry && (
                                <Badge variant="outline" className={expiry.className}>
                                    {expiry.label}
                                </Badge>
                            )}
                        </div>
                    );
                },
                size: 200,
                meta: {
                    headerTitle: "Valid Until",
                    skeleton: <Skeleton className="h-7 w-24" />,
                },
            },
            {
                id: "attachments",
                accessorFn: (row) => toArray(row.attachments).length,
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Attachments"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => {
                    const files = toArray(row.original.attachments);

                    return (
                        <Badge variant="outline">
                            {files.length} {files.length === 1 ? "File" : "Files"}
                        </Badge>
                    );
                },
                size: 130,
                enableSorting: true,
                meta: { headerTitle: "Attachments" },
            },
            {
                accessorKey: "tags",
                id: "tags",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Tags" column={column} visibility />
                ),
                cell: ({ row }) => {
                    const tags = toArray(row.original.tags);

                    if (!tags.length) return <span>-</span>;

                    return (
                        <div className="flex max-w-[220px] flex-wrap gap-1">
                            {tags.slice(0, 3).map((tag, index) => (
                                <Badge key={`${tag}-${index}`} variant="secondary">
                                    {tag}
                                </Badge>
                            ))}
                            {tags.length > 3 && (
                                <span className="text-muted-foreground text-xs ms-1">{tags.length - 3} more</span>
                            )}
                        </div>
                    );
                },
                size: 220,
                enableSorting: true,
                meta: { headerTitle: "Tags" },
            },
            // ===================================================
            // DYNAMIC CUSTOM FIELDS COLUMNS
            // ===================================================

            ...customFieldKeys.map((key) => ({
                id: `customFields.${key}`,

                accessorFn: (row) => {
                    const customFields = parseCustomFields(row.customFields);
                    return customFields[key];
                },

                header: ({ column }) => (
                    <DataGridColumnHeader
                        title={formatCustomFieldLabel(key)}
                        column={column}
                        visibility
                    />
                ),

                meta: {
                    headerTitle: formatCustomFieldLabel(key),
                },

                cell: ({ row }) => {
                    const customFields = parseCustomFields(
                        row.original.customFields
                    );

                    return (
                        <span
                            className="block max-w-[220px] truncate"
                            title={formatCustomFieldValue(customFields[key])}
                        >
                            {formatCustomFieldValue(customFields[key])}
                        </span>
                    );
                },

                size: 180,
                enableSorting: true,
                enableHiding: true,
            })),
            {
                accessorKey: "status",
                id: "status",
                header: ({ column }) => (
                    <DataGridColumnHeader title="Status" column={column} visibility />
                ),
                cell: ({ row }) => (
                    <span
                        className={
                            row.original.status
                                ? "font-medium text-green-600"
                                : "font-medium text-red-600"
                        }
                    >
                        {row.original.status ? "Active" : "Inactive"}
                    </span>
                ),
                size: 110,
            },
            {
                accessorKey: "createdAt",
                id: "createdAt",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Created Date"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => formatDate(row.original?.createdAt),
                size: 150,
                enableSorting: true,
                meta: {
                    headerTitle: "Created Date",
                    skeleton: <Skeleton className="h-7 w-24" />,
                },
            },
            {
                accessorKey: "createdByName",
                id: "createdByName",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Created By"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => <span>{row.original.createdByName || "-"}</span>,
                size: 180,
                enableSorting: true,
                meta: {
                    headerTitle: "Created By",
                    skeleton: <Skeleton className="h-7 w-24" />,
                },
            },
            {
                accessorKey: "updatedAt",
                id: "updatedAt",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Updated Date"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => formatDate(row.original?.updatedAt),
                size: 150,
                enableSorting: true,
                meta: {
                    headerTitle: "Updated Date",
                    skeleton: <Skeleton className="h-7 w-24" />,
                },
            },
            {
                accessorKey: "updatedByName",
                id: "updatedByName",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="Updated By"
                        column={column}
                        visibility
                    />
                ),
                cell: ({ row }) => <span>{row.original.updatedByName || "-"}</span>,
                size: 180,
                enableSorting: true,
                meta: {
                    headerTitle: "Updated By",
                    skeleton: <Skeleton className="h-7 w-24" />,
                },
            },
            {
                id: "actions",
                header: "Actions",
                cell: ({ row }) => {
                    const document = row.original;

                    return (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    type="button"
                                    mode="icon"
                                    variant="ghost"
                                    aria-label={`Actions for ${document.documentTitle}`}
                                >
                                    <Ellipsis />
                                </Button>
                            </DropdownMenuTrigger>

                            <DropdownMenuContent align="end">
                                {renderRowActionItems(document)}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    );
                },
            },
        ],
        [
            allCurrentPageSelected,
            documents,
            selectedIds,
            bulkLoading,
            toggleCurrentPageSelection,
            toggleRowSelection,
            customFieldKeys,
            renderRowActionItems,
        ],
    );

    const table = useReactTable({
        columns,
        data: documents,
        pageCount: Math.ceil(totalRecords / pagination.pageSize),
        state: { pagination, sorting },
        onPaginationChange: setPagination,
        onSortingChange: setSorting,
        getCoreRowModel: getCoreRowModel(),
        manualPagination: true,
        manualSorting: true,
        manualFiltering: true,
    });
    // Right-click on a body row -> open the same actions menu at the cursor
    const hasRowActions = canView || canEdit || canManage || canDelete;

    const handleRowContextMenu = useCallback(
        (event) => {
            if (!hasRowActions) return;

            // Only react to body rows. Header right-click keeps the browser default.
            const tr = event.target.closest("tbody tr");
            if (!tr) return;

            const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
            const item = documents[rowIndex];
            if (!item) return;

            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY, item });
        },
        [hasRowActions, documents],
    );
    // ===================================================
    // TOOLBAR
    // ===================================================

    const renderToolbar = () => (
        <CardHeader className="flex-col flex-wrap items-stretch gap-3 py-5 sm:flex-row sm:items-center">
            <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-[250px] sm:flex-none">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                    <Input
                        type="text"
                        placeholder="Search documents"
                        value={searchInput}
                        onChange={(event) => handleSearch(event.target.value)}
                        className="w-full pl-9 pr-9"
                        autoComplete="off"
                    />

                    {searchInput.length > 0 && (
                        <button
                            type="button"
                            aria-label="Clear search input"
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                            onClick={() => handleSearch("")}
                        >
                            <X className="size-4" />
                        </button>
                    )}
                </div>

                <Tooltip>
                    <TooltipTrigger asChild>
                        <button
                            type="button"
                            className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                            <Info className="size-4" />
                        </button>
                    </TooltipTrigger>

                    <TooltipContent>
                        <p>
                            Search by title, document URL, description, document
                            number or document description.
                        </p>
                    </TooltipContent>
                </Tooltip>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
                <div
                    className="flex h-9 items-center gap-2 rounded-md border bg-background px-3"
                    role="status"
                    aria-live="polite"
                >
                    <span
                        className={`size-2.5 shrink-0 rounded-full ${dbStatus.loading
                            ? "animate-pulse bg-yellow-500"
                            : dbStatus.online && isOnline
                                ? "bg-green-500"
                                : "bg-red-500"
                            }`}
                    />

                    <span className="text-xs font-medium">
                        {dbStatus.loading
                            ? "Checking..."
                            : dbStatus.online && isOnline
                                ? String(dbStatus.env || "Database")
                                    .toLowerCase()
                                    .replace(/\b\w/g, (char) => char.toUpperCase())
                                : "Offline"}
                    </span>

                    <Button
                        type="button"
                        mode="icon"
                        variant="ghost"
                        size="sm"
                        className="size-7"
                        disabled={checkingDb || syncing}
                        onClick={() => void checkDbStatus()}
                        aria-label="Refresh database connection status"
                    >
                        <RefreshCw
                            className={`size-4 ${checkingDb ? "animate-spin" : ""}`}
                        />
                    </Button>
                </div>

                {canManage && (
                    <Button type="button" onClick={() => setAddDialogOpen(true)}>
                        <Plus className="mr-2 size-4" />
                        Add Document
                    </Button>
                )}

                <DataGridColumnVisibility
                    table={table}
                    trigger={
                        <Button variant="outline">
                            <Settings2 />
                            Columns
                        </Button>
                    }
                />

                <DocumentFiltersSheet
                    trigger={
                        <Button type="button" variant="outline">
                            <Funnel className="mr-2 size-4" />
                            Filter
                        </Button>
                    }
                    statusFilter={statusFilter}
                    setStatusFilter={setStatusFilter}
                    issueDateFrom={issueDateFrom}
                    setIssueDateFrom={setIssueDateFrom}
                    issueDateTo={issueDateTo}
                    setIssueDateTo={setIssueDateTo}
                    validUntilFrom={validUntilFrom}
                    setValidUntilFrom={setValidUntilFrom}
                    validUntilTo={validUntilTo}
                    setValidUntilTo={setValidUntilTo}
                    createdFrom={createdFrom}
                    setCreatedFrom={setCreatedFrom}
                    createdTo={createdTo}
                    setCreatedTo={setCreatedTo}
                    updatedFrom={updatedFrom}
                    setUpdatedFrom={setUpdatedFrom}
                    updatedTo={updatedTo}
                    setUpdatedTo={setUpdatedTo}
                    createdByFilter={createdByFilter}
                    setCreatedByFilter={setCreatedByFilter}
                    updatedByFilter={updatedByFilter}
                    setUpdatedByFilter={setUpdatedByFilter}
                    searchInput={searchInput}
                    setSearchInput={setSearchInput}
                    handleSearch={handleSearch}
                />
            </div>
            <div className="w-full">
                {selectedIds.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                        {(canManage || canEdit) && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={bulkLoading}
                                    onClick={() => setActiveDialogOpen(true)}
                                >
                                    <CheckCircle className="mr-2 size-4" />
                                    {selectedIds.length} Mark Active
                                </Button>

                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={bulkLoading}
                                    onClick={() => setInactiveDialogOpen(true)}
                                >
                                    <XCircle className="mr-2 size-4" />
                                    {selectedIds.length} Mark Inactive
                                </Button>
                            </>
                        )}

                        {canDelete && (
                            <Button
                                type="button"
                                variant="destructive"
                                disabled={bulkLoading}
                                onClick={handleBulkDelete}
                            >
                                <Trash2 className="mr-2 size-4" />
                                {deletableSelectedIds.length} Delete Selected
                            </Button>
                        )}
                    </div>
                )}
            </div>
        </CardHeader>
    );

    if (!canView) {
        return (
            <Card>
                <CardHeader>
                    <div>
                        <h3 className="text-lg font-semibold">Access Denied</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                            You do not have permission to view Documents.
                        </p>
                    </div>
                </CardHeader>
            </Card>
        );
    }

    return (
        <>
            <DataGrid
                table={table}
                recordCount={totalRecords}
                isLoading={isLoading}
                tableLayout={{
                    columnsResizable: true,
                    columnsPinnable: true,
                    columnsMovable: true,
                    columnsVisibility: true,
                }}
                tableClassNames={{ edgeCell: "px-5" }}
            >
                <Card>
                    {renderToolbar()}

                    <CardTable>
                        <ScrollArea className="w-full whitespace-nowrap rounded-md" onContextMenu={handleRowContextMenu}>
                            <DataGridTable />
                            <ScrollBar
                                orientation="horizontal"
                                className="h-2.5 bg-muted [&>div]:bg-gray-400"
                            />
                            <ScrollBar
                                orientation="vertical"
                                className="w-2.5 [&>div]:bg-gray-400"
                            />
                        </ScrollArea>
                    </CardTable>

                    <CardFooter>
                        <DataGridPagination />
                    </CardFooter>
                </Card>
            </DataGrid>
            {/* Right-click row menu */}
            {contextMenu && (
                <DropdownMenu
                    open
                    modal={false}
                    onOpenChange={(open) => {
                        if (!open) setContextMenu(null);
                    }}
                >
                    <DropdownMenuTrigger asChild>
                        <span
                            aria-hidden
                            className="pointer-events-none fixed size-0"
                            style={{ left: contextMenu.x, top: contextMenu.y }}
                        />
                    </DropdownMenuTrigger>

                    <DropdownMenuContent
                        align="start"
                        side="bottom"
                        sideOffset={0}
                        className="min-w-44"
                        onCloseAutoFocus={(event) => event.preventDefault()}
                    >
                        {renderRowActionItems(contextMenu.item)}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
            <DocumentAddDialog
                open={addDialogOpen}
                closeDialog={() => setAddDialogOpen(false)}
                onSuccess={async (newDocument) => {
                    setAddDialogOpen(false);

                    await createDocumentNotification({
                        action: "created",
                        title: "New Document Created",
                        message: `${newDocument?.documentTitle} has been created.`,
                        documentId: newDocument?.id,
                        documentName: newDocument?.documentTitle,
                    });

                    // await syncDocuments();
                    await refreshDocuments();
                }}
            />

            <DocumentVersionDialog
                open={versionDialogOpen}
                documentItem={selectedDocument}
                closeDialog={() => {
                    setVersionDialogOpen(false);
                    setSelectedDocument(null);
                }}
                onSuccess={async (updatedDocument) => {
                    const title =
                        updatedDocument?.documentTitle ||
                        selectedDocument?.documentTitle ||
                        "Document";

                    await createDocumentNotification({
                        action: "updated",
                        title: "Document Renewed",
                        message: `${title} has a new version.`,
                        documentId: updatedDocument?.id || selectedDocument?.id,
                        documentName: title,
                    });

                    // await syncDocuments();
                    await refreshDocuments();
                }}
            />

            <DocumentEditDialog
                open={editDialogOpen}
                item={selectedDocument}
                closeDialog={() => {
                    setEditDialogOpen(false);
                    setSelectedDocument(null);
                }}
                onSuccess={async (updatedDocument) => {
                    await createDocumentNotification({
                        action: "updated",
                        title: "Document Updated",
                        message: `${updatedDocument?.documentTitle || selectedDocument?.documentTitle} has been updated.`,
                        documentId: updatedDocument?.id || selectedDocument?.id,
                        documentName: updatedDocument?.documentTitle || selectedDocument?.documentTitle,
                    });

                    // await syncDocuments();
                    await refreshDocuments();
                }}
            />

            <DocumentViewDialog
                open={viewDialogOpen}
                closeDialog={() => {
                    setViewDialogOpen(false);
                    setSelectedDocument(null);
                }}
                DocumentItem={selectedDocument}
                onChanged={() => {
                    queryClient.invalidateQueries({
                        queryKey: ["documents"],
                    });
                }}
            />

            <DocumentDeleteDialog
                open={deleteDialogOpen}
                Document={selectedDocument}
                loading={deleteLoading}
                onConfirm={handleDeleteConfirm}
                closeDialog={() => {
                    setDeleteDialogOpen(false);
                    setSelectedDocument(null);
                }}
            />

            {/* Email report dialog */}
            <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
                <DialogContent className="w-[95vw] max-w-[95vw] max-h-[90vh] flex flex-col gap-0 overflow-hidden sm:w-[90vw] sm:max-w-[600px] md:max-w-[700px] lg:max-w-[900px] xl:max-w-[1000px] p-0">
                    <form
                        className="flex flex-col h-full max-h-[90vh] overflow-hidden"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleSendEmail();
                        }}
                    >
                        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
                            <DialogTitle>Email Documents</DialogTitle>
                            <DialogDescription>
                                Select recipients and send the documents report.
                            </DialogDescription>
                        </DialogHeader>

                        <ScrollArea className="grow min-h-0 flex flex-col h-full max-h-[90vh] overflow-hidden">
                            <DialogBody className="space-y-6 px-6 min-h-0">
                                <div className="flex items-center justify-between gap-3">
                                    <label className="text-sm font-medium">
                                        Recipient Email
                                    </label>

                                    <span className="text-xs text-muted-foreground">
                                        {selectedRecipientEmails.length} of {staffList.length} selected
                                    </span>
                                </div>

                                {selectedRecipientEmails.length > 0 && (
                                    <div className="rounded-lg border bg-muted/30 p-3">
                                        <div className="mb-2 flex items-center justify-between">
                                            <p className="text-xs font-medium text-muted-foreground">
                                                Selected recipients
                                            </p>

                                            <button
                                                type="button"
                                                className="text-xs text-muted-foreground hover:text-foreground"
                                                onClick={() => setSelectedRecipientEmails([])}
                                            >
                                                Clear all
                                            </button>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            {selectedRecipientEmails.map((email) => {
                                                const person = staffList.find(
                                                    (staff) => staff.email === email,
                                                );

                                                return (
                                                    <span
                                                        key={email}
                                                        className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs"
                                                    >
                                                        <span className="max-w-[220px] truncate">
                                                            {person?.name || email}
                                                        </span>

                                                        <button
                                                            type="button"
                                                            aria-label={`Remove ${email}`}
                                                            className="rounded-full text-muted-foreground hover:text-destructive"
                                                            onClick={() =>
                                                                setSelectedRecipientEmails((previous) =>
                                                                    previous.filter((item) => item !== email),
                                                                )
                                                            }
                                                        >
                                                            <X className="size-3.5" />
                                                        </button>
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                <div className="overflow-hidden rounded-lg border">
                                    <div className="border-b bg-muted/30 p-2">
                                        <label className="flex cursor-pointer items-center gap-2">
                                            <Checkbox
                                                checked={
                                                    staffList.length > 0 &&
                                                    staffList.every((person) =>
                                                        selectedRecipientEmails.includes(person.email),
                                                    )
                                                }
                                                disabled={staffLoading || staffList.length === 0}
                                                onCheckedChange={(checked) => {
                                                    setSelectedRecipientEmails((previous) =>
                                                        checked === true
                                                            ? [
                                                                ...new Set([
                                                                    ...previous,
                                                                    ...staffList.map((person) => person.email),
                                                                ]),
                                                            ]
                                                            : previous.filter(
                                                                (email) =>
                                                                    !staffList.some(
                                                                        (person) => person.email === email,
                                                                    ),
                                                            ),
                                                    );
                                                }}
                                            />

                                            <span className="text-sm font-medium">
                                                Select all staff
                                            </span>
                                        </label>
                                    </div>

                                    <ScrollArea className="grow max-h-50 flex flex-col h-full overflow-hidden">
                                        <div className="p-2">
                                            {staffLoading ? (
                                                <p className="p-3 text-sm text-muted-foreground">
                                                    Loading staff...
                                                </p>
                                            ) : staffList.length === 0 ? (
                                                <p className="p-3 text-sm text-muted-foreground">
                                                    No staff email addresses found.
                                                </p>
                                            ) : (
                                                <div className="space-y-1">
                                                    {staffList.map((person) => {
                                                        const isSelected =
                                                            selectedRecipientEmails.includes(person.email);

                                                        return (
                                                            <label
                                                                key={`${person.id}-${person.email}`}
                                                                className="flex cursor-pointer items-start gap-3 rounded-md p-2.5 transition-colors hover:bg-muted/60"
                                                            >
                                                                <Checkbox
                                                                    className="mt-0.5"
                                                                    checked={isSelected}
                                                                    onCheckedChange={(checked) => {
                                                                        setSelectedRecipientEmails((previous) =>
                                                                            checked === true
                                                                                ? [
                                                                                    ...new Set([
                                                                                        ...previous,
                                                                                        person.email,
                                                                                    ]),
                                                                                ]
                                                                                : previous.filter(
                                                                                    (email) =>
                                                                                        email !== person.email,
                                                                                ),
                                                                        );
                                                                    }}
                                                                />
                                                                <span className="min-w-0 flex-1">
                                                                    <span className="block truncate text-sm font-medium">
                                                                        {person.name}
                                                                    </span>

                                                                    <span className="block break-all text-xs text-muted-foreground">
                                                                        {person.email}
                                                                    </span>
                                                                </span>

                                                                {isSelected && (
                                                                    <CheckCircle className="mt-0.5 size-4 shrink-0 text-primary" />
                                                                )}
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    </ScrollArea>
                                </div>

                                {!staffLoading && selectedRecipientEmails.length === 0 && (
                                    <p className="text-xs text-muted-foreground">
                                        Select at least one recipient to send the report.
                                    </p>
                                )}

                                <div className="space-y-2">
                                    <label
                                        htmlFor="document-subject"
                                        className="text-sm font-medium"
                                    >
                                        Subject
                                    </label>
                                    <Input
                                        id="document-subject"
                                        required
                                        value={emailSubject}
                                        onChange={(event) => setEmailSubject(event.target.value)}
                                        placeholder="Documents Report"
                                    />
                                </div>

                                <div className="rounded-lg border p-3 transition-colors hover:bg-muted/30">
                                    <label className="flex cursor-pointer items-start gap-3">
                                        <Checkbox
                                            className="mt-0.5"
                                            checked={attachExcel}
                                            onCheckedChange={(checked) =>
                                                setAttachExcel(checked === true)
                                            }
                                        />

                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-medium">
                                                Add Excel attachment
                                            </span>
                                            <span className="mt-1 block text-xs text-muted-foreground">
                                                Attach the documents report as an Excel file (.xlsx)
                                                to the email.
                                            </span>
                                        </span>
                                        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
                                    </label>
                                </div>

                                <div className="space-y-2">
                                    <label
                                        htmlFor="document-message"
                                        className="text-sm font-medium"
                                    >
                                        Message
                                    </label>
                                    <ScrollArea className="h-[150px] w-full">
                                        <Textarea
                                            id="document-message"
                                            required
                                            rows={5}
                                            value={emailMessage}
                                            onChange={(event) => setEmailMessage(event.target.value)}
                                            placeholder="Enter your email message..."
                                            className="min-h-[150px] resize-none"
                                        />
                                    </ScrollArea>

                                    <p className="text-xs text-muted-foreground">
                                        Enter the message to include in the email sent to the selected staff.
                                    </p>
                                </div>
                            </DialogBody>

                            <DialogFooter className="gap-2 px-6 pb-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setEmailDialogOpen(false)}
                                    disabled={emailSending}
                                >
                                    Cancel
                                </Button>

                                <Button
                                    type="submit"
                                    disabled={
                                        emailSending ||
                                        staffLoading ||
                                        selectedRecipientEmails.length === 0
                                    }
                                >
                                    <Mail className="mr-2 size-4" />
                                    {emailSending ? "Sending Email..." : "Send Email"}
                                </Button>
                            </DialogFooter>
                        </ScrollArea>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Copy document dialog */}
            <Dialog
                open={copyDialogOpen}
                onOpenChange={(open) => {
                    if (copyLoading) return;

                    setCopyDialogOpen(open);

                    if (!open) resetCopyState();
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Copy Document</DialogTitle>
                        <DialogDescription>
                            Enter a unique title and document number for the copied
                            document. Attachments and older versions are not copied.
                            Document URLs are copied from the current version.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void handleConfirmCopyDocument();
                        }}
                    >
                        <div className="space-y-2">
                            <label htmlFor="copy-document-title" className="text-sm font-medium">
                                Title <span className="text-destructive">*</span>
                            </label>

                            <Input
                                id="copy-document-title"
                                value={copyTitle}
                                onChange={(event) => setCopyTitle(event.target.value)}
                                placeholder="Enter document title"
                                maxLength={150}
                                required
                                autoFocus
                                disabled={copyLoading}
                            />

                            {copySourceItem && (
                                <p className="text-xs text-muted-foreground">
                                    Copying from: {copySourceItem.documentTitle}
                                </p>
                            )}
                        </div>

                        <div className="space-y-2">
                            <label htmlFor="copy-document-number" className="text-sm font-medium">
                                Document Number <span className="text-destructive">*</span>
                            </label>

                            <Input
                                id="copy-document-number"
                                value={copyNumber}
                                onChange={(event) => setCopyNumber(event.target.value)}
                                placeholder="Enter document number"
                                maxLength={100}
                                required
                                disabled={copyLoading}
                            />
                        </div>

                        <div className="space-y-2">
                            <label
                                htmlFor="copy-document-description"
                                className="text-sm font-medium"
                            >
                                Description <span className="text-destructive">*</span>
                            </label>

                            <Textarea
                                id="copy-document-description"
                                rows={4}
                                value={copyDescription}
                                onChange={(event) => setCopyDescription(event.target.value)}
                                placeholder="Enter description"
                                required
                                disabled={copyLoading}
                            />
                        </div>

                        <DialogFooter className="gap-2 sm:gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setCopyDialogOpen(false)}
                                disabled={copyLoading}
                            >
                                Cancel
                            </Button>

                            <Button
                                type="submit"
                                disabled={
                                    copyLoading ||
                                    !copyTitle.trim() ||
                                    !copyNumber.trim() ||
                                    !copyDescription.trim()
                                }
                            >
                                <Copy className="mr-2 size-4" />
                                {copyLoading ? "Copying..." : "Copy"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <DocumentsActiveDialog
                open={activeDialogOpen}
                onOpenChange={setActiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(true)}
            />

            <DocumentsInactiveDialog
                open={inactiveDialogOpen}
                onOpenChange={setInactiveDialogOpen}
                selectedCount={selectedIds.length}
                loading={bulkLoading}
                onConfirm={() => handleBulkStatus(false)}
            />

            <DocumentsDeleteDialog
                open={bulkDeleteDialogOpen}
                onOpenChange={setBulkDeleteDialogOpen}
                selectedCount={deletableSelectedIds.length}
                loading={bulkLoading}
                onConfirm={handleConfirmBulkDelete}
            />
        </>
    );
};
export default DocumentList;