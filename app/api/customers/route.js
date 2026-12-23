import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcrypt";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { checkMenuAccess } from "@/lib/module-access";
import { getAuthenticatedUser } from "@/lib/auth-user";
/*
|--------------------------------------------------------------------------
| Configuration
|--------------------------------------------------------------------------
*/

const CUSTOMER_FIELD_TO = "customers";

const UPLOAD_FIELD_TYPES = ["file", "image", "multifile", "multiimage"];

/*
|--------------------------------------------------------------------------
| Helpers
|--------------------------------------------------------------------------
*/

function isUploadField(field) {
  return UPLOAD_FIELD_TYPES.includes(field?.type);
}

function isMultiUploadField(field) {
  return field?.type === "multifile" || field?.type === "multiimage";
}

function normalizeCustomFields(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value;
}

/*
|--------------------------------------------------------------------------
| Parse JSON safely
|--------------------------------------------------------------------------
*/

function parseJSON(value, fallback = null) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  if (typeof value !== "string") {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/*
|--------------------------------------------------------------------------
| Parse checkbox
|--------------------------------------------------------------------------
*/

function parseBoolean(value, defaultValue = false) {
  if (
    value === true ||
    value === "true" ||
    value === "1" ||
    value === 1 ||
    value === "on"
  ) {
    return true;
  }

  if (
    value === false ||
    value === "false" ||
    value === "0" ||
    value === 0 ||
    value === "off"
  ) {
    return false;
  }

  return defaultValue;
}

/*
|--------------------------------------------------------------------------
| Parse multiselect
|--------------------------------------------------------------------------
*/

function parseMultiValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  if (typeof value !== "string") {
    return [];
  }

  const parsed = parseJSON(value, null);

  if (Array.isArray(parsed)) {
    return parsed.map((item) => String(item).trim()).filter(Boolean);
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/*
|--------------------------------------------------------------------------
| Sanitize filename
|--------------------------------------------------------------------------
*/

function sanitizeFilename(filename) {
  return String(filename || "file")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-");
}

/*
|--------------------------------------------------------------------------
| Get extension
|--------------------------------------------------------------------------
*/

function getFileExtension(file) {
  const originalName = file?.name || "";

  const originalExtension = path.extname(originalName);

  if (originalExtension) {
    return originalExtension.toLowerCase();
  }

  const mimeMap = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "application/pdf": ".pdf",
    "text/plain": ".txt",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      ".docx",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      ".xlsx",
  };

  return mimeMap[file?.type] || "";
}

/*
|--------------------------------------------------------------------------
| Check valid File
|--------------------------------------------------------------------------
*/

function isValidFile(value) {
  return (
    value &&
    typeof value === "object" &&
    typeof value.arrayBuffer === "function" &&
    typeof value.name === "string"
  );
}

/*
|--------------------------------------------------------------------------
| Upload directory
|--------------------------------------------------------------------------
*/

async function getCustomerUploadDirectory(customerId) {
  const uploadDirectory = path.join(
    process.cwd(),
    "public",
    "uploads",
    "customers",
    String(customerId),
  );

  await fs.mkdir(uploadDirectory, {
    recursive: true,
  });

  return uploadDirectory;
}

/*
|--------------------------------------------------------------------------
| Save uploaded file
|--------------------------------------------------------------------------
*/

async function saveUploadedFile(file, customerId) {
  if (!isValidFile(file)) {
    return null;
  }

  if (file.size <= 0) {
    return null;
  }

  const uploadDirectory = await getCustomerUploadDirectory(customerId);

  const extension = getFileExtension(file);

  const baseName = sanitizeFilename(
    path.basename(file.name, path.extname(file.name)),
  );

  const uniqueId = crypto.randomBytes(8).toString("hex");

  const filename = `${baseName}-${Date.now()}-${uniqueId}${extension}`;

  const filePath = path.join(uploadDirectory, filename);

  const buffer = Buffer.from(await file.arrayBuffer());

  await fs.writeFile(filePath, buffer);

  return `/uploads/customers/${customerId}/${filename}`;
}

/*
|--------------------------------------------------------------------------
| Delete uploaded file
|--------------------------------------------------------------------------
|
| Only deletes files that belong to the customer upload directory.
|--------------------------------------------------------------------------
*/

async function deleteUploadedFile(fileUrl, customerId) {
  if (typeof fileUrl !== "string" || !fileUrl) {
    return;
  }

  const prefix = `/uploads/customers/${customerId}/`;

  if (!fileUrl.startsWith(prefix)) {
    return;
  }

  const filename = path.basename(fileUrl);

  if (!filename) {
    return;
  }

  const filePath = path.join(
    process.cwd(),
    "public",
    "uploads",
    "customers",
    String(customerId),
    filename,
  );

  try {
    await fs.unlink(filePath);
  } catch {
    /*
     * File may already be deleted.
     */
  }
}

/*
|--------------------------------------------------------------------------
| Process custom field value
|--------------------------------------------------------------------------
*/

function normalizeCustomFieldValue(field, value, fallback = "") {
  if (!field) {
    return value;
  }

  /*
  |--------------------------------------------------------------------------
  | File / Image
  |--------------------------------------------------------------------------
  */

  if (field.type === "file" || field.type === "image") {
    if (typeof value === "string") {
      return value;
    }

    if (Array.isArray(value)) {
      return value[0] || fallback;
    }

    return fallback;
  }

  /*
  |--------------------------------------------------------------------------
  | Multi File / Multi Image
  |--------------------------------------------------------------------------
  */

  if (field.type === "multifile" || field.type === "multiimage") {
    return parseMultiValue(value);
  }

  /*
  |--------------------------------------------------------------------------
  | Checkbox
  |--------------------------------------------------------------------------
  */

  if (field.type === "checkbox") {
    return parseBoolean(
      value,
      field.defaultValue === "true" || field.defaultValue === "1",
    );
  }

  /*
  |--------------------------------------------------------------------------
  | Multiselect
  |--------------------------------------------------------------------------
  */

  if (field.type === "multiselect") {
    return parseMultiValue(value);
  }

  /*
  |--------------------------------------------------------------------------
  | JSON values
  |--------------------------------------------------------------------------
  */

  if (
    typeof value === "string" &&
    (value.startsWith("[") || value.startsWith("{"))
  ) {
    const parsed = parseJSON(value, null);

    if (parsed !== null) {
      return parsed;
    }
  }

  return value;
}

/*
|--------------------------------------------------------------------------
| Get active customer custom fields
|--------------------------------------------------------------------------
*/

async function getCustomerFieldDefinitions() {
  return prisma.customField.findMany({
    where: {
      fieldto: CUSTOMER_FIELD_TO,
      disabled: false,
      deletedAt: null,
    },

    orderBy: [
      {
        fieldOrder: "asc",
      },
      {
        id: "asc",
      },
    ],
  });
}

async function getRoleFieldDefinitions() {
  return prisma.customField.findMany({
    where: {
      fieldto: "roles",
      disabled: false,
      deletedAt: null,
    },

    orderBy: [
      {
        fieldOrder: "asc",
      },
      {
        id: "asc",
      },
    ],
  });
}

/*
|--------------------------------------------------------------------------
| Build custom field values
|--------------------------------------------------------------------------
*/

function buildCustomFieldValues(fields, savedValues) {
  const saved = normalizeCustomFields(savedValues);

  const values = {};

  fields.forEach((field) => {
    /*
    |--------------------------------------------------------------------------
    | Existing saved value
    |--------------------------------------------------------------------------
    */

    if (Object.prototype.hasOwnProperty.call(saved, field.slug)) {
      values[field.slug] = normalizeCustomFieldValue(field, saved[field.slug]);

      return;
    }

    /*
    |--------------------------------------------------------------------------
    | File
    |--------------------------------------------------------------------------
    */

    if (field.type === "file" || field.type === "image") {
      values[field.slug] = "";
      return;
    }

    /*
    |--------------------------------------------------------------------------
    | Multi File / Multi Image
    |--------------------------------------------------------------------------
    */

    if (field.type === "multifile" || field.type === "multiimage") {
      values[field.slug] = [];
      return;
    }

    /*
    |--------------------------------------------------------------------------
    | Checkbox
    |--------------------------------------------------------------------------
    */

    if (field.type === "checkbox") {
      values[field.slug] =
        field.defaultValue === "true" || field.defaultValue === "1";

      return;
    }

    /*
    |--------------------------------------------------------------------------
    | Multiselect
    |--------------------------------------------------------------------------
    */

    if (field.type === "multiselect") {
      values[field.slug] = parseMultiValue(field.defaultValue);

      return;
    }

    /*
    |--------------------------------------------------------------------------
    | Normal
    |--------------------------------------------------------------------------
    */

    values[field.slug] = field.defaultValue ?? "";
  });

  return values;
}

/*
|--------------------------------------------------------------------------
| Extract request data
|--------------------------------------------------------------------------
|
| Supports:
|
| 1. application/json
| 2. multipart/form-data
|--------------------------------------------------------------------------
*/

async function parseRequestData(request) {
  const contentType = request.headers.get("content-type") || "";

  /*
  |--------------------------------------------------------------------------
  | JSON
  |--------------------------------------------------------------------------
  */

  if (contentType.includes("application/json")) {
    const body = await request.json();

    return {
      body,
      files: [],
    };
  }

  /*
  |--------------------------------------------------------------------------
  | FormData
  |--------------------------------------------------------------------------
  */

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();

    const body = {};
    const files = [];

    for (const [key, value] of formData.entries()) {
      /*
      |--------------------------------------------------------------------------
      | File
      |--------------------------------------------------------------------------
      */

      if (isValidFile(value)) {
        files.push({
          key,
          file: value,
        });

        continue;
      }

      /*
      |--------------------------------------------------------------------------
      | Normal value
      |--------------------------------------------------------------------------
      */

      if (Object.prototype.hasOwnProperty.call(body, key)) {
        if (Array.isArray(body[key])) {
          body[key].push(value);
        } else {
          body[key] = [body[key], value];
        }
      } else {
        body[key] = value;
      }
    }

    /*
    |--------------------------------------------------------------------------
    | Parse customFields and structured data payload
    |--------------------------------------------------------------------------
    */

    if (typeof body.data === "string") {
      const parsedData = parseJSON(body.data, null);

      if (parsedData && typeof parsedData === "object" && !Array.isArray(parsedData)) {
        Object.assign(body, parsedData);
      }
    }

    if (typeof body.customFields === "string") {
      body.customFields = parseJSON(body.customFields, {});
    }

    if (typeof body.roleCustomFields === "string") {
      body.roleCustomFields = parseJSON(body.roleCustomFields, {});
    }

    return {
      body,
      files,
    };
  }

  /*
  |--------------------------------------------------------------------------
  | Unsupported content type
  |--------------------------------------------------------------------------
  */

  throw new Error(
    "Unsupported request content type. Use application/json or multipart/form-data.",
  );
}

