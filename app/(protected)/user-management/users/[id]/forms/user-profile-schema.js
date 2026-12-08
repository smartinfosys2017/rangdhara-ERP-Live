import { z } from 'zod';

export const UserProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  country: z.string().min(1, 'Please select a country'),
  email: z.string().trim().email('Enter a valid email address'),
  roleId: z.string().min(1, 'Please select a role'),
  status: z.string().min(1, 'Please select a status'),

  password: z.string().optional(),
  confirmPassword: z.string().optional(),

  avatar: z.any().optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.password || data.confirmPassword) {
    if (!data.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['password'],
        message: 'Please enter a new password',
      });
    } else {
      if (data.password.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: 'Password must be at least 8 characters',
        });
      }

      if (!/[A-Z]/.test(data.password)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: 'Password must contain an uppercase letter',
        });
      }

      if (!/[a-z]/.test(data.password)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: 'Password must contain a lowercase letter',
        });
      }

      if (!/[0-9]/.test(data.password)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: 'Password must contain a number',
        });
      }

      if (!/[^A-Za-z0-9]/.test(data.password)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message: 'Password must contain a special character',
        });
      }
    }

    if (!data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'Please confirm your password',
      });
    } else if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirmPassword'],
        message: 'Passwords do not match',
      });
    }
  }
});