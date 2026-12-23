'use client';

import {
  Mail,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { useCustomerForm } from '../use-customer-form';
import { FormRow } from './form-row';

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

const LoginAccount = () => {
  const { isEdit, values, errors, bind, setField } = useCustomerForm();
  const isExistingUser = isEdit && values.hasUserAccount;
  const loginMethod = values.loginMethod === 'mobile_otp' ? 'mobile_otp' : 'email';
  const otpGateway = values.otpGateway === 'whatsapp' ? 'whatsapp' : 'sms';
  const contactMobileDisplay = values.contactMobile?.trim()
    ? `${values.contactMobileCountryCode || '+91'} ${values.contactMobile.trim()}`
    : '';

  return (
    <Card>
      <CardHeader id="contact_login">
        <CardTitle>Login Account</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <div className="flex items-center flex-wrap gap-2.5">
          <Label className="flex w-full max-w-56">Create Account</Label>
          <div className="flex items-center gap-2">
            <Switch
              size="sm"
              checked={Boolean(values.createAccount)}
              onCheckedChange={(c) => setField('createAccount', c)}
            />
            <Label className="text-sm text-foreground">
              Allow this contact to sign in
            </Label>
          </div>
        </div>

        {values.createAccount && (
          <>
            <FormRow label="Login Method">
              <div
                role="group"
                aria-label="Login method"
                className="inline-flex rounded-lg border border-input bg-muted/40 p-1 gap-1"
              >
                {LOGIN_METHODS.map(({ value, label, icon: Icon }) => {
                  const active = loginMethod === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setField('loginMethod', value)}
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

            {loginMethod === 'mobile_otp' ? (
              <>
                <FormRow
                  label="Login Mobile"
                  error={errors.contactMobile}
                >
                  <Input
                    type="tel"
                    value={contactMobileDisplay}
                    placeholder="Add mobile number"
                  />
                </FormRow>

                <FormRow label="OTP Gateway" required error={errors.otpGateway}>
                  <div
                    role="radiogroup"
                    aria-label="OTP gateway"
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    {OTP_GATEWAYS.map(({ value, label, description, icon: Icon }) => {
                      const active = otpGateway === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setField('otpGateway', value)}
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
                            <div className="text-sm font-medium leading-tight">
                              {label}
                            </div>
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
                  error={errors.contactEmail}
                >
                  <Input
                    type="email"
                    value={values.contactEmail ?? ''}
                    placeholder="Add email in Primary Contact"
                  />
                </FormRow>


                <FormRow
                  label="Password"
                  required={!isExistingUser}
                  hint={
                    isExistingUser
                      ? 'Leave blank to keep existing password'
                      : undefined
                  }
                  error={errors.password}
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      isExistingUser
                        ? 'Leave blank to keep current password'
                        : 'Min. 8 characters'
                    }
                    {...bind('password')}
                  />
                </FormRow>

                <FormRow
                  label="Confirm Password"
                  required={!isExistingUser || Boolean(values.password)}
                  error={errors.confirmPassword}
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    {...bind('confirmPassword')}
                  />
                </FormRow>
                <FormRow
                  label="Captcha"
                  hint="Validate customer email login with captcha and password"
                >
                  <div className="flex items-center gap-2.5">
                    <Switch
                      size="sm"
                      checked={Boolean(values.requireCaptcha)}
                      onCheckedChange={(c) => setField('requireCaptcha', c)}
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
      </CardContent>
    </Card>
  );
};

export { LoginAccount };