/*
|--------------------------------------------------------------------------
| Process uploaded custom field files
|--------------------------------------------------------------------------
*/

async function processCustomFieldUploads({
  customerId,
  fields,
  customFields,
  files,
  existingCustomFields = {},
}) {
  const result = normalizeCustomFields(customFields);

  const existing = normalizeCustomFields(existingCustomFields);

  const fieldMap = {};

  fields.forEach((field) => {
    fieldMap[field.slug] = field;
  });

  /*
  |--------------------------------------------------------------------------
  | Process each uploaded file
  |--------------------------------------------------------------------------
  */

  for (const uploaded of files) {
    const key = uploaded.key;

    /*
    |--------------------------------------------------------------------------
    | Supported key formats
    |--------------------------------------------------------------------------
    |
    | customField_<slug>
    | customFields_<slug>
    | customFields[<slug>]
    |
    |--------------------------------------------------------------------------
    */

    let slug = null;

    if (key.startsWith("customField_")) {
      slug = key.substring("customField_".length);
    }

    if (key.startsWith("customFields_")) {
      slug = key.substring("customFields_".length);
    }

    const bracketMatch = key.match(/^customFields\[(.+)\]$/);

    if (bracketMatch) {
      slug = bracketMatch[1];
    }

    if (key.startsWith("roleCustomField_")) {
      slug = key.substring("roleCustomField_".length);
    }

    if (!slug) {
      continue;
    }

    const field = fieldMap[slug];

    if (!field) {
      continue;
    }

    if (!isUploadField(field)) {
      continue;
    }

    /*
    |--------------------------------------------------------------------------
    | Save file
    |--------------------------------------------------------------------------
    */

    const uploadedUrl = await saveUploadedFile(uploaded.file, customerId);

    if (!uploadedUrl) {
      continue;
    }

    /*
    |--------------------------------------------------------------------------
    | Single file
    |--------------------------------------------------------------------------
    */

    if (field.type === "file" || field.type === "image") {
      /*
      | Delete old file if it exists
      */

      const oldValue = existing[slug];

      if (
        typeof oldValue === "string" &&
        oldValue &&
        oldValue !== uploadedUrl
      ) {
        await deleteUploadedFile(oldValue, customerId);
      }

      result[slug] = uploadedUrl;

      continue;
    }

    /*
    |--------------------------------------------------------------------------
    | Multiple files
    |--------------------------------------------------------------------------
    */

    if (field.type === "multifile" || field.type === "multiimage") {
      const currentValue = Array.isArray(result[slug]) ? result[slug] : [];

      currentValue.push(uploadedUrl);

      result[slug] = currentValue;
    }
  }

  return result;
}

/*
|--------------------------------------------------------------------------
| Normalize structured or flat customer payload
|--------------------------------------------------------------------------
*/

