'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useCustomerForm } from '../use-customer-form';
import { FormRow } from './form-row';

const LoginAccount = () => {
  const { isEdit, values, errors, bind, setField } = useCustomerForm();
  const isExistingUser = isEdit && values.hasUserAccount;

  return (
    <Card>
      <CardHeader id="contact_login">
        <CardTitle>Login Account</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 lg:py-7.5">
        <div className="flex items-center flex-wrap gap-2.5">
          <Label className="flex w-full max-w-56">Create Account</Label>
          <div className="flex items-center gap-2">
            <Switch size="sm" checked={values.createAccount} onCheckedChange={(c) => setField('createAccount', c)} />
            <Label className="text-sm text-foreground">Allow this contact to sign in</Label>
          </div>
        </div>

        {values.createAccount && (
          <>
            <FormRow label="Login Email" hint="Uses the contact's email address">
              <Input type="email" value={values.contactEmail} disabled />
              {errors.contactEmail && <p className="mt-1.5 text-xs text-destructive">{errors.contactEmail}</p>}
            </FormRow>
            <FormRow
              label="Password"
              required={!isExistingUser}
              hint={isExistingUser ? 'Leave blank to keep existing password' : undefined}
              error={errors.password}
            >
              <Input
                type="password"
                autoComplete="new-password"
                placeholder={isExistingUser ? 'Leave blank to keep current password' : 'Min. 8 characters'}
                {...bind('password')}
              />
            </FormRow>
            <FormRow label="Confirm Password" required={!isExistingUser || Boolean(values.password)} error={errors.confirmPassword}>
              <Input
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter password"
                {...bind('confirmPassword')}
              />
            </FormRow>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export { LoginAccount };
