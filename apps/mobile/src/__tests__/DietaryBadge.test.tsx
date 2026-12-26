import { render } from '@testing-library/react-native';
import React from 'react';

import { DietaryBadge } from '@/components/ui/DietaryBadge';

describe('DietaryBadge', () => {
  it('renders nothing when dietary label is omitted or null', async () => {
    const view = await render(<DietaryBadge label={null} showText />);
    expect(view.toJSON()).toBeNull();
  });

  it('renders accessible indicator when dietary label is supplied', async () => {
    const view = await render(<DietaryBadge label="veg" showText />);
    expect(view.getByLabelText('Veg')).toBeTruthy();
    expect(view.getByText('Veg')).toBeTruthy();
  });
});