function normalizeCustomerPayload(body) {
  if (body && typeof body.customer === "object" && body.customer !== null) {
    const c = body.customer;
    const rawContact = body.contact && typeof body.contact === "object" ? body.contact : null;
    const contact = rawContact
      ? {
          ...rawContact,
          country: rawContact.country ? String(rawContact.country).trim() : null,
          whatsappSameAsMobile: Boolean(rawContact.whatsappSameAsMobile),
        }
      : null;
    const rawAdditionalContacts = Array.isArray(body.additionalContacts)
      ? body.additionalContacts
      : [];
    const additionalContacts = rawAdditionalContacts
      .filter((item) => item && typeof item === "object")
      .map((item) => {
        const mobile = item.mobile ? String(item.mobile).trim() : null;
        const whatsappSameAsMobile = Boolean(item.whatsappSameAsMobile);
        const whatsapp = whatsappSameAsMobile
          ? mobile
          : item.whatsapp
            ? String(item.whatsapp).trim()
            : null;
        const mobileCountryCode = item.mobileCountryCode
          ? String(item.mobileCountryCode).trim()
          : "+91";
        const whatsappCountryCode = whatsappSameAsMobile
          ? mobileCountryCode
          : item.whatsappCountryCode
            ? String(item.whatsappCountryCode).trim()
            : "+91";
        const rawItemAcc =
          item.account && typeof item.account === "object" ? item.account : {};
        const itemLoginMethod =
          rawItemAcc.loginMethod === "mobile_otp" ? "mobile_otp" : "email";
        const itemOtpGateway =
          rawItemAcc.otpGateway === "whatsapp" ? "whatsapp" : "sms";
        const itemRequireCaptcha =
          typeof rawItemAcc.requireCaptcha === "boolean"
            ? rawItemAcc.requireCaptcha
            : true;
        const itemLoginEmail = rawItemAcc.loginEmail
          ? String(rawItemAcc.loginEmail).trim().toLowerCase()
          : item.email
            ? String(item.email).trim().toLowerCase()
            : null;
        const itemLoginMobileCode = rawItemAcc.loginMobileCountryCode
          ? String(rawItemAcc.loginMobileCountryCode).trim()
          : mobileCountryCode;
        const itemLoginMobile = rawItemAcc.loginMobile
          ? String(rawItemAcc.loginMobile).trim()
          : mobile;
        return {
          firstName: item.firstName ? String(item.firstName).trim() : null,
          lastName: item.lastName ? String(item.lastName).trim() : null,
          country: item.country ? String(item.country).trim() : null,
          department: item.department ? String(item.department).trim() : null,
          designation: item.designation ? String(item.designation).trim() : null,
          email: item.email ? String(item.email).trim() : null,
          landline: item.landline ? String(item.landline).trim() : null,
          mobileCountryCode,
          mobile,
          mobileFull: item.mobileFull || (mobile ? `${mobileCountryCode}${mobile}` : null),
          whatsappSameAsMobile,
          whatsappCountryCode,
          whatsapp,
          whatsappFull:
            item.whatsappFull || (whatsapp ? `${whatsappCountryCode}${whatsapp}` : null),
          isChatAccount: Boolean(item.isChatAccount),
          roleIds: Array.isArray(item.roleIds)
            ? [...new Set(item.roleIds.map(String).filter(Boolean))]
            : [],
          userId: item.userId ? String(item.userId).trim() : null,
          loginAccount: {
            enabled: Boolean(rawItemAcc.create),
            loginMethod: itemLoginMethod,
            otpGateway: itemOtpGateway,
            requireCaptcha: itemRequireCaptcha,
            loginEmail: itemLoginEmail,
            loginMobileCountryCode: itemLoginMobileCode,
            loginMobile: itemLoginMobile,
            loginMobileFull: itemLoginMobile ? `${itemLoginMobileCode}${itemLoginMobile}` : null,
          },
          _account: {
            create: Boolean(rawItemAcc.create),
            loginMethod: itemLoginMethod,
            otpGateway: itemOtpGateway,
            requireCaptcha: itemRequireCaptcha,
            loginEmail: itemLoginEmail,
            loginMobile: itemLoginMobile,
            password: rawItemAcc.password ? String(rawItemAcc.password) : null,
          },
        };
      })
      .filter(
        (item) =>
          item.firstName ||
          item.lastName ||
          item.department ||
          item.designation ||
          item.email ||
          item.landline ||
          item.mobile ||
          item.whatsapp ||
          item.userId ||
          item._account.create,
      );
    const rawAccount =
      body.account && typeof body.account === "object" ? body.account : { create: false };
    const loginMethod =
      rawAccount.loginMethod === "mobile_otp" ? "mobile_otp" : "email";
    const otpGateway =
      rawAccount.otpGateway === "whatsapp" ? "whatsapp" : "sms";
    const requireCaptcha =
      typeof rawAccount.requireCaptcha === "boolean"
        ? rawAccount.requireCaptcha
        : true;
    const rawLoginEmail = rawAccount.loginEmail
      ? String(rawAccount.loginEmail).trim().toLowerCase()
      : null;
    const rawLoginMobileCode = rawAccount.loginMobileCountryCode
      ? String(rawAccount.loginMobileCountryCode).trim()
      : contact?.mobileCountryCode || "+91";
    const rawLoginMobile = rawAccount.loginMobile
      ? String(rawAccount.loginMobile).trim()
      : contact?.mobile
        ? String(contact.mobile).trim()
        : null;
    const account = {
      ...rawAccount,
      create: Boolean(rawAccount.create),
      loginMethod,
      otpGateway,
      requireCaptcha,
      loginEmail: rawLoginEmail,
      loginMobileCountryCode: rawLoginMobileCode,
      loginMobile: rawLoginMobile,
    };
    const normalizeAddressType = (value) => {
      const normalized = String(value || "").trim().toUpperCase();
      if (normalized === "SHIP" || normalized === "SHIPPING" || normalized === "SUPPLY") {
        return "Shipping";
      }
      if (normalized === "BOTH") return "Both";
      return "Billing";
    };

    const addresses = Array.isArray(body.addresses)
      ? body.addresses.map((a) => {
          const fallbackType = normalizeAddressType(a?.type);
          const hasExplicitFlags =
            typeof a?.isBilling === "boolean" || typeof a?.isShipping === "boolean";
          const isBilling = hasExplicitFlags
            ? Boolean(a.isBilling)
            : fallbackType === "Billing" || fallbackType === "Both";
          const isShipping = hasExplicitFlags
            ? Boolean(a.isShipping)
            : fallbackType === "Shipping" || fallbackType === "Both";
          const type =
            isBilling && isShipping
              ? "Both"
              : isShipping
                ? "Shipping"
                : "Billing";
          const mobileCode = a?.mobileCountryCode
            ? String(a.mobileCountryCode).trim()
            : "+91";
          const mobile = a?.mobile ? String(a.mobile).trim() : null;
          const whatsappSameAsMobile = Boolean(a?.whatsappSameAsMobile);
          return {
            ...a,
            isBilling,
            isShipping,
            type,
            mobileCountryCode: mobileCode,
            mobile,
            whatsappSameAsMobile,
            whatsappCountryCode: whatsappSameAsMobile
              ? mobileCode
              : a?.whatsappCountryCode
                ? String(a.whatsappCountryCode).trim()
                : "+91",
            whatsapp: whatsappSameAsMobile
              ? mobile
              : a?.whatsapp
                ? String(a.whatsapp).trim()
                : null,
          };
        })
      : [];

    const firstBuy = addresses.find((a) => a.isBilling);
    const firstSupply = addresses.find((a) => a.isShipping);

    const roleIds = Array.isArray(c.roleIds)
      ? [...new Set(c.roleIds.map((r) => String(r).trim()).filter(Boolean))]
      : c.roleId
        ? [String(c.roleId).trim()]
        : [];
    const primaryRoleId = roleIds[0] || (c.roleId ? String(c.roleId).trim() : null);

    const currencies = Array.isArray(c.currencies)
      ? [...new Set(c.currencies.map((cur) => String(cur).trim()).filter(Boolean))]
      : c.defaultCurrency || c.currency
        ? [String(c.defaultCurrency ?? c.currency).trim()]
        : [];
    const primaryCurrency = currencies[0] || c.defaultCurrency || c.currency || null;

    const roleCustomFields = normalizeCustomFields(body.roleCustomFields);

    const mobileNumbers = Array.isArray(c.mobileNumbers) ? c.mobileNumbers : [];
    const defaultMobile = mobileNumbers.find((m) => m?.isDefault) || mobileNumbers[0];
    const computedPhone =
      c.phone ||
      (defaultMobile?.number
        ? `${defaultMobile.countryCode || ""}${defaultMobile.number}`.trim()
        : null);

    return {
      isStructured: true,
      id: body.id ?? c.id,
      company: c.company,
      vat: c.vatNumber ?? c.vat ?? null,
      email: c.email || null,
      contactEmail: contact?.email || null,
      phone: computedPhone,
      website: c.website || null,
      currency: primaryCurrency,
      currencies,
      defaultLanguage: c.defaultLanguage || null,
      address: c.address || null,
      city: c.city || null,
      state: c.state || null,
      zip: c.zip || null,
      country: c.country || null,
      billingStreet: c.billingStreet ?? firstBuy?.address ?? null,
      billingCity: c.billingCity ?? firstBuy?.city ?? null,
      billingState: c.billingState ?? firstBuy?.state ?? null,
      billingZip: c.billingZip ?? firstBuy?.zip ?? null,
      billingCountry: c.billingCountry ?? firstBuy?.country ?? null,
      shippingStreet: c.shippingStreet ?? firstSupply?.address ?? null,
      shippingCity: c.shippingCity ?? firstSupply?.city ?? null,
      shippingState: c.shippingState ?? firstSupply?.state ?? null,
      shippingZip: c.shippingZip ?? firstSupply?.zip ?? null,
      shippingCountry: c.shippingCountry ?? firstSupply?.country ?? null,
      groups: c.groups ?? body.groups ?? [],
      active: c.active ?? body.active,
      customFields: body.customFields,
      roleCustomFields,
      roleId: primaryRoleId,
      roleIds,
      account,
      removeLogo: Boolean(body.removeLogo),
      profileData: {
        ...(c.logoUrl ? { logoUrl: c.logoUrl } : {}),
        roleId: primaryRoleId,
        roleIds,
        currencies,
        source: c.source || null,
        landline: c.landline || null,
        mobileNumbers,
        whatsappNumbers: Array.isArray(c.whatsappNumbers) ? c.whatsappNumbers : [],
        whatsappSameAsMobile: Boolean(c.whatsappSameAsMobile),
        contact,
        additionalContacts,
        addresses,
        roleCustomFields,
        loginAccount: {
          enabled: Boolean(rawAccount.create),
          loginMethod,
          otpGateway,
          requireCaptcha,
          loginEmail: rawLoginEmail,
          loginMobileCountryCode: rawLoginMobileCode,
          loginMobile: rawLoginMobile,
          loginMobileFull: rawLoginMobile ? `${rawLoginMobileCode}${rawLoginMobile}` : null,
        },
      },
    };
  }

  return {
    isStructured: false,
    id: body.id,
    company: body.company,
    vat: body.vat,
    email: body.email,
    contactEmail: null,
    phone: body.phone,
    website: body.website,
    currency: body.currency,
    defaultLanguage: body.defaultLanguage,
    address: body.address,
    city: body.city,
    state: body.state,
    zip: body.zip,
    country: body.country,
    billingStreet: body.billingStreet,
    billingCity: body.billingCity,
    billingState: body.billingState,
    billingZip: body.billingZip,
    billingCountry: body.billingCountry,
    shippingStreet: body.shippingStreet,
    shippingCity: body.shippingCity,
    shippingState: body.shippingState,
    shippingZip: body.shippingZip,
    shippingCountry: body.shippingCountry,
    groups: body.groups,
    active: body.active,
    customFields: body.customFields,
    roleId: null,
    account: { create: false },
    removeLogo: false,
    profileData: null,
  };
}

/*
|--------------------------------------------------------------------------
| Sync Additional Contact User Accounts
|--------------------------------------------------------------------------
*/

async function syncAdditionalContactUsers(
  tx,
  { additionalContacts = [], resolvedRoleId, customerCompany, isActive, fallbackCountry, entityType = "customer" }
) {
  const existingUserIds = [
    ...new Set(additionalContacts.map((c) => c?.userId).filter(Boolean)),
  ];
  const existingUsers = existingUserIds.length
    ? await tx.user.findMany({ where: { id: { in: existingUserIds } } })
    : [];
  const existingUserMap = new Map(existingUsers.map((u) => [u.id, u]));

  const cleaned = [];

  for (const contact of additionalContacts) {
    const { _account, ...rest } = contact;
    const contactEmail = _account?.loginEmail || (rest.email ? String(rest.email).trim().toLowerCase() : "");
    const userCountry = rest.country || fallbackCountry || null;
    const contactRoleIds = Array.isArray(rest.roleIds)
      ? [...new Set(rest.roleIds.map(String).filter(Boolean))]
      : [];
    const effectiveRoleId = contactRoleIds[0] || resolvedRoleId;
    let linkedUserId = rest.userId || null;

    if (linkedUserId) {
      const existingUser = existingUserMap.get(linkedUserId);
      if (existingUser) {
        const nextEmail = contactEmail || existingUser.email;
        const emailChanged = existingUser.email.toLowerCase() !== nextEmail.toLowerCase();
        const prevUserMeta =
          existingUser.customFields &&
          typeof existingUser.customFields === "object" &&
          !Array.isArray(existingUser.customFields)
            ? existingUser.customFields
            : {};
        await tx.user.update({
          where: { id: existingUser.id },
          data: {
            name: customerCompany,
            firstName: rest.firstName || existingUser.firstName,
            lastName: rest.lastName || existingUser.lastName,
            email: nextEmail,
            country: userCountry,
            ...(effectiveRoleId ? { roleId: effectiveRoleId } : {}),
            customFields: {
              ...prevUserMeta,
              companyName: customerCompany,
              entityType,
              contactRoleIds,
            },
            ...(_account?.create && _account?.password
              ? { password: await bcrypt.hash(String(_account.password), 12) }
              : {}),
            status: isActive ? "ACTIVE" : "INACTIVE",
            ...(emailChanged ? { emailVerifiedAt: null } : {}),
          },
        });
      } else {
        linkedUserId = null;
      }
    }

    if (!linkedUserId && _account?.create && contactEmail && effectiveRoleId) {
      const rawPassword = _account.password ? String(_account.password) : "demo123";
      const createdUser = await tx.user.create({
        data: {
          email: contactEmail,
          password: await bcrypt.hash(rawPassword, 12),
          name: customerCompany,
          firstName: rest.firstName || null,
          lastName: rest.lastName || null,
          country: userCountry,
          roleId: effectiveRoleId,
          customFields: {
            companyName: customerCompany,
            entityType,
            contactRoleIds,
          },
          status: isActive ? "ACTIVE" : "INACTIVE",
          emailVerifiedAt: new Date(),
        },
        select: { id: true },
      });
      linkedUserId = createdUser.id;
    }

    cleaned.push({
      ...rest,
      roleIds: contactRoleIds,
      userId: linkedUserId,
    });
  }

  return cleaned;
}

