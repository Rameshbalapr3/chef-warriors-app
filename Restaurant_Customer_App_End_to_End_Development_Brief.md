# RESTAURANT CUSTOMER MOBILE APP – END-TO-END DEVELOPMENT BRIEF

## Project decision
Build the **Customer Mobile App first** for one restaurant with one branch. Android and iOS. This phase includes the customer app and the Supabase backend needed by it. Do not build the Admin Dashboard or a separate Delivery App yet. Keep backend design ready for later driver/admin modules.

### Stack
- React Native + Expo + TypeScript
- Expo Router
- Supabase PostgreSQL, Auth, Storage, Realtime, Edge Functions
- React Hook Form + Zod where useful
- TanStack Query for server state
- Zustand only for justified local UI state
- Razorpay (India) + Cash on Delivery
- Google Maps Platform
- Expo Notifications
- Jest / React Native Testing Library and practical end-to-end smoke tests

## Instructions to Cursor / Antigravity
1. Inspect the existing repository, package manager, installed versions and current app before changing anything. Preserve useful work.
2. If empty, create a clean Expo TypeScript app with Expo Router. Do not overwrite an existing app blindly.
3. Do not stop at a plan or mockup. Implement working code, migrations, security policies, tests and documentation.
4. Work in milestones. Run typecheck, lint and relevant tests after each milestone; fix failures before continuing.
5. Use real Supabase integration for core features. Seed/sample data must be clearly development-only.
6. Never invent credentials, restaurant details, menu, prices, contact details or legal policies. Use documented placeholders and create `OPEN_DECISIONS.md`.
7. Never expose Supabase service-role keys, Razorpay secrets or webhook secrets in the mobile app.
8. Do not build Admin Dashboard or separate Driver App in this phase. Prepare data contracts for later integration.
9. Do not fabricate live location or ETA. Show accurate status and last-updated state if no valid driver location exists.
10. At completion, provide exact setup/run/test/build commands, completed features, known limitations and manual setup still required.

## Customer app features

### Authentication/profile
- Branding-ready splash and onboarding.
- Supabase customer sign-up/sign-in, session restore, sign-out.
- Email/password initially; structure auth so phone OTP can be added when SMS provider is configured.
- Forgot password, profile editing, graceful auth errors.

### Home/menu
- Restaurant branding, open/closed state, search, categories, featured/popular items, offers and cart shortcut.
- Fetch active categories/products from Supabase; never hardcode production menu.
- Product cards with image, name, description, price, optional offer price, veg/non-veg indicator only when supplied, availability.
- Product details with variants, add-ons, quantity and special instructions.
- Search/filter and loading, empty, error states.
- Revalidate product availability at checkout.

### Cart/checkout
- Add/remove/update quantity, variant/add-on selection, notes, clear cart.
- Persist cart locally; server revalidates products/prices before order creation.
- Saved addresses with create/edit/delete/select.
- Address: recipient name, phone, line, landmark, locality, city, state, postal code, delivery instructions.
- Show subtotal, discount, delivery fee, taxes and total separately.
- Server-side coupon validation and clear invalid/expired messages.
- COD and Razorpay online payment.
- Online payment must be verified server-side; never trust client callback alone.
- Final order review and explicit confirmation.

### Orders/tracking
- Confirmation with unique order number, items, address, payment method, amount and status.
- Active/past order history and order details.
- Statuses: Placed, Accepted, Preparing, Ready for Pickup, Out for Delivery, Delivered; handle Rejected, Cancelled, Payment Failed, Refund Pending/Refunded.
- Supabase Realtime updates only for the signed-in customer's own order.
- Tracking screen with map area, destination, status, last-updated time and ETA only when real route/location data exists.
- In this customer-only phase, if driver location is not yet connected, show: “Live location will appear once your order is out for delivery and the driver starts location sharing.”
- Never show a fake moving marker or fabricated ETA. Handle missing GPS/network and show last update time.

