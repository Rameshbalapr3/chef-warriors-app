# Chef Warriors — Customer Mobile App (Phase 1)

Single-branch restaurant customer mobile application (Android & iOS) built with **React Native, Expo (SDK 58), TypeScript, Expo Router, TanStack Query, Zustand, React Hook Form + Zod, and Supabase**.

> **Phase Scope:** Customer Mobile App + Supabase Backend (PostgreSQL, Auth, RLS, Realtime, Edge Functions). Admin Dashboard and Driver App are explicitly out of scope for Phase 1; database contracts (`delivery_assignments`, `driver_locations`) are prepared for Phase 2+.

---

## Repository Structure

```text
.
├── apps/
│   └── mobile/                 # Expo + Expo Router TypeScript mobile app
│       ├── assets/             # App icons, splash, images
│       ├── src/
│       │   ├── app/            # Expo Router routes ((auth), (tabs), product, cart, checkout, address, order, tracking)
│       │   ├── components/     # Reusable UI primitives and shared components
│       │   ├── constants/      # Constants & legacy theme exports
│       │   ├── features/       # Feature-scoped UI & hooks (auth, home, menu, cart, checkout, orders, tracking, profile)
│       │   ├── hooks/          # Shared hooks
│       │   ├── lib/            # Env loader, Supabase client, money/paise helpers
│       │   ├── schemas/        # Zod validation schemas
│       │   ├── services/       # Supabase API & Edge Function service modules
│       │   ├── store/          # Zustand stores (persistent cart & minimal UI state)
│       │   ├── theme/          # Design tokens & theme hook
│       │   └── types/          # Database & domain TypeScript contracts
│       ├── .env.example        # Public mobile env template (NO secrets)
│       ├── app.json            # Expo configuration & plugins
│       └── package.json
├── docs/
│   └── IMPLEMENTATION_CHECKLIST.md
├── supabase/
│   ├── config.toml             # Supabase CLI config
│   ├── .env.example            # Edge Function server-side secrets template
│   ├── migrations/             # Version-controlled SQL schema & RLS policies
│   ├── functions/              # Edge Functions (validate-checkout, create-order, razorpay)
│   └── seed.sql                # DEVELOPMENT-ONLY sample seed data
├── OPEN_DECISIONS.md           # Pending credentials, business rules, and legal copy
└── README.md
```

---

## Security & Financial Design Rules

1. **No Secrets in Mobile App:** Never place `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, or `RAZORPAY_WEBHOOK_SECRET` in `apps/mobile/.env`.
2. **Exact Money Representation:** All prices, fees, discounts, and totals are stored and computed in integer `paise` (`1 INR = 100 paise`). Tax rates use integer basis points (`500` = `5.00%`).
3. **Server-Side Authority:** Order totals, coupon validation, availability checks, delivery eligibility, idempotency keys, and Razorpay signature/webhook verification execute strictly inside Supabase Edge Functions.
4. **Row Level Security (RLS):** Enabled on every table with default deny. Customers cannot elevate their `role`, alter order totals/status/payment state, or access another customer's data.
5. **Honest Tracking:** Never fabricates live driver coordinates or ETAs. When driver telemetry is unavailable, the tracking screen displays accurate order status, last-updated time, and a clear status notice.

---

## Prerequisites

- **Node.js** 20+ (verified on v24.22.1)
- **npm** 10+ (verified on 11.19.1)
- **Expo Go** (for quick UI testing) or **Android Studio / Xcode / EAS Build** (for native modules such as `react-native-razorpay` and production push notifications)
- **Supabase project** (Cloud or local Supabase CLI + Docker)

---

## Setup Instructions

### 1. Configure Mobile Environment Variables

```bash
cd "apps/mobile"
cp .env.example .env
```

Fill in `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and any available public keys in `apps/mobile/.env`. See `OPEN_DECISIONS.md` for all pending items.

### 2. Install Dependencies

```bash
cd "apps/mobile"
npm install
```

### 3. Supabase Database Setup (Migrations, RLS, Storage & Dev Seed)

Migrations are version-controlled under `supabase/migrations/` and **must be applied in numeric order**:

1. `20261226000001_initial_schema.sql` — Tables (`profiles`, `restaurant_settings`, `categories`, `products`, `product_variants`, `product_addon_groups`, `addons`, `addresses`, `coupons`, `orders`, `order_items`, `payments`, `order_status_history`, `delivery_assignments`, `driver_locations`, `customer_push_tokens`), UUID keys, foreign keys, indexes, integer `paise` money constraints, `updated_at` triggers, and role-escalation protection.
2. `20261226000002_rls_policies.sql` — Enables Row Level Security (default deny) on every table, column-level update restriction on `profiles`, customer-scoped read/write rules, active-menu-only public reads, and Realtime publication setup.
3. `20261226000003_storage_buckets.sql` — Configures `menu-images` (public read-only) and `avatars` (private, user-scoped) Storage buckets and policies.

#### Option A: Using Supabase CLI (Recommended)

```bash
npx supabase@latest login
npx supabase@latest link --project-ref <your-project-ref>
npx supabase@latest migration list --remote
npx supabase@latest db push --remote --dry-run
npx supabase@latest db push --remote
```

#### Option B: Using Supabase Dashboard SQL Editor

Run the three files in `supabase/migrations/` in exact order (`000001` → `000002` → `000003`) inside **SQL Editor**.

#### Development-Only Sample Data (`supabase/seed.sql`)

> **WARNING:** Never run `supabase/seed.sql` in production. All menu items, prices, coupon codes (`DEVWELCOME`), and restaurant details inside `seed.sql` are clearly labelled development placeholders.

For local or staging testing, execute `supabase/seed.sql` after all migrations are applied. Replace with real confirmed data documented in `OPEN_DECISIONS.md` before launch.

### 4. Deploy Edge Functions & Set Server Secrets

```bash
supabase secrets set \
  RAZORPAY_KEY_ID=rzp_test_... \
  RAZORPAY_KEY_SECRET=... \
  RAZORPAY_WEBHOOK_SECRET=...

supabase functions deploy validate-checkout
supabase functions deploy create-order
supabase functions deploy create-razorpay-order
supabase functions deploy verify-razorpay-payment
supabase functions deploy razorpay-webhook
```

---

## Run, Typecheck, Lint & Test Commands

From `apps/mobile`:

```bash
# Start Expo dev server
npm start

# Start on specific target
npm run android
npm run ios
npm run web

# Typecheck
npx tsc --noEmit

# Lint
npm run lint

# Run unit & component tests
npm test
```

*(On Windows PowerShell where `npm.ps1` / `npx.ps1` scripts are restricted by execution policy, use `npm.cmd` and `npx.cmd`.)*

---

## Building for Android & iOS (EAS)

```bash
cd "apps/mobile"
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform ios --profile preview
```

See `OPEN_DECISIONS.md` for required FCM v1 / APNs push credentials, Google Maps restricted API keys, and final app store identifiers.