async function resolveAuditUserNames(records = []) {
  const userIds = [
    ...new Set(
      records
        .flatMap((r) => [r?.createby, r?.updateby])
        .filter(Boolean)
        .map(String),
    ),
  ];

  if (userIds.length === 0) return new Map();

  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      name: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  });

  return new Map(
    users.map((u) => {
      const fullName = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
      return [String(u.id), fullName || u.name || u.email || "-"];
    }),
  );
}

/*
|--------------------------------------------------------------------------
| POST
|--------------------------------------------------------------------------
*/

export async function POST(request) {
  try {
    const accessError = await checkMenuAccess("customers");

    if (accessError) {
      return accessError;
    }

    const { body, files } = await parseRequestData(request);

    const {
      isStructured,
      company,
      vat,
      email,
      contactEmail,
      phone,
      website,
      currency,
      defaultLanguage,
      address,
      city,
      state,
      zip,
      country,
      billingStreet,
      billingCity,
      billingState,
      billingZip,
      billingCountry,
      shippingStreet,
      shippingCity,
      shippingState,
      shippingZip,
      shippingCountry,
      groups,
      active,
      customFields,
      roleId,
      account,
      profileData,
    } = normalizeCustomerPayload(body);

    /*
    |--------------------------------------------------------------------------
    | Validation
    |--------------------------------------------------------------------------
    */

    if (!company || !String(company).trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Company is required.",
        },
        { status: 400 },
      );
    }

    if (
      isStructured &&
      (!String(profileData?.contact?.firstName || "").trim() ||
        !String(profileData?.contact?.lastName || "").trim())
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Primary contact first name and last name are required.",
        },
        { status: 400 },
      );
    }

    if (
      isStructured &&
      !String(profileData?.contact?.country || country || "").trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Primary contact country is required.",
        },
        { status: 400 },
      );
    }

    const normalizedCompanyEmail = email ? String(email).trim().toLowerCase() : "";
    const normalizedContactEmail = contactEmail
      ? String(contactEmail).trim().toLowerCase()
      : "";
    const normalizedAccountLoginEmail = account?.loginEmail
      ? String(account.loginEmail).trim().toLowerCase()
      : "";
    const loginEmail =
      (account?.create
        ? normalizedAccountLoginEmail || normalizedContactEmail || normalizedCompanyEmail
        : "") ||
      normalizedCompanyEmail ||
      normalizedContactEmail;

    const isMobileOtpAccount =
      Boolean(account?.create) && account?.loginMethod === "mobile_otp";

    if (
      isMobileOtpAccount &&
      !String(account?.loginMobile || profileData?.contact?.mobile || "").trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Primary contact mobile number is required for Mobile OTP login.",
        },
        { status: 400 },
      );
    }

    if (account?.create && !isMobileOtpAccount && !loginEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Contact email is required to create a login account.",
        },
        { status: 400 },
      );
    }

    if (
      account?.create &&
      !isMobileOtpAccount &&
      (!account?.password || String(account.password).length < 8)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Password must be at least 8 characters.",
        },
        { status: 400 },
      );
    }

    // Legacy flat payload required email to create User account.
    if (!isStructured && !loginEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Email is required to create a customer account.",
        },
        { status: 400 },
      );
    }

    if (isStructured && Array.isArray(profileData?.additionalContacts)) {
      for (let i = 0; i < profileData.additionalContacts.length; i += 1) {
        const ac = profileData.additionalContacts[i];
        const label = `Additional contact #${i + 1}`;
        if (!String(ac.firstName || "").trim() || !String(ac.lastName || "").trim()) {
          return NextResponse.json(
            { success: false, message: `${label}: first name and last name are required.` },
            { status: 400 },
          );
        }
        if (!String(ac.country || "").trim()) {
          return NextResponse.json(
            { success: false, message: `${label}: country is required.` },
            { status: 400 },
          );
        }
        if (ac._account?.create) {
          if (ac._account.loginMethod === "mobile_otp") {
            if (!String(ac._account.loginMobile || ac.mobile || "").trim()) {
              return NextResponse.json(
                { success: false, message: `${label}: mobile number is required for Mobile OTP login.` },
                { status: 400 },
              );
            }
          } else {
            if (!String(ac._account.loginEmail || ac.email || "").trim()) {
              return NextResponse.json(
                { success: false, message: `${label}: email is required to create a login account.` },
                { status: 400 },
              );
            }
            if (!ac._account.password || ac._account.password.length < 8) {
              return NextResponse.json(
                { success: false, message: `${label}: password must be at least 8 characters.` },
                { status: 400 },
              );
            }
          }
        }
      }
    }

    const customerEmail = normalizedCompanyEmail || normalizedContactEmail || null;
    const customerCompany = String(company).trim();
    const isActive =
      typeof active === "boolean" ? active : parseBoolean(active, true);

    /*
    |--------------------------------------------------------------------------
    | Resolve Role
    |--------------------------------------------------------------------------
    */

    let resolvedRoleId = null;

    if (roleId) {
      const selectedRole = await prisma.userRole.findUnique({
        where: { id: String(roleId) },
        select: { id: true },
      });
      resolvedRoleId = selectedRole?.id || null;
    }

    if (!resolvedRoleId) {
      const customerRole = await prisma.userRole.findUnique({
        where: { slug: "customer" },
        select: { id: true },
      });
      resolvedRoleId = customerRole?.id || null;
    }

    if (loginEmail && !resolvedRoleId) {
      return NextResponse.json(
        {
          success: false,
          message: "Customer role not found. Please configure the customer role.",
        },
        { status: 400 },
      );
    }

    /*
    |--------------------------------------------------------------------------
    | Custom Field Definitions
    |--------------------------------------------------------------------------
    */

    const fields = await getCustomerFieldDefinitions();

    let finalCustomFields = buildCustomFieldValues(
      fields,
      normalizeCustomFields(customFields),
    );

    const requestedEntityType =
      String(body?.entityType || body?.customer?.entityType || "customer").toLowerCase() === "vendor"
        ? "vendor"
        : "customer";

    if (profileData) {
      finalCustomFields._customerProfile = {
        ...profileData,
        entityType: requestedEntityType,
        additionalContacts: (profileData.additionalContacts || []).map(
          ({ _account, ...clean }) => clean
        ),
      };
    } else {
      finalCustomFields._customerProfile = {
        entityType: requestedEntityType,
      };
    }

    /*
    |--------------------------------------------------------------------------
    | Create User First (when login email exists), Then Customer
    |--------------------------------------------------------------------------
    */

    const result = await prisma.$transaction(async (tx) => {
      const currentUser = await getAuthenticatedUser();
      const currentUserId = currentUser?.id ? String(currentUser.id) : null;
      let user = null;

      const primaryContactRoleIds = Array.isArray(profileData?.contact?.roleIds)
        ? [...new Set(profileData.contact.roleIds.map(String).filter(Boolean))]
        : [];
      const primaryUserRoleId = primaryContactRoleIds[0] || resolvedRoleId;

      if (loginEmail) {
        const rawPassword =
          account?.create && account?.password
            ? String(account.password)
            : "demo123";

        const userCountry = profileData?.contact?.country || country || null;

        user = await tx.user.create({
          data: {
            email: loginEmail,
            name: customerCompany,
            firstName: profileData?.contact?.firstName || null,
            lastName: profileData?.contact?.lastName || null,
            country: userCountry,
            roleId: primaryUserRoleId,
            customFields: {
              companyName: customerCompany,
              entityType: requestedEntityType,
              contactRoleIds: primaryContactRoleIds,
            },
            password: await bcrypt.hash(rawPassword, 12),
            status: isActive ? "ACTIVE" : "INACTIVE",
            emailVerifiedAt: new Date(),
          },
          select: {
            id: true,
            email: true,
            name: true,
            firstName: true,
            lastName: true,
            country: true,
            roleId: true,
            status: true,
          },
        });
      }

      if (Array.isArray(profileData?.additionalContacts) && profileData.additionalContacts.length > 0) {
        const syncedContacts = await syncAdditionalContactUsers(tx, {
          additionalContacts: profileData.additionalContacts,
          resolvedRoleId,
          customerCompany,
          isActive,
          fallbackCountry: country || null,
          entityType: requestedEntityType,
        });
        finalCustomFields._customerProfile = {
          ...(finalCustomFields._customerProfile || {}),
          additionalContacts: syncedContacts,
        };
      }

      const customer = await tx.customer.create({
        data: {
          userId: user?.id || null,
          company: customerCompany,
          vatNumber: vat ? String(vat).trim() : null,
          email: customerEmail,
          phone: phone ? String(phone).trim() : null,
          website: website ? String(website).trim() : null,
          defaultCurrency: currency || null,
          defaultLanguage: defaultLanguage || null,
          address: address ? String(address).trim() : null,
          city: city ? String(city).trim() : null,
          state: state ? String(state).trim() : null,
          zip: zip ? String(zip).trim() : null,
          country: country || null,
          billingStreet: billingStreet ? String(billingStreet).trim() : null,
          billingCity: billingCity ? String(billingCity).trim() : null,
          billingState: billingState ? String(billingState).trim() : null,
          billingZip: billingZip ? String(billingZip).trim() : null,
          billingCountry: billingCountry || null,
          shippingStreet: shippingStreet ? String(shippingStreet).trim() : null,
          shippingCity: shippingCity ? String(shippingCity).trim() : null,
          shippingState: shippingState ? String(shippingState).trim() : null,
          shippingZip: shippingZip ? String(shippingZip).trim() : null,
          shippingCountry: shippingCountry || null,
          groups: Array.isArray(groups) ? groups : parseMultiValue(groups),
          active: isActive,
          customFields: finalCustomFields,
        },
      });

      // Set createby and keep updateby/updatedAt NULL on create
      await tx.$executeRawUnsafe(
        `UPDATE "Customer" SET "createby" = $1, "updateby" = NULL, "updatedAt" = NULL WHERE "id" = $2`,
        currentUserId,
        customer.id,
      );

      return {
        user,
        customer: {
          ...customer,
          createby: currentUserId,
          updateby: null,
          updatedAt: null,
        },
      };
    });

    let customer = result.customer;

    /*
    |--------------------------------------------------------------------------
    | Process Uploaded Custom Files & Logo
    |--------------------------------------------------------------------------
    */

    if (files.length > 0) {
      const logoUpload = files.find((item) => item.key === "logo");
      const roleCustomFieldFiles = files.filter((item) =>
        item.key.startsWith("roleCustomField_")
      );
      const customFieldFiles = files.filter(
        (item) => item.key !== "logo" && !item.key.startsWith("roleCustomField_")
      );

      if (customFieldFiles.length > 0) {
        finalCustomFields = await processCustomFieldUploads({
          customerId: customer.id,
          fields,
          customFields: finalCustomFields,
          files: customFieldFiles,
          existingCustomFields: {},
        });
      }

      if (roleCustomFieldFiles.length > 0) {
        const roleFields = await getRoleFieldDefinitions();
        const nextRoleCustomFields = await processCustomFieldUploads({
          customerId: customer.id,
          fields: roleFields,
          customFields: finalCustomFields._customerProfile?.roleCustomFields || {},
          files: roleCustomFieldFiles,
          existingCustomFields: {},
        });
        finalCustomFields._customerProfile = {
          ...(finalCustomFields._customerProfile || {}),
          roleCustomFields: nextRoleCustomFields,
        };
      }

      if (logoUpload) {
        const logoUrl = await saveUploadedFile(logoUpload.file, customer.id);
        if (logoUrl) {
          finalCustomFields._customerProfile = {
            ...(finalCustomFields._customerProfile || {}),
            logoUrl,
          };
        }
      }

      customer = await prisma.customer.update({
        where: {
          id: customer.id,
        },
        data: {
          customFields: finalCustomFields,
        },
      });

      // Keep updatedAt/updateby NULL after post-create file upload
      await prisma.$executeRawUnsafe(
        `UPDATE "Customer" SET "updateby" = NULL, "updatedAt" = NULL WHERE "id" = $1`,
        customer.id,
      );
      customer = { ...customer, updateby: null, updatedAt: null };
    }

    /*
    |--------------------------------------------------------------------------
    | Response
    |--------------------------------------------------------------------------
    */

    return NextResponse.json(
      {
        success: true,

        message: "Customer created successfully.",

        data: {
          ...customer,
          user: result.user,
        },
      },
      {
        status: 201,
      },
    );
  } catch (error) {
    console.error("CREATE CUSTOMER ERROR:", error);

    // Handle duplicate email or other unique constraint errors.
    if (error?.code === "P2002") {
      return NextResponse.json(
        {
          success: false,
          message: "A user or customer with this email already exists.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to create customer.",
      },
      { status: 500 },
    );
  }
}

