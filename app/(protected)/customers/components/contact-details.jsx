'use client';

import { useState } from 'react';
import {
  Eye,
  EyeOff,
  Mail,
  MessageCircle,
  MessageSquare,
  Plus,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SelectSearch } from '@/components/ui/select-search';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { COUNTRY_OPTIONS } from '../constants';
import { useCustomerForm } from '../use-customer-form';
import { useFormOptions } from '../use-form-options';
import { FormRow, StackedField } from './form-row';
import { PhoneInput } from './phone-rows';

const LOGIN_METHODS = [
  { value: 'mobile_otp', label: 'Mobile OTP', icon: Smartphone },
  { value: 'email', label: 'Email', icon: Mail },
];

const OTP_GATEWAYS = [
  {
    value: 'sms',
    label: 'Send SMS',
    description: 'Send OTP via SMS',
    icon: MessageSquare,
  },
  {
    value: 'whatsapp',
    label: 'Send WhatsApp',
    description: 'Send OTP via WhatsApp',
    icon: MessageCircle,
  },
];

function LoginAccountFields({
  idPrefix,
  createAccount,
  onCreateAccountChange,
  loginMethod,
  onLoginMethodChange,
  otpGateway,
  onOtpGatewayChange,
  requireCaptcha,
  onRequireCaptchaChange,
  loginMobileCountryCode,
  loginMobile,
  onLoginMobileCountryCodeChange,
  onLoginMobileChange,
  phoneCodeOptions,
  mobileError,
  otpGatewayError,
  loginEmail,
  onLoginEmailChange,
  emailError,
  password,
  onPasswordChange,
  passwordError,
  confirmPassword,
  onConfirmPasswordChange,
  confirmPasswordError,
  isExistingUser,
  hintSubject = 'contact',
}) {
  const method = loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email';
  const gateway = otpGateway === 'whatsapp' ? 'whatsapp' : 'sms';
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  return (
    <div className="border-t border-border pt-4 mt-2 grid gap-4">
      <div>
        <h5 className="text-sm font-medium text-foreground">Login Account</h5>
        <p className="text-xs text-muted-foreground">
          Linked with user account using this {hintSubject}&apos;s details.
        </p>
      </div>

      <div className="flex items-center flex-wrap gap-2.5">
        <Label className="flex w-full max-w-56">Create Account</Label>
        <div className="flex items-center gap-2">
          <Switch
            size="sm"
            checked={Boolean(createAccount)}
            onCheckedChange={onCreateAccountChange}
          />
        </div>
      </div>

      {createAccount && (
        <>
          <FormRow label="Login Method">
            <div
              role="group"
              aria-label="Login method"
              className="inline-flex rounded-lg border border-input bg-muted/40 p-1 gap-1"
            >
              {LOGIN_METHODS.map(({ value, label, icon: Icon }) => {
                const active = method === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onLoginMethodChange(value)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                    )}
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                );
              })}
            </div>
          </FormRow>

          {method === 'mobile_otp' ? (
            <>
              <FormRow
                label="Login Mobile"
                error={mobileError}
              >
                <PhoneInput
                  countryCode={loginMobileCountryCode || '+91'}
                  number={loginMobile ?? ''}
                  onCountryCodeChange={onLoginMobileCountryCodeChange}
                  onNumberChange={onLoginMobileChange}
                  codeOptions={phoneCodeOptions}
                  placeholder="Enter login mobile number"
                />
              </FormRow>

              <FormRow label="OTP Gateway" required error={otpGatewayError}>
                <div
                  role="radiogroup"
                  aria-label="OTP gateway"
                  className="grid gap-3 sm:grid-cols-2"
                >
                  {OTP_GATEWAYS.map(({ value, label, description, icon: Icon }) => {
                    const active = gateway === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onOtpGatewayChange(value)}
                        className={cn(
                          'flex items-center gap-3 rounded-lg border p-3.5 text-left transition-colors cursor-pointer',
                          active
                            ? 'border-primary bg-primary/5 text-foreground'
                            : 'border-input hover:border-primary/40 hover:bg-muted/30'
                        )}
                      >
                        <div
                          className={cn(
                            'flex size-9 shrink-0 items-center justify-center rounded-md border',
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-input bg-background text-muted-foreground'
                          )}
                        >
                          <Icon className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium leading-tight">{label}</div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </FormRow>
            </>
          ) : (
            <>
              <FormRow
                label="Login Email"
                error={emailError}
              >
                <Input
                  id={`${idPrefix}-login-email`}
                  type="email"
                  value={loginEmail ?? ''}
                  onChange={(e) => onLoginEmailChange(e.target.value)}
                  placeholder="Enter login email address"
                />
              </FormRow>

              <FormRow
                label="Password"
                required={!isExistingUser}
                hint={isExistingUser ? 'Leave blank to keep existing password' : undefined}
                error={passwordError}
              >
                <div className="relative">
                  <Input
                    id={`${idPrefix}-password`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="pe-9"
                    placeholder={
                      isExistingUser ? 'Leave blank to keep current password' : 'Min. 8 characters'
                    }
                    value={password ?? ''}
                    onChange={(e) => onPasswordChange(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </FormRow>

              <FormRow
                label="Confirm Password"
                required={!isExistingUser || Boolean(password)}
                error={confirmPasswordError}
              >
                <div className="relative">
                  <Input
                    id={`${idPrefix}-confirm-password`}
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="pe-9"
                    placeholder="Re-enter password"
                    value={confirmPassword ?? ''}
                    onChange={(e) => onConfirmPasswordChange(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </FormRow>

              <FormRow
                label="Captcha"
                hint="Validate customer email login with captcha and password"
              >
                <div className="flex items-center gap-2.5">
                  <Switch
                    size="sm"
                    checked={Boolean(requireCaptcha)}
                    onCheckedChange={onRequireCaptchaChange}
                  />
                  <ShieldCheck className="size-4 text-muted-foreground" />
                  <Label className="text-sm text-foreground">
                    Require captcha validation on sign in
                  </Label>
                </div>
              </FormRow>
            </>
          )}
        </>
      )}
    </div>
  );
}

const ContactDetails = () => {
  const {
    isEdit,
    values,
    errors,
    additionalContacts,
    bind,
    setField,
    addContact,
    updateContact,
    removeContact,
    makePrimaryContact,
  } = useCustomerForm();
  const {
    countryOptions,
    departmentOptions,
    designationOptions,
    roleOptions,
    phoneCodeOptions,
    loading,
  } = useFormOptions();

  const resolvedCountries = countryOptions.length > 0 ? countryOptions : COUNTRY_OPTIONS;
  const isExistingUser = isEdit && values.hasUserAccount;

  // Roles selected at the Company level -> auto-populated as checkboxes on each contact
  const selectedCompanyRoles = (Array.isArray(values.roleIds) ? values.roleIds : [])
    .map((id) => String(id))
    .map((id) => {
      const match = roleOptions.find((opt) => String(opt.value) === id);
      return match ? { value: id, label: match.label } : null;
    })
    .filter(Boolean);

  const togglePrimaryRole = (roleId, checked) => {
    const current = Array.isArray(values.contactRoleIds)
      ? values.contactRoleIds.map(String)
      : [];
    const next = checked
      ? [...new Set([...current, roleId])]
      : current.filter((id) => id !== roleId);
    setField('contactRoleIds', next);
  };

  const toggleAdditionalRole = (contact, roleId, checked) => {
    const current = Array.isArray(contact.roleIds)
      ? contact.roleIds.map(String)
      : [];
    const next = checked
      ? [...new Set([...current, roleId])]
      : current.filter((id) => id !== roleId);
    updateContact(contact.id, { roleIds: next });
  };

  const onPrimaryWhatsappSameChange = (checked) => {
    const same = Boolean(checked);
    setField('contactWhatsappSameAsMobile', same);
    if (same) {
      setField('contactWhatsappCountryCode', values.contactMobileCountryCode || '+91');
      setField('contactWhatsapp', values.contactMobile || '');
    }
  };

  return (
    <Card>
      <CardHeader id="contact_details">
        <CardTitle>Contacts</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <div className="flex items-center justify-between flex-wrap gap-2.5">
          <div>
            <h4 className="text-sm font-medium text-foreground">Primary Contact</h4>
            <p className="text-xs text-muted-foreground">
              Primary contact details for this vendor.
            </p>
          </div>
        </div>
        <FormRow label="First Name" required error={errors.firstName}>
          <Input type="text" placeholder="First name" {...bind('firstName')} />
        </FormRow>

        <FormRow label="Last Name" required error={errors.lastName}>
          <Input type="text" placeholder="Last name" {...bind('lastName')} />
        </FormRow>

        <FormRow label="Country" required error={errors.contactCountry}>
          <SelectSearch
            value={values.contactCountry}
            onValueChange={(v) => setField('contactCountry', v)}
            options={resolvedCountries}
            disabled={loading && countryOptions.length === 0}
            placeholder={
              loading && countryOptions.length === 0 ? 'Loading countries...' : 'Select country'
            }
            searchPlaceholder="Search country..."
          />
        </FormRow>

        <FormRow label="Department">
          <SelectSearch
            value={values.department}
            onValueChange={(v) => setField('department', v)}
            options={departmentOptions}
            disabled={loading && departmentOptions.length === 0}
            placeholder={
              loading && departmentOptions.length === 0
                ? 'Loading departments...'
                : 'Select department'
            }
            searchPlaceholder="Search department..."
          />
        </FormRow>

        <FormRow label="Designation">
          <SelectSearch
            value={values.designation}
            onValueChange={(v) => setField('designation', v)}
            options={designationOptions}
            disabled={loading && designationOptions.length === 0}
            placeholder={
              loading && designationOptions.length === 0
                ? 'Loading designations...'
                : 'Select designation'
            }
            searchPlaceholder="Search designation..."
          />
        </FormRow>

        <FormRow label="Email Address" error={errors.contactEmail}>
          <Input type="email" placeholder="name@company.com" {...bind('contactEmail')} />
        </FormRow>

        <FormRow label="Landline">
          <Input type="tel" placeholder="Landline" {...bind('contactLandline')} />
        </FormRow>

        <FormRow label="Mobile" error={errors.contactMobile}>
          <PhoneInput
            countryCode={values.contactMobileCountryCode}
            number={values.contactMobile}
            onCountryCodeChange={(code) => {
              setField('contactMobileCountryCode', code);
              if (values.contactWhatsappSameAsMobile) {
                setField('contactWhatsappCountryCode', code);
              }
            }}
            onNumberChange={(num) => {
              setField('contactMobile', num);
              if (values.contactWhatsappSameAsMobile) {
                setField('contactWhatsapp', num);
              }
            }}
            codeOptions={phoneCodeOptions}
            placeholder="Mobile Number"
          />
        </FormRow>

        <FormRow label="WhatsApp Number">
          <div className="space-y-2.5">
            <PhoneInput
              countryCode={
                values.contactWhatsappSameAsMobile
                  ? values.contactMobileCountryCode
                  : values.contactWhatsappCountryCode
              }
              number={
                values.contactWhatsappSameAsMobile
                  ? values.contactMobile
                  : values.contactWhatsapp
              }
              onCountryCodeChange={(code) => setField('contactWhatsappCountryCode', code)}
              onNumberChange={(num) => setField('contactWhatsapp', num)}
              codeOptions={phoneCodeOptions}
              placeholder="WhatsApp Number"
              disabled={Boolean(values.contactWhatsappSameAsMobile)}
            />
            <div className="flex items-center gap-2">
              <Checkbox
                id="contact-whatsapp-same-as-mobile"
                checked={Boolean(values.contactWhatsappSameAsMobile)}
                onCheckedChange={onPrimaryWhatsappSameChange}
              />
              <Label
                htmlFor="contact-whatsapp-same-as-mobile"
                className="cursor-pointer text-sm font-normal"
              >
                Same as Mobile
              </Label>
            </div>
          </div>
        </FormRow>

        <div className="flex items-center flex-wrap gap-2.5">
          <Label className="flex w-full max-w-56">Chat Account</Label>
          <div className="flex items-center gap-2">
            <Switch
              size="sm"
              checked={values.isChatAccount}
              onCheckedChange={(c) => setField('isChatAccount', c)}
            />
            <Label className="text-sm text-foreground">Enable chat for this contact</Label>
          </div>
        </div>

        {/* Auto-populated Role checkboxes from Company Details */}
        {selectedCompanyRoles.length > 0 && (
          <FormRow label="Role">
            <div className="flex flex-wrap items-center gap-4 pt-1">
              {selectedCompanyRoles.map((role) => {
                const checked = Array.isArray(values.contactRoleIds)
                  ? values.contactRoleIds.map(String).includes(role.value)
                  : false;
                return (
                  <label
                    key={role.value}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(val) =>
                        togglePrimaryRole(role.value, Boolean(val))
                      }
                    />
                    <span>{role.label}</span>
                  </label>
                );
              })}
            </div>
          </FormRow>
        )}

        {/* Primary Contact Login Account */}
        <div id="contact_login">
          <LoginAccountFields
            idPrefix="primary-contact"
            createAccount={values.createAccount}
            onCreateAccountChange={(c) => setField('createAccount', c)}
            loginMethod={values.loginMethod}
            onLoginMethodChange={(v) => setField('loginMethod', v)}
            otpGateway={values.otpGateway}
            onOtpGatewayChange={(v) => setField('otpGateway', v)}
            requireCaptcha={values.requireCaptcha}
            onRequireCaptchaChange={(c) => setField('requireCaptcha', c)}
            loginMobileCountryCode={values.loginMobileCountryCode}
            loginMobile={values.loginMobile}
            onLoginMobileCountryCodeChange={(code) => setField('loginMobileCountryCode', code)}
            onLoginMobileChange={(num) => setField('loginMobile', num)}
            phoneCodeOptions={phoneCodeOptions}
            mobileError={errors.loginMobile || errors.contactMobile}
            otpGatewayError={errors.otpGateway}
            loginEmail={values.loginEmail}
            onLoginEmailChange={(val) => setField('loginEmail', val)}
            emailError={errors.loginEmail || errors.contactEmail}
            password={values.password}
            onPasswordChange={(val) => setField('password', val)}
            passwordError={errors.password}
            confirmPassword={values.confirmPassword}
            onConfirmPasswordChange={(val) => setField('confirmPassword', val)}
            confirmPasswordError={errors.confirmPassword}
            isExistingUser={isExistingUser}
            hintSubject="primary contact"
          />
        </div>

        {/* Additional Contacts Section */}
        <div className="border-t border-border pt-5 mt-2 grid gap-4">
          <div className="flex items-center justify-between flex-wrap gap-2.5">
            <div>
              <h4 className="text-sm font-medium text-foreground">Additional Contacts</h4>
              <p className="text-xs text-muted-foreground">
                Optional. Add more contact persons for this vendor.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addContact}>
              <Plus /> Add Contact
            </Button>
          </div>

          {additionalContacts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
              No additional contacts added yet.
            </div>
          ) : (
            additionalContacts.map((c, index) => {
              const cIsExistingUser = isEdit && Boolean(c.hasUserAccount);

              return (
                <div key={c.id} className="rounded-lg border border-input p-4 grid gap-4">
                  <div className="flex items-center justify-between flex-wrap gap-2.5 border-b border-border pb-3">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-sm font-medium text-foreground">
                        Additional Contact #{index + 1}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => makePrimaryContact(c.id)}
                        className="h-7 text-xs gap-1.5"
                      >
                        <Star className="size-3.5" />
                        Make Primary Account
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      mode="icon"
                      size="sm"
                      aria-label="Remove contact"
                      onClick={() => removeContact(c.id)}
                    >
                      <Trash2 />
                    </Button>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <StackedField
                      label="First Name"
                      required
                      error={errors[`contact:${c.id}:firstName`]}
                    >
                      <Input
                        type="text"
                        placeholder="First name"
                        value={c.firstName ?? ''}
                        onChange={(e) => updateContact(c.id, { firstName: e.target.value })}
                      />
                    </StackedField>
                    <StackedField
                      label="Last Name"
                      required
                      error={errors[`contact:${c.id}:lastName`]}
                    >
                      <Input
                        type="text"
                        placeholder="Last name"
                        value={c.lastName ?? ''}
                        onChange={(e) => updateContact(c.id, { lastName: e.target.value })}
                      />
                    </StackedField>
                    <StackedField
                      label="Country"
                      required
                      error={errors[`contact:${c.id}:country`]}
                    >
                      <SelectSearch
                        value={c.country ?? ''}
                        onValueChange={(v) => updateContact(c.id, { country: v })}
                        options={resolvedCountries}
                        disabled={loading && countryOptions.length === 0}
                        placeholder={
                          loading && countryOptions.length === 0
                            ? 'Loading countries...'
                            : 'Select country'
                        }
                        searchPlaceholder="Search country..."
                      />
                    </StackedField>
                    <StackedField label="Department">
                      <SelectSearch
                        value={c.department ?? ''}
                        onValueChange={(v) => updateContact(c.id, { department: v })}
                        options={departmentOptions}
                        disabled={loading && departmentOptions.length === 0}
                        placeholder={
                          loading && departmentOptions.length === 0
                            ? 'Loading departments...'
                            : 'Select department'
                        }
                        searchPlaceholder="Search department..."
                      />
                    </StackedField>
                    <StackedField label="Designation">
                      <SelectSearch
                        value={c.designation ?? ''}
                        onValueChange={(v) => updateContact(c.id, { designation: v })}
                        options={designationOptions}
                        disabled={loading && designationOptions.length === 0}
                        placeholder={
                          loading && designationOptions.length === 0
                            ? 'Loading designations...'
                            : 'Select designation'
                        }
                        searchPlaceholder="Search designation..."
                      />
                    </StackedField>
                    <StackedField label="Email Address" error={errors[`contact:${c.id}:email`]}>
                      <Input
                        type="email"
                        placeholder="name@company.com"
                        value={c.email ?? ''}
                        onChange={(e) => updateContact(c.id, { email: e.target.value })}
                      />
                    </StackedField>
                    <StackedField label="Landline">
                      <Input
                        type="tel"
                        placeholder="Landline"
                        value={c.landline ?? ''}
                        onChange={(e) => updateContact(c.id, { landline: e.target.value })}
                      />
                    </StackedField>
                    <StackedField label="Mobile" error={errors[`contact:${c.id}:mobile`]}>
                      <PhoneInput
                        countryCode={c.mobileCountryCode}
                        number={c.mobile}
                        onCountryCodeChange={(code) =>
                          updateContact(c.id, {
                            mobileCountryCode: code,
                            ...(c.whatsappSameAsMobile ? { whatsappCountryCode: code } : {}),
                          })
                        }
                        onNumberChange={(num) =>
                          updateContact(c.id, {
                            mobile: num,
                            ...(c.whatsappSameAsMobile ? { whatsapp: num } : {}),
                          })
                        }
                        codeOptions={phoneCodeOptions}
                        placeholder="Mobile Number"
                      />
                    </StackedField>
                    <StackedField label="WhatsApp Number" className="md:col-span-2">
                      <div className="space-y-2">
                        <PhoneInput
                          countryCode={
                            c.whatsappSameAsMobile ? c.mobileCountryCode : c.whatsappCountryCode
                          }
                          number={c.whatsappSameAsMobile ? c.mobile : c.whatsapp}
                          onCountryCodeChange={(code) =>
                            updateContact(c.id, { whatsappCountryCode: code })
                          }
                          onNumberChange={(num) => updateContact(c.id, { whatsapp: num })}
                          codeOptions={phoneCodeOptions}
                          placeholder="WhatsApp Number"
                          disabled={Boolean(c.whatsappSameAsMobile)}
                        />
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={`contact-${c.id}-wa-same`}
                            checked={Boolean(c.whatsappSameAsMobile)}
                            onCheckedChange={(checked) => {
                              const same = Boolean(checked);
                              updateContact(c.id, {
                                whatsappSameAsMobile: same,
                                ...(same
                                  ? {
                                    whatsappCountryCode: c.mobileCountryCode || '+91',
                                    whatsapp: c.mobile || '',
                                  }
                                  : {}),
                              });
                            }}
                          />
                          <Label
                            htmlFor={`contact-${c.id}-wa-same`}
                            className="cursor-pointer text-sm font-normal"
                          >
                            Same as Mobile
                          </Label>
                        </div>
                      </div>
                    </StackedField>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 pt-1">
                    <div className="flex items-center gap-2">
                      <Switch
                        size="sm"
                        checked={Boolean(c.isChatAccount)}
                        onCheckedChange={(checked) =>
                          updateContact(c.id, { isChatAccount: checked })
                        }
                      />
                      <Label className="text-sm text-foreground">Chat Account</Label>
                    </div>

                    {selectedCompanyRoles.length > 0 && (
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="text-sm font-medium text-foreground">Role :</span>
                        {selectedCompanyRoles.map((role) => {
                          const checked = Array.isArray(c.roleIds)
                            ? c.roleIds.map(String).includes(role.value)
                            : false;
                          return (
                            <label
                              key={role.value}
                              className="flex cursor-pointer items-center gap-2 text-sm"
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(val) =>
                                  toggleAdditionalRole(c, role.value, Boolean(val))
                                }
                              />
                              <span>{role.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Additional Contact Login Account (linked with User table) */}
                  <LoginAccountFields
                    idPrefix={`contact-${c.id}`}
                    createAccount={Boolean(c.createAccount)}
                    onCreateAccountChange={(checked) =>
                      updateContact(c.id, { createAccount: Boolean(checked) })
                    }
                    loginMethod={c.loginMethod}
                    onLoginMethodChange={(v) => updateContact(c.id, { loginMethod: v })}
                    otpGateway={c.otpGateway}
                    onOtpGatewayChange={(v) => updateContact(c.id, { otpGateway: v })}
                    requireCaptcha={c.requireCaptcha}
                    onRequireCaptchaChange={(checked) =>
                      updateContact(c.id, { requireCaptcha: Boolean(checked) })
                    }
                    loginMobileCountryCode={c.loginMobileCountryCode}
                    loginMobile={c.loginMobile}
                    onLoginMobileCountryCodeChange={(code) =>
                      updateContact(c.id, { loginMobileCountryCode: code })
                    }
                    onLoginMobileChange={(num) => updateContact(c.id, { loginMobile: num })}
                    phoneCodeOptions={phoneCodeOptions}
                    mobileError={errors[`contact:${c.id}:loginMobile`] || errors[`contact:${c.id}:mobile`]}
                    otpGatewayError={errors[`contact:${c.id}:otpGateway`]}
                    loginEmail={c.loginEmail}
                    onLoginEmailChange={(val) => updateContact(c.id, { loginEmail: val })}
                    emailError={errors[`contact:${c.id}:loginEmail`] || errors[`contact:${c.id}:email`]}
                    password={c.password}
                    onPasswordChange={(val) => updateContact(c.id, { password: val })}
                    passwordError={errors[`contact:${c.id}:password`]}
                    confirmPassword={c.confirmPassword}
                    onConfirmPasswordChange={(val) => updateContact(c.id, { confirmPassword: val })}
                    confirmPasswordError={errors[`contact:${c.id}:confirmPassword`]}
                    isExistingUser={cIsExistingUser}
                    hintSubject="contact"
                  />
                </div>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export { ContactDetails };
