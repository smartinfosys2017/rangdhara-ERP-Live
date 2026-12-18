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

const emptyAddress = (id, type = 'BUY', defaultCountry = 'India') => ({
  id,
  type,
  address: '',
  city: '',
  state: '',
  country: defaultCountry,
  zip: '',
  email: '',
  mobileCountryCode: '+91',
  mobile: '',
  whatsappCountryCode: '+91',
  whatsapp: '',
});

const initialValues = {
  // Company
  logoFile: null,
  logoPreview: '',
  removeLogo: false,
  company: '',
  vatNumber: '',
  roleId: '',
  groups: [],
  source: '',
  email: '',
  website: '',
  landline: '',
  mobileNumbers: [{ ...EMPTY_PHONE }],
  whatsappNumbers: [{ ...EMPTY_PHONE }],
  whatsappSameAsMobile: false,
  active: true,
  defaultCurrency: 'INR',
  defaultLanguage: 'en',
  address: '',
  city: '',
  state: '',
  country: 'India',
  zip: '',
  // Contact person
  firstName: '',
  lastName: '',
  department: '',
  designation: '',
  contactEmail: '',
  contactLandline: '',
  contactMobileCountryCode: '+91',
  contactMobile: '',
  contactWhatsappCountryCode: '+91',
  contactWhatsapp: '',
  isMainAdmin: true,
  isChatAccount: false,
  // Login account
  hasUserAccount: false,
  createAccount: false,
  password: '',
  confirmPassword: '',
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
    return { values: initialValues, addresses: [] };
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
      return {
        id: `addr_${idx + 1}`,
        type: String(addr.type || 'BUY').toUpperCase(),
        address: addr.address || '',
        city: addr.city || '',
        state: addr.state || '',
        country: addr.country || 'India',
        zip: addr.zip || '',
        email: addr.email || '',
        mobileCountryCode: mParts.countryCode,
        mobile: mParts.number,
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
        ...emptyAddress('addr_1', 'BUY', customer.billingCountry || 'India'),
        address: customer.billingStreet || '',
        city: customer.billingCity || '',
        state: customer.billingState || '',
        country: customer.billingCountry || 'India',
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
        ...emptyAddress(`addr_${loadedAddresses.length + 1}`, 'SUPPLY', customer.shippingCountry || 'India'),
        address: customer.shippingStreet || '',
        city: customer.shippingCity || '',
        state: customer.shippingState || '',
        country: customer.shippingCountry || 'India',
        zip: customer.shippingZip || '',
      });
    }
  }

  const hasUserAccount = Boolean(customer.userId || customer.user?.id);

  return {
    values: {
      ...initialValues,
      logoFile: null,
      logoPreview: profile.logoUrl || '',
      removeLogo: false,
      company: customer.company || '',
      vatNumber: customer.vatNumber || '',
      roleId: profile.roleId || customer.user?.roleId || '',
      groups: Array.isArray(customer.groups) ? customer.groups.map(String) : [],
      source: profile.source || '',
      email: customer.email || '',
      website: customer.website || '',
      landline: profile.landline || '',
      mobileNumbers,
      whatsappNumbers,
      whatsappSameAsMobile: Boolean(profile.whatsappSameAsMobile),
      active: typeof customer.active === 'boolean' ? customer.active : true,
      defaultCurrency: customer.defaultCurrency || 'INR',
      defaultLanguage: normalizeLanguageValue(customer.defaultLanguage),
      address: customer.address || '',
      city: customer.city || '',
      state: customer.state || '',
      country: customer.country || 'India',
      zip: customer.zip || '',
      firstName: contact.firstName || '',
      lastName: contact.lastName || '',
      department: contact.department || '',
      designation: contact.designation || '',
      contactEmail: contact.email || customer.user?.email || '',
      contactLandline: contact.landline || '',
      contactMobileCountryCode: contactMobileParts.countryCode,
      contactMobile: contactMobileParts.number,
      contactWhatsappCountryCode: contactWhatsappParts.countryCode,
      contactWhatsapp: contactWhatsappParts.number,
      isMainAdmin: typeof contact.isMainAdmin === 'boolean' ? contact.isMainAdmin : true,
      isChatAccount: typeof contact.isChatAccount === 'boolean' ? contact.isChatAccount : false,
      hasUserAccount,
      createAccount: hasUserAccount,
      password: '',
      confirmPassword: '',
    },
    addresses: loadedAddresses,
  };
}

