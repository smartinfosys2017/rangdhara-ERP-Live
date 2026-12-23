import * as XLSX from "xlsx";
import { formatDate } from "@/lib/helpers";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function isActiveRecord(item) {
  return (
    item?.active === true ||
    item?.active === 1 ||
    item?.active === "1" ||
    item?.active === "true"
  );
}

export function buildEntityReportRows(records = [], entityConfig) {
  const singular = entityConfig?.singular || "Customer";

  return records.map((item) => ({
    ID: item?.id || "-",
    [singular]:
      item?.company ||
      item?.name ||
      item?.customerName ||
      item?.fullName ||
      item?.email ||
      "-",
    Email: item?.email || "-",
    Phone: item?.phone || "-",
    City: item?.city || "-",
    Country: item?.countryName || item?.country || "-",
    Status: isActiveRecord(item) ? "Active" : "Inactive",
    "Created Date": item?.createdAt ? formatDate(item.createdAt) : "-",
    "Created By": item?.createdByName || "-",
    "Updated Date": item?.updatedAt ? formatDate(item.updatedAt) : "-",
    "Updated By": item?.updatedByName || "-",
  }));
}

export function exportRowsToCsv(rows, filePrefix) {
  if (!rows?.length) {
    return false;
  }

  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) =>
      headers.map((header) => escapeCsvCell(row[header])).join(","),
    ),
  ];

  const csvContent = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function exportRowsToXlsx(rows, filePrefix, sheetName = "Sheet1") {
  if (!rows?.length) {
    return false;
  }

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const headers = Object.keys(rows[0]);
  worksheet["!cols"] = headers.map((header) => {
    const maxLen = Math.max(
      header.length,
      ...rows.map((row) => String(row[header] ?? "").length),
    );
    return { wch: Math.min(Math.max(maxLen + 2, 12), 42) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(
    workbook,
    `${filePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`,
  );
  return true;
}

function buildPrintableHtml(rows, title, { showPdfHint = false } = {}) {
  const headers = Object.keys(rows[0]);
  const tableRows = rows
    .map(
      (row) => `
        <tr>
          ${headers
            .map((header) => `<td>${escapeHtml(row[header] ?? "-")}</td>`)
            .join("")}
        </tr>
      `,
    )
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>
          body {
            font-family: Arial, Helvetica, sans-serif;
            padding: 24px;
            color: #1f2937;
          }
          .header {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            border-bottom: 2px solid #e5e7eb;
            padding-bottom: 10px;
            margin-bottom: 16px;
          }
          h2 {
            margin: 0;
            font-size: 20px;
          }
          .meta {
            color: #6b7280;
            font-size: 12px;
            margin: 4px 0 0 0;
          }
          .hint {
            color: #4b5563;
            font-size: 11px;
            margin-bottom: 12px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
          }
          th, td {
            border: 1px solid #d1d5db;
            padding: 7px 8px;
            text-align: left;
            vertical-align: top;
            word-break: break-word;
          }
          th {
            background: #f3f4f6;
            font-weight: 600;
          }
          tr:nth-child(even) td {
            background: #fafafa;
          }
          tr {
            page-break-inside: avoid;
          }
          @page {
            size: landscape;
            margin: 12mm;
          }
          @media print {
            body { padding: 0; }
            .hint { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h2>${escapeHtml(title)}</h2>
            <p class="meta">Generated on: ${escapeHtml(new Date().toLocaleString())} &bull; Total records: ${rows.length}</p>
          </div>
        </div>
        ${
          showPdfHint
            ? '<p class="hint">In the print dialog, choose <strong>Save as PDF</strong> as the destination to download the PDF file.</p>'
            : ""
        }
        <table>
          <thead>
            <tr>
              ${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>
        <script>
          window.onload = function () {
            setTimeout(function () {
              window.print();
            }, 150);
          };
        </script>
      </body>
    </html>
  `;
}

export function openPrintWindow(rows, title, options = {}) {
  if (!rows?.length) {
    return { ok: false, reason: "empty" };
  }

  const printWindow = window.open("", "_blank", "width=1200,height=800");
  if (!printWindow) {
    return { ok: false, reason: "blocked" };
  }

  printWindow.document.open();
  printWindow.document.write(buildPrintableHtml(rows, title, options));
  printWindow.document.close();
  return { ok: true };
}
