import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcrypt";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { checkMenuAccess } from "@/lib/module-access";
import { string } from "zod";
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
    const contact = body.contact && typeof body.contact === "object" ? body.contact : null;
    const account = body.account && typeof body.account === "object" ? body.account : { create: false };
    const addresses = Array.isArray(body.addresses) ? body.addresses : [];

    const firstBuy = addresses.find((a) => String(a?.type || "").toUpperCase() === "BUY");
    const firstSupply = addresses.find((a) => String(a?.type || "").toUpperCase() === "SUPPLY");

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
      currency: c.defaultCurrency ?? c.currency ?? null,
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
      roleId: c.roleId || null,
      account,
      removeLogo: Boolean(body.removeLogo),
      profileData: {
        ...(c.logoUrl ? { logoUrl: c.logoUrl } : {}),
        roleId: c.roleId || null,
        source: c.source || null,
        landline: c.landline || null,
        mobileNumbers,
        whatsappNumbers: Array.isArray(c.whatsappNumbers) ? c.whatsappNumbers : [],
        whatsappSameAsMobile: Boolean(c.whatsappSameAsMobile),
        contact,
        addresses,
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

    const normalizedCompanyEmail = email ? String(email).trim().toLowerCase() : "";
    const normalizedContactEmail = contactEmail
      ? String(contactEmail).trim().toLowerCase()
      : "";
    const loginEmail =
      (account?.create ? normalizedContactEmail || normalizedCompanyEmail : "") ||
      normalizedCompanyEmail ||
      normalizedContactEmail;

    if (account?.create && !loginEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Contact email is required to create a login account.",
        },
        { status: 400 },
      );
    }

    if (account?.create && (!account?.password || String(account.password).length < 8)) {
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

    if (profileData) {
      finalCustomFields._customerProfile = profileData;
    }

    /*
    |--------------------------------------------------------------------------
    | Create User First (when login email exists), Then Customer
    |--------------------------------------------------------------------------
    */

    const result = await prisma.$transaction(async (tx) => {
      let user = null;

      if (loginEmail) {
        const rawPassword =
          account?.create && account?.password
            ? String(account.password)
            : "demo123";

        user = await tx.user.create({
          data: {
            email: loginEmail,
            name: customerCompany,
            firstName: profileData?.contact?.firstName || null,
            lastName: profileData?.contact?.lastName || null,
            country: country || null,
            roleId: resolvedRoleId,
            password: await bcrypt.hash(rawPassword, 12),
            status: isActive ? "ACTIVE" : "INACTIVE",
            emailVerifiedAt: new Date(),
          },
          select: {
            id: true,
            email: true,
            name: true,
            roleId: true,
            status: true,
          },
        });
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

      return {
        user,
        customer,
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
      const customFieldFiles = files.filter((item) => item.key !== "logo");

      if (customFieldFiles.length > 0) {
        finalCustomFields = await processCustomFieldUploads({
          customerId: customer.id,
          fields,
          customFields: finalCustomFields,
          files: customFieldFiles,
          existingCustomFields: {},
        });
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

      /*
      |--------------------------------------------------------------------------
      | GET COUNTRY NAME
      |--------------------------------------------------------------------------
      */

      const country = customer.country
        ? await prisma.country.findUnique({
          where: {
            id: customer.country,
          },
          select: {
            id: true,
            name: true,
          },
        })
        : null;

      const countryName =
        country?.name ||
        (customer.country && !/^[0-9a-f-]{36}$/i.test(customer.country)
          ? customer.country
          : "-");

      /*
      |--------------------------------------------------------------------------
      | CUSTOM FIELD DEFINITIONS
      |--------------------------------------------------------------------------
      */

      const fields = await getCustomerFieldDefinitions();
      const rawCustomFields = normalizeCustomFields(customer.customFields);

      const customFieldValues = buildCustomFieldValues(
        fields,
        rawCustomFields,
      );

      return NextResponse.json({
        success: true,

        data: {
          ...customer,
          countryName,
          profile: rawCustomFields._customerProfile || null,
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

    const where = {
      ...(query ? { OR: searchConditions } : {}),
      ...(status === "active"
        ? { active: true }
        : status === "inactive"
          ? { active: false }
          : {}),
    };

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

    const formattedCustomers = customers.map((customer) => ({
      ...customer,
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

    const normalizedCompanyEmail = email ? String(email).trim().toLowerCase() : "";
    const normalizedContactEmail = contactEmail
      ? String(contactEmail).trim().toLowerCase()
      : "";
    const loginEmail =
      (account?.create ? normalizedContactEmail || normalizedCompanyEmail : "") ||
      normalizedCompanyEmail ||
      normalizedContactEmail;

    if (account?.create && !loginEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Contact email is required for login account.",
        },
        { status: 400 },
      );
    }

    if (account?.create && account?.password && String(account.password).length < 8) {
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

    if (account?.create && !existing.userId && (!account?.password || String(account.password).length < 8)) {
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
      const customFieldFiles = files.filter((item) => item.key !== "logo");

      if (customFieldFiles.length > 0) {
        finalCustomFields = await processCustomFieldUploads({
          customerId,
          fields,
          customFields: finalCustomFields,
          files: customFieldFiles,
          existingCustomFields,
        });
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

    const result = await prisma.$transaction(async (tx) => {
      let user = null;

      if (existing.userId) {
        user = await tx.user.findUnique({
          where: {
            id: existing.userId,
          },
        });
      }

      if (user) {
        const nextEmail = loginEmail || user.email;
        const emailChanged =
          user.email.toLowerCase() !== nextEmail.toLowerCase();

        user = await tx.user.update({
          where: {
            id: user.id,
          },

          data: {
            name: customerCompany,
            firstName: profileData?.contact?.firstName ?? user.firstName,
            lastName: profileData?.contact?.lastName ?? user.lastName,
            email: nextEmail,
            country: country || null,
            ...(resolvedRoleId && roleId ? { roleId: resolvedRoleId } : {}),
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
            roleId: true,
            status: true,
            emailVerifiedAt: true,
          },
        });
      } else if (loginEmail && resolvedRoleId) {
        const rawPassword =
          account?.create && account?.password
            ? String(account.password)
            : "demo123";

        user = await tx.user.create({
          data: {
            email: loginEmail,
            password: await bcrypt.hash(rawPassword, 12),
            name: customerCompany,
            firstName: profileData?.contact?.firstName || null,
            lastName: profileData?.contact?.lastName || null,
            country: country || null,
            roleId: resolvedRoleId,
            status: isActive ? "ACTIVE" : "INACTIVE",
            emailVerifiedAt: new Date(),
          },

          select: {
            id: true,
            email: true,
            name: true,
            roleId: true,
            status: true,
            emailVerifiedAt: true,
          },
        });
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

      return {
        customer,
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
