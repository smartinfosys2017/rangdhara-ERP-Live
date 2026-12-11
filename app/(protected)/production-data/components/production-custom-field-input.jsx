"use client";

import { useMemo, useRef, useState } from "react";

import { format } from "date-fns";

import {
  FileIcon,
  ImageIcon,
  LoaderCircle,
  Upload,
  X,
  Calendar as CalendarIcon,
} from "lucide-react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { MultiSelect } from "@/components/ui/multi-select";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import { Calendar } from "@/components/ui/calendar";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { ScrollArea } from "@/components/ui/scroll-area";

import { apiFetch } from "@/lib/api";

/*
|--------------------------------------------------------------------------
| VALID FIELD TYPES
|--------------------------------------------------------------------------
*/

export const VALID_TYPES = [
  "input",
  "number",
  "textarea",
  "email",
  "phone",
  "url",
  "select",
  "multiselect",
  "radio",
  "checkbox",
  "date_picker",
  "time_picker",
  "date_picker_time",
  "colorpicker",
  "link",
  "file",
  "multi_file",
  "multi_attachment",
  "image",
  "multi_image",
];

/*
|--------------------------------------------------------------------------
| TIME SLOTS
|--------------------------------------------------------------------------
*/

const TIME_SLOTS = [
  "08:00",
  "08:30",
  "09:00",
  "09:30",
  "10:00",
  "10:30",
  "11:00",
  "11:30",
  "12:00",
  "12:30",
  "13:00",
  "13:30",
  "14:00",
  "14:30",
  "15:00",
  "15:30",
  "16:00",
  "16:30",
  "17:00",
  "17:30",
  "18:00",
];

/*
|--------------------------------------------------------------------------
| IMAGE MIME TYPES
|--------------------------------------------------------------------------
*/

const IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
];

/*
|--------------------------------------------------------------------------
| NORMALIZE FIELD TYPE
|--------------------------------------------------------------------------
*/

function normalizeFieldType(type) {
  return String(type || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]/g, "_");
}

/*
|--------------------------------------------------------------------------
| FIELD TYPE HELPERS
|--------------------------------------------------------------------------
*/

function isImageField(type) {
  return ["image", "multi_image"].includes(normalizeFieldType(type));
}

function isMultipleField(type) {
  return ["multi_file", "multi_image", "multi_attachment"].includes(
    normalizeFieldType(type),
  );
}

function isFileField(type) {
  return [
    "file",
    "image",
    "multi_file",
    "multi_image",
    "multi_attachment",
  ].includes(normalizeFieldType(type));
}

/*
|--------------------------------------------------------------------------
| NORMALIZE ARRAY
|--------------------------------------------------------------------------
*/

function normalizeArray(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean);
  }

  if (!value) {
    return [];
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);

      if (Array.isArray(parsed)) {
        return parsed.filter(Boolean);
      }

      return [value];
    } catch {
      return value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }

  return [];
}

/*
|--------------------------------------------------------------------------
| GET FIELD OPTIONS
|--------------------------------------------------------------------------
*/

function getFieldOptions(field) {
  let options = field?.options;

  if (typeof options === "string") {
    try {
      options = JSON.parse(options);
    } catch {
      options = options
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }

  if (!Array.isArray(options)) {
    return [];
  }

  return options
    .map((option) => {
      if (typeof option === "string") {
        return {
          value: option,
          label: option,
        };
      }

      return {
        value: String(option?.value ?? option?.label ?? ""),
        label: String(option?.label ?? option?.value ?? ""),
      };
    })
    .filter((option) => option.value);
}

/*
|--------------------------------------------------------------------------
| GET FILE NAME
|--------------------------------------------------------------------------
*/

function getFileName(url) {
  try {
    return decodeURIComponent(
      String(url).split("/").pop()?.split("?")[0] || url,
    );
  } catch {
    return String(url || "");
  }
}

/*
|--------------------------------------------------------------------------
| CHECK IMAGE URL
|--------------------------------------------------------------------------
*/

function isImageUrl(url) {
  if (!url) return false;

  const cleanUrl = String(url).split("?")[0].toLowerCase();

  return /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(cleanUrl);
}

/*
|--------------------------------------------------------------------------
| PARSE DATE VALUE
|--------------------------------------------------------------------------
*/

function parseDateValue(value) {
  if (!value) return undefined;

  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);

  return Number.isNaN(date.getTime()) ? undefined : date;
}

