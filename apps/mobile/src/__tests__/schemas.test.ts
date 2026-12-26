import { addressSchema } from '@/schemas/address';
import { signInSchema, signUpSchema } from '@/schemas/auth';

describe('validation schemas', () => {
  it('validates signIn inputs', () => {
    expect(signInSchema.safeParse({ email: 'user@example.com', password: 'secret12' }).success).toBe(
      true,
    );
    expect(signInSchema.safeParse({ email: 'bad-email', password: '123' }).success).toBe(false);
  });

  it('validates signUp phone format', () => {
    expect(
      signUpSchema.safeParse({
        fullName: 'Aarav Sharma',
        phone: '+919876543210',
        email: 'aarav@example.com',
        password: 'password123',
      }).success,
    ).toBe(true);

    expect(
      signUpSchema.safeParse({
        fullName: 'Aarav',
        phone: '123',
        email: 'aarav@example.com',
        password: 'password123',
      }).success,
    ).toBe(false);
  });

  it('validates Indian phone numbers, 6-digit PIN codes, and address types in addressSchema', () => {
    const valid = addressSchema.safeParse({
      label: 'Home',
      recipientName: 'Aarav',
      phone: '+91 98765-43210',
      addressLine1: 'Flat 201, Green Park',
      addressLine2: 'MG Road',
      landmark: 'Near Metro',
      locality: 'Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400050',
      deliveryInstructions: 'Call on arrival',
      isDefault: true,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.phone).toBe('+919876543210');
    }

    // PIN starting with 0 is invalid in India
    expect(
      addressSchema.safeParse({
        label: 'Work',
        recipientName: 'Aarav',
        phone: '9876543210',
        addressLine1: 'Flat 201, Green Park',
        locality: 'Bandra',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '000050',
        isDefault: false,
      }).success,
    ).toBe(false);

    // Indian mobile numbers cannot start with 1-5
    expect(
      addressSchema.safeParse({
        label: 'Other',
        recipientName: 'Aarav',
        phone: '1234567890',
        addressLine1: 'Flat 201, Green Park',
        locality: 'Bandra',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400050',
        isDefault: false,
      }).success,
    ).toBe(false);
  });
});
