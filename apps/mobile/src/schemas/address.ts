import { z } from 'zod';

export const ADDRESS_LABELS = ['Home', 'Work', 'Other'] as const;
export type AddressLabelOption = (typeof ADDRESS_LABELS)[number];

/**
 * Validates Indian mobile numbers (10 digits starting with 6-9, optionally prefixed with +91, 91, or 0)
 * after stripping spaces and hyphens.
 */
export function normalizeIndianPhone(raw: string): string {
  return raw.replace(/[\s()-]/g, '').trim();
}

export const indianPhoneRegex = /^(?:\+?91|0)?[6-9][0-9]{9}$/;
export const indianPostalCodeRegex = /^[1-9][0-9]{5}$/;

export const addressSchema = z.object({
  label: z.enum(ADDRESS_LABELS, { message: 'Select Home, Work, or Other' }),
  recipientName: z.string().trim().min(2, 'Recipient name is required').max(80, 'Name is too long'),
  phone: z
    .string()
    .transform(normalizeIndianPhone)
    .refine((val) => indianPhoneRegex.test(val), {
      message: 'Enter a valid 10-digit Indian mobile number',
    }),
  addressLine1: z
    .string()
    .trim()
    .min(5, 'House / flat / building details required')
    .max(160, 'Address line 1 is too long'),
  addressLine2: z
    .string()
    .trim()
    .max(160, 'Address line 2 is too long')
    .optional()
    .or(z.literal('')),
  landmark: z
    .string()
    .trim()
    .max(120, 'Landmark is too long')
    .optional()
    .or(z.literal('')),
  locality: z.string().trim().min(2, 'Locality / area is required').max(100),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().min(2, 'State is required').max(80),
  postalCode: z
    .string()
    .trim()
    .regex(indianPostalCodeRegex, 'Enter a valid 6-digit Indian PIN code'),
  deliveryInstructions: z
    .string()
    .trim()
    .max(240, 'Instructions are too long')
    .optional()
    .or(z.literal('')),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  isDefault: z.boolean(),
});

export type AddressFormValues = z.infer<typeof addressSchema>;