/*
|--------------------------------------------------------------------------
| DATE PICKER
|--------------------------------------------------------------------------
*/

function DatePicker({
  value,
  onChange,
  disabled = false,
  placeholder = "Select date",
}) {
  const selectedDate = parseDateValue(value);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className="w-full justify-start text-left font-normal"
        >
          <CalendarIcon className="mr-2 size-4" />

          {selectedDate ? (
            format(selectedDate, "dd/MM/yyyy")
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}

          {selectedDate && !disabled && (
            <X
              className="ml-auto size-4 text-muted-foreground"
              onClick={(event) => {
                event.stopPropagation();
                onChange("");
              }}
            />
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          onSelect={(date) => onChange(date ? format(date, "yyyy-MM-dd") : "")}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}

/*
|--------------------------------------------------------------------------
| DATE TIME PICKER
|--------------------------------------------------------------------------
*/

function DateTimePicker({
  value,
  onChange,
  disabled = false,
  placeholder = "Pick a date and time",
  disableFuture = false,
}) {
  const today = new Date();

  const selectedDate = value ? parseDateValue(value) : undefined;

  const selectedTime = value?.includes("T") ? value.slice(11, 16) : undefined;

  const todayKey = format(today, "yyyy-MM-dd");
  const nowTime = format(today, "HH:mm");

  const isToday =
    selectedDate && format(selectedDate, "yyyy-MM-dd") === todayKey;

  const handleDateChange = (newDate) => {
    if (!newDate) return;

    onChange(`${format(newDate, "yyyy-MM-dd")}T${selectedTime || "10:00"}`);
  };

  const handleTimeChange = (newTime) => {
    if (!selectedDate) return;

    onChange(`${format(selectedDate, "yyyy-MM-dd")}T${newTime}`);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-start text-left font-normal"
          disabled={disabled}
        >
          <CalendarIcon className="mr-2 size-4" />

          {selectedDate ? (
            `${format(selectedDate, "PPP")} - ${selectedTime || "Select time"}`
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-auto p-0" align="start">
        <div className="flex max-sm:flex-col">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={handleDateChange}
            disabled={disableFuture ? [{ after: today }] : undefined}
            className="p-2 sm:pe-5"
          />

          <div className="relative w-full sm:w-40 max-sm:h-48">
            <div className="absolute inset-0 py-4 max-sm:border-t">
              <ScrollArea className="h-full sm:border-s">
                <div className="space-y-3">
                  <div className="flex h-5 shrink-0 items-center px-5">
                    <p className="text-sm font-medium">
                      {selectedDate
                        ? format(selectedDate, "EEEE, d")
                        : "Pick a date"}
                    </p>
                  </div>

                  <div className="grid gap-1.5 px-5 max-sm:grid-cols-2">
                    {TIME_SLOTS.map((slot) => (
                      <Button
                        key={slot}
                        type="button"
                        variant={selectedTime === slot ? "primary" : "outline"}
                        size="sm"
                        className="w-full"
                        disabled={
                          disabled ||
                          !selectedDate ||
                          (disableFuture && isToday && slot > nowTime)
                        }
                        onClick={() => handleTimeChange(slot)}
                      >
                        {slot}
                      </Button>
                    ))}
                  </div>
                </div>
              </ScrollArea>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/*
|--------------------------------------------------------------------------
| COMPONENT
|--------------------------------------------------------------------------
*/

export default function CustomFieldInput({
  field,
  value,
  onChange,
  disabled = false,
  showLabel = true,
  layout = "default",
}) {
  const inputRef = useRef(null);

  const [uploading, setUploading] = useState(false);
  const [localFiles, setLocalFiles] = useState([]);

  /*
  |--------------------------------------------------------------------------
  | FIELD INFORMATION
  |--------------------------------------------------------------------------
  */

  const type = normalizeFieldType(field?.type);

  const label = field?.label || field?.name || field?.slug || "Custom Field";

  const multiple = isMultipleField(type);
  const imageField = isImageField(type);

  const required = Boolean(field?.required);

  /*
  |--------------------------------------------------------------------------
  | EXISTING UPLOADED FILES
  |--------------------------------------------------------------------------
  */

  const existingFiles = useMemo(() => {
    if (multiple) {
      return normalizeArray(value);
    }

    return value ? [value] : [];
  }, [value, multiple]);

  /*
  |--------------------------------------------------------------------------
  | UPLOAD FILES
  |--------------------------------------------------------------------------
  */

  const uploadFiles = async (files) => {
    if (!files?.length) {
      toast.error("Please select at least one file.");
      return;
    }

    try {
      setUploading(true);

      const formData = new FormData();

      files.forEach((file) => {
        formData.append("files", file, file.name);
      });

      formData.append("fieldType", type);
      formData.append("fieldSlug", field?.slug || "");

      const response = await apiFetch("/api/customers/upload", {
        method: "POST",
        body: formData,
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result?.success) {
        throw new Error(result?.message || "Upload failed.");
      }

      let uploaded = [];

      if (Array.isArray(result?.files)) {
        uploaded = result.files;
      }

      if (!uploaded.length && result?.file) {
        uploaded = [result.file];
      }

      uploaded = uploaded
        .map((item) => {
          if (typeof item === "string") {
            return item;
          }

          return item?.url || item?.path || item?.file || item?.location || "";
        })
        .filter(Boolean);

      if (!uploaded.length) {
        throw new Error("Upload completed but no file URL was returned.");
      }

      if (multiple) {
        const current = normalizeArray(value);

        const merged = [...current, ...uploaded].filter(
          (item, index, array) => array.indexOf(item) === index,
        );

        onChange(merged);
      } else {
        onChange(uploaded[0] || "");
      }

      setLocalFiles([]);

      if (inputRef.current) {
        inputRef.current.value = "";
      }

      toast.success(
        multiple
          ? `${uploaded.length} file(s) uploaded successfully.`
          : "File uploaded successfully.",
      );
    } catch (error) {
      console.error("CUSTOM FIELD UPLOAD ERROR:", error);

      toast.error(error?.message || "Failed to upload file.");
    } finally {
      setUploading(false);
    }
  };

  /*
  |--------------------------------------------------------------------------
  | SELECT FILES
  |--------------------------------------------------------------------------
  */

  const handleFileChange = (event) => {
    const selected = Array.from(event.target.files || []);

    if (!selected.length) return;

    if (imageField) {
      const invalid = selected.find((file) => !IMAGE_TYPES.includes(file.type));

      if (invalid) {
        toast.error(`${invalid.name} is not a valid image.`);

        if (inputRef.current) {
          inputRef.current.value = "";
        }

        return;
      }
    }

    if (!multiple) {
      uploadFiles([selected[0]]);
      return;
    }

    setLocalFiles((previous) => {
      const combined = [...previous, ...selected];

      return combined.filter(
        (file, index, array) =>
          index ===
          array.findIndex(
            (item) =>
              item.name === file.name &&
              item.size === file.size &&
              item.lastModified === file.lastModified,
          ),
      );
    });

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  /*
  |--------------------------------------------------------------------------
  | UPLOAD SELECTED FILES
  |--------------------------------------------------------------------------
  */

  const uploadSelectedFiles = () => {
    if (!localFiles.length) {
      toast.error("Please select at least one file.");
      return;
    }

    uploadFiles(localFiles);
  };

  /*
  |--------------------------------------------------------------------------
  | REMOVE EXISTING FILE
  |--------------------------------------------------------------------------
  */

  const removeExisting = (url) => {
    if (multiple) {
      onChange(normalizeArray(value).filter((item) => item !== url));
      return;
    }

    onChange("");
  };

  /*
  |--------------------------------------------------------------------------
  | REMOVE LOCAL FILE
  |--------------------------------------------------------------------------
  */

  const removeLocalFile = (index) => {
    setLocalFiles((previous) => previous.filter((_, i) => i !== index));
  };

  /*
  |--------------------------------------------------------------------------
  | FIELD LABEL
  |--------------------------------------------------------------------------
  */

  const renderLabel = () => {
    if (!showLabel || layout === "horizontal-6") return null;

    return (
      <Label>
        {label}
        {required && (
          <span className="ml-1 text-destructive">*</span>
        )}
      </Label>
    );
  };

  /*
  |--------------------------------------------------------------------------
  | EXISTING FILES
  |--------------------------------------------------------------------------
  */

  const renderExistingFiles = () => {
    if (!existingFiles.length) {
      return null;
    }

    return (
      <div className="space-y-2">
        <Label>Uploaded Files</Label>

        <div className="grid gap-3 md:grid-cols-2">
          {existingFiles.map((url, index) => {
            const image = imageField || isImageUrl(url);

            return (
              <div
                key={`${url}-${index}`}
                className="relative overflow-hidden rounded-lg border"
              >
                {image ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="block"
                  >
                    <img
                      src={url}
                      alt={getFileName(url)}
                      className="h-32 w-full object-cover"
                    />
                  </a>
                ) : (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 p-4"
                  >
                    <FileIcon className="size-8 shrink-0 text-muted-foreground" />

                    <span className="truncate text-sm">{getFileName(url)}</span>
                  </a>
                )}

                <Button
                  type="button"
                  mode="icon"
                  variant="destructive"
                  size="sm"
                  className="absolute right-2 top-2"
                  onClick={() => removeExisting(url)}
                  disabled={disabled || uploading}
                >
                  <X />
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  /*
  |--------------------------------------------------------------------------
  | UPLOAD SECTION
  |--------------------------------------------------------------------------
  */

  const renderUpload = () => (
    <div className="space-y-3">
      <div
        className={`
          flex min-h-28 flex-col items-center justify-center
          rounded-lg border border-dashed p-5 text-center
          transition hover:bg-muted/50
          ${disabled || uploading
            ? "cursor-not-allowed opacity-60"
            : "cursor-pointer"
          }
        `}
        onClick={() => {
          if (!disabled && !uploading) {
            inputRef.current?.click();
          }
        }}
      >
        {imageField ? (
          <ImageIcon className="mb-2 size-8 text-muted-foreground" />
        ) : (
          <Upload className="mb-2 size-8 text-muted-foreground" />
        )}

        <p className="text-sm font-medium">Click to upload</p>

        <p className="mt-1 text-xs text-muted-foreground">
          {multiple ? "You can select multiple files" : "Select one file"}
        </p>

        <Input
          ref={inputRef}
          type="file"
          className="hidden"
          multiple={multiple}
          accept={imageField ? "image/*" : undefined}
          disabled={disabled || uploading}
          onChange={handleFileChange}
        />
      </div>

      {multiple && localFiles.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Files Ready To Upload</Label>

            <span className="text-xs text-muted-foreground">
              {localFiles.length} file(s)
            </span>
          </div>

          <div className="space-y-2">
            {localFiles.map((file, index) => (
              <div
                key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                className="flex items-center justify-between rounded-md border p-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {imageField ? (
                    <ImageIcon className="size-4 shrink-0" />
                  ) : (
                    <FileIcon className="size-4 shrink-0" />
                  )}

                  <div className="min-w-0">
                    <span className="block truncate text-sm">{file.name}</span>

                    <span className="block text-xs text-muted-foreground">
                      {(file.size / 1024 / 1024).toFixed(2)} MB
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  mode="icon"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeLocalFile(index)}
                  disabled={uploading || disabled}
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>

          <Button
            type="button"
            disabled={uploading || disabled || !localFiles.length}
            onClick={uploadSelectedFiles}
          >
            {uploading ? (
              <>
                <LoaderCircle className="animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload />
                Upload {localFiles.length} File(s)
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );

  /*
  |--------------------------------------------------------------------------
  | FILE / IMAGE / ATTACHMENT
  |--------------------------------------------------------------------------
  */

  if (isFileField(type)) {
    return (
      <div className="space-y-4">
        {renderLabel()}
        {renderExistingFiles()}
        {renderUpload()}
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | CHECKBOX
  |--------------------------------------------------------------------------
  */

  if (type === "checkbox") {
    const options = getFieldOptions(field);

    const selectedValues = normalizeArray(value).map(String);

    const handleCheckboxChange = (optionValue, checked) => {
      const normalizedOption = String(optionValue);

      let updatedValues;

      if (checked) {
        updatedValues = selectedValues.includes(normalizedOption)
          ? selectedValues
          : [...selectedValues, normalizedOption];
      } else {
        updatedValues = selectedValues.filter(
          (item) => item !== normalizedOption,
        );
      }

      onChange(updatedValues);
    };

    return (
      <div className="space-y-3">
        {renderLabel()}

        <div className="grid grid-cols-2 gap-3">
          {options.map((option) => {
            const isChecked = selectedValues.includes(option.value);

            return (
              <label
                key={option.value}
                className="flex cursor-pointer items-center gap-2"
              >
                <Checkbox
                  checked={isChecked}
                  onCheckedChange={(checked) =>
                    handleCheckboxChange(option.value, checked === true)
                  }
                  disabled={disabled}
                />

                <span className="select-none text-sm">{option.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | TEXTAREA
  |--------------------------------------------------------------------------
  */

  if (type === "textarea") {
    return (
      <div className="space-y-2">
        {renderLabel()}

        <Textarea
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          required={required}
          placeholder={field?.placeholder || ""}
        />
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | SELECT
  |--------------------------------------------------------------------------
  */

  if (type === "select") {
    const options = getFieldOptions(field);

    return (
      <div className="space-y-2">
        {renderLabel()}

        <Select
          value={value ? String(value) : ""}
          onValueChange={onChange}
          disabled={disabled}
        >
          <SelectTrigger>
            <SelectValue placeholder={field?.placeholder || "Select"} />
          </SelectTrigger>

          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | MULTISELECT
  |--------------------------------------------------------------------------
  */

  if (type === "multiselect") {
    const options = getFieldOptions(field);

    const selectedValues = normalizeArray(value).map(String);

    return (
      <div className="space-y-2">
        {renderLabel()}

        <MultiSelect
          options={options}
          value={selectedValues}
          onValueChange={onChange}
          placeholder={field?.placeholder || "Select options"}
          disabled={disabled}
        />
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | RADIO
  |--------------------------------------------------------------------------
  */

  if (type === "radio") {
    const options = getFieldOptions(field);

    return (
      <div className="space-y-2">
        {renderLabel()}

        <RadioGroup
          value={String(value ?? "")}
          onValueChange={onChange}
          disabled={disabled}
          className="flex flex-wrap gap-4"
        >
          {options.map((option) => (
            <div key={option.value} className="flex items-center gap-2">
              <RadioGroupItem
                value={option.value}
                id={`custom-field-${field?.id}-${option.value}`}
              />

              <Label
                htmlFor={`custom-field-${field?.id}-${option.value}`}
                className="cursor-pointer text-sm font-normal"
              >
                {option.label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | DATE PICKER
  |--------------------------------------------------------------------------
  */

  if (type === "date_picker") {
    return (
      <div className="space-y-2">
        {renderLabel()}

        <DatePicker
          value={value ?? ""}
          onChange={onChange}
          disabled={disabled}
          placeholder={field?.placeholder || "Select date"}
        />
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | TIME PICKER
  |--------------------------------------------------------------------------
  */

  if (type === "time_picker") {
    return (
      <div className="space-y-2">
        {renderLabel()}

        <Input
          type="time"
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          required={required}
        />
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | DATE + TIME PICKER
  |--------------------------------------------------------------------------
  */

  if (type === "date_picker_time") {
    return (
      <div className="space-y-2">
        {renderLabel()}

        <DateTimePicker
          value={value ?? ""}
          onChange={onChange}
          disabled={disabled}
          placeholder={field?.placeholder || "Pick a date and time"}
        />
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | COLOR PICKER
  |--------------------------------------------------------------------------
  */

  if (type === "colorpicker") {
    const colorValue = /^#[0-9a-f]{6}$/i.test(String(value || ""))
      ? value
      : "#000000";

    return (
      <div className="space-y-2">
        {renderLabel()}

        <div className="flex items-center gap-3">
          <Input
            type="color"
            value={colorValue}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            className="h-10 w-16 cursor-pointer p-1"
          />

          <Input
            type="text"
            value={value ?? ""}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            required={required}
            placeholder="#000000"
          />
        </div>
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | LINK
  |--------------------------------------------------------------------------
  */

  if (type === "link") {
    return (
      <div className="space-y-2">
        {renderLabel()}

        <Input
          type="url"
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          required={required}
          placeholder={field?.placeholder || "https://example.com"}
        />

        {value && (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate text-sm text-primary underline"
          >
            Open Link
          </a>
        )}
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | DEFAULT INPUT TYPES
  |--------------------------------------------------------------------------
  */

  const inputTypes = {
    input: "text",
    number: "number",
    email: "email",
    phone: "tel",
    url: "url",
  };

  const inputType = inputTypes[type] || "text";

  return (
    <div className="space-y-2">
      {renderLabel()}

      <Input
        type={inputType}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required={required}
        placeholder={field?.placeholder || ""}
        min={type === "number" ? field?.min : undefined}
        max={type === "number" ? field?.max : undefined}
      />
    </div>
  );
}