import { z } from 'zod';
import { getPasswordSchema } from './password-schema';

export const getSignupSchema = () => {
  return z
    .object({
      firstName: z
        .string()
        .trim()
        .min(1, { message: 'First name is required.' })
        .min(2, { message: 'First name must be at least 2 characters long.' }),
      lastName: z
        .string()
        .trim()
        .min(1, { message: 'Last name is required.' })
        .min(2, { message: 'Last name must be at least 2 characters long.' }),
      country: z
        .string()
        .trim()
        .min(1, { message: 'Country is required.' }),
      email: z
        .string()
        .trim()
        .min(1, { message: 'Email is required.' })
        .email({ message: 'Please enter a valid email address.' }),
      password: getPasswordSchema(),
      passwordConfirmation: z.string().min(1, {
        message: 'Password confirmation is required.',
      }),
      accept: z.boolean().refine((val) => val === true, {
        message: 'You must accept the terms and conditions.',
      }),
    })
    .refine((data) => data.password === data.passwordConfirmation, {
      message: 'Passwords do not match.',
      path: ['passwordConfirmation'],
    });
};