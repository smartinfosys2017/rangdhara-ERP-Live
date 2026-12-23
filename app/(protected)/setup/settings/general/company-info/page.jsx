"use client";

import { useEffect, useState, useRef } from "react";
import { RiCheckboxCircleFill, RiErrorWarningFill } from "@remixicon/react";
import { LoaderCircleIcon, Plus, Minus, X } from "lucide-react";
import { toast } from "sonner";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertIcon, AlertTitle } from "@/components/ui/alert";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { MultiSelect } from "@/components/ui/multi-select";
import { SelectSearch } from "@/components/ui/select-search";
import { toAbsoluteUrl } from "@/lib/helpers";
import CompanyCustomFields, {
  validateRequiredCustomFields,
} from "../../custom-fields/import-custom-fields";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Checkbox } from "@/components/ui/checkbox";

const DEFAULT_COMPANY_INFORMATION_FORMAT =
  "[{company_name}] [{address}], [{city}], [{state}], [{zip_code}], [{country_code}], [{phone}], [{vat_number}], [{vat_number_with_label}]";

const FILE_TYPES = [
  "file",
  "image",
  "multi_file",
  "multi_image",
  "multi_attachment",
];

const MULTIPLE_FILE_TYPES = ["multi_file", "multi_image", "multi_attachment"];
function parseSettingJSON(value, fallback) {
  if (!value) return fallback;

  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;

    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}
