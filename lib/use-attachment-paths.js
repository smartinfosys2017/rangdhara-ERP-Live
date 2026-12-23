"use client";

import { useCallback, useRef } from "react";
import {
  buildDocumentRelativePath,
  getDocumentUploadUrl,
} from "@/lib/document/document-files";

export function useAttachmentPaths({ categoryName, documentNumber, documentTitle }) {
  const stampsRef = useRef(new Map()); // File -> timestamp, fixed once selected

  const reset = useCallback(() => {
    stampsRef.current = new Map();
  }, []);

  const getStamp = useCallback((file) => {
    if (!stampsRef.current.has(file)) {
      stampsRef.current.set(file, Date.now() + stampsRef.current.size);
    }
    return stampsRef.current.get(file);
  }, []);

  // Relative path shown under each selected file. Empty values use the same
  // fallbacks as the server, so the path appears as soon as a file is picked.
  const getPath = (file) =>
    getDocumentUploadUrl(
      buildDocumentRelativePath({
        categoryName,
        documentNumber: String(documentNumber ?? "").trim(),
        documentTitle,
        originalName: file.name,
        stamp: getStamp(file),
      })
    );

  const getStamps = (files) => files.map(getStamp);

  return { getPath, getStamps, reset };
}