### Notifications/support/settings
- Expo push permission flow, token registration and refresh.
- Push is supplemental; order status remains correct from backend even if push fails.
- Configurable restaurant contact/support details; do not invent phone/WhatsApp.
- Profile, addresses, order history, privacy policy and terms placeholders.
- Request permissions only when the feature needs them.

## Database and backend
Create version-controlled Supabase SQL migrations. Use UUIDs, foreign keys, timestamps, indexes, constraints and updated_at handling. Store money as integer paise or another documented exact representation; never use floating point for prices.

Tables:
- `profiles`: auth user ID, name, phone, role; customer cannot self-change role.
- `restaurant_settings`: single-branch details, hours, delivery rules, tax, minimum order, currency, service status.
- `categories`: name, description, image, sort order, active.
- `products`: category, name, description, images, price, offer price, supplied dietary label, availability, sort order.
- `product_variants`: product, name, exact price/adjustment, active.
- `addons` and `product_addon_groups`: add-on prices and selection rules.
- `addresses`: customer-owned saved addresses.
- `coupons`: code, discount rules, validity and usage limits.
- `orders`: customer, unique order number, status, address snapshot, subtotal, discount, delivery fee, tax, total, payment method/status, notes, timestamps.
- `order_items`: immutable product/variant/add-on/name/price snapshots, quantity and line total.
- `payments`: provider IDs, amount, currency, status and safe verification metadata.
- `order_status_history`: old/new status, actor, note, timestamp.
- `delivery_assignments`: future-ready driver/order relationship.
- `driver_locations`: future-ready latest active delivery location with strict access control.
- `customer_push_tokens`: customer, Expo token, platform and updated time.

## Mandatory security/business rules
- Enable RLS on every exposed table; default deny and add minimum necessary policies.
- Customer reads/updates only their permitted profile fields, addresses, push tokens, and own orders/items.
- Customer cannot change role, order total, order status, payment status or another user's data.
- Public menu read exposes only active products/categories and safe fields.
- Order creation, pricing, coupon, delivery fee/tax and payment verification run server-side.
- Add idempotency/duplicate-order protection.
- Validate availability, quantities, variant/add-on ownership, coupon validity, service hours and delivery eligibility at checkout.
- Save order item/price snapshots so later menu changes do not alter historical orders.
- Keep private data private; use secure storage access.
- Driver location is collected only during active delivery with explicit permission and a documented retention policy. Customer app does not publish driver location.

## Suggested folder structure
```text
apps/mobile/
  app/
    _layout.tsx
    (auth)/sign-in.tsx
    (auth)/sign-up.tsx
    (tabs)/_layout.tsx
    (tabs)/index.tsx
    (tabs)/search.tsx
    (tabs)/orders.tsx
    (tabs)/profile.tsx
    product/[id].tsx
    cart.tsx
    checkout.tsx
    address/
    order/[id].tsx
    tracking/[id].tsx
  src/
    components/
    features/{auth,home,menu,cart,checkout,orders,tracking,profile}/
    lib/
    services/
    hooks/
    store/
    schemas/
    types/
    constants/
    theme/
  assets/
supabase/
  migrations/
  functions/
  seed.sql
```

## Milestones and acceptance criteria
- **M0 Setup:** app starts on simulator/device; README and `.env.example` exist; existing work preserved.
- **M1 UI/navigation:** primary routes work; reusable theme/components; safe areas and responsive layouts.
- **M2 Auth/profile:** signup/signin/session restore/signout work; no role escalation.
- **M3 Menu:** categories/products load from Supabase; search/details/variants/add-ons/availability work.
- **M4 Cart/addresses:** cart persists; address CRUD works; checkout revalidates server data.
- **M5 Orders/COD:** unique order created server-side; COD appears in history; duplicate submission prevented.
- **M6 Razorpay:** server creates payment order and verifies signature/webhook; pending/failure/success handled.
- **M7 Realtime/tracking:** own-order updates work; tracking fallback is honest when driver location is unavailable.
- **M8 Notifications/support:** push token registration and configurable support work.
- **M9 QA/release:** typecheck/lint/tests pass; RLS reviewed; Android/iOS build steps documented.

## Explicitly out of scope
- Admin Dashboard UI (phase 2).
- Separate Delivery App.
- Driver background GPS publisher (later driver module).
- Multi-restaurant marketplace or multi-branch management.
- Fake tracking, fake ETA, fake payment success, hardcoded production menu/prices.

## MASTER PROMPT – paste into Cursor / Antigravity

You are the senior mobile architect and implementation engineer for this project.

Build the production-minded CUSTOMER MOBILE APP first, end to end, following every requirement in this document. The business is one restaurant with one branch. The app must support Android and iOS. Use React Native + Expo + TypeScript, Expo Router, and Supabase (PostgreSQL, Auth, Storage, Realtime, and Edge Functions where needed).

WORK RULES:
1. Inspect the repository and installed toolchain before changing anything. Preserve useful existing work.
2. Do not just explain or generate a plan. Implement working code, migrations, policies, tests and documentation.
3. Work milestone by milestone. After each milestone run typecheck, lint and relevant tests, fix failures, then continue.
4. Do not invent credentials, restaurant information, prices, legal text, payment keys or contact details. Use `.env.example` placeholders and `OPEN_DECISIONS.md`.
5. Never put service-role keys or Razorpay secrets in the mobile app. Enforce RLS and server-side validation.
6. Build customer features only in this phase. Do not build admin dashboard or separate driver app. Prepare order/tracking data model for later driver integration.
7. Do not fabricate live driver locations or ETA. If no valid driver location exists, show the correct waiting/last-updated state.
8. Use real backend integration for core features; sample seed data is development-only.
9. At completion, provide exact run/test/build commands and a report of completed work, known limitations and manual setup required.

IMPLEMENT:
- Branding-ready splash/onboarding, customer signup/signin, session restore, profile and signout.
- Home, categories, search, product lists/details, images, availability, variants and add-ons.
- Cart with quantity/notes and persistent local state.
- Saved delivery addresses and address selection.
- Checkout with server-calculated subtotal, discount, delivery fee, tax and total.
- Coupon validation, COD and Razorpay integration with server-side payment verification/webhook handling.
- Order confirmation, unique order number, order history, order details and status timeline.
- Supabase Realtime updates restricted to the signed-in customer's own orders.
- Tracking screen that displays actual authorized location data when available; otherwise show status and a clear message that live location appears once a driver starts sharing it in a later driver-module phase.
- Expo push token registration and graceful permission handling.
- Support/profile/settings screens with configurable placeholders.
- Supabase migrations, seed data, RLS policies, indexes, constraints, Edge Functions, tests and README.

DATA/SECURITY:
Create a normalized schema for profiles, restaurant_settings, categories, products, product_variants, addons/add-on groups, addresses, coupons, orders, order_items, payments, order_status_history, future-ready delivery_assignments, future-ready driver_locations and customer_push_tokens.
Use UUIDs, foreign keys, timestamps, indexes, exact money representation, immutable order item/price snapshots. Customers cannot elevate roles, alter totals/status/payment state or read another customer's data. Validate availability, quantities, variant/add-on ownership, coupon rules, delivery eligibility and totals on the server. Add duplicate-order/idempotency protection.

QUALITY:
Use strict TypeScript, reusable feature-based architecture, accessible UI, safe areas, keyboard handling, loading/empty/error/retry states, sensible caching, image optimization and responsive layouts. Do not leave dead buttons or pretend integrations work.

START NOW:
First inspect the repository and report current state in a concise checklist. Then create/update the implementation plan and immediately begin M0/M1. Continue through all milestones possible with available credentials. If a credential is missing, implement the secure integration boundary and document exact manual setup needed, then continue. Do not stop at a mockup.