export default function CompanyInfoPage() {
  const [companyName, setCompanyName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [phone, setPhone] = useState("");
  const [vatNumber, setVatNumber] = useState("");
  const [contactPersons, setContactPersons] = useState([
    { name: "", department: "", designation: "" },
  ]);

  const [emailAddresses, setEmailAddresses] = useState([
    { email: "", isDefault: true },
  ]);

  const [ccEmails, setCcEmails] = useState([{ email: "", selected: false }]);

  const [country, setCountry] = useState("India");
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");

  const [mobileNumbers, setMobileNumbers] = useState([
    { countryCode: "+91", number: "", isDefault: true },
  ]);

  const [whatsappNumbers, setWhatsappNumbers] = useState([
    { countryCode: "+91", number: "", isDefault: true },
  ]);

  const [whatsappSameAsMobile, setWhatsappSameAsMobile] = useState(false);

  const [gstNumber, setGstNumber] = useState("");
  const [backendWebsiteUrl, setBackendWebsiteUrl] = useState("");
  const [frontendWebsiteUrl, setFrontendWebsiteUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [companyInformationFormat, setCompanyInformationFormat] = useState(
    DEFAULT_COMPANY_INFORMATION_FORMAT,
  );
  // Custom fields
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState([]);
  const [customFields, setCustomFields] = useState([]);
  const [customFieldValues, setCustomFieldValues] = useState({});
  const [customFieldsReady, setCustomFieldsReady] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [countries, setCountries] = useState([]);

  const [dropdownLoading, setDropdownLoading] = useState({
    departments: false,
    designations: false,
    countries: false,
  });
  useEffect(() => {
    loadCompanyDropdowns();
    loadCompanyInfo();
  }, []);
  useEffect(() => {
    if (!whatsappSameAsMobile) return;

    setWhatsappNumbers(
      mobileNumbers.map((item) => ({
        ...item,
        isDefault: Boolean(item.isDefault),
      }))
    );
  }, [mobileNumbers, whatsappSameAsMobile]);
  const showSuccessToast = (message) => {
    toast.custom(
      () => (
        <Alert variant="mono" icon="success">
          <AlertIcon>
            <RiCheckboxCircleFill />
          </AlertIcon>
          <AlertTitle>{message}</AlertTitle>
        </Alert>
      ),
      {
        position: "top-center",
      },
    );
  };

  const showErrorToast = (message) => {
    toast.custom(
      (t) => (
        <Alert
          variant="mono"
          icon="destructive"
          close={true}
          onClose={() => {
            toast.dismiss(t);
          }}
        >
          <AlertIcon>
            <RiErrorWarningFill />
          </AlertIcon>
          <AlertTitle>{message}</AlertTitle>
        </Alert>
      ),
      {
        position: "top-center",
      },
    );
  };
  const getApiList = (result) => {
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.data)) return result.data;
    if (Array.isArray(result?.data?.data)) return result.data.data;
    if (Array.isArray(result?.results)) return result.results;

    return [];
  };

  const loadCompanyDropdowns = async () => {
    setDropdownLoading({
      departments: true,
      designations: true,
      countries: true,
    });

    try {
      const [departmentResponse, designationResponse, countryResponse] =
        await Promise.all([
          fetch("/api/hr/departments?limit=100&sort=name&dir=asc"),
          fetch("/api/hr/Position?limit=100&sort=name&dir=asc"),
          fetch("/api/countries?page=1&limit=100&sort=name&dir=asc"),
        ]);

      if (
        !departmentResponse.ok ||
        !designationResponse.ok ||
        !countryResponse.ok
      ) {
        throw new Error("Failed to load company dropdown options.");
      }

      const [departmentResult, designationResult, countryResult] =
        await Promise.all([
          departmentResponse.json(),
          designationResponse.json(),
          countryResponse.json(),
        ]);

      setDepartments(getApiList(departmentResult));
      setDesignations(getApiList(designationResult));
      setCountries(getApiList(countryResult));
    } catch (error) {
      console.error("Company dropdown loading error:", error);
      showErrorToast(error.message || "Failed to load dropdown options.");
    } finally {
      setDropdownLoading({
        departments: false,
        designations: false,
        countries: false,
      });
    }
  };
  const getDefaultFieldValue = (field) => {
    const type = field.type || "input";

    if (type === "checkbox") {
      if (field.options) {
        if (field.defaultValue && typeof field.defaultValue === "string") {
          try {
            if (field.defaultValue.startsWith("[")) {
              const parsed = JSON.parse(field.defaultValue);

              if (Array.isArray(parsed)) {
                return parsed;
              }
            }
          } catch {
            return field.defaultValue
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean);
          }

          return field.defaultValue
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean);
        }

        return [];
      }

      return (
        field.defaultValue === true ||
        field.defaultValue === "true" ||
        field.defaultValue === "1"
      );
    }

    if (type === "multiselect") {
      if (Array.isArray(field.defaultValue)) {
        return field.defaultValue;
      }

      if (field.defaultValue) {
        return String(field.defaultValue)
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      }

      return [];
    }

    if (FILE_TYPES.includes(type)) {
      if (MULTIPLE_FILE_TYPES.includes(type)) {
        if (Array.isArray(field.defaultValue)) {
          return field.defaultValue;
        }

        if (field.defaultValue) {
          if (typeof field.defaultValue === "string") {
            try {
              const parsed = JSON.parse(field.defaultValue);

              if (Array.isArray(parsed)) {
                return parsed;
              }

              if (parsed && typeof parsed === "object") {
                return [parsed];
              }
            } catch {
              return [
                {
                  path: field.defaultValue,
                  url: field.defaultValue,
                },
              ];
            }
          }

          if (typeof field.defaultValue === "object") {
            return [field.defaultValue];
          }
        }

        return [];
      }

      return field.defaultValue || "";
    }

    return field.defaultValue ?? "";
  };

  const loadCompanyInfo = async () => {
    try {
      setLoading(true);

      const companyResponse = await fetch("/api/settings/general/company", {
        cache: "no-store",
      });

      const companyResult = await companyResponse.json();

      if (companyResult.success) {
        const data = companyResult.data || {};

        setCompanyName(data.company_name || "");
        setAddress(data.address || "");
        setCity(data.city || "");
        setState(data.state || "");
        setCountryCode(data.country_code || "");
        setZipCode(data.zip_code || "");
        setPhone(data.phone || "");
        setVatNumber(data.vat_number || "");
        setContactPersons(
          parseSettingJSON(data.contact_persons, [
            { name: "", department: "", designation: "" },
          ]),
        );

        setEmailAddresses(
          parseSettingJSON(data.email_addresses, [
            { email: "", isDefault: true },
          ]),
        );

        setCcEmails(
          parseSettingJSON(data.cc_emails, [{ email: "", selected: false }]),
        );

        setCountry(data.country || "India");
        setTimeZone(data.time_zone || "Asia/Kolkata");

        setMobileNumbers(
          parseSettingJSON(data.mobile_numbers, [
            { countryCode: "+91", number: "", isDefault: true },
          ]),
        );

        setWhatsappNumbers(
          parseSettingJSON(data.whatsapp_numbers, [
            { countryCode: "+91", number: "", isDefault: true },
          ]),
        );

        setWhatsappSameAsMobile(data.whatsapp_same_as_mobile === "true");

        setGstNumber(data.gst_number || "");
        setBackendWebsiteUrl(data.backend_website_url || "");
        setFrontendWebsiteUrl(data.frontend_website_url || "");
        setWebsiteUrl(data.website_url || "");
        setCompanyInformationFormat(
          data.company_information_format || DEFAULT_COMPANY_INFORMATION_FORMAT,
        );

        if (
          data.custom_field_values &&
          Object.keys(data.custom_field_values).length > 0
        ) {
          setCustomFieldValues(data.custom_field_values);
        } else if (data.custom_fields && Array.isArray(data.custom_fields)) {
          const defaultValues = {};

          data.custom_fields.forEach((field) => {
            if (!field.slug) {
              return;
            }

            defaultValues[field.slug] = getDefaultFieldValue(field);
          });

          setCustomFieldValues(defaultValues);
        }
      }

      const fieldsResponse = await fetch("/api/custom_fields?fieldto=company", {
        cache: "no-store",
      });

      const fieldsResult = await fieldsResponse.json();

      if (fieldsResponse.ok && fieldsResult.success) {
        const fields = fieldsResult.data || [];

        const companyFields = fields
          .filter((field) => field.fieldto === "company")
          .sort(
            (a, b) => Number(a.fieldOrder || 0) - Number(b.fieldOrder || 0),
          );

        setCustomFields(companyFields);

        setCustomFieldValues((previous) => {
          const values = {
            ...previous,
          };

          companyFields.forEach((field) => {
            if (values[field.slug] !== undefined) {
              return;
            }

            values[field.slug] = getDefaultFieldValue(field);
          });

          return values;
        });
      }
    } catch (error) {
      console.error("Failed to load company information:", error);

      showErrorToast(error?.message || "Failed to load company information.");
    } finally {
      setLoading(false);
    }
  };

  const createCompanyInfoNotification = async () => {
    try {
      const notificationResponse = await fetch("/api/notifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          module: "company_information",
          action: "updated",
          title: "Company Information Updated",
          message: "Company information has been updated successfully.",
          entityType: "company",
          entityName: companyName || "Company Information",
        }),
      });

      const notificationResult = await notificationResponse.json();

      if (!notificationResponse.ok || !notificationResult.success) {
        throw new Error(
          notificationResult?.message ||
          notificationResult?.error ||
          "Failed to create notification.",
        );
      }

      // Refresh notification list and unread count
      window.dispatchEvent(new CustomEvent("notifications-refresh"));
    } catch (error) {
      // Notification failure should NOT make the company save fail
      console.error("[COMPANY INFORMATION NOTIFICATION ERROR]", error);
    }
  };
  const updateRow = (setter, rows, index, key, value) => {
    setter(
      rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );
  };

  const addRow = (setter, rows, emptyRow) => {
    setter([...rows, { ...emptyRow }]);
  };

  const removeRow = (setter, rows, index, emptyRow) => {
    const updated = rows.filter((_, i) => i !== index);
    setter(updated.length ? updated : [{ ...emptyRow }]);
  };

  const setDefaultRow = (setter, rows, index) => {
    setter(
      rows.map((row, i) => ({
        ...row,
        isDefault: i === index,
      })),
    );
  };

  const addEmailRow = () => {
    setEmailAddresses((previous) => [
      ...previous,
      { email: "", isDefault: false },
    ]);

    setCcEmails((previous) => [...previous, { email: "", selected: false }]);
  };

  const removeEmailRow = (index) => {
    const updatedEmails = emailAddresses.filter((_, i) => i !== index);

    const updatedCC = ccEmails.filter((_, i) => i !== index);

    if (updatedEmails.length === 0) {
      setEmailAddresses([{ email: "", isDefault: true }]);
      setCcEmails([{ email: "", selected: false }]);
      return;
    }

    if (emailAddresses[index]?.isDefault) {
      updatedEmails[0] = {
        ...updatedEmails[0],
        isDefault: true,
      };

      updatedCC[0] = {
        ...updatedCC[0],
        selected: false,
      };
    }

    setEmailAddresses(updatedEmails);
    setCcEmails(updatedCC);
  };

  const removeDefaultRow = (setter, rows, index, emptyRow) => {
    const updated = rows.filter((_, i) => i !== index);

    if (updated.length === 0) {
      setter([{ ...emptyRow }]);
      return;
    }

    if (rows[index]?.isDefault) {
      updated[0] = {
        ...updated[0],
        isDefault: true,
      };
    }

    setter(updated);
  };

  const companyInfoEditorRef = useRef(null);

  const availableVariables = [
    { label: "Company Name", value: "{{company_name}}" },
    { label: "Contact Person", value: "{{contact_person}}" },
    { label: "Contact Department", value: "{{contact_department}}" },
    { label: "Contact Designation", value: "{{contact_designation}}" },
    { label: "Email Address", value: "{{email_address}}" },
    { label: "CC Email", value: "{{cc_email}}" },
    { label: "Address", value: "{{address}}" },
    { label: "City", value: "{{city}}" },
    { label: "State", value: "{{state}}" },
    { label: "Country", value: "{{country}}" },
    { label: "Time Zone", value: "{{timezone}}" },
    { label: "Default Mobile Number", value: "{{mobile_number}}" },
    { label: "WhatsApp Number", value: "{{whatsapp_number}}" },
    { label: "GST Number", value: "{{gst_number}}" },
    { label: "Backend Website URL", value: "{{backend_website_url}}" },
    { label: "Frontend Website URL", value: "{{frontend_website_url}}" },
    { label: "Website URL", value: "{{website_url}}" },
  ];

  const insertCompanyVariable = (variable) => {
    const textarea = companyInfoEditorRef.current;

    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    const currentValue = companyInformationFormat;

    const updatedValue =
      currentValue.substring(0, start) +
      variable +
      currentValue.substring(end);

    setCompanyInformationFormat(updatedValue);

    requestAnimationFrame(() => {
      textarea.focus();

      const newCursorPosition = start + variable.length;

      textarea.setSelectionRange(newCursorPosition, newCursorPosition);
    });
  };
  const validateContactPersons = () => {
    const validContacts = contactPersons.filter(
      (person) => person.name?.trim()
    );

    if (validContacts.length === 0) {
      showErrorToast("At least one Contact Person is required.");
      return false;
    }

    return true;
  };
  const handleSave = async () => {
    if (!validateContactPersons()) {
      return;
    }

    if (!validateRequiredCustomFields()) {
      return;
    }

    try {
      setSaving(true);

      const formData = new FormData();

      formData.append("companyName", companyName || "");

      formData.append("address", address || "");

      formData.append("city", city || "");

      formData.append("state", state || "");

      formData.append("countryCode", countryCode || "");

      formData.append("zipCode", zipCode || "");

      formData.append("phone", phone || "");

      formData.append("vatNumber", vatNumber || "");

      formData.append(
        "companyInformationFormat",
        companyInformationFormat || "",
      );

      formData.append("contactPersons", JSON.stringify(contactPersons));

      formData.append("emailAddresses", JSON.stringify(emailAddresses));

      formData.append("ccEmails", JSON.stringify(ccEmails));

      formData.append("country", country);
      formData.append("timeZone", timeZone);

      formData.append("mobileNumbers", JSON.stringify(mobileNumbers));

      formData.append(
        "whatsappNumbers",
        JSON.stringify(whatsappSameAsMobile ? mobileNumbers : whatsappNumbers),
      );

      formData.append("whatsappSameAsMobile", String(whatsappSameAsMobile));

      formData.append("gstNumber", gstNumber);
      formData.append("backendWebsiteUrl", backendWebsiteUrl);
      formData.append("frontendWebsiteUrl", frontendWebsiteUrl);
      formData.append("websiteUrl", websiteUrl);
      const customFieldData = {};

      Object.entries(customFieldValues || {}).forEach(([slug, value]) => {
        if (value instanceof File) {
          formData.append(`customFile_${slug}`, value, value.name);

          customFieldData[slug] = {
            type: "file",
            isFile: true,
            count: 1,
          };

          return;
        }

        if (Array.isArray(value)) {
          const fileItems = value.filter((item) => item instanceof File);

          const existingItems = value.filter((item) => !(item instanceof File));

          if (fileItems.length > 0) {
            fileItems.forEach((file) => {
              formData.append(`customFile_${slug}`, file, file.name);
            });

            customFieldData[slug] = {
              type:
                fileItems.length > 1 || existingItems.length > 0
                  ? "multi_file"
                  : "file",
              isFile: true,
              count: fileItems.length,
              existingCount: existingItems.length,
            };

            return;
          }

          customFieldData[slug] = value;
          return;
        }

        customFieldData[slug] = value ?? "";
      });

      formData.append("customFields", JSON.stringify(customFieldData));

      console.log("========== CUSTOM FIELD JSON ==========");

      console.log(customFieldData);

      console.log("========== FORMDATA ==========");

      for (const [key, value] of formData.entries()) {
        if (value instanceof File) {
          console.log(key, {
            name: value.name,
            type: value.type,
            size: value.size,
          });
        } else {
          console.log(key, value);
        }
      }

      const response = await fetch("/api/settings/general/company", {
        method: "POST",
        body: formData,
      });

      const result = await response.json();

      console.log("SAVE RESPONSE:", result);

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Failed to save company information.",
        );
      }
      await loadCompanyInfo();
      await createCompanyInfoNotification();
      showSuccessToast("Company information saved successfully");
    } catch (error) {
      console.error("Company save error:", error);

      showErrorToast(
        error?.message || "Something went wrong while saving settings.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader className="border-b border-border">
          <CardTitle>Company Information</CardTitle>
        </CardHeader>

        <CardContent className="py-12">
          <div className="flex min-h-40 items-center justify-center">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-5 animate-spin" />
              Loading company information...
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <CardTitle>Company Information</CardTitle>
      </CardHeader>

      <CardContent className="py-12">
        <div className="mx-auto space-y-6 lg:max-w-[1024px]">
          <Alert>
            <AlertIcon>
              <RiCheckboxCircleFill />
            </AlertIcon>

            <AlertTitle>Keep your company information up to date</AlertTitle>
          </Alert>

          <div className="grid gap-5">
            <CompanyField label="Company Name" required>
              <Input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Company Name"
              />
            </CompanyField>
            {/* Contact Persons */}
            <CompanyField label="Contact Person(s)" required>
              <div className="space-y-3">
                {contactPersons.map((person, index) => (
                  <div
                    key={index}
                    className="grid gap-2 rounded-lg border p-3 md:grid-cols-[1fr_1fr_1fr_auto_auto]"
                  >
                    <Input
                      value={person.name}
                      placeholder="Contact Name"
                      onChange={(e) =>
                        updateRow(
                          setContactPersons,
                          contactPersons,
                          index,
                          "name",
                          e.target.value,
                        )
                      }
                    />

                    <SelectSearch
                      value={person.department}
                      onValueChange={(value) =>
                        updateRow(
                          setContactPersons,
                          contactPersons,
                          index,
                          "department",
                          value
                        )
                      }
                      options={departments.map((department) => ({
                        label: department.name,
                        value: String(department.name),
                      }))}
                      placeholder="Select Department"
                    />

                    <SelectSearch
                      value={person.designation}
                      onValueChange={(value) =>
                        updateRow(
                          setContactPersons,
                          contactPersons,
                          index,
                          "designation",
                          value
                        )
                      }
                      options={designations.map((position) => ({
                        label: position.positionName,
                        value: String(position.positionName),
                      }))}
                      placeholder="Select Designation"
                    />

                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      className="size-9"
                      title="Remove Contact Person"
                      onClick={() =>
                        removeRow(setContactPersons, contactPersons, index, {
                          name: "",
                          department: "",
                          designation: "",
                        })
                      }
                    >
                      <X className="size-4" />
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-9"
                      title="Add Contact Person"
                      onClick={() =>
                        addRow(setContactPersons, contactPersons, {
                          name: "",
                          department: "",
                          designation: "",
                        })
                      }
                    >
                      <Plus className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </CompanyField>
            <CompanyField label="Address" required>
              <Input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Address"
              />
            </CompanyField>

            <CompanyField label="City" required>
              <Input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
              />
            </CompanyField>

            <CompanyField label="State" required>
              <Input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="State"
              />
            </CompanyField>

            {/* Email Addresses & CC Mai l */}
            <CompanyField label="Email Addresses" required>
              <div className="space-y-3">
                <RadioGroup
                  value={String(
                    emailAddresses.findIndex((item) => item.isDefault),
                  )}
                  onValueChange={(value) => {
                    const selectedIndex = Number(value);

                    setEmailAddresses((previous) =>
                      previous.map((item, index) => ({
                        ...item,
                        isDefault: index === selectedIndex,
                      })),
                    );

                    setCcEmails((previous) =>
                      previous.map((item, index) => ({
                        ...item,
                        selected:
                          index === selectedIndex ? false : item.selected,
                      })),
                    );
                  }}
                  className="space-y-2"
                >
                  {emailAddresses.map((item, index) => {
                    const isDefault = Boolean(item.isDefault);

                    return (
                      <div
                        key={index}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <Input
                          type="email"
                          value={item.email}
                          placeholder="Email Address"
                          className="min-w-[180px] flex-1"
                          onChange={(e) => {
                            const value = e.target.value;

                            updateRow(
                              setEmailAddresses,
                              emailAddresses,
                              index,
                              "email",
                              value,
                            );

                            updateRow(
                              setCcEmails,
                              ccEmails,
                              index,
                              "email",
                              value,
                            );
                          }}
                        />

                        {/* Default Radio */}
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <RadioGroupItem
                            value={String(index)}
                            id={`company-email-${index}`}
                          />

                          <Label
                            htmlFor={`company-email-${index}`}
                            className="cursor-pointer text-xs"
                          >
                            Default
                          </Label>
                        </div>

                        {/* CC Checkbox */}
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <Checkbox
                            id={`company-email-cc-${index}`}
                            checked={
                              !isDefault && Boolean(ccEmails[index]?.selected)
                            }
                            disabled={isDefault}
                            onCheckedChange={(checked) =>
                              updateRow(
                                setCcEmails,
                                ccEmails,
                                index,
                                "selected",
                                Boolean(checked),
                              )
                            }
                          />

                          <Label
                            htmlFor={`company-email-cc-${index}`}
                            className={`text-xs ${isDefault
                              ? "text-muted-foreground"
                              : "cursor-pointer"
                              }`}
                          >
                            CC
                          </Label>
                        </div>

                        {/* Remove */}
                        <Button
                          type="button"
                          variant="destructive"
                          size="icon"
                          className="size-9"
                          title="Remove Email"
                          onClick={() => removeEmailRow(index)}
                        >
                          <X className="size-4" />
                        </Button>

                        {/* Add */}
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-9"
                          title="Add Email"
                          onClick={addEmailRow}
                        >
                          <Plus className="size-4" />
                        </Button>
                      </div>
                    );
                  })}
                </RadioGroup>
              </div>
            </CompanyField>

            {/* Country */}
            <CompanyField label="Country" required>
              <Select value={country} onValueChange={setCountry}>
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      dropdownLoading.countries
                        ? "Loading countries..."
                        : "Select Country"
                    }
                  />
                </SelectTrigger>

                <SelectContent>
                  {countries.map((item) => (
                    <SelectItem key={item.id} value={String(item.name)}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CompanyField>

            <CompanyField label="Zip Code" required>
              <Input
                type="text"
                value={zipCode}
                onChange={(e) => setZipCode(e.target.value)}
                placeholder="Zip Code"
              />
            </CompanyField>

            {/* Time Zone */}
            <CompanyField label="Time Zone">
              <SelectSearch
                value={timeZone}
                onValueChange={setTimeZone}
                options={[
                  {
                    label: "India Standard Time (Asia/Kolkata)",
                    value: "Asia/Kolkata",
                  },
                  {
                    label: "Gulf Standard Time (Asia/Dubai)",
                    value: "Asia/Dubai",
                  },
                  {
                    label: "United Kingdom (Europe/London)",
                    value: "Europe/London",
                  },
                  {
                    label: "Eastern Time (America/New_York)",
                    value: "America/New_York",
                  },
                  {
                    label: "Pacific Time (America/Los_Angeles)",
                    value: "America/Los_Angeles",
                  },
                  {
                    label: "Australia (Australia/Sydney)",
                    value: "Australia/Sydney",
                  },
                  {
                    label: "Singapore (Asia/Singapore)",
                    value: "Asia/Singapore",
                  },
                  {
                    label: "UTC",
                    value: "UTC",
                  },
                ]}
                placeholder="Select Time Zone"
              />
            </CompanyField>

            {/* Mobile Numbers */}
            <CompanyField label="Mobile Number">
              <div className="space-y-3">
                <RadioGroup
                  value={String(mobileNumbers.findIndex((item) => item.isDefault))}
                  onValueChange={(value) =>
                    setDefaultRow(setMobileNumbers, mobileNumbers, Number(value))
                  }
                  className="space-y-2"
                >
                  {mobileNumbers.map((item, index) => (
                    <div key={index} className="flex items-center gap-2 w-full">
                      <SelectSearch
                        className="w-[200px] shrink-0"
                        value={item.countryCode}
                        onValueChange={(value) =>
                          updateRow(
                            setMobileNumbers,
                            mobileNumbers,
                            index,
                            "countryCode",
                            value
                          )
                        }
                        options={countries
                          .filter((country) => country.phoneCode)
                          .map((country) => ({
                            label: `${country.phoneCode} (${country.name})`,
                            value: String(country.phoneCode),
                          }))}
                        placeholder="Select Code"
                      />

                      <Input
                        type="tel"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        className="min-w-0 flex-1"
                        value={item.number}
                        placeholder="Mobile Number"
                        onChange={(e) =>
                          updateRow(
                            setMobileNumbers,
                            mobileNumbers,
                            index,
                            "number",
                            e.target.value.replace(/\D/g, "")
                          )
                        }
                      />

                      <div className="flex items-center gap-1.5 shrink-0">
                        <RadioGroupItem
                          value={String(index)}
                          id={`company-mobile-${index}`}
                        />
                        <Label
                          htmlFor={`company-mobile-${index}`}
                          className="cursor-pointer text-xs font-medium whitespace-nowrap"
                        >
                          Default
                        </Label>
                      </div>

                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="size-9 shrink-0"
                        title="Remove Mobile Number"
                        onClick={() =>
                          removeDefaultRow(
                            setMobileNumbers,
                            mobileNumbers,
                            index,
                            { countryCode: "+91", number: "", isDefault: true }
                          )
                        }
                      >
                        <X className="size-4" />
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9 shrink-0"
                        title="Add Mobile Number"
                        onClick={() =>
                          addRow(setMobileNumbers, mobileNumbers, {
                            countryCode: "+91",
                            number: "",
                            isDefault: false,
                          })
                        }
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  ))}
                </RadioGroup>
              </div>
            </CompanyField>

            {/* WhatsApp Numbers */}
            <CompanyField label="WhatsApp Number">
              <div className="flex flex-col gap-3 w-full">
                  <RadioGroup
                    value={String(
                      whatsappNumbers.findIndex((item) => item.isDefault)
                    )}
                    onValueChange={(value) =>
                      setDefaultRow(
                        setWhatsappNumbers,
                        whatsappNumbers,
                        Number(value)
                      )
                    }
                    className="space-y-2 w-full"
                  >
                    {whatsappNumbers.map((item, index) => (
                      <div key={index} className="flex items-center gap-2 w-full">
                        <SelectSearch
                          className="w-[200px] shrink-0"
                          value={item.countryCode}
                          onValueChange={(value) =>
                            updateRow(
                              setWhatsappNumbers,
                              whatsappNumbers,
                              index,
                              "countryCode",
                              value
                            )
                          }
                          options={countries
                            .filter((country) => country.phoneCode)
                            .map((country) => ({
                              label: `${country.phoneCode} (${country.name})`,
                              value: String(country.phoneCode),
                            }))}
                          placeholder="Select Code"
                        />

                        <Input
                          type="tel"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          className="min-w-0 flex-1"
                          value={item.number}
                          placeholder="WhatsApp Number"
                          onChange={(e) =>
                            updateRow(
                              setWhatsappNumbers,
                              whatsappNumbers,
                              index,
                              "number",
                              e.target.value.replace(/\D/g, "")
                            )
                          }
                        />

                        <div className="flex items-center gap-1.5 shrink-0">
                          <RadioGroupItem
                            value={String(index)}
                            id={`company-whatsapp-${index}`}
                          />
                          <Label
                            htmlFor={`company-whatsapp-${index}`}
                            className="cursor-pointer text-xs font-medium whitespace-nowrap"
                          >
                            Default
                          </Label>
                        </div>

                        <Button
                          type="button"
                          variant="destructive"
                          size="icon"
                          className="size-9 shrink-0"
                          title="Remove WhatsApp Number"
                          onClick={() =>
                            removeDefaultRow(
                              setWhatsappNumbers,
                              whatsappNumbers,
                              index,
                              {
                                countryCode: "+91",
                                number: "",
                                isDefault: true,
                              }
                            )
                          }
                        >
                          <X className="size-4" />
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-9 shrink-0"
                          title="Add WhatsApp Number"
                          onClick={() =>
                            addRow(setWhatsappNumbers, whatsappNumbers, {
                              countryCode: "+91",
                              number: "",
                              isDefault: false,
                            })
                          }
                        >
                          <Plus className="size-4" />
                        </Button>
                      </div>
                    ))}
                  </RadioGroup>

                {/* Same as Mobile - Next Row */}
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="whatsapp-same-as-mobile"
                    checked={whatsappSameAsMobile}
                    onCheckedChange={(checked) => {
                      const isSame = Boolean(checked);
                      setWhatsappSameAsMobile(isSame);

                      if (isSame) {
                        setWhatsappNumbers(
                          mobileNumbers.map((item) => ({
                            ...item,
                            isDefault: Boolean(item.isDefault),
                          }))
                        );
                      }
                    }}
                  />

                  <Label
                    htmlFor="whatsapp-same-as-mobile"
                    className="cursor-pointer text-sm"
                  >
                    Same as Mobile
                  </Label>
                </div>
              </div>
            </CompanyField>

            {/* GST Number */}
            <CompanyField label="GST Number">
              <Input
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                placeholder="GST Number"
              />
            </CompanyField>

            {/* Backend Website URL */}
            <CompanyField label="Backend Website URL" required>
              <div className="flex w-full">
                <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">
                  https://
                </span>

                <Input
                  type="text"
                  value={backendWebsiteUrl.replace(/^https?:\/\//i, "")}
                  onChange={(e) =>
                    setBackendWebsiteUrl(
                      `https://${e.target.value.replace(/^https?:\/\//i, "")}`
                    )
                  }
                  placeholder="admin.example.com"
                  maxLength={248}
                  className="rounded-l-none"
                />
              </div>
            </CompanyField>

            {/* Frontend Website URL */}
            <CompanyField label="Frontend Website URL">
              <div className="flex w-full">
                <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">
                  https://
                </span>

                <Input
                  type="text"
                  value={frontendWebsiteUrl.replace(/^https?:\/\//i, "")}
                  onChange={(e) =>
                    setFrontendWebsiteUrl(
                      `https://${e.target.value.replace(/^https?:\/\//i, "")}`
                    )
                  }
                  placeholder="www.example.com"
                  maxLength={248}
                  className="rounded-l-none"
                />
              </div>
            </CompanyField>

            {/* Website URL */}
            <CompanyField label="Website URL">
              <div className="flex w-full">
                <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">
                  https://
                </span>

                <Input
                  type="text"
                  value={websiteUrl.replace(/^https?:\/\//i, "")}
                  onChange={(e) =>
                    setWebsiteUrl(
                      `https://${e.target.value.replace(/^https?:\/\//i, "")}`
                    )
                  }
                  placeholder="example.com"
                  maxLength={248}
                  className="rounded-l-none"
                />
              </div>
            </CompanyField>

            {/*<CompanyField label="Country Code">
              <Input
                type="text"
                value={countryCode}
                onChange={(e) =>
                  setCountryCode(
                    e.target.value
                  )
                }
                placeholder="Country Code"
              />
            </CompanyField>

            <CompanyField label="Phone">
              <Input
                type="text"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value)
                }
                placeholder="Phone"
              />
            </CompanyField>

            <CompanyField label="VAT Number">
              <Input
                type="text"
                value={vatNumber}
                onChange={(e) =>
                  setVatNumber(
                    e.target.value
                  )
                }
                placeholder="VAT Number"
              />
            </CompanyField> */}
          </div>

          {/* Company Information Format */}
          <Card className="p-5">
            <div className="space-y-1 mb-5">
              <h3 className="text-base font-semibold">
                Company Information Format
              </h3>

              <p className="text-sm text-muted-foreground">
                Create your company information template using the available
                variables.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-5">
              {/* Text Editor */}
              <div className="space-y-2">
                <Label>Company Information Format</Label>

                <Textarea
                  ref={companyInfoEditorRef}
                  value={companyInformationFormat}
                  onChange={(e) =>
                    setCompanyInformationFormat(e.target.value)
                  }
                  placeholder="Enter company information format..."
                  className="min-h-[350px] resize-y font-mono text-sm leading-6"
                />

                <p className="text-xs text-muted-foreground">
                  Click any available variable to insert it at the cursor
                  position.
                </p>
              </div>

              {/* Available Variables */}
              <div className="rounded-lg border">
                <div className="p-3 border-b">
                  <h4 className="font-semibold text-sm">Available Variables</h4>

                  <p className="text-xs text-muted-foreground mt-1">
                    Click a variable to insert it into the editor.
                  </p>
                </div>

                <div className="max-h-[350px] overflow-y-auto p-2 space-y-1">
                  {availableVariables.map((variable) => (
                    <Button
                      key={variable.value}
                      type="button"
                      variant="ghost"
                      className="w-full justify-start h-auto py-2 px-3 text-left"
                      onClick={() => insertCompanyVariable(variable.value)}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{variable.label}</p>

                        <p className="text-xs text-muted-foreground font-mono break-all">
                          {variable.value}
                        </p>
                      </div>
                    </Button>
                  ))}
                </div>
              </div>
            </div>

          </Card>
          {/* CUSTOM FIELDS */}

          <div className="space-y-4 border-t pt-5">
            <div>
              <h3 className="text-base font-semibold">
                Custom Fields
              </h3>

              <p className="text-sm text-muted-foreground">
                Additional Company information.
              </p>
            </div>

            <CompanyCustomFields
              moduleKey="company"
              values={customFields}
              onChange={setCustomFields}
              onFieldsLoaded={(loadedFields) => {
                setCustomFieldDefinitions(loadedFields);
              }}
            />
          </div>
          <div className="flex justify-end border-t pt-5">
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-w-32"
            >
              {saving ? (
                <>
                  <LoaderCircleIcon className="size-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
function CompanyField({ label, children, required = false }) {
  return (
    <div className="flex flex-wrap items-baseline gap-2.5 lg:flex-nowrap">
      <Label className="flex w-full max-w-56 items-center gap-1">
        {label}
        {required && <span className="text-destructive">*</span>}
      </Label>

      <div className="grow">{children}</div>
    </div>
  );
}