'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EMAIL_REGEX, EMPTY_PHONE, GSTIN_REGEX, LANGUAGE_OPTIONS } from './constants';
import { FormOptionsProvider, useFormOptions } from './use-form-options';

const normalizeAddressFlags = (addr = {}) => {
  const hasExplicit =
    typeof addr.isBilling === 'boolean' || typeof addr.isShipping === 'boolean';
  if (hasExplicit) {
    return {
      isBilling: Boolean(addr.isBilling),
      isShipping: Boolean(addr.isShipping),
    };
  }
  const normalized = String(addr.type || '').trim().toUpperCase();
  if (normalized === 'SHIP' || normalized === 'SHIPPING' || normalized === 'SUPPLY') {
    return { isBilling: false, isShipping: true };
  }
  if (normalized === 'BOTH') {
    return { isBilling: true, isShipping: true };
  }
  return { isBilling: true, isShipping: false };
};

const getAddressTypeLabel = (isBilling, isShipping) => {
  if (isBilling && isShipping) return 'Both';
  if (isShipping) return 'Shipping';
  return 'Billing';
};

const emptyAddress = (
  id,
  { isBilling = true, isShipping = false, country = 'India' } = {}
) => ({
  id,
  isBilling: Boolean(isBilling),
  isShipping: Boolean(isShipping),
  type: getAddressTypeLabel(Boolean(isBilling), Boolean(isShipping)),
  address: '',
  city: '',
  state: '',
  country: country || 'India',
  zip: '',
  email: '',
  mobileCountryCode: '+91',
  mobile: '',
  whatsappSameAsMobile: false,
  whatsappCountryCode: '+91',
  whatsapp: '',
});

const emptyAdditionalContact = (id, country = 'India') => ({
  id,
  firstName: '',
  lastName: '',
  country: country || 'India',
  department: '',
  designation: '',
  email: '',
  landline: '',
  mobileCountryCode: '+91',
  mobile: '',
  whatsappSameAsMobile: false,
  whatsappCountryCode: '+91',
  whatsapp: '',
  isChatAccount: false,
  roleIds: [],
  // Login account linked to User table
  userId: '',
  hasUserAccount: false,
  createAccount: false,
  loginMethod: 'email',
  otpGateway: 'sms',
  requireCaptcha: true,
  loginEmail: '',
  loginEmailEdited: false,
  loginMobileCountryCode: '+91',
  loginMobile: '',
  loginMobileEdited: false,
  password: '',
  confirmPassword: '',
});

function hasContactContent(contact) {
  return Boolean(
    contact?.firstName?.trim() ||
      contact?.lastName?.trim() ||
      contact?.department?.trim() ||
      contact?.designation?.trim() ||
      contact?.email?.trim() ||
      contact?.landline?.trim() ||
      contact?.mobile?.trim() ||
      contact?.whatsapp?.trim() ||
      contact?.createAccount ||
      contact?.userId
  );
}

const isEmptyCustomFieldValue = (value, type) => {
  const t = String(type || '').toLowerCase().trim().replace(/-/g, '_');
  if (['checkbox', 'multiselect', 'multi_file', 'multi_image', 'multi_attachment'].includes(t)) {
    if (typeof value === 'boolean') return !value;
    return !Array.isArray(value) || value.length === 0;
  }
  if (Array.isArray(value)) return value.length === 0;
  return value === null || value === undefined || String(value).trim() === '';
};

const initialValues = {
  // Company
  logoFile: null,
  logoPreview: '',
  removeLogo: false,
  company: '',
  vatNumber: '',
  roleIds: [],
  groups: [],
  source: '',
  email: '',
  website: '',
  landline: '',
  mobileNumbers: [{ ...EMPTY_PHONE }],
  whatsappNumbers: [{ ...EMPTY_PHONE }],
  whatsappSameAsMobile: false,
  active: true,
  currencies: ['INR'],
  defaultLanguage: 'en',
  address: '',
  city: '',
  state: '',
  country: 'India',
  zip: '',
  // Primary Contact (merged with user table fields + login account)
  firstName: '',
  lastName: '',
  contactCountry: 'India',
  department: '',
  designation: '',
  contactEmail: '',
  contactLandline: '',
  contactMobileCountryCode: '+91',
  contactMobile: '',
  contactWhatsappSameAsMobile: false,
  contactWhatsappCountryCode: '+91',
  contactWhatsapp: '',
  isChatAccount: false,
  contactRoleIds: [],
  // Login account (merged inside Primary Contact)
  userId: '',
  hasUserAccount: false,
  createAccount: false,
  loginMethod: 'email', // 'mobile_otp' | 'email'
  otpGateway: 'sms', // 'sms' | 'whatsapp'
  requireCaptcha: true,
  loginEmail: '',
  loginEmailEdited: false,
  loginMobileCountryCode: '+91',
  loginMobile: '',
  loginMobileEdited: false,
  password: '',
  confirmPassword: '',
  // Dynamic fields
  roleCustomFields: {},
  customFields: {},
};

function splitPhone(raw, knownCodes = []) {
  const str = String(raw || '').trim();
  if (!str) return { countryCode: '+91', number: '' };

  if (str.startsWith('+')) {
    const sortedCodes = [...knownCodes]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    const matchedCode = sortedCodes.find((code) => str.startsWith(code));
    if (matchedCode) {
      return {
        countryCode: matchedCode,
        number: str.slice(matchedCode.length).replace(/\D/g, ''),
      };
    }
    const prefixMatch = str.match(/^(\+\d{1,4})[\s-]*(.*)$/);
    if (prefixMatch) {
      return {
        countryCode: prefixMatch[1],
        number: prefixMatch[2].replace(/\D/g, ''),
      };
    }
  }

  return {
    countryCode: '+91',
    number: str.replace(/\D/g, ''),
  };
}

function normalizePhoneRow(row, knownCodes = []) {
  if (!row || typeof row !== 'object') return { ...EMPTY_PHONE };
  const rawCode = String(row.countryCode || '+91').trim();
  const countryCode = rawCode.startsWith('+') ? rawCode : `+${rawCode}`;
  const digits = String(row.number || '').replace(/\D/g, '');
  if (!row.countryCode && row.number) {
    const split = splitPhone(row.number, knownCodes);
    return { ...split, isDefault: Boolean(row.isDefault) };
  }
  return {
    countryCode,
    number: digits,
    isDefault: Boolean(row.isDefault),
  };
}

