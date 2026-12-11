
"use client";

import { useEffect, useRef, useState } from "react";
import {
    Upload,
    File,
    FileImage,
    FileText,
    FileArchive,
    FileSpreadsheet,
    X,
    Download,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function formatBytes(bytes = 0) {
    if (bytes === 0) return "0 Bytes";

    const units = ["Bytes", "KB", "MB", "GB"];
    const index = Math.floor(Math.log(bytes) / Math.log(1024));

    return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
}

function getFileIcon(fileName = "") {
    const extension = fileName.split(".").pop()?.toLowerCase();

    if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(extension)) {
        return FileImage;
    }

    if (["pdf", "doc", "docx", "txt"].includes(extension)) {
        return FileText;
    }

    if (["xls", "xlsx", "csv"].includes(extension)) {
        return FileSpreadsheet;
    }

    if (["zip", "rar", "7z"].includes(extension)) {
        return FileArchive;
    }

    return File;
}

export function FileUpload({
    value = [],
    onFilesChange,
    existingFiles = [],
    onExistingFilesChange,
    multiple = true,
    maxFiles = 10,
    maxSize = 10 * 1024 * 1024,
    accept = "*",
    disabled = false,
    label = "Attachments",
    description = "Drag and drop files here or browse",
    showPreview = true,
    className,
}) {
    const inputRef = useRef(null);
    const [isDragging, setIsDragging] = useState(false);
    const [errors, setErrors] = useState([]);

    const selectedFiles = Array.isArray(value) ? value : [];
    const savedFiles = Array.isArray(existingFiles) ? existingFiles : [];

    const totalFiles = selectedFiles.length + savedFiles.length;

    const updateFiles = (files) => {
        onFilesChange?.(files);
    };

    const handleSelectFiles = (fileList) => {
        if (disabled) return;

        const incomingFiles = Array.from(fileList || []);
        const nextErrors = [];
        const validFiles = [];

        incomingFiles.forEach((file) => {
            if (file.size > maxSize) {
                nextErrors.push(
                    `${file.name}: Maximum file size is ${formatBytes(maxSize)}.`
                );
                return;
            }

            if (
                accept !== "*" &&
                accept.trim() !== "" &&
                !accept.split(",").some((type) => {
                    const allowed = type.trim().toLowerCase();

                    if (allowed.startsWith(".")) {
                        return file.name.toLowerCase().endsWith(allowed);
                    }

                    if (allowed.endsWith("/*")) {
                        return file.type.startsWith(allowed.replace("/*", "/"));
                    }

                    return file.type === allowed;
                })
            ) {
                nextErrors.push(`${file.name}: File type is not allowed.`);
                return;
            }

            validFiles.push(file);
        });

        const availableSlots = Math.max(0, maxFiles - totalFiles);
        const filesToAdd = multiple
            ? validFiles.slice(0, availableSlots)
            : validFiles.slice(0, 1);

        if (validFiles.length > filesToAdd.length) {
            nextErrors.push(`You can upload a maximum of ${maxFiles} files.`);
        }

        const updatedFiles = multiple
            ? [...selectedFiles, ...filesToAdd]
            : filesToAdd;

        updateFiles(updatedFiles);
        setErrors(nextErrors);

        if (inputRef.current) {
            inputRef.current.value = "";
        }
    };

    const removeSelectedFile = (index) => {
        if (disabled) return;

        updateFiles(selectedFiles.filter((_, i) => i !== index));
        setErrors([]);
    };

    const removeExistingFile = (index) => {
        if (disabled) return;

        onExistingFilesChange?.(
            savedFiles.filter((_, i) => i !== index)
        );
    };

    const handleDrop = (event) => {
        event.preventDefault();
        setIsDragging(false);

        if (disabled) return;

        handleSelectFiles(event.dataTransfer.files);
    };

    return (
        <div className={cn("space-y-4", className)}>
            <div>
                {label && (
                    <h3 className="text-sm font-semibold mb-1">
                        {label}
                    </h3>
                )}

                <div
                    onDragOver={(event) => {
                        event.preventDefault();
                        if (!disabled) setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={cn(
                        "border-2 border-dashed rounded-lg p-6 text-center transition-colors",
                        isDragging
                            ? "border-primary bg-primary/5"
                            : "border-border",
                        disabled && "opacity-50 cursor-not-allowed"
                    )}
                >
                    <input
                        ref={inputRef}
                        type="file"
                        className="hidden"
                        accept={accept === "*" ? undefined : accept}
                        multiple={multiple}
                        disabled={disabled}
                        onChange={(event) =>
                            handleSelectFiles(event.target.files)
                        }
                    />

                    <div className="flex flex-col items-center gap-2">
                        <div className="rounded-full bg-muted p-3">
                            <Upload className="size-5 text-muted-foreground" />
                        </div>

                        <p className="text-sm font-medium">
                            {description}
                        </p>

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={disabled || totalFiles >= maxFiles}
                            onClick={() => inputRef.current?.click()}
                        >
                            Browse Files
                        </Button>

                        <p className="text-xs text-muted-foreground">
                            Maximum {maxFiles} files · {formatBytes(maxSize)} per file
                            {multiple ? " · Multiple files allowed" : " · Single file only"}
                        </p>
                    </div>
                </div>
            </div>

            {errors.length > 0 && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 space-y-1">
                    {errors.map((error, index) => (
                        <p key={index} className="text-xs text-destructive">
                            {error}
                        </p>
                    ))}
                </div>
            )}

            {savedFiles.length > 0 && (
                <div className="space-y-2">
                    <p className="text-sm font-semibold">
                        Existing Attachments
                    </p>

                    {savedFiles.map((item, index) => {
                        const name =
                            item.name ||
                            item.fileName ||
                            item.originalName ||
                            "Attachment";

                        const url = item.url || item.fileUrl || item.path;

                        const Icon = getFileIcon(name);

                        return (
                            <div
                                key={item.id || url || index}
                                className="flex items-center gap-3 rounded-md border p-3"
                            >
                                <Icon className="size-5 shrink-0 text-muted-foreground" />

                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium truncate">
                                        {name}
                                    </p>

                                    {item.size && (
                                        <p className="text-xs text-muted-foreground">
                                            {formatBytes(item.size)}
                                        </p>
                                    )}
                                </div>

                                {url && (
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        onClick={() => window.open(url, "_blank")}
                                        title="Download attachment"
                                    >
                                        <Download className="size-4" />
                                    </Button>
                                )}

                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={disabled}
                                    onClick={() => removeExistingFile(index)}
                                    title="Remove attachment"
                                >
                                    <X className="size-4" />
                                </Button>
                            </div>
                        );
                    })}
                </div>
            )}

            {selectedFiles.length > 0 && (
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold">
                            Selected Files
                        </p>

                        <Badge variant="secondary">
                            {selectedFiles.length} file(s)
                        </Badge>
                    </div>

                    {selectedFiles.map((file, index) => {
                        const Icon = getFileIcon(file.name);
                        const isImage = file.type?.startsWith("image/");

                        return (
                            <div
                                key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                                className="flex items-center gap-3 rounded-md border p-3"
                            >
                                {showPreview && isImage ? (
                                    <img
                                        src={URL.createObjectURL(file)}
                                        alt={file.name}
                                        className="size-10 rounded object-cover"
                                    />
                                ) : (
                                    <Icon className="size-5 shrink-0 text-muted-foreground" />
                                )}

                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium truncate">
                                        {file.name}
                                    </p>

                                    <p className="text-xs text-muted-foreground">
                                        {formatBytes(file.size)}
                                    </p>
                                </div>

                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={disabled}
                                    onClick={() => removeSelectedFile(index)}
                                    title="Remove file"
                                >
                                    <X className="size-4" />
                                </Button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
