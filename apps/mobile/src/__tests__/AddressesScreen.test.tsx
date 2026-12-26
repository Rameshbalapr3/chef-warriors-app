import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AddressesScreen from '@/app/address/index';
import * as addressService from '@/services/addressService';
import { useUiStore } from '@/store/uiStore';
import type { Address } from '@/types/database';

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require('react-native');
  return {
    router: {
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
    },
    Redirect: ({ href }: { href: { pathname: string; params?: Record<string, string> } }) =>
      React.createElement(Text, null, `Redirect:${href.pathname}:${href.params?.redirect ?? ''}`),
    useLocalSearchParams: () => ({ selectMode: '1' }),
  };
});

const mockUseAuth = jest.fn();
jest.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

const mockAddresses: Address[] = [
  {
    id: 'addr-1',
    user_id: 'user-1',
    label: 'Home',
    recipient_name: 'Aarav',
    phone: '+919876543210',
    address_line: 'Flat 101',
    landmark: null,
    locality: 'Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    postal_code: '560038',
    delivery_instructions: null,
    latitude: null,
    longitude: null,
    is_default: true,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'addr-2',
    user_id: 'user-1',
    label: 'Work',
    recipient_name: 'Aarav',
    phone: '+919876543210',
    address_line: 'Floor 3, Tech Park',
    landmark: 'Metro Gate',
    locality: 'Koramangala',
    city: 'Bengaluru',
    state: 'Karnataka',
    postal_code: '560034',
    delivery_instructions: 'Leave at reception',
    latitude: null,
    longitude: null,
    is_default: false,
    created_at: '',
    updated_at: '',
  },
];

function renderAddressesScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <QueryClientProvider client={qc}>
        <AddressesScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('AddressesScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useUiStore.setState({ selectedAddressId: null });
    mockUseAuth.mockReturnValue({ user: { id: 'user-1' } });
  });

  it('redirects unauthenticated user to sign-in', async () => {
    mockUseAuth.mockReturnValue({ user: null, isLoading: false });
    const view = await renderAddressesScreen();
    expect(view.getByText('Redirect:/(auth)/sign-in:/address')).toBeTruthy();
  });

  it('renders empty state when user has no addresses', async () => {
    jest.spyOn(addressService, 'fetchAddresses').mockResolvedValueOnce([]);
    const view = await renderAddressesScreen();
    await waitFor(() => expect(view.getByText('No saved addresses')).toBeTruthy());
  });

  it('renders saved addresses, persists selection, and sets default', async () => {
    jest.spyOn(addressService, 'fetchAddresses').mockResolvedValue(mockAddresses);
    const setDefaultSpy = jest
      .spyOn(addressService, 'setDefaultAddress')
      .mockResolvedValueOnce({ ...mockAddresses[1], is_default: true });

    const view = await renderAddressesScreen();
    await waitFor(() => expect(view.getByText('Home')).toBeTruthy());

    expect(view.getByText('Default')).toBeTruthy();
    expect(view.getByText('Selected')).toBeTruthy();

    await fireEvent.press(view.getByLabelText('Set Work as default'));
    expect(setDefaultSpy).toHaveBeenCalledWith('user-1', 'addr-2');

    await fireEvent.press(view.getByLabelText('Select Work address'));
    expect(useUiStore.getState().selectedAddressId).toBe('addr-2');
    expect(router.back).toHaveBeenCalled();
  });
});
