'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { EMAIL_REGEX, EMPTY_PHONE, GSTIN_REGEX } from './constants';

const emptyAddress = (id, type = 'BUY') => ({
  id,
  type,
  address: '',
  city: '',
  state: '',
  country: 'India',
  zip: '',
  email: '',
  mobile: '',
  whatsapp: '',
});

const initialValues = {
  // Company
  logoFile: null,
  logoPreview: '',
  company: '',
  vatNumber: '',
  roleId: '',
  source: '',
  email: '',
  website: '', // stored with the https:// prefix, or ''
  landline: '',
  mobileNumbers: [{ ...EMPTY_PHONE }],
  whatsappNumbers: [{ ...EMPTY_PHONE }],
  whatsappSameAsMobile: false,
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
  contactMobile: '',
  contactWhatsapp: '',
  isMainAdmin: true,
  isChatAccount: false,
  // Login account
  createAccount: false,
  password: '',
  confirmPassword: '',
};

// Drop empty rows and make sure exactly one remaining row is the default.
function normalizePhones(rows) {
  const filled = rows
    .filter((r) => r.number?.trim())
    .map((r) => ({ countryCode: r.countryCode, number: r.number.trim(), isDefault: Boolean(r.isDefault) }));
  if (filled.length && !filled.some((r) => r.isDefault)) filled[0].isDefault = true;
  return filled;
}

const CustomerFormContext = createContext(null);

export function CustomerFormProvider({ children }) {
  const [values, setValues] = useState(initialValues);
  const [addresses, setAddresses] = useState([]);
  const [errors, setErrors] = useState({});
  const idRef = useRef(0);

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

  const addAddress = useCallback((type = 'BUY') => {
    idRef.current += 1;
    setAddresses((list) => [...list, emptyAddress(`addr_${idRef.current}`, type)]);
  }, []);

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
    if (v.vatNumber && !GSTIN_REGEX.test(v.vatNumber)) e.vatNumber = 'Invalid GST number (15 characters)';
    if (!v.firstName.trim()) e.firstName = 'First name is required';
    if (v.contactEmail && !EMAIL_REGEX.test(v.contactEmail)) e.contactEmail = 'Enter a valid email';

    if (v.createAccount) {
      if (!v.contactEmail) e.contactEmail = 'Email is required to create an account';
      if (v.password.length < 8) e.password = 'Password must be at least 8 characters';
      if (v.confirmPassword !== v.password) e.confirmPassword = 'Passwords do not match';
    }

    addresses.forEach((a) => {
      if (a.email && !EMAIL_REGEX.test(a.email)) e[`addr:${a.id}:email`] = 'Enter a valid email';
    });

    const clean = Object.fromEntries(Object.entries(e).filter(([, m]) => m));
    setErrors(clean);
    return Object.keys(clean).length === 0;
  }, [values, addresses]);

  // Shape that maps 1:1 onto the Prisma models (Customer / CustomerContact / CustomerAddress)
  const toPayload = useCallback(() => {
    const v = values;
    const mobileNumbers = normalizePhones(v.mobileNumbers);
    const whatsappNumbers = v.whatsappSameAsMobile ? mobileNumbers : normalizePhones(v.whatsappNumbers);
    const defaultMobile = mobileNumbers.find((m) => m.isDefault);
    return {
      customer: {
        company: v.company.trim(),
        vatNumber: v.vatNumber || null,
        roleId: v.roleId || null,
        source: v.source || null,
        email: v.email || null,
        website: v.website || null,
        landline: v.landline || null,
        phone: defaultMobile ? `${defaultMobile.countryCode}${defaultMobile.number}` : null,
        mobileNumbers,
        whatsappNumbers,
        whatsappSameAsMobile: v.whatsappSameAsMobile,
        defaultCurrency: v.defaultCurrency,
        defaultLanguage: v.defaultLanguage,
        address: v.address || null,
        city: v.city || null,
        state: v.state || null,
        country: v.country || null,
        zip: v.zip || null,
      },
      contact: {
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim() || null,
        department: v.department || null,
        designation: v.designation || null,
        email: v.contactEmail || null,
        landline: v.contactLandline || null,
        mobile: v.contactMobile || null,
        whatsapp: v.contactWhatsapp || null,
        isMainAdmin: v.isMainAdmin,
        isChatAccount: v.isChatAccount,
      },
      account: v.createAccount ? { create: true, password: v.password } : { create: false },
      addresses: addresses.map(({ id, ...rest }) => ({
        ...rest,
        email: rest.email || null,
        mobile: rest.mobile || null,
        whatsapp: rest.whatsapp || null,
      })),
      logoFile: v.logoFile, // File | null -> send via FormData
    };
  }, [values, addresses]);

  const reset = useCallback(() => {
    setValues(initialValues);
    setAddresses([]);
    setErrors({});
  }, []);

  const api = useMemo(
    () => ({ values, errors, addresses, setField, bind, addAddress, updateAddress, removeAddress, validate, toPayload, reset }),
    [values, errors, addresses, setField, bind, addAddress, updateAddress, removeAddress, validate, toPayload, reset]
  );

  return <CustomerFormContext.Provider value={api}>{children}</CustomerFormContext.Provider>;
}

export function useCustomerForm() {
  const ctx = useContext(CustomerFormContext);
  if (!ctx) throw new Error('useCustomerForm must be used inside <CustomerFormProvider>');
  return ctx;
}
