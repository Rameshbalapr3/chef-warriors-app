import {
  WEEKDAY_KEYS,
  isValidPostalCode,
  type AdminRestaurantSettings,
} from '@/lib/settingsValidation';

export type GuidedStepNumber = 1 | 2 | 3 | 4;

export type SettingsTabKey =
  | 'all'
  | 'guided'
  | 'profile'
  | 'hours'
  | 'delivery'
  | 'zones'
  | 'tax'
  | 'payments';

export interface ReadinessItem {
  id: 'identity' | 'phone' | 'hours' | 'pins' | 'live';
  title: string;
  done: boolean;
  detail: string;
  actionLabel: string;
  targetTab: Exclude<SettingsTabKey, 'all' | 'guided'>;
  guidedStep: GuidedStepNumber;
}

export function extractLatLngFromGoogleMapsUrl(
  rawUrl: string,
): { lat: number; lng: number } | null {
  const input = rawUrl.trim();
  if (!input) return null;

  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
  ];

  for (const regex of patterns) {
    const match = input.match(regex);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      };
    }
  }
  return null;
}

export function computeStoreReadiness(
  form: AdminRestaurantSettings,
  zonePinDrafts: Record<string, string>,
): {
  items: ReadinessItem[];
  completedCount: number;
  totalCount: number;
  nextPending: ReadinessItem | null;
} {
  const identityReady =
    form.name.trim().length >= 2 &&
    form.branch_name.trim().length >= 2 &&
    form.address_line.trim().length >= 3 &&
    form.city.trim().length >= 2 &&
    form.state.trim().length >= 2 &&
    isValidPostalCode(form.postal_code);

  const phoneReady = Boolean(form.support_phone && form.support_phone.trim().length >= 7);

  const hasOpenDay = WEEKDAY_KEYS.some((day) => {
    const sched = form.opening_hours[day];
    return Boolean(sched && !sched.closed);
  });

  const activeZonePins: string[] = [];
  for (const zone of form.delivery_zones) {
    if (!zone.is_active) continue;
    const draft = zonePinDrafts[zone.id];
    const pins =
      typeof draft === 'string'
        ? draft
          .split(/[,\s]+/)
          .map((p) => p.trim())
          .filter(Boolean)
        : zone.postal_codes;
    for (const pin of pins) {
      if (isValidPostalCode(pin)) activeZonePins.push(pin);
    }
  }
  const fallbackPins = form.serviceable_postal_codes.filter((p) => isValidPostalCode(p));
  const pinsReady =
    !form.delivery_enabled || activeZonePins.length > 0 || fallbackPins.length > 0;

  const liveReady =
    form.is_active && form.accepting_orders && form.is_open_override !== false;

  const items: ReadinessItem[] = [
    {
      id: 'identity',
      title: 'Hotel Name & Address',
      done: identityReady,
      detail: identityReady
        ? `${form.name} (${form.city})`
        : 'Add your hotel name, street address, city, state, and 6-digit PIN.',
      actionLabel: 'Fill Hotel Info',
      targetTab: 'profile',
      guidedStep: 1,
    },
    {
      id: 'phone',
      title: 'Customer Support Phone',
      done: phoneReady,
      detail: phoneReady
        ? `Contact: ${form.support_phone}`
        : 'Add a phone number so customers or riders can call if needed.',
      actionLabel: 'Add Phone',
      targetTab: 'profile',
      guidedStep: 1,
    },
    {
      id: 'hours',
      title: 'Shop Open Timings',
      done: hasOpenDay,
      detail: hasOpenDay
        ? 'Weekly schedule is set.'
        : 'At least 1 open day is needed so customers know when you cook.',
      actionLabel: 'Set Timings',
      targetTab: 'hours',
      guidedStep: 2,
    },
    {
      id: 'pins',
      title: 'Delivery Area PIN Codes',
      done: pinsReady,
      detail: !form.delivery_enabled
        ? 'Delivery is turned off (Pickup / paused).'
        : activeZonePins.length > 0
          ? `${activeZonePins.length} valid PIN code(s) active.`
          : fallbackPins.length > 0
            ? `${fallbackPins.length} fallback PIN code(s) active.`
            : 'Add at least one 6-digit PIN code where you deliver.',
      actionLabel: 'Add PIN Codes',
      targetTab: 'zones',
      guidedStep: 3,
    },
    {
      id: 'live',
      title: 'Store Open & Taking Orders',
      done: liveReady,
      detail: liveReady
        ? 'Live and accepting online orders.'
        : !form.is_active
          ? 'Restaurant Active switch is OFF.'
          : !form.accepting_orders
            ? 'Accepting Online Orders is paused.'
            : 'Shop is set to Temporarily Closed.',
      actionLabel: 'Check Store Status',
      targetTab: 'hours',
      guidedStep: 2,
    },
  ];

  const completedCount = items.filter((i) => i.done).length;
  const nextPending = items.find((i) => !i.done) ?? null;

  return {
    items,
    completedCount,
    totalCount: items.length,
    nextPending,
  };
}