// Drop empty rows and make sure exactly one remaining row is the default.
function normalizePhones(rows) {
  const filled = (rows || [])
    .filter((r) => r?.number?.trim())
    .map((r) => ({
      countryCode: r.countryCode || '+91',
      number: r.number.trim(),
      isDefault: Boolean(r.isDefault),
    }));
  if (filled.length && !filled.some((r) => r.isDefault)) filled[0].isDefault = true;
  return filled;
}

function resolveOptionValue(savedValue, options, extraKeys = []) {
  if (savedValue === null || savedValue === undefined || savedValue === '') return '';
  const target = String(savedValue).trim().toLowerCase();
  const match = options.find((opt) => {
    const candidates = [
      opt.value,
      opt.name,
      opt.label,
      ...extraKeys.map((k) => opt[k]),
    ];
    return candidates.some(
      (c) => c !== null && c !== undefined && String(c).trim().toLowerCase() === target
    );
  });
  return match ? String(match.value) : '';
}

function normalizeLanguageValue(saved) {
  if (!saved) return 'en';
  const match = resolveOptionValue(saved, LANGUAGE_OPTIONS);
  return match || String(saved);
}

function buildInitialState(customer, knownCodes = []) {
  if (!customer) {
    return { values: initialValues, addresses: [], additionalContacts: [] };
  }

  const profile =
    customer.profile && typeof customer.profile === 'object'
      ? customer.profile
      : customer.customFields?._customerProfile &&
          typeof customer.customFields._customerProfile === 'object'
        ? customer.customFields._customerProfile
        : {};

  const contact = profile.contact && typeof profile.contact === 'object' ? profile.contact : {};

  const mobileNumbers =
    Array.isArray(profile.mobileNumbers) && profile.mobileNumbers.length > 0
      ? profile.mobileNumbers.map((r) => normalizePhoneRow(r, knownCodes))
      : customer.phone
        ? [{ ...splitPhone(customer.phone, knownCodes), isDefault: true }]
        : [{ ...EMPTY_PHONE }];

  const whatsappNumbers =
    Array.isArray(profile.whatsappNumbers) && profile.whatsappNumbers.length > 0
      ? profile.whatsappNumbers.map((r) => normalizePhoneRow(r, knownCodes))
      : [{ ...EMPTY_PHONE }];

  const contactMobileParts = contact.mobileCountryCode
    ? {
        countryCode: contact.mobileCountryCode,
        number: String(contact.mobile || '').replace(/\D/g, ''),
      }
    : splitPhone(contact.mobile, knownCodes);

  const contactWhatsappParts = contact.whatsappCountryCode
    ? {
        countryCode: contact.whatsappCountryCode,
        number: String(contact.whatsapp || '').replace(/\D/g, ''),
      }
    : splitPhone(contact.whatsapp, knownCodes);

  const companyCountry = customer.country || 'India';

  let loadedAddresses = [];
  if (Array.isArray(profile.addresses) && profile.addresses.length > 0) {
    loadedAddresses = profile.addresses.map((addr, idx) => {
      const mParts = addr.mobileCountryCode
        ? {
            countryCode: addr.mobileCountryCode,
            number: String(addr.mobile || '').replace(/\D/g, ''),
          }
        : splitPhone(addr.mobile, knownCodes);
      const wParts = addr.whatsappCountryCode
        ? {
            countryCode: addr.whatsappCountryCode,
            number: String(addr.whatsapp || '').replace(/\D/g, ''),
          }
        : splitPhone(addr.whatsapp, knownCodes);
      const flags = normalizeAddressFlags(addr);
      return {
        id: `addr_${idx + 1}`,
        ...flags,
        type: getAddressTypeLabel(flags.isBilling, flags.isShipping),
        address: addr.address || '',
        city: addr.city || '',
        state: addr.state || '',
        country: addr.country || companyCountry,
        zip: addr.zip || '',
        email: addr.email || '',
        mobileCountryCode: mParts.countryCode,
        mobile: mParts.number,
        whatsappSameAsMobile: Boolean(addr.whatsappSameAsMobile),
        whatsappCountryCode: wParts.countryCode,
        whatsapp: wParts.number,
      };
    });
  } else {
    if (
      customer.billingStreet ||
      customer.billingCity ||
      customer.billingState ||
      customer.billingZip ||
      customer.billingCountry
    ) {
      loadedAddresses.push({
        ...emptyAddress('addr_1', {
          isBilling: true,
          isShipping: false,
          country: customer.billingCountry || companyCountry,
        }),
        address: customer.billingStreet || '',
        city: customer.billingCity || '',
        state: customer.billingState || '',
        zip: customer.billingZip || '',
      });
    }
    if (
      customer.shippingStreet ||
      customer.shippingCity ||
      customer.shippingState ||
      customer.shippingZip ||
      customer.shippingCountry
    ) {
      loadedAddresses.push({
        ...emptyAddress(`addr_${loadedAddresses.length + 1}`, {
          isBilling: false,
          isShipping: true,
          country: customer.shippingCountry || companyCountry,
        }),
        address: customer.shippingStreet || '',
        city: customer.shippingCity || '',
        state: customer.shippingState || '',
        zip: customer.shippingZip || '',
      });
    }
  }

  const hasUserAccount = Boolean(customer.userId || customer.user?.id);
  const loginAccount =
    profile.loginAccount && typeof profile.loginAccount === 'object'
      ? profile.loginAccount
      : {};
  const savedLoginMethod =
    loginAccount.loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email';
  const savedOtpGateway =
    loginAccount.otpGateway === 'whatsapp' ? 'whatsapp' : 'sms';
  const savedRequireCaptcha =
    typeof loginAccount.requireCaptcha === 'boolean'
      ? loginAccount.requireCaptcha
      : true;

  const loadedAdditionalContacts = Array.isArray(profile.additionalContacts)
    ? profile.additionalContacts.map((item, idx) => {
        const mParts = item?.mobileCountryCode
          ? {
              countryCode: item.mobileCountryCode,
              number: String(item.mobile || '').replace(/\D/g, ''),
            }
          : splitPhone(item?.mobile, knownCodes);
        const wParts = item?.whatsappCountryCode
          ? {
              countryCode: item.whatsappCountryCode,
              number: String(item.whatsapp || '').replace(/\D/g, ''),
            }
          : splitPhone(item?.whatsapp, knownCodes);
        const itemLogin =
          item?.loginAccount && typeof item.loginAccount === 'object'
            ? item.loginAccount
            : {};
        const itemUserId = item?.userId || item?.user?.id || '';
        const itemHasUser = Boolean(itemUserId);
        const itemEmail = item?.email || item?.user?.email || '';
        const itemLoginEmail =
          itemLogin.loginEmail || item?.user?.email || itemEmail || '';
        const itemLoginMobileCode =
          itemLogin.loginMobileCountryCode || mParts.countryCode;
        const itemLoginMobile =
          itemLogin.loginMobile !== undefined && itemLogin.loginMobile !== null && itemLogin.loginMobile !== ''
            ? String(itemLogin.loginMobile).replace(/\D/g, '')
            : mParts.number;
        return {
          id: `contact_${idx + 1}`,
          firstName: item?.firstName || item?.user?.firstName || '',
          lastName: item?.lastName || item?.user?.lastName || '',
          country: item?.country || item?.user?.country || companyCountry,
          department: item?.department || '',
          designation: item?.designation || '',
          email: itemEmail,
          landline: item?.landline || '',
          mobileCountryCode: mParts.countryCode,
          mobile: mParts.number,
          whatsappSameAsMobile: Boolean(item?.whatsappSameAsMobile),
          whatsappCountryCode: wParts.countryCode,
          whatsapp: wParts.number,
          isChatAccount: Boolean(item?.isChatAccount),
          roleIds: Array.isArray(item?.roleIds)
            ? [...new Set(item.roleIds.map(String).filter(Boolean))]
            : [],
          userId: itemUserId,
          hasUserAccount: itemHasUser,
          createAccount: itemHasUser || itemLogin.enabled === true,
          loginMethod: itemLogin.loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email',
          otpGateway: itemLogin.otpGateway === 'whatsapp' ? 'whatsapp' : 'sms',
          requireCaptcha:
            typeof itemLogin.requireCaptcha === 'boolean' ? itemLogin.requireCaptcha : true,
          loginEmail: itemLoginEmail,
          loginEmailEdited: Boolean(
            itemLoginEmail && itemEmail && itemLoginEmail.toLowerCase() !== itemEmail.toLowerCase()
          ),
          loginMobileCountryCode: itemLoginMobileCode,
          loginMobile: itemLoginMobile,
          loginMobileEdited: Boolean(
            itemLoginMobile &&
              (itemLoginMobile !== mParts.number || itemLoginMobileCode !== mParts.countryCode)
          ),
          password: '',
          confirmPassword: '',
        };
      })
    : [];

  const loadedRoleIds =
    Array.isArray(profile.roleIds) && profile.roleIds.length > 0
      ? [...new Set(profile.roleIds.map(String).filter(Boolean))]
      : profile.roleId || customer.user?.roleId
        ? [String(profile.roleId || customer.user?.roleId)]
        : [];

  const loadedCurrencies =
    Array.isArray(profile.currencies) && profile.currencies.length > 0
      ? [...new Set(profile.currencies.map(String).filter(Boolean))]
      : customer.defaultCurrency
        ? [String(customer.defaultCurrency)]
        : ['INR'];

  // Custom field values (exclude internal _customerProfile key)
  const rawCustomFields =
    customer.custom_field_values && typeof customer.custom_field_values === 'object'
      ? { ...customer.custom_field_values }
      : customer.customFields && typeof customer.customFields === 'object'
        ? { ...customer.customFields }
        : {};
  delete rawCustomFields._customerProfile;

  const loadedRoleCustomFields =
    profile.roleCustomFields && typeof profile.roleCustomFields === 'object'
      ? { ...profile.roleCustomFields }
      : {};

  return {
    values: {
      ...initialValues,
      logoFile: null,
      logoPreview: profile.logoUrl || '',
      removeLogo: false,
      company: customer.company || '',
      vatNumber: customer.vatNumber || '',
      roleIds: loadedRoleIds,
      groups: Array.isArray(customer.groups) ? customer.groups.map(String) : [],
      source: profile.source || '',
      email: customer.email || '',
      website: customer.website || '',
      landline: profile.landline || '',
      mobileNumbers,
      whatsappNumbers,
      whatsappSameAsMobile: Boolean(profile.whatsappSameAsMobile),
      active: typeof customer.active === 'boolean' ? customer.active : true,
      currencies: loadedCurrencies,
      defaultLanguage: normalizeLanguageValue(customer.defaultLanguage),
      address: customer.address || '',
      city: customer.city || '',
      state: customer.state || '',
      country: companyCountry,
      zip: customer.zip || '',
      firstName: contact.firstName || customer.user?.firstName || '',
      lastName: contact.lastName || customer.user?.lastName || '',
      contactCountry: contact.country || customer.user?.country || companyCountry,
      department: contact.department || '',
      designation: contact.designation || '',
      contactEmail: contact.email || customer.user?.email || '',
      contactLandline: contact.landline || '',
      contactMobileCountryCode: contactMobileParts.countryCode,
      contactMobile: contactMobileParts.number,
      contactWhatsappSameAsMobile: Boolean(contact.whatsappSameAsMobile),
      contactWhatsappCountryCode: contactWhatsappParts.countryCode,
      contactWhatsapp: contactWhatsappParts.number,
      isChatAccount: typeof contact.isChatAccount === 'boolean' ? contact.isChatAccount : false,
      contactRoleIds: Array.isArray(contact.roleIds)
        ? [...new Set(contact.roleIds.map(String).filter(Boolean))]
        : [],
      userId: customer.userId || customer.user?.id || '',
      hasUserAccount,
      createAccount: hasUserAccount || loginAccount.enabled === true,
      loginMethod: savedLoginMethod,
      otpGateway: savedOtpGateway,
      requireCaptcha: savedRequireCaptcha,
      loginEmail:
        loginAccount.loginEmail || customer.user?.email || contact.email || '',
      loginEmailEdited: Boolean(
        (loginAccount.loginEmail || customer.user?.email) &&
          contact.email &&
          String(loginAccount.loginEmail || customer.user?.email).toLowerCase() !==
            String(contact.email).toLowerCase()
      ),
      loginMobileCountryCode:
        loginAccount.loginMobileCountryCode || contactMobileParts.countryCode,
      loginMobile:
        loginAccount.loginMobile !== undefined &&
        loginAccount.loginMobile !== null &&
        loginAccount.loginMobile !== ''
          ? String(loginAccount.loginMobile).replace(/\D/g, '')
          : contactMobileParts.number,
      loginMobileEdited: Boolean(
        loginAccount.loginMobile &&
          (String(loginAccount.loginMobile).replace(/\D/g, '') !== contactMobileParts.number ||
            (loginAccount.loginMobileCountryCode || contactMobileParts.countryCode) !==
              contactMobileParts.countryCode)
      ),
      password: '',
      confirmPassword: '',
      roleCustomFields: loadedRoleCustomFields,
      customFields: rawCustomFields,
    },
    addresses: loadedAddresses,
    additionalContacts: loadedAdditionalContacts,
  };
}

