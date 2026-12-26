# Phase 1 Implementation Checklist — Customer Mobile App & Supabase Backend

This checklist tracks all deliverables from `Restaurant_Customer_App_End_to_End_Development_Brief.md` across milestones **M0–M9**.

---

## Milestone M0: Setup & Architecture
- [x] Inspect existing workspace, Node.js, npm, and CLI tools
- [x] Initialize `apps/mobile` with React Native + Expo (SDK 58) + TypeScript + Expo Router
- [x] Install core dependencies (`@supabase/supabase-js`, `@tanstack/react-query`, `zustand`, `react-hook-form`, `zod`, `@hookform/resolvers`, `expo-secure-store`, `@react-native-async-storage/async-storage`, `expo-notifications`, `expo-constants`, `expo-linking`, `react-native-safe-area-context`, `react-native-maps`, `@expo/vector-icons`)
- [x] Configure TypeScript strict mode (`tsconfig.json`), ESLint (`eslint-config-expo`), Jest + React Native Testing Library
- [x] Create scalable feature-based folder structure under `apps/mobile/src/`
- [x] Create `supabase/` folder structure (`migrations/`, `functions/`, `seed.sql`, `config.toml`)
- [x] Configure `.env.example` safely (public vars only in mobile; server-only template in `supabase/.env.example`)
- [x] Create `README.md` and `OPEN_DECISIONS.md`
- [x] Verify Metro bundler startup/export, `typecheck`, `lint`, and unit/component tests pass

## Milestone M1: UI Foundation & Navigation
- [x] Design system tokens (`src/theme/tokens.ts`, `src/theme/useAppTheme.ts`)
- [x] Reusable UI primitives (`AppButton`, `AppInput`, `DietaryBadge`, `ScreenContainer`, `LoadingState`, `EmptyState`, `ErrorState`, `ConfigNoticeBanner`)
- [x] Expo Router root layout with `SafeAreaProvider`, `QueryClientProvider`, `AuthProvider`, and `SplashScreen` handling
- [x] Branding-ready Onboarding route (`src/app/onboarding.tsx`)
- [x] `(auth)` stack (`sign-in`, `sign-up`, `forgot-password`)
- [x] `(tabs)` navigation (`index` Home, `search`, `orders`, `profile`)
- [x] Stack routes (`product/[id]`, `cart`, `checkout`, `address/index`, `address/form`, `order/[id]`, `tracking/[id]`, `support`, `legal/[doc]`)

## Milestone M2: Database Schema, RLS & Auth/Profile
- [x] Migration `20261226000001_initial_schema.sql`: UUIDs, FKs, indexes, `updated_at` triggers, money stored strictly as integer `paise`, basis-points tax
- [x] Tables: `profiles` (with role-escalation protection trigger), `restaurant_settings`, `categories`, `products`, `product_variants`, `product_addon_groups`, `addons`, `addresses`, `coupons`, `orders`, `order_items`, `payments`, `order_status_history`, `delivery_assignments`, `driver_locations`, `customer_push_tokens`
- [x] Migration `20261226000002_rls_policies.sql`: RLS enabled on every table with default deny and customer/public active policies + Realtime publication
- [x] Development-only `supabase/seed.sql` (clearly marked non-production)
- [x] Supabase client with `expo-secure-store` chunked persistence and session listener
- [x] Auth service structured for Email/Password now and Phone OTP readiness later
- [x] Sign-up, Sign-in, Forgot Password, Session Restore, Sign-out, and Profile Editing screens
- [ ] Link live Supabase project credentials in `apps/mobile/.env` and push migrations (manual setup pending)

## Milestone M3: Home, Menu, Search & Product Details
- [x] Fetch `restaurant_settings`, active `categories`, active `products`, and public `coupons` via TanStack Query
- [x] Home screen: restaurant status banner, offers strip, category chips, product list, floating cart bar
- [x] Product card: image, name, description, price, optional offer price, dietary indicator only when supplied, availability
- [x] Search & filter screen with dietary/stock filters and loading, empty, error/retry states
- [x] Product detail screen: variants, add-on groups with min/max validation, quantity selector, special instructions

## Milestone M4: Cart, Saved Addresses & Checkout Preview
- [x] Persistent local cart store (`src/store/cartStore.ts`) using Zustand + AsyncStorage
- [x] Cart screen: quantity +/- controls, notes display, remove, clear cart, subtotal preview
- [x] Saved addresses CRUD screens (`src/app/address/index.tsx`, `src/app/address/form.tsx`)
- [x] Checkout screen: address selection, coupon apply, server-side pricing preview, payment method selector, explicit review confirmation

## Milestone M5: Server-Side Order Creation & Cash on Delivery (COD)
- [x] Edge Functions `validate-checkout` & `create-order` with `(user_id, idempotency_key)` duplicate-order protection
- [x] Server-side validation: open hours, product availability, variant/add-on ownership & rules, coupon validity, serviceable postal codes, exact paise totals
- [x] Atomic creation of `orders`, immutable `order_items` snapshots, `order_status_history`, and `payments`
- [x] Order confirmation/details screen (`src/app/order/[id].tsx`) & Orders history tab (`src/app/(tabs)/orders.tsx`)

## Milestone M6: Razorpay Online Payment & Server Verification
- [x] Edge Function `create-razorpay-order`
- [x] Edge Function `verify-razorpay-payment` (HMAC SHA-256 server signature check)
- [x] Edge Function `razorpay-webhook` (HMAC SHA-256 webhook verification for captured/failed/refunded)
- [x] Mobile integration boundary (`src/services/razorpayClient.ts`) with retry support
- [ ] Configure Razorpay keys and link `react-native-razorpay` in EAS Dev Build (manual setup pending)

## Milestone M7: Realtime Order Updates & Honest Tracking
- [x] Supabase Realtime subscription scoped to signed-in customer's order (`src/app/tracking/[id].tsx`)
- [x] Full status timeline + terminal/refund states
- [x] Platform-safe `TrackingMap.native.tsx` / `TrackingMap.web.tsx`
- [x] Honest driver-location fallback message & last-updated timestamp (no fabricated marker or ETA)

## Milestone M8: Push Notifications, Support & Settings
- [x] Expo Notifications permission flow & token registration (`src/services/notificationsService.ts`)
- [x] Configurable support screen (`src/app/support.tsx`) & legal placeholders (`src/app/legal/[doc].tsx`)

## Milestone M9: QA, Security Review & Release Readiness
- [x] Unit & component tests (`money`, `cartStore`, `schemas`, `orderStatus`, `DietaryBadge`)
- [x] Typecheck, ESLint, and Jest checks passing
- [ ] Live end-to-end verification against linked Supabase project & physical Android/iOS EAS build (pending credentials)
