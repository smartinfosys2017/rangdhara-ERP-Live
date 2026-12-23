export const CURRENCY_OPTIONS = [
  { value: 'INR', label: 'Indian Rupee (INR)' },
  { value: 'USD', label: 'United States Dollar (USD)' },
  { value: 'EUR', label: 'Euro (EUR)' },
  { value: 'GBP', label: 'British Pound (GBP)' },
  { value: 'AED', label: 'UAE Dirham (AED)' },
  { value: 'SGD', label: 'Singapore Dollar (SGD)' },
  { value: 'AUD', label: 'Australian Dollar (AUD)' },
  { value: 'CAD', label: 'Canadian Dollar (CAD)' },
];

export const LANGUAGE_OPTIONS = [
  { value: 'ar', label: 'Arabic' },
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'French' },
  { value: 'gu', label: 'Gujarati' },
  { value: 'hi', label: 'Hindi' },
  { value: 'mr', label: 'Marathi' },
  { value: 'es', label: 'Spanish' },
];

export const COUNTRY_OPTIONS = [
  'India', 'United States', 'United Kingdom', 'United Arab Emirates', 'Singapore',
  'Australia', 'Canada', 'Germany', 'France', 'Saudi Arabia', 'Qatar', 'Oman',
  'Kuwait', 'Bahrain', 'Bangladesh', 'Nepal', 'Sri Lanka', 'China', 'Japan',
  'Malaysia', 'South Africa',
].map((c) => ({ value: c, label: c }));

export const SOURCE_OPTIONS = [
  { value: 'website', label: 'Website' },
  { value: 'referral', label: 'Referral' },
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'cold_call', label: 'Cold call' },
  { value: 'social_media', label: 'Social media' },
  { value: 'exhibition', label: 'Exhibition / Event' },
  { value: 'other', label: 'Other' },
];

export const ADDRESS_TYPE_OPTIONS = [
  { value: 'Billing', label: 'Billing' },
  { value: 'Shipping', label: 'Shipping' },
];

export const ADDRESS_FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  ...ADDRESS_TYPE_OPTIONS,
];

// Indian GSTIN: 2 digits state code + PAN (10) + entity no. + 'Z' + checksum
export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// One row of the repeatable mobile / WhatsApp inputs
export const EMPTY_PHONE = { countryCode: '+91', number: '', isDefault: true };