const CustomerFormContext = createContext(null);

function CustomerFormProviderInner({ initialCustomer = null, children }) {
  const isEdit = Boolean(initialCustomer?.id);
  const {
    countryOptions,
    phoneCodeOptions,
    currencyOptions,
    departmentOptions,
    designationOptions,
    roleOptions,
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
  const [errors, setErrors] = useState({});
  const idRef = useRef(initialState.addresses.length);

  // Sync state if initialCustomer arrives asynchronously
  useEffect(() => {
    const next = buildInitialState(initialCustomer, knownCodes);
    setValues(next.values);
    setAddresses(next.addresses);
    setErrors({});
    idRef.current = next.addresses.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCustomer?.id]);

  // Resolve legacy/default names/codes to dynamic option IDs once API options load
  useEffect(() => {
    if (countryOptions.length === 0) return;

    setValues((prev) => {
      const resolvedCountry = prev.country
        ? resolveOptionValue(prev.country, countryOptions, ['iso2', 'iso3'])
        : '';
      if (!resolvedCountry || resolvedCountry === prev.country) return prev;
      return { ...prev, country: resolvedCountry };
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

  useEffect(() => {
    if (currencyOptions.length === 0) return;
    setValues((prev) => {
      const resolved = prev.defaultCurrency
        ? resolveOptionValue(prev.defaultCurrency, currencyOptions)
        : '';
      if (!resolved || resolved === prev.defaultCurrency) return prev;
      return { ...prev, defaultCurrency: resolved };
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
  }, [designationOptions]);

  useEffect(() => {
    if (roleOptions.length === 0) return;
    setValues((prev) => {
      if (prev.roleId) {
        const resolved = resolveOptionValue(prev.roleId, roleOptions);
        if (resolved && resolved !== prev.roleId) {
          return { ...prev, roleId: resolved };
        }
      }
      return prev;
    });
  }, [roleOptions]);

  const setField = useCallback((name, value) => {
    setValues((v) => ({ ...v, [name]: typeof value === 'function' ? value(v[name]) : value }));
    setErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }, []);

  // Spread onto <Input /> : <Input {...bind('company')} />
  const bind = useCallback(
    (name) => ({
      value: values[name] ?? '',
      onChange: (e) => setField(name, e.target.value),
    }),
    [values, setField]
  );

  const defaultCountryValue = useMemo(() => {
    const india = resolveOptionValue('India', countryOptions);
    return india || 'India';
  }, [countryOptions]);

  const addAddress = useCallback(
    (type = 'BUY') => {
      idRef.current += 1;
      setAddresses((list) => [
        ...list,
        emptyAddress(`addr_${idRef.current}`, type, defaultCountryValue),
      ]);
    },
    [defaultCountryValue]
  );

  const updateAddress = useCallback((id, patch) => {
    setAddresses((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setErrors((e) => ({ ...e, [`addr:${id}:email`]: undefined }));
  }, []);

  const removeAddress = useCallback((id) => {
    setAddresses((list) => list.filter((a) => a.id !== id));
  }, []);

  const validate = useCallback(() => {
    const e = {};
    const v = values;

    if (!v.company.trim()) e.company = 'Company name is required';
    if (!v.roleId) e.roleId = 'Role is required';
    if (v.email && !EMAIL_REGEX.test(v.email)) e.email = 'Enter a valid email';
    if (v.vatNumber && !GSTIN_REGEX.test(v.vatNumber)) {
      e.vatNumber = 'Invalid GST number (15 characters)';
    }
    if (!v.firstName.trim()) e.firstName = 'First name is required';
    if (!v.lastName.trim()) e.lastName = 'Last name is required';
    if (v.contactEmail && !EMAIL_REGEX.test(v.contactEmail)) {
      e.contactEmail = 'Enter a valid email';
    }

    if (v.createAccount) {
      if (!v.contactEmail) e.contactEmail = 'Email is required to create an account';
      const passwordRequired = !isEdit || !v.hasUserAccount;
      if (passwordRequired || v.password || v.confirmPassword) {
        if (v.password.length < 8) e.password = 'Password must be at least 8 characters';
        if (v.confirmPassword !== v.password) e.confirmPassword = 'Passwords do not match';
      }
    }

    addresses.forEach((a) => {
      if (a.email && !EMAIL_REGEX.test(a.email)) e[`addr:${a.id}:email`] = 'Enter a valid email';
    });

    const clean = Object.fromEntries(Object.entries(e).filter(([, m]) => m));
    setErrors(clean);
    return Object.keys(clean).length === 0;
  }, [values, addresses, isEdit]);

  const toPayload = useCallback(() => {
    const v = values;
    const mobileNumbers = normalizePhones(v.mobileNumbers);
    const whatsappNumbers = v.whatsappSameAsMobile
      ? mobileNumbers
      : normalizePhones(v.whatsappNumbers);
    const defaultMobile = mobileNumbers.find((m) => m.isDefault) || mobileNumbers[0];

    const contactMobileFull = v.contactMobile?.trim()
      ? `${v.contactMobileCountryCode || '+91'}${v.contactMobile.trim()}`
      : null;
    const contactWhatsappFull = v.contactWhatsapp?.trim()
      ? `${v.contactWhatsappCountryCode || '+91'}${v.contactWhatsapp.trim()}`
      : null;

    return {
      ...(isEdit ? { id: initialCustomer.id } : {}),
      removeLogo: Boolean(v.removeLogo),
      customer: {
        company: v.company.trim(),
        vatNumber: v.vatNumber || null,
        roleId: v.roleId || null,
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
        defaultCurrency: v.defaultCurrency || null,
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
        department: v.department || null,
        designation: v.designation || null,
        email: v.contactEmail || null,
        landline: v.contactLandline || null,
        mobileCountryCode: v.contactMobileCountryCode || '+91',
        mobile: v.contactMobile?.trim() || null,
        mobileFull: contactMobileFull,
        whatsappCountryCode: v.contactWhatsappCountryCode || '+91',
        whatsapp: v.contactWhatsapp?.trim() || null,
        whatsappFull: contactWhatsappFull,
        isMainAdmin: v.isMainAdmin,
        isChatAccount: v.isChatAccount,
      },
      account: v.createAccount
        ? { create: true, ...(v.password ? { password: v.password } : {}) }
        : { create: false },
      addresses: addresses.map(({ id, ...rest }) => ({
        ...rest,
        email: rest.email || null,
        mobileCountryCode: rest.mobileCountryCode || '+91',
        mobile: rest.mobile?.trim() || null,
        whatsappCountryCode: rest.whatsappCountryCode || '+91',
        whatsapp: rest.whatsapp?.trim() || null,
      })),
      logoFile: v.logoFile,
    };
  }, [values, addresses, isEdit, initialCustomer?.id]);

  const reset = useCallback(() => {
    const next = buildInitialState(initialCustomer, knownCodes);
    setValues(next.values);
    setAddresses(next.addresses);
    setErrors({});
    idRef.current = next.addresses.length;
  }, [initialCustomer, knownCodes]);

  const api = useMemo(
    () => ({
      isEdit,
      values,
      errors,
      addresses,
      setField,
      bind,
      addAddress,
      updateAddress,
      removeAddress,
      validate,
      toPayload,
      reset,
    }),
    [
      isEdit,
      values,
      errors,
      addresses,
      setField,
      bind,
      addAddress,
      updateAddress,
      removeAddress,
      validate,
      toPayload,
      reset,
    ]
  );

  return <CustomerFormContext.Provider value={api}>{children}</CustomerFormContext.Provider>;
}

export function CustomerFormProvider({ initialCustomer = null, children }) {
  return (
    <FormOptionsProvider>
      <CustomerFormProviderInner initialCustomer={initialCustomer}>
        {children}
      </CustomerFormProviderInner>
    </FormOptionsProvider>
  );
}

export function useCustomerForm() {
  const ctx = useContext(CustomerFormContext);
  if (!ctx) throw new Error('useCustomerForm must be used inside <CustomerFormProvider>');
  return ctx;
}