/*
|--------------------------------------------------------------------------
| GET
|--------------------------------------------------------------------------
*/
export async function GET(request) {
  try {
    const accessError = await checkMenuAccess("customers");

    if (accessError) {
      return accessError;
    }

    const { searchParams } = new URL(request.url);

    const id = searchParams.get("id");

    const page = Math.max(Number(searchParams.get("page")) || 1, 1);
    const limit = Math.max(Number(searchParams.get("limit")) || 10, 1);

    const sort =
      searchParams.get("sort") ||
      searchParams.get("sortBy") ||
      "id";

    const dir = (
      searchParams.get("dir") ||
      searchParams.get("sortOrder") ||
      "desc"
    ).toLowerCase();

    const query = searchParams.get("query")?.trim() || "";
    const status = (searchParams.get("status") || "all").trim().toLowerCase();
    const createdFrom = searchParams.get("createdFrom")?.trim() || "";
    const createdTo = searchParams.get("createdTo")?.trim() || "";
    const updatedFrom = searchParams.get("updatedFrom")?.trim() || "";
    const updatedTo = searchParams.get("updatedTo")?.trim() || "";
    const createdBy = searchParams.get("createdBy")?.trim() || "";
    const updatedBy = searchParams.get("updatedBy")?.trim() || "";
    const entityTypeParam = searchParams.get("entityType")?.trim().toLowerCase() || "";

    /*
    |--------------------------------------------------------------------------
    | SINGLE CUSTOMER
    |--------------------------------------------------------------------------
    */

    if (id !== null) {
      const customerId = String(id);

      const UUID_REGEX =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      if (!UUID_REGEX.test(customerId)) {
        return NextResponse.json(
          {
            success: false,
            message: "Invalid customer ID.",
          },
          { status: 400 },
        );
      }

      const customer = await prisma.customer.findUnique({
        where: {
          id: customerId,
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              country: true,
              roleId: true,
              status: true,
            },
          },
        },
      });

      if (!customer) {
        return NextResponse.json(
          {
            success: false,
            message: "Customer not found.",
          },
          { status: 404 },
        );
      }

      const rawCustomFields = normalizeCustomFields(customer.customFields);
      let profile = rawCustomFields._customerProfile || null;
      const acUserIds =
        profile && Array.isArray(profile.additionalContacts)
          ? [...new Set(profile.additionalContacts.map((c) => c?.userId).filter(Boolean))]
          : [];
      const selectedRoleIds =
        profile && Array.isArray(profile.roleIds) && profile.roleIds.length > 0
          ? [...new Set(profile.roleIds.map(String).filter(Boolean))]
          : profile?.roleId || customer.user?.roleId
            ? [String(profile?.roleId || customer.user?.roleId)]
            : [];
      const savedRoleCustomFields = normalizeCustomFields(profile?.roleCustomFields);

      const [country, fields, allRoleFields, roleSelections, acUsers, auditRows] = await Promise.all([
        customer.country
          ? prisma.country.findUnique({
              where: { id: customer.country },
              select: { id: true, name: true },
            })
          : Promise.resolve(null),
        getCustomerFieldDefinitions(),
        getRoleFieldDefinitions(),
        selectedRoleIds.length > 0
          ? prisma.customFieldModuleSelection.findMany({
              where: {
                moduleKey: "roles",
                recordKey: "",
                roleId: { in: selectedRoleIds },
              },
              select: {
                roleId: true,
                selectedFields: true,
                requiredFields: true,
              },
            })
          : Promise.resolve([]),
        acUserIds.length > 0
          ? prisma.user.findMany({
              where: { id: { in: acUserIds } },
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                country: true,
                roleId: true,
                status: true,
              },
            })
          : Promise.resolve([]),
        prisma.$queryRawUnsafe(
          `SELECT "id", "createby", "updateby", "updatedAt" FROM "Customer" WHERE "id" = $1 LIMIT 1`,
          customer.id,
        ),
      ]);

      const countryName =
        country?.name ||
        (customer.country && !/^[0-9a-f-]{36}$/i.test(customer.country)
          ? customer.country
          : "-");

      const customFieldValues = buildCustomFieldValues(fields, rawCustomFields);

      // Build ordered role-based custom fields (selected by role(s) + any saved values)
      const roleFieldBySlug = new Map(allRoleFields.map((f) => [f.slug, f]));
      const orderedRoleSlugs = [];
      const seenRoleSlugs = new Set();

      roleSelections.forEach((sel) => {
        (Array.isArray(sel.selectedFields) ? sel.selectedFields : []).forEach((slug) => {
          const s = String(slug || "").trim();
          if (s && !seenRoleSlugs.has(s) && roleFieldBySlug.has(s)) {
            seenRoleSlugs.add(s);
            orderedRoleSlugs.push(s);
          }
        });
      });

      Object.keys(savedRoleCustomFields).forEach((slug) => {
        const s = String(slug || "").trim();
        if (s && !seenRoleSlugs.has(s) && roleFieldBySlug.has(s)) {
          seenRoleSlugs.add(s);
          orderedRoleSlugs.push(s);
        }
      });

      const roleCustomFields = orderedRoleSlugs.map((slug) => roleFieldBySlug.get(slug));
      const roleCustomFieldValues = buildCustomFieldValues(
        roleCustomFields,
        savedRoleCustomFields,
      );

      if (profile && acUsers.length > 0) {
        const acUserMap = new Map(acUsers.map((u) => [u.id, u]));
        profile = {
          ...profile,
          additionalContacts: profile.additionalContacts.map((c) => ({
            ...c,
            user: c?.userId ? acUserMap.get(c.userId) || null : null,
          })),
        };
      }

      const auditRow = auditRows?.[0] || {};
      const customerWithAudit = {
        ...customer,
        createby: auditRow.createby ?? null,
        updateby: auditRow.updateby ?? null,
        updatedAt: auditRow.updatedAt ?? null,
      };
      const auditUserMap = await resolveAuditUserNames([customerWithAudit]);

      return NextResponse.json({
        success: true,

        data: {
          ...customerWithAudit,
          createdByName: customerWithAudit.createby
            ? auditUserMap.get(String(customerWithAudit.createby)) || "-"
            : "-",
          updatedByName: customerWithAudit.updateby
            ? auditUserMap.get(String(customerWithAudit.updateby)) || "-"
            : "-",
          countryName,
          profile,
          role_custom_fields: roleCustomFields,
          role_custom_field_values: roleCustomFieldValues,
          custom_fields: fields,
          custom_field_values: customFieldValues,
        },
      });
    }

    /*
    |--------------------------------------------------------------------------
    | SEARCH
    |--------------------------------------------------------------------------
    */

    let searchConditions = [];

    if (query) {
      searchConditions = [
        {
          company: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          vatNumber: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          email: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          phone: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          website: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          city: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          state: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          zip: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          billingStreet: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          billingCity: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          billingState: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          billingZip: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          billingCountry: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          shippingStreet: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          shippingCity: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          shippingState: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          shippingZip: {
            contains: query,
            mode: "insensitive",
          },
        },
        {
          shippingCountry: {
            contains: query,
            mode: "insensitive",
          },
        },
      ];

      /*
      |--------------------------------------------------------------------------
      | SEARCH BY COUNTRY NAME
      |--------------------------------------------------------------------------
      */

      const matchingCountries = await prisma.country.findMany({
        where: {
          name: {
            contains: query,
            mode: "insensitive",
          },
        },
        select: {
          id: true,
        },
      });

      const countryIds = matchingCountries.map(
        (country) => country.id,
      );

      if (countryIds.length > 0) {
        searchConditions.push({
          country: {
            in: countryIds,
          },
        });
      }
    }

    const conditions = [];

    if (query) {
      conditions.push({ OR: searchConditions });
    }

    if (status === "active") {
      conditions.push({ active: true });
    } else if (status === "inactive") {
      conditions.push({ active: false });
    }

    if (createdFrom || createdTo) {
      const createdAt = {};
      if (createdFrom) {
        const d = new Date(createdFrom);
        if (!Number.isNaN(d.getTime())) createdAt.gte = d;
      }
      if (createdTo) {
        const d = new Date(createdTo);
        if (!Number.isNaN(d.getTime())) {
          d.setDate(d.getDate() + 1);
          createdAt.lt = d;
        }
      }
      if (Object.keys(createdAt).length > 0) {
        conditions.push({ createdAt });
      }
    }

    if (updatedFrom || updatedTo) {
      const updatedAt = {};
      if (updatedFrom) {
        const d = new Date(updatedFrom);
        if (!Number.isNaN(d.getTime())) updatedAt.gte = d;
      }
      if (updatedTo) {
        const d = new Date(updatedTo);
        if (!Number.isNaN(d.getTime())) {
          d.setDate(d.getDate() + 1);
          updatedAt.lt = d;
        }
      }
      if (Object.keys(updatedAt).length > 0) {
        conditions.push({ updatedAt });
      }
    }

    if (createdBy && createdBy !== "all") {
      conditions.push({ createby: createdBy });
    }

    if (updatedBy && updatedBy !== "all") {
      conditions.push({ updateby: updatedBy });
    }

    if (entityTypeParam === "vendor") {
      conditions.push({
        customFields: {
          path: ["_customerProfile", "entityType"],
          equals: "vendor",
        },
      });
    } else if (entityTypeParam === "customer") {
      conditions.push({
        NOT: {
          customFields: {
            path: ["_customerProfile", "entityType"],
            equals: "vendor",
          },
        },
      });
    }

    const where = conditions.length > 0 ? { AND: conditions } : {};

    /*
    |--------------------------------------------------------------------------
    | SORT
    |--------------------------------------------------------------------------
    */

    const allowedSortFields = [
      "id",
      "company",
      "vatNumber",
      "email",
      "phone",
      "website",
      "defaultCurrency",
      "defaultLanguage",
      "city",
      "state",
      "zip",
      "country",
      "active",
      "createdAt",
      "updatedAt",
    ];

    const sortField = allowedSortFields.includes(sort)
      ? sort
      : "id";

    const sortDirection = dir === "asc" ? "asc" : "desc";

    /*
    |--------------------------------------------------------------------------
    | TOTAL
    |--------------------------------------------------------------------------
    */

    const total = await prisma.customer.count({
      where,
    });

    /*
    |--------------------------------------------------------------------------
    | PAGINATION
    |--------------------------------------------------------------------------
    */

    const totalPages = Math.ceil(total / limit);

    const safePage =
      totalPages > 0 ? Math.min(page, totalPages) : 1;

    const skip = (safePage - 1) * limit;

    /*
    |--------------------------------------------------------------------------
    | GET CUSTOMERS
    |--------------------------------------------------------------------------
    */

    const customers = await prisma.customer.findMany({
      where,

      orderBy: {
        [sortField]: sortDirection,
      },

      skip,

      take: limit,
    });

    /*
    |--------------------------------------------------------------------------
    | GET COUNTRY NAMES
    |--------------------------------------------------------------------------
    */

    const countryIds = [
      ...new Set(
        customers
          .map((customer) => customer.country)
          .filter(Boolean),
      ),
    ];

    const countries = countryIds.length
      ? await prisma.country.findMany({
        where: {
          id: {
            in: countryIds,
          },
        },
        select: {
          id: true,
          name: true,
        },
      })
      : [];

    const countryMap = new Map(
      countries.map((country) => [
        country.id,
        country.name,
      ]),
    );

    /*
    |--------------------------------------------------------------------------
    | ADD COUNTRY NAME TO CUSTOMERS
    |--------------------------------------------------------------------------
    */

    const customerRowIds = customers.map((c) => c.id);
    const auditRows = customerRowIds.length
      ? await prisma.$queryRawUnsafe(
          `SELECT "id", "createby", "updateby", "updatedAt" FROM "Customer" WHERE "id" = ANY($1::text[])`,
          customerRowIds,
        )
      : [];
    const auditMap = new Map(auditRows.map((row) => [row.id, row]));

    const customersWithAudit = customers.map((customer) => {
      const audit = auditMap.get(customer.id);
      return {
        ...customer,
        createby: audit?.createby ?? null,
        updateby: audit?.updateby ?? null,
        updatedAt: audit?.updatedAt ?? null,
      };
    });

    const auditUserMap = await resolveAuditUserNames(customersWithAudit);

    const formattedCustomers = customersWithAudit.map((customer) => ({
      ...customer,
      createdByName: customer.createby
        ? auditUserMap.get(String(customer.createby)) || "-"
        : "-",
      updatedByName: customer.updateby
        ? auditUserMap.get(String(customer.updateby)) || "-"
        : "-",
      countryName:
        countryMap.get(customer.country) ||
        (customer.country && !/^[0-9a-f-]{36}$/i.test(customer.country)
          ? customer.country
          : "-"),
    }));

    /*
    |--------------------------------------------------------------------------
    | RESPONSE
    |--------------------------------------------------------------------------
    */

    return NextResponse.json({
      success: true,

      data: formattedCustomers,

      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
        hasNextPage: safePage < totalPages,
        hasPreviousPage: safePage > 1,
      },

      filters: {
        query,
        sort: sortField,
        sortOrder: sortDirection,
      },
    });
  } catch (error) {
    console.error("GET CUSTOMER ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to fetch customers.",
      },
      { status: 500 },
    );
  }
}