const CustomerFormContext = createContext(null);

function CustomerFormProviderInner({ initialCustomer = null, entityType = 'customer', children }) {
  const isEdit = Boolean(initialCustomer?.id);
  const {
    countryOptions,
    phoneCodeOptions,
    currencyOptions,
    departmentOptions,
    designationOptions,
    roleOptions,
    sourceOptions,
    ensureStatesLoaded,
  } = useFormOptions();

  const knownCodes = useMemo(
    () => phoneCodeOptions.map((opt) => opt.value),
    [phoneCodeOptions]
  );

  const initialState = useMemo(
    () => buildInitialState(initialCustomer, knownCodes),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialCustomer?.id]
  );

  const [values, setValues] = useState(initialState.values);
  const [addresses, setAddresses] = useState(initialState.addresses);
  const [additionalContacts, setAdditionalContacts] = useState(initialState.additionalContacts);
  const [errors, setErrors] = useState({});
  const [roleFieldDefs, setRoleFieldDefs] = useState([]);
  const [customerFieldDefs, setCustomerFieldDefs] = useState([]);
  const idRef = useRef(initialState.addresses.length);
  const contactIdRef = useRef(initialState.additionalContacts.length);

  // Sync state if initialCustomer arrives asynchronously
  useEffect(() => {
    const next = buildInitialState(initialCustomer, knownCodes);
    setValues(next.values);
    setAddresses(next.addresses);
    setAdditionalContacts(next.additionalContacts);
    setErrors({});
    idRef.current = next.addresses.length;
    contactIdRef.current = next.additionalContacts.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCustomer?.id]);

  // Resolve legacy/default names/codes to dynamic option IDs once API options load
  useEffect(() => {
    if (countryOptions.length === 0) return;

    setValues((prev) => {
      const nextCountry = prev.country
        ? resolveOptionValue(prev.country, countryOptions, ['iso2', 'iso3']) || prev.country
        : '';
      const nextContactCountry = prev.contactCountry
        ? resolveOptionValue(prev.contactCountry, countryOptions, ['iso2', 'iso3']) ||
          prev.contactCountry
        : '';
      if (nextCountry === prev.country && nextContactCountry === prev.contactCountry) return prev;
      return {
        ...prev,
        country: nextCountry,
        contactCountry: nextContactCountry,
      };
    });

    setAdditionalContacts((prevList) => {
      let changed = false;
      const nextList = prevList.map((contact) => {
        if (!contact.country) return contact;
        const resolved = resolveOptionValue(contact.country, countryOptions, ['iso2', 'iso3']);
        if (resolved && resolved !== contact.country) {
          changed = true;
          return { ...contact, country: resolved };
        }
        return contact;
      });
      return changed ? nextList : prevList;
    });

    setAddresses((prevList) => {
      let changed = false;
      const nextList = prevList.map((addr) => {
        if (!addr.country) return addr;
        const resolved = resolveOptionValue(addr.country, countryOptions, ['iso2', 'iso3']);
        if (resolved && resolved !== addr.country) {
          changed = true;
          return { ...addr, country: resolved };
        }
        return addr;
      });
      return changed ? nextList : prevList;
    });
  }, [countryOptions]);

  // Auto-load states for every active country in the form
  useEffect(() => {
    if (countryOptions.length === 0) return;
    const countrySet = new Set();
    if (values.country) countrySet.add(values.country);
    if (values.contactCountry) countrySet.add(values.contactCountry);
    addresses.forEach((a) => {
      if (a.country) countrySet.add(a.country);
    });
    countrySet.forEach((c) => {
      ensureStatesLoaded(c);
    });
  }, [countryOptions.length, values.country, values.contactCountry, addresses, ensureStatesLoaded]);

  useEffect(() => {
    if (currencyOptions.length === 0) return;
    setValues((prev) => {
      const current = Array.isArray(prev.currencies) ? prev.currencies : [];
      if (current.length === 0) return prev;
      let changed = false;
      const next = [
        ...new Set(
          current.map((cur) => {
            const resolved = resolveOptionValue(cur, currencyOptions);
            if (resolved && resolved !== cur) {
              changed = true;
              return resolved;
            }
            return cur;
          })
        ),
      ];
      return changed ? { ...prev, currencies: next } : prev;
    });
  }, [currencyOptions]);

  useEffect(() => {
    if (departmentOptions.length === 0) return;
    setValues((prev) => {
      const resolved = prev.department
        ? resolveOptionValue(prev.department, departmentOptions)
        : '';
      if (!resolved || resolved === prev.department) return prev;
      return { ...prev, department: resolved };
    });

    setAdditionalContacts((prevList) => {
      let changed = false;
      const nextList = prevList.map((contact) => {
        if (!contact.department) return contact;
        const resolved = resolveOptionValue(contact.department, departmentOptions);
        if (resolved && resolved !== contact.department) {
          changed = true;
          return { ...contact, department: resolved };
        }
        return contact;
      });
      return changed ? nextList : prevList;
    });
  }, [departmentOptions]);

  useEffect(() => {
    if (designationOptions.length === 0) return;
    setValues((prev) => {
      const resolved = prev.designation
        ? resolveOptionValue(prev.designation, designationOptions)
        : '';
      if (!resolved || resolved === prev.designation) return prev;
      return { ...prev, designation: resolved };
    });

    setAdditionalContacts((prevList) => {
      let changed = false;
      const nextList = prevList.map((contact) => {
        if (!contact.designation) return contact;
        const resolved = resolveOptionValue(contact.designation, designationOptions);
        if (resolved && resolved !== contact.designation) {
          changed = true;
          return { ...contact, designation: resolved };
        }
        return contact;
      });
      return changed ? nextList : prevList;
    });
  }, [designationOptions]);

  useEffect(() => {
    if (roleOptions.length === 0) return;
    setValues((prev) => {
      const current = Array.isArray(prev.roleIds) ? prev.roleIds : [];
      if (current.length === 0) return prev;
      let changed = false;
      const next = [
        ...new Set(
          current.map((r) => {
            const resolved = resolveOptionValue(r, roleOptions);
            if (resolved && resolved !== r) {
              changed = true;
              return resolved;
            }
            return r;
          })
        ),
      ];
      return changed ? { ...prev, roleIds: next } : prev;
    });
  }, [roleOptions]);

  useEffect(() => {
    if (sourceOptions.length === 0) return;
    setValues((prev) => {
      if (!prev.source) return prev;
      const resolved = resolveOptionValue(prev.source, sourceOptions, ['id', 'name']);
      if (!resolved || resolved === prev.source) return prev;
      return { ...prev, source: resolved };
    });
  }, [sourceOptions]);

  const setField = useCallback((name, value) => {
    setValues((v) => {
      const nextVal = typeof value === 'function' ? value(v[name]) : value;
      const next = { ...v, [name]: nextVal };

      // Keep Login Email / Login Mobile pre-filled from Primary Contact until edited directly
      if (name === 'contactEmail' && !v.loginEmailEdited) {
        next.loginEmail = nextVal;
      }
      if (name === 'contactMobile' && !v.loginMobileEdited) {
        next.loginMobile = nextVal;
      }
      if (name === 'contactMobileCountryCode' && !v.loginMobileEdited) {
        next.loginMobileCountryCode = nextVal;
      }

      // Mark as manually edited when the user edits Login Email / Login Mobile directly
      if (name === 'loginEmail') {
        next.loginEmailEdited = true;
      }
      if (name === 'loginMobile' || name === 'loginMobileCountryCode') {
        next.loginMobileEdited = true;
      }

      return next;
    });
    setErrors((e) => {
      const nextErr = { ...e };
      let changed = false;
      if (nextErr[name]) {
        delete nextErr[name];
        changed = true;
      }
      if (name === 'contactEmail' && nextErr.loginEmail) {
        delete nextErr.loginEmail;
        changed = true;
      }
      if ((name === 'contactMobile' || name === 'contactMobileCountryCode') && nextErr.loginMobile) {
        delete nextErr.loginMobile;
        changed = true;
      }
      return changed ? nextErr : e;
    });
  }, []);

  // When Company Country is changed by the user:
  // cascade it to ALL other country dropdowns and auto-load their state dropdowns.
  const setCompanyCountry = useCallback(
    (newCountry) => {
      const nextCountry = newCountry || '';
      setValues((prev) => {
        const changed = prev.country !== nextCountry;
        return {
          ...prev,
          country: nextCountry,
          state: changed ? '' : prev.state,
          contactCountry: nextCountry,
        };
      });
      setAdditionalContacts((list) =>
        list.map((c) => ({ ...c, country: nextCountry }))
      );
      setAddresses((list) =>
        list.map((a) => ({
          ...a,
          country: nextCountry,
          state: a.country !== nextCountry ? '' : a.state,
        }))
      );
      setErrors((e) => (e.contactCountry ? { ...e, contactCountry: undefined } : e));
      if (nextCountry) {
        ensureStatesLoaded(nextCountry);
      }
    },
    [ensureStatesLoaded]
  );

  // Spread onto <Input /> : <Input {...bind('company')} />
  const bind = useCallback(
    (name) => ({
      value: values[name] ?? '',
      onChange: (e) => setField(name, e.target.value),
    }),
    [values, setField]
  );

  const defaultCountryValue = useMemo(() => {
    if (values.country) return values.country;
    const india = resolveOptionValue('India', countryOptions);
    return india || 'India';
  }, [values.country, countryOptions]);

  const addAddress = useCallback(
    (opts = {}) => {
      idRef.current += 1;
      const isBilling =
        typeof opts === 'object' && typeof opts.isBilling === 'boolean'
          ? opts.isBilling
          : opts !== 'Shipping';
      const isShipping =
        typeof opts === 'object' && typeof opts.isShipping === 'boolean'
          ? opts.isShipping
          : opts === 'Shipping';
      setAddresses((list) => [
        ...list,
        emptyAddress(`addr_${idRef.current}`, {
          isBilling,
          isShipping,
          country: defaultCountryValue,
        }),
      ]);
      if (defaultCountryValue) ensureStatesLoaded(defaultCountryValue);
    },
    [defaultCountryValue, ensureStatesLoaded]
  );

  const updateAddress = useCallback(
    (id, patch) => {
      setAddresses((list) =>
        list.map((a) => {
          if (a.id !== id) return a;
          const next = { ...a, ...patch };
          if ('country' in patch && patch.country !== a.country) {
            next.state = '';
          }
          if ('isBilling' in patch || 'isShipping' in patch) {
            next.type = getAddressTypeLabel(next.isBilling, next.isShipping);
          }
          return next;
        })
      );
      if ('country' in patch && patch.country) {
        ensureStatesLoaded(patch.country);
      }
      setErrors((e) => ({ ...e, [`addr:${id}:email`]: undefined }));
    },
    [ensureStatesLoaded]
  );

  const removeAddress = useCallback((id) => {
    setAddresses((list) => list.filter((a) => a.id !== id));
  }, []);

  const addContact = useCallback(() => {
    contactIdRef.current += 1;
    setAdditionalContacts((list) => [
      ...list,
      emptyAdditionalContact(`contact_${contactIdRef.current}`, defaultCountryValue),
    ]);
  }, [defaultCountryValue]);

  const updateContact = useCallback((id, patch) => {
    setAdditionalContacts((list) =>
      list.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        // Keep Login Email / Login Mobile pre-filled from contact until edited directly
        if ('email' in patch && !('loginEmail' in patch) && !c.loginEmailEdited) {
          next.loginEmail = patch.email;
        }
        if ('mobile' in patch && !('loginMobile' in patch) && !c.loginMobileEdited) {
          next.loginMobile = patch.mobile;
        }
        if (
          'mobileCountryCode' in patch &&
          !('loginMobileCountryCode' in patch) &&
          !c.loginMobileEdited
        ) {
          next.loginMobileCountryCode = patch.mobileCountryCode;
        }
        if ('loginEmail' in patch) {
          next.loginEmailEdited = true;
        }
        if ('loginMobile' in patch || 'loginMobileCountryCode' in patch) {
          next.loginMobileEdited = true;
        }
        return next;
      })
    );
    setErrors((e) => {
      const next = { ...e };
      let changed = false;
      Object.keys(patch).forEach((key) => {
        const errKey = `contact:${id}:${key}`;
        if (next[errKey]) {
          delete next[errKey];
          changed = true;
        }
      });
      if ('email' in patch && next[`contact:${id}:loginEmail`]) {
        delete next[`contact:${id}:loginEmail`];
        changed = true;
      }
      if (
        ('mobile' in patch || 'mobileCountryCode' in patch) &&
        next[`contact:${id}:loginMobile`]
      ) {
        delete next[`contact:${id}:loginMobile`];
        changed = true;
      }
      return changed ? next : e;
    });
  }, []);

  const removeContact = useCallback((id) => {
    setAdditionalContacts((list) => list.filter((c) => c.id !== id));
    setErrors((e) => {
      const prefix = `contact:${id}:`;
      const keys = Object.keys(e).filter((k) => k.startsWith(prefix));
      if (keys.length === 0) return e;
      const next = { ...e };
      keys.forEach((k) => delete next[k]);
      return next;
    });
  }, []);

  // Swap an additional contact into Primary Contact (preserving the previous primary contact + login state)
  const makePrimaryContact = useCallback(
    (id) => {
      const target = additionalContacts.find((c) => c.id === id);
      if (!target) return;

      const prevPrimary = {
        id: target.id,
        firstName: values.firstName || '',
        lastName: values.lastName || '',
        country: values.contactCountry || defaultCountryValue,
        department: values.department || '',
        designation: values.designation || '',
        email: values.contactEmail || '',
        landline: values.contactLandline || '',
        mobileCountryCode: values.contactMobileCountryCode || '+91',
        mobile: values.contactMobile || '',
        whatsappSameAsMobile: Boolean(values.contactWhatsappSameAsMobile),
        whatsappCountryCode: values.contactWhatsappCountryCode || '+91',
        whatsapp: values.contactWhatsapp || '',
        isChatAccount: Boolean(values.isChatAccount),
        roleIds: Array.isArray(values.contactRoleIds) ? values.contactRoleIds : [],
        userId: values.userId || '',
        hasUserAccount: Boolean(values.hasUserAccount),
        createAccount: Boolean(values.createAccount),
        loginMethod: values.loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email',
        otpGateway: values.otpGateway === 'whatsapp' ? 'whatsapp' : 'sms',
        requireCaptcha: Boolean(values.requireCaptcha),
        loginEmail: values.loginEmail || values.contactEmail || '',
        loginEmailEdited: Boolean(values.loginEmailEdited),
        loginMobileCountryCode:
          values.loginMobileCountryCode || values.contactMobileCountryCode || '+91',
        loginMobile: values.loginMobile || values.contactMobile || '',
        loginMobileEdited: Boolean(values.loginMobileEdited),
        password: values.password || '',
        confirmPassword: values.confirmPassword || '',
      };

      setValues((v) => ({
        ...v,
        firstName: target.firstName || '',
        lastName: target.lastName || '',
        contactCountry: target.country || v.country || defaultCountryValue,
        department: target.department || '',
        designation: target.designation || '',
        contactEmail: target.email || '',
        contactLandline: target.landline || '',
        contactMobileCountryCode: target.mobileCountryCode || '+91',
        contactMobile: target.mobile || '',
        contactWhatsappSameAsMobile: Boolean(target.whatsappSameAsMobile),
        contactWhatsappCountryCode: target.whatsappSameAsMobile
          ? target.mobileCountryCode || '+91'
          : target.whatsappCountryCode || '+91',
        contactWhatsapp: target.whatsappSameAsMobile
          ? target.mobile || ''
          : target.whatsapp || '',
        isChatAccount: Boolean(target.isChatAccount),
        contactRoleIds: Array.isArray(target.roleIds) ? target.roleIds : [],
        userId: target.userId || '',
        hasUserAccount: Boolean(target.hasUserAccount),
        createAccount: Boolean(target.createAccount),
        loginMethod: target.loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email',
        otpGateway: target.otpGateway === 'whatsapp' ? 'whatsapp' : 'sms',
        requireCaptcha:
          typeof target.requireCaptcha === 'boolean' ? target.requireCaptcha : true,
        loginEmail: target.loginEmail || target.email || '',
        loginEmailEdited: Boolean(target.loginEmailEdited),
        loginMobileCountryCode:
          target.loginMobileCountryCode || target.mobileCountryCode || '+91',
        loginMobile: target.loginMobile || target.mobile || '',
        loginMobileEdited: Boolean(target.loginMobileEdited),
        password: target.password || '',
        confirmPassword: target.confirmPassword || '',
      }));

      setAdditionalContacts((list) =>
        list.map((c) => (c.id === id ? prevPrimary : c))
      );

      setErrors((e) => ({
        ...e,
        firstName: undefined,
        lastName: undefined,
        contactCountry: undefined,
        contactEmail: undefined,
        contactMobile: undefined,
        loginEmail: undefined,
        loginMobile: undefined,
        otpGateway: undefined,
        password: undefined,
        confirmPassword: undefined,
      }));
    },
    [additionalContacts, values, defaultCountryValue, initialCustomer?.userId]
  );

  const validate = useCallback(() => {
    const e = {};
    const v = values;

    if (!v.company.trim()) e.company = 'Company name is required';
    if (!Array.isArray(v.roleIds) || v.roleIds.length === 0) {
      e.roleIds = 'At least one role is required';
    }
    if (v.email && !EMAIL_REGEX.test(v.email)) e.email = 'Enter a valid email';
    if (v.vatNumber && !GSTIN_REGEX.test(v.vatNumber)) {
      e.vatNumber = 'Invalid GST number (15 characters)';
    }
    if (!v.firstName.trim()) e.firstName = 'First name is required';
    if (!v.lastName.trim()) e.lastName = 'Last name is required';
    if (!String(v.contactCountry || '').trim()) e.contactCountry = 'Country is required';
    if (v.contactEmail && !EMAIL_REGEX.test(v.contactEmail)) {
      e.contactEmail = 'Enter a valid email';
    }

    if (v.createAccount) {
      if (v.loginMethod === 'mobile_otp') {
        const effMobile = (v.loginMobile || v.contactMobile || '').trim();
        if (!effMobile) {
          e.loginMobile = 'Mobile number is required for Mobile OTP login';
        }
        if (v.otpGateway !== 'sms' && v.otpGateway !== 'whatsapp') {
          e.otpGateway = 'Please select SMS Gateway or WhatsApp Gateway';
        }
      } else {
        const effEmail = (v.loginEmail || '').trim();
        if (!effEmail) {
          e.loginEmail = 'Login email is required to create an account';
        } else if (!EMAIL_REGEX.test(effEmail)) {
          e.loginEmail = 'Enter a valid login email';
        }
        const passwordRequired = !isEdit || !v.hasUserAccount;
        if (passwordRequired || v.password || v.confirmPassword) {
          if (v.password.length < 8) e.password = 'Password must be at least 8 characters';
          if (v.confirmPassword !== v.password) e.confirmPassword = 'Passwords do not match';
        }
      }
    }

    additionalContacts.forEach((c) => {
      if (!c.firstName?.trim()) {
        e[`contact:${c.id}:firstName`] = 'First name is required';
      }
      if (!c.lastName?.trim()) {
        e[`contact:${c.id}:lastName`] = 'Last name is required';
      }
      if (!String(c.country || '').trim()) {
        e[`contact:${c.id}:country`] = 'Country is required';
      }
      if (c.email && !EMAIL_REGEX.test(c.email)) {
        e[`contact:${c.id}:email`] = 'Enter a valid email';
      }
      if (c.createAccount) {
        if (c.loginMethod === 'mobile_otp') {
          const effMobile = (c.loginMobile || c.mobile || '').trim();
          if (!effMobile) {
            e[`contact:${c.id}:loginMobile`] = 'Mobile number is required for Mobile OTP login';
          }
          if (c.otpGateway !== 'sms' && c.otpGateway !== 'whatsapp') {
            e[`contact:${c.id}:otpGateway`] = 'Please select SMS Gateway or WhatsApp Gateway';
          }
        } else {
          const effEmail = (c.loginEmail || '').trim();
          if (!effEmail) {
            e[`contact:${c.id}:loginEmail`] = 'Login email is required to create an account';
          } else if (!EMAIL_REGEX.test(effEmail)) {
            e[`contact:${c.id}:loginEmail`] = 'Enter a valid login email';
          }
          const pwdRequired = !isEdit || !c.hasUserAccount;
          if (pwdRequired || c.password || c.confirmPassword) {
            if (!c.password || c.password.length < 8) {
              e[`contact:${c.id}:password`] = 'Password must be at least 8 characters';
            }
            if (c.confirmPassword !== c.password) {
              e[`contact:${c.id}:confirmPassword`] = 'Passwords do not match';
            }
          }
        }
      }
    });

    addresses.forEach((a) => {
      if (a.email && !EMAIL_REGEX.test(a.email)) e[`addr:${a.id}:email`] = 'Enter a valid email';
    });

    // Validate required Role Based Fields
    roleFieldDefs.forEach((field) => {
      if (field?.required && field?.slug) {
        const val = v.roleCustomFields?.[field.slug];
        if (isEmptyCustomFieldValue(val, field.type)) {
          e[`roleField:${field.slug}`] = `${field.name || field.slug} is required`;
        }
      }
    });

    // Validate required Customer Custom Fields
    customerFieldDefs.forEach((field) => {
      if (field?.required && field?.slug) {
        const val = v.customFields?.[field.slug];
        if (isEmptyCustomFieldValue(val, field.type)) {
          e[`customField:${field.slug}`] = `${field.name || field.slug} is required`;
        }
      }
    });

    const clean = Object.fromEntries(Object.entries(e).filter(([, m]) => m));
    setErrors(clean);
    return { valid: Object.keys(clean).length === 0, errors: clean };
  }, [values, additionalContacts, addresses, isEdit, roleFieldDefs, customerFieldDefs]);

  const toPayload = useCallback(() => {
    const v = values;
    const mobileNumbers = normalizePhones(v.mobileNumbers);
    const whatsappNumbers = v.whatsappSameAsMobile
      ? mobileNumbers
      : normalizePhones(v.whatsappNumbers);
    const defaultMobile = mobileNumbers.find((m) => m.isDefault) || mobileNumbers[0];

    const contactMobileNum = v.contactMobile?.trim() || null;
    const contactMobileCode = v.contactMobileCountryCode || '+91';
    const contactWhatsappNum = v.contactWhatsappSameAsMobile
      ? contactMobileNum
      : v.contactWhatsapp?.trim() || null;
    const contactWhatsappCode = v.contactWhatsappSameAsMobile
      ? contactMobileCode
      : v.contactWhatsappCountryCode || '+91';

    const contactMobileFull = contactMobileNum ? `${contactMobileCode}${contactMobileNum}` : null;
    const contactWhatsappFull = contactWhatsappNum
      ? `${contactWhatsappCode}${contactWhatsappNum}`
      : null;

    const roleIds = Array.isArray(v.roleIds) ? v.roleIds.map(String).filter(Boolean) : [];
    const currencies = Array.isArray(v.currencies) ? v.currencies.map(String).filter(Boolean) : [];

    return {
      ...(isEdit ? { id: initialCustomer.id } : {}),
      entityType,
      removeLogo: Boolean(v.removeLogo),
      customer: {
        entityType,
        company: v.company.trim(),
        vatNumber: v.vatNumber || null,
        roleId: roleIds[0] || null,
        roleIds,
        groups: Array.isArray(v.groups) ? v.groups : [],
        source: v.source || null,
        email: v.email || null,
        website: v.website || null,
        landline: v.landline || null,
        phone: defaultMobile ? `${defaultMobile.countryCode}${defaultMobile.number}` : null,
        mobileNumbers,
        whatsappNumbers,
        whatsappSameAsMobile: v.whatsappSameAsMobile,
        active: Boolean(v.active),
        defaultCurrency: currencies[0] || null,
        currencies,
        defaultLanguage: v.defaultLanguage || null,
        address: v.address || null,
        city: v.city || null,
        state: v.state || null,
        country: v.country || null,
        zip: v.zip || null,
        ...(!v.removeLogo && v.logoPreview && !v.logoFile ? { logoUrl: v.logoPreview } : {}),
      },
      contact: {
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim() || null,
        country: v.contactCountry || v.country || null,
        department: v.department || null,
        designation: v.designation || null,
        email: v.contactEmail || null,
        landline: v.contactLandline || null,
        mobileCountryCode: contactMobileCode,
        mobile: contactMobileNum,
        mobileFull: contactMobileFull,
        whatsappSameAsMobile: Boolean(v.contactWhatsappSameAsMobile),
        whatsappCountryCode: contactWhatsappCode,
        whatsapp: contactWhatsappNum,
        whatsappFull: contactWhatsappFull,
        isChatAccount: v.isChatAccount,
        roleIds: (Array.isArray(v.contactRoleIds) ? v.contactRoleIds : [])
          .map(String)
          .filter((rid) => roleIds.includes(rid)),
      },
      additionalContacts: additionalContacts
        .filter(hasContactContent)
        .map(({ id, hasUserAccount, ...rest }) => {
          const mobileNumber = rest.mobile?.trim() || null;
          const mobileCode = rest.mobileCountryCode || '+91';
          const whatsappSameAsMobile = Boolean(rest.whatsappSameAsMobile);
          const whatsappNumber = whatsappSameAsMobile
            ? mobileNumber
            : rest.whatsapp?.trim() || null;
          const whatsappCode = whatsappSameAsMobile
            ? mobileCode
            : rest.whatsappCountryCode || '+91';
          const loginMethod = rest.loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email';
          const otpGateway = rest.otpGateway === 'whatsapp' ? 'whatsapp' : 'sms';
          const requireCaptcha =
            typeof rest.requireCaptcha === 'boolean' ? rest.requireCaptcha : true;
          return {
            firstName: rest.firstName?.trim() || null,
            lastName: rest.lastName?.trim() || null,
            country: rest.country || v.country || null,
            department: rest.department || null,
            designation: rest.designation || null,
            email: rest.email?.trim() || null,
            landline: rest.landline?.trim() || null,
            mobileCountryCode: mobileCode,
            mobile: mobileNumber,
            mobileFull: mobileNumber ? `${mobileCode}${mobileNumber}` : null,
            whatsappSameAsMobile,
            whatsappCountryCode: whatsappCode,
            whatsapp: whatsappNumber,
            whatsappFull: whatsappNumber ? `${whatsappCode}${whatsappNumber}` : null,
            isChatAccount: Boolean(rest.isChatAccount),
            roleIds: (Array.isArray(rest.roleIds) ? rest.roleIds : [])
              .map(String)
              .filter((rid) => roleIds.includes(rid)),
            userId: rest.userId || null,
            account: rest.createAccount
              ? {
                  create: true,
                  loginMethod,
                  loginEmail: (rest.loginEmail || rest.email || '').trim() || null,
                  loginMobileCountryCode:
                    rest.loginMobileCountryCode || mobileCode,
                  loginMobile: (rest.loginMobile || mobileNumber || '').trim() || null,
                  ...(loginMethod === 'mobile_otp'
                    ? { otpGateway }
                    : {
                        requireCaptcha,
                        ...(rest.password ? { password: rest.password } : {}),
                      }),
                }
              : { create: false },
          };
        }),
      account: v.createAccount
        ? {
            create: true,
            loginMethod: v.loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email',
            loginEmail: (v.loginEmail || v.contactEmail || '').trim() || null,
            loginMobileCountryCode:
              v.loginMobileCountryCode || contactMobileCode,
            loginMobile: (v.loginMobile || contactMobileNum || '').trim() || null,
            ...(v.loginMethod === 'mobile_otp'
              ? { otpGateway: v.otpGateway === 'whatsapp' ? 'whatsapp' : 'sms' }
              : {
                  requireCaptcha: Boolean(v.requireCaptcha),
                  ...(v.password ? { password: v.password } : {}),
                }),
          }
        : { create: false },
      addresses: addresses.map(({ id, ...rest }) => {
        const mobileNumber = rest.mobile?.trim() || null;
        const mobileCode = rest.mobileCountryCode || '+91';
        const whatsappSameAsMobile = Boolean(rest.whatsappSameAsMobile);
        return {
          ...rest,
          isBilling: Boolean(rest.isBilling),
          isShipping: Boolean(rest.isShipping),
          type: getAddressTypeLabel(Boolean(rest.isBilling), Boolean(rest.isShipping)),
          email: rest.email || null,
          mobileCountryCode: mobileCode,
          mobile: mobileNumber,
          whatsappSameAsMobile,
          whatsappCountryCode: whatsappSameAsMobile
            ? mobileCode
            : rest.whatsappCountryCode || '+91',
          whatsapp: whatsappSameAsMobile ? mobileNumber : rest.whatsapp?.trim() || null,
        };
      }),
      roleCustomFields: v.roleCustomFields || {},
      customFields: v.customFields || {},
      logoFile: v.logoFile,
    };
  }, [values, additionalContacts, addresses, isEdit, initialCustomer?.id, entityType]);

  const reset = useCallback(() => {
    const next = buildInitialState(initialCustomer, knownCodes);
    setValues(next.values);
    setAddresses(next.addresses);
    setAdditionalContacts(next.additionalContacts);
    setErrors({});
    idRef.current = next.addresses.length;
    contactIdRef.current = next.additionalContacts.length;
  }, [initialCustomer, knownCodes]);

  const api = useMemo(
    () => ({
      isEdit,
      values,
      errors,
      addresses,
      additionalContacts,
      roleFieldDefs,
      customerFieldDefs,
      setRoleFieldDefs,
      setCustomerFieldDefs,
      setField,
      setCompanyCountry,
      bind,
      addAddress,
      updateAddress,
      removeAddress,
      addContact,
      updateContact,
      removeContact,
      makePrimaryContact,
      validate,
      toPayload,
      reset,
    }),
    [
      isEdit,
      values,
      errors,
      addresses,
      additionalContacts,
      roleFieldDefs,
      customerFieldDefs,
      setField,
      setCompanyCountry,
      bind,
      addAddress,
      updateAddress,
      removeAddress,
      addContact,
      updateContact,
      removeContact,
      makePrimaryContact,
      validate,
      toPayload,
      reset,
    ]
  );

  return <CustomerFormContext.Provider value={api}>{children}</CustomerFormContext.Provider>;
}

export function CustomerFormProvider({ initialCustomer = null, entityType = 'customer', children }) {
  return (
    <FormOptionsProvider>
      <CustomerFormProviderInner initialCustomer={initialCustomer} entityType={entityType}>
        {children}
      </CustomerFormProviderInner>
    </FormOptionsProvider>
  );
}

export function useCustomerForm() {
  const ctx = useContext(CustomerFormContext);
  if (!ctx) {
    throw new Error('useCustomerForm must be used inside <CustomerFormProvider>');
  }
  return ctx;
}