/*
|--------------------------------------------------------------------------
| PUT
|--------------------------------------------------------------------------
*/

/*
|--------------------------------------------------------------------------
| PUT - Update Customer and Linked User
|--------------------------------------------------------------------------
*/

export async function PUT(request) {
  try {
    const accessError = await checkMenuAccess("customers");

    if (accessError) {
      return accessError;
    }
    const { body, files } = await parseRequestData(request);

    const {
      isStructured,
      id,
      company,
      vat,
      email,
      contactEmail,
      phone,
      website,
      currency,
      defaultLanguage,
      address,
      city,
      state,
      zip,
      country,
      billingStreet,
      billingCity,
      billingState,
      billingZip,
      billingCountry,
      shippingStreet,
      shippingCity,
      shippingState,
      shippingZip,
      shippingCountry,
      groups,
      active,
      customFields,
      roleId,
      account,
      removeLogo,
      profileData,
    } = normalizeCustomerPayload(body);

    /*
    |--------------------------------------------------------------------------
    | Validation
    |--------------------------------------------------------------------------
    */

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message: "Customer ID is required.",
        },
        { status: 400 },
      );
    }

    if (!company || !String(company).trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Company is required.",
        },
        { status: 400 },
      );
    }

    if (
      isStructured &&
      (!String(profileData?.contact?.firstName || "").trim() ||
        !String(profileData?.contact?.lastName || "").trim())
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Primary contact first name and last name are required.",
        },
        { status: 400 },
      );
    }

    if (
      isStructured &&
      !String(profileData?.contact?.country || country || "").trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Primary contact country is required.",
        },
        { status: 400 },
      );
    }

    const normalizedCompanyEmail = email ? String(email).trim().toLowerCase() : "";
    const normalizedContactEmail = contactEmail
      ? String(contactEmail).trim().toLowerCase()
      : "";
    const normalizedAccountLoginEmail = account?.loginEmail
      ? String(account.loginEmail).trim().toLowerCase()
      : "";
    const loginEmail =
      (account?.create
        ? normalizedAccountLoginEmail || normalizedContactEmail || normalizedCompanyEmail
        : "") ||
      normalizedCompanyEmail ||
      normalizedContactEmail;

    const isMobileOtpAccount =
      Boolean(account?.create) && account?.loginMethod === "mobile_otp";

    if (
      isMobileOtpAccount &&
      !String(account?.loginMobile || profileData?.contact?.mobile || "").trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Primary contact mobile number is required for Mobile OTP login.",
        },
        { status: 400 },
      );
    }

    if (account?.create && !isMobileOtpAccount && !loginEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Contact email is required for login account.",
        },
        { status: 400 },
      );
    }

    if (
      account?.create &&
      !isMobileOtpAccount &&
      account?.password &&
      String(account.password).length < 8
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Password must be at least 8 characters.",
        },
        { status: 400 },
      );
    }

    if (!isStructured && !loginEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Email is required.",
        },
        { status: 400 },
      );
    }

    const customerId = String(id);

    const UUID_REGEX =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!UUID_REGEX.test(customerId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid customer ID.",
        },
        { status: 400 },
      );
    }

    const customerEmail = normalizedCompanyEmail || normalizedContactEmail || null;
    const customerCompany = String(company).trim();

    const isActive =
      typeof active === "boolean"
        ? active
        : parseBoolean(active, true);

    /*
    |--------------------------------------------------------------------------
    | Existing Customer
    |--------------------------------------------------------------------------
    */

    const existing = await prisma.customer.findUnique({
      where: {
        id: customerId,
      },
    });

    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          message: "Customer not found.",
        },
        { status: 404 },
      );
    }

    if (
      account?.create &&
      !isMobileOtpAccount &&
      !existing.userId &&
      (!account?.password || String(account.password).length < 8)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Password must be at least 8 characters.",
        },
        { status: 400 },
      );
    }

    /*
    |--------------------------------------------------------------------------
    | Custom Field Definitions
    |--------------------------------------------------------------------------
    */

    const fields = await getCustomerFieldDefinitions();

    const existingCustomFields = normalizeCustomFields(
      existing.customFields,
    );

    const submittedCustomFields = normalizeCustomFields(
      customFields,
    );

    /*
    |--------------------------------------------------------------------------
    | Merge Custom Fields
    |--------------------------------------------------------------------------
    */

    let finalCustomFields = {
      ...existingCustomFields,
      ...submittedCustomFields,
    };

    /*
    |--------------------------------------------------------------------------
    | Normalize Custom Field Types
    |--------------------------------------------------------------------------
    */

    fields.forEach((field) => {
      if (
        Object.prototype.hasOwnProperty.call(
          finalCustomFields,
          field.slug,
        )
      ) {
        finalCustomFields[field.slug] = normalizeCustomFieldValue(
          field,
          finalCustomFields[field.slug],
          existingCustomFields[field.slug] ?? "",
        );
      }
    });

    /*
    |--------------------------------------------------------------------------
    | Merge Structured Customer Profile & Handle Logo
    |--------------------------------------------------------------------------
    */

    const existingProfile =
      existingCustomFields._customerProfile &&
        typeof existingCustomFields._customerProfile === "object"
        ? existingCustomFields._customerProfile
        : {};

    if (profileData) {
      finalCustomFields._customerProfile = {
        ...existingProfile,
        ...profileData,
        additionalContacts: (profileData.additionalContacts || []).map(
          ({ _account, ...clean }) => clean
        ),
        roleCustomFields: {
          ...(existingProfile.roleCustomFields && typeof existingProfile.roleCustomFields === "object"
            ? existingProfile.roleCustomFields
            : {}),
          ...(profileData.roleCustomFields && typeof profileData.roleCustomFields === "object"
            ? profileData.roleCustomFields
            : {}),
        },
        logoUrl: removeLogo
          ? null
          : profileData.logoUrl ?? existingProfile.logoUrl ?? null,
      };
    } else if (existingCustomFields._customerProfile) {
      finalCustomFields._customerProfile = existingProfile;
    }

    if (removeLogo && existingProfile.logoUrl) {
      await deleteUploadedFile(existingProfile.logoUrl, customerId);
    }

    /*
    |--------------------------------------------------------------------------
    | Process Uploaded Custom Files & Logo
    |--------------------------------------------------------------------------
    */

    if (files.length > 0) {
      const logoUpload = files.find((item) => item.key === "logo");
      const roleCustomFieldFiles = files.filter((item) =>
        item.key.startsWith("roleCustomField_")
      );
      const customFieldFiles = files.filter(
        (item) => item.key !== "logo" && !item.key.startsWith("roleCustomField_")
      );

      if (customFieldFiles.length > 0) {
        finalCustomFields = await processCustomFieldUploads({
          customerId,
          fields,
          customFields: finalCustomFields,
          files: customFieldFiles,
          existingCustomFields,
        });
      }

      if (roleCustomFieldFiles.length > 0) {
        const roleFields = await getRoleFieldDefinitions();
        const nextRoleCustomFields = await processCustomFieldUploads({
          customerId,
          fields: roleFields,
          customFields: finalCustomFields._customerProfile?.roleCustomFields || {},
          files: roleCustomFieldFiles,
          existingCustomFields: existingProfile.roleCustomFields || {},
        });
        finalCustomFields._customerProfile = {
          ...(finalCustomFields._customerProfile || {}),
          roleCustomFields: nextRoleCustomFields,
        };
      }

      if (logoUpload) {
        if (existingProfile.logoUrl) {
          await deleteUploadedFile(existingProfile.logoUrl, customerId);
        }
        const logoUrl = await saveUploadedFile(logoUpload.file, customerId);
        if (logoUrl) {
          finalCustomFields._customerProfile = {
            ...(finalCustomFields._customerProfile || {}),
            logoUrl,
          };
        }
      }
    }

    /*
    |--------------------------------------------------------------------------
    | Resolve Role
    |--------------------------------------------------------------------------
    */

    let resolvedRoleId = null;

    if (roleId) {
      const selectedRole = await prisma.userRole.findUnique({
        where: { id: String(roleId) },
        select: { id: true },
      });
      resolvedRoleId = selectedRole?.id || null;
    }

    if (!resolvedRoleId) {
      const customerRole = await prisma.userRole.findUnique({
        where: { slug: "customer" },
        select: { id: true },
      });
      resolvedRoleId = customerRole?.id || null;
    }

    /*
    |--------------------------------------------------------------------------
    | Update User and Customer
    |--------------------------------------------------------------------------
    */

    if (isStructured && Array.isArray(profileData?.additionalContacts)) {
      for (let i = 0; i < profileData.additionalContacts.length; i += 1) {
        const ac = profileData.additionalContacts[i];
        const label = `Additional contact #${i + 1}`;
        if (!String(ac.firstName || "").trim() || !String(ac.lastName || "").trim()) {
          return NextResponse.json(
            { success: false, message: `${label}: first name and last name are required.` },
            { status: 400 },
          );
        }
        if (!String(ac.country || "").trim()) {
          return NextResponse.json(
            { success: false, message: `${label}: country is required.` },
            { status: 400 },
          );
        }
        if (ac._account?.create) {
          if (ac._account.loginMethod === "mobile_otp") {
            if (!String(ac._account.loginMobile || ac.mobile || "").trim()) {
              return NextResponse.json(
                { success: false, message: `${label}: mobile number is required for Mobile OTP login.` },
                { status: 400 },
              );
            }
          } else {
            if (!String(ac._account.loginEmail || ac.email || "").trim()) {
              return NextResponse.json(
                { success: false, message: `${label}: email is required for login account.` },
                { status: 400 },
              );
            }
            if (!ac.userId && (!ac._account.password || ac._account.password.length < 8)) {
              return NextResponse.json(
                { success: false, message: `${label}: password must be at least 8 characters.` },
                { status: 400 },
              );
            }
            if (ac._account.password && ac._account.password.length < 8) {
              return NextResponse.json(
                { success: false, message: `${label}: password must be at least 8 characters.` },
                { status: 400 },
              );
            }
          }
        }
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const currentUser = await getAuthenticatedUser();
      const currentUserId = currentUser?.id ? String(currentUser.id) : null;
      const now = new Date();
      let user = null;

      if (existing.userId) {
        user = await tx.user.findUnique({
          where: {
            id: existing.userId,
          },
        });
      }

      const existingProfile =
        existing.customFields &&
        typeof existing.customFields === "object" &&
        !Array.isArray(existing.customFields)
          ? existing.customFields._customerProfile
          : null;
      const resolvedEntityType =
        String(
          body?.entityType ||
            body?.customer?.entityType ||
            existingProfile?.entityType ||
            "customer",
        ).toLowerCase() === "vendor"
          ? "vendor"
          : "customer";
      const primaryContactRoleIds = Array.isArray(profileData?.contact?.roleIds)
        ? [...new Set(profileData.contact.roleIds.map(String).filter(Boolean))]
        : [];
      const primaryUserRoleId = primaryContactRoleIds[0] || resolvedRoleId;

      finalCustomFields._customerProfile = {
        ...(finalCustomFields._customerProfile || {}),
        entityType: resolvedEntityType,
      };

      if (user) {
        const nextEmail = loginEmail || user.email;
        const emailChanged =
          user.email.toLowerCase() !== nextEmail.toLowerCase();
        const userCountry = profileData?.contact?.country || country || null;
        const prevUserMeta =
          user.customFields &&
          typeof user.customFields === "object" &&
          !Array.isArray(user.customFields)
            ? user.customFields
            : {};

        user = await tx.user.update({
          where: {
            id: user.id,
          },

          data: {
            name: customerCompany,
            firstName: profileData?.contact?.firstName ?? user.firstName,
            lastName: profileData?.contact?.lastName ?? user.lastName,
            email: nextEmail,
            country: userCountry,
            ...(primaryUserRoleId && (primaryContactRoleIds.length > 0 || roleId)
              ? { roleId: primaryUserRoleId }
              : {}),
            customFields: {
              ...prevUserMeta,
              companyName: customerCompany,
              entityType: resolvedEntityType,
              contactRoleIds: primaryContactRoleIds,
            },
            ...(account?.create && account?.password
              ? { password: await bcrypt.hash(String(account.password), 12) }
              : {}),
            status: isActive ? "ACTIVE" : "INACTIVE",
            ...(emailChanged ? { emailVerifiedAt: null } : {}),
          },

          select: {
            id: true,
            email: true,
            name: true,
            firstName: true,
            lastName: true,
            country: true,
            roleId: true,
            status: true,
            emailVerifiedAt: true,
          },
        });
      } else if (loginEmail && primaryUserRoleId) {
        const rawPassword =
          account?.create && account?.password
            ? String(account.password)
            : "demo123";
        const userCountry = profileData?.contact?.country || country || null;

        user = await tx.user.create({
          data: {
            email: loginEmail,
            password: await bcrypt.hash(rawPassword, 12),
            name: customerCompany,
            firstName: profileData?.contact?.firstName || null,
            lastName: profileData?.contact?.lastName || null,
            country: userCountry,
            roleId: primaryUserRoleId,
            customFields: {
              companyName: customerCompany,
              entityType: resolvedEntityType,
              contactRoleIds: primaryContactRoleIds,
            },
            status: isActive ? "ACTIVE" : "INACTIVE",
            emailVerifiedAt: new Date(),
          },

          select: {
            id: true,
            email: true,
            name: true,
            firstName: true,
            lastName: true,
            country: true,
            roleId: true,
            status: true,
            emailVerifiedAt: true,
          },
        });
      }

      if (Array.isArray(profileData?.additionalContacts) && profileData.additionalContacts.length > 0) {
        const syncedContacts = await syncAdditionalContactUsers(tx, {
          additionalContacts: profileData.additionalContacts,
          resolvedRoleId,
          customerCompany,
          isActive,
          fallbackCountry: country || null,
          entityType: resolvedEntityType,
        });
        finalCustomFields._customerProfile = {
          ...(finalCustomFields._customerProfile || {}),
          additionalContacts: syncedContacts,
        };
      }

      const customer = await tx.customer.update({
        where: {
          id: customerId,
        },

        data: {
          userId: user ? user.id : existing.userId,
          company: customerCompany,
          vatNumber: vat ? String(vat).trim() : null,
          email: customerEmail,
          phone: phone ? String(phone).trim() : null,
          website: website ? String(website).trim() : null,
          defaultCurrency: currency || null,
          defaultLanguage: defaultLanguage || null,
          address: address ? String(address).trim() : null,
          city: city ? String(city).trim() : null,
          state: state ? String(state).trim() : null,
          zip: zip ? String(zip).trim() : null,
          country: country || null,
          billingStreet: billingStreet ? String(billingStreet).trim() : null,
          billingCity: billingCity ? String(billingCity).trim() : null,
          billingState: billingState ? String(billingState).trim() : null,
          billingZip: billingZip ? String(billingZip).trim() : null,
          billingCountry: billingCountry || null,
          shippingStreet: shippingStreet ? String(shippingStreet).trim() : null,
          shippingCity: shippingCity ? String(shippingCity).trim() : null,
          shippingState: shippingState ? String(shippingState).trim() : null,
          shippingZip: shippingZip ? String(shippingZip).trim() : null,
          shippingCountry: shippingCountry || null,
          groups: Array.isArray(groups) ? groups : parseMultiValue(groups),
          active: isActive,
          customFields: finalCustomFields,
        },
      });

      await tx.$executeRawUnsafe(
        `UPDATE "Customer" SET "updateby" = $1, "updatedAt" = $2 WHERE "id" = $3`,
        currentUserId,
        now,
        customerId,
      );

      return {
        customer: {
          ...customer,
          updateby: currentUserId,
          updatedAt: now,
        },
        user,
      };
    });

    /*
    |--------------------------------------------------------------------------
    | Response
    |--------------------------------------------------------------------------
    */

    return NextResponse.json({
      success: true,

      message: "Customer account updated successfully.",

      data: {
        ...result.customer,
        user: result.user,
      },
    });
  } catch (error) {
    console.error("UPDATE CUSTOMER ERROR:", error);

    if (error?.code === "P2002") {
      return NextResponse.json(
        {
          success: false,
          message: "This email address is already registered.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update customer.",
      },
      { status: 500 },
    );
  }
}

/*
|--------------------------------------------------------------------------
| PATCH - Single & Bulk Active / Inactive
|--------------------------------------------------------------------------
*/

export async function PATCH(request) {
  try {
    const accessError = await checkMenuAccess("customers");

    if (accessError) {
      return accessError;
    }
    const body = await request.json();

    const rawActive =
      typeof body.active === "boolean"
        ? body.active
        : typeof body.status === "boolean"
          ? body.status
          : null;

    if (rawActive === null) {
      return NextResponse.json(
        {
          success: false,
          message: "A valid active status (true or false) is required.",
        },
        { status: 400 },
      );
    }

    const rawIds = Array.isArray(body.ids)
      ? body.ids
      : body.id !== undefined && body.id !== null
        ? [body.id]
        : [];

    const UUID_REGEX =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const customerIds = [
      ...new Set(
        rawIds
          .map((value) => String(value).trim())
          .filter((id) => UUID_REGEX.test(id)),
      ),
    ];

    if (!customerIds.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one valid customer ID is required.",
        },
        { status: 400 },
      );
    }

    const existingCustomers = await prisma.customer.findMany({
      where: {
        id: {
          in: customerIds,
        },
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (!existingCustomers.length) {
      return NextResponse.json(
        {
          success: false,
          message: "No matching customers found.",
        },
        { status: 404 },
      );
    }

    const targetCustomerIds = existingCustomers.map((c) => c.id);
    const linkedUserIds = existingCustomers
      .map((c) => c.userId)
      .filter(Boolean);

    const updated = await prisma.$transaction(async (tx) => {
      const currentUser = await getAuthenticatedUser();
      const currentUserId = currentUser?.id ? String(currentUser.id) : null;
      const res = await tx.customer.updateMany({
        where: {
          id: {
            in: targetCustomerIds,
          },
        },
        data: {
          active: rawActive,
        },
      });

      await tx.$executeRawUnsafe(
        `UPDATE "Customer" SET "updateby" = $1, "updatedAt" = NOW() WHERE "id" = ANY($2::text[])`,
        currentUserId,
        targetCustomerIds,
      );

      if (linkedUserIds.length > 0) {
        await tx.user.updateMany({
          where: {
            id: {
              in: linkedUserIds,
            },
          },
          data: {
            status: rawActive ? "ACTIVE" : "INACTIVE",
          },
        });
      }

      return res;
    });

    return NextResponse.json({
      success: true,
      count: updated.count,
      message: `${updated.count} customer(s) marked ${rawActive ? "active" : "inactive"}.`,
    });
  } catch (error) {
    console.error("PATCH CUSTOMER STATUS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to update customer status.",
      },
      { status: 500 },
    );
  }
}

/*
|--------------------------------------------------------------------------
| DELETE - Single & Bulk Delete
|--------------------------------------------------------------------------
*/

export async function DELETE(request) {
  try {
    const accessError = await checkMenuAccess("customers");

    if (accessError) {
      return accessError;
    }

    const body = await request.json();

    const rawIds = Array.isArray(body.ids)
      ? body.ids
      : body.id !== undefined && body.id !== null
        ? [body.id]
        : [];

    const UUID_REGEX =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const customerIds = [
      ...new Set(
        rawIds
          .map((value) => String(value).trim())
          .filter((id) => UUID_REGEX.test(id)),
      ),
    ];

    if (!customerIds.length) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one valid customer ID is required.",
        },
        { status: 400 },
      );
    }

    const existingCustomers = await prisma.customer.findMany({
      where: {
        id: {
          in: customerIds,
        },
      },
    });

    if (!existingCustomers.length) {
      return NextResponse.json(
        {
          success: false,
          message: "Customer not found.",
        },
        { status: 404 },
      );
    }

    // Delete uploaded custom files & logos
    for (const existing of existingCustomers) {
      const customFields = normalizeCustomFields(existing.customFields);

      if (customFields?._customerProfile?.logoUrl) {
        await deleteUploadedFile(
          customFields._customerProfile.logoUrl,
          existing.id,
        );
      }

      for (const [key, value] of Object.entries(customFields)) {
        if (key === "_customerProfile") continue;

        if (Array.isArray(value)) {
          for (const item of value) {
            await deleteUploadedFile(item, existing.id);
          }
        } else if (typeof value === "string") {
          await deleteUploadedFile(value, existing.id);
        }
      }
    }

    const targetIds = existingCustomers.map((c) => c.id);
    const linkedUserIds = existingCustomers
      .map((c) => c.userId)
      .filter(Boolean);

    const deleted = await prisma.$transaction(async (tx) => {
      const res = await tx.customer.deleteMany({
        where: {
          id: {
            in: targetIds,
          },
        },
      });

      if (linkedUserIds.length > 0) {
        await tx.user.updateMany({
          where: {
            id: {
              in: linkedUserIds,
            },
          },
          data: {
            isTrashed: true,
          },
        });
      }

      return res;
    });

    return NextResponse.json({
      success: true,
      count: deleted.count,
      message:
        deleted.count === 1
          ? "Customer deleted successfully."
          : `${deleted.count} customers deleted successfully.`,
    });
  } catch (error) {
    console.error("DELETE CUSTOMER ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: error?.message || "Failed to delete customer.",
      },
      { status: 500 },
    );
  }
}
