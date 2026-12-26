# Open Decisions & Missing Configuration

This document tracks all business decisions, credentials, external provider configurations, and legal copy that **must not be invented** during Phase 1 (Customer Mobile App + Supabase Backend). Development uses safe `.env.example` placeholders and development-only sample seed data until these items are confirmed.

---

## 1. Credentials & Environment Secrets

### Mobile App (Public / Client-Safe Only)
- [x] `EXPO_PUBLIC_SUPABASE_URL` — Connected in `apps/mobile/.env` (git-ignored).
- [x] `EXPO_PUBLIC_SUPABASE_ANON_KEY` — Connected using Supabase Publishable Key in `apps/mobile/.env` (git-ignored).
- [ ] `EXPO_PUBLIC_RAZORPAY_KEY_ID` — Razorpay public Key ID (Test mode first, then Live).
- [ ] `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` — Google Maps Platform API key (restricted by Android package/SHA-1 and iOS bundle ID).
- [ ] `EXPO_PUBLIC_APP_SCHEME` — Custom deep-link URL scheme (e.g. `chefwarriors://`) for auth redirects and payment callbacks.
- [ ] `EAS_PROJECT_ID` — Expo Application Services project UUID (required for Expo Push Tokens and EAS builds).

### Supabase Edge Functions / Server-Only (NEVER put in mobile app)
- [ ] `SUPABASE_SERVICE_ROLE_KEY` — Used strictly inside Supabase Edge Functions / backend jobs.
- [ ] `RAZORPAY_KEY_SECRET` — Used in Edge Functions to create Razorpay orders and verify payment signatures.
- [ ] `RAZORPAY_WEBHOOK_SECRET` — Used in the Razorpay webhook Edge Function to verify webhook HMAC signatures.
- [ ] `EXPO_ACCESS_TOKEN` — Server-side Expo Push API token configured as a Supabase Edge Function secret.
- [ ] `INTERNAL_WEBHOOK_SECRET` — Server-side shared secret used by database triggers/admin workflows to invoke `send-order-notification`.

---

## 2. Restaurant & Single-Branch Business Details

- [ ] **Brand Identity:** Official restaurant name, tagline, app icon, splash logo, and brand color palette.
- [ ] **Branch Location:** Exact street address, latitude, and longitude for the single branch.
- [ ] **Delivery Eligibility Rules:** Maximum delivery radius (km), serviceable postal codes/localities, or geo-fence rules.
- [ ] **Operating Hours:** Opening and closing times per day of week, plus timezone (e.g., `Asia/Kolkata`).
- [ ] **Pricing & Currency:** Confirm `INR` (stored as integer `paise`, `1 INR = 100 paise`).
- [ ] **Tax Rules:** GST percentage(s), tax-inclusive vs. tax-exclusive menu pricing, and whether delivery fee is included in the taxable base (currently calculated on discounted subtotal + packaging fee).
- [ ] **Delivery & Order Rules:** Minimum order amount, base delivery fee, free-delivery threshold (confirm whether threshold applies before or after coupon discount), and optional packaging fee.
- [ ] **Support Contact Details:** Official customer support phone number, WhatsApp number/link, support email, and support hours.

---

## 3. Menu & Product Data Decisions

- [ ] **Initial Menu Catalog:** Production categories, products, high-resolution images (hosted in Supabase Storage), variants, and add-on groups.
- [ ] **Dietary Labels:** Confirm whether items carry `veg`, `non_veg`, `egg`, `vegan`, or omit the badge when unspecified.
- [ ] **Coupon Policies:** Launch promo codes, discount types (percentage/flat), caps, min order thresholds, and per-user limits.

---

## 4. Payments & Refunds (Razorpay India + COD)

- [ ] **Razorpay Integration Mode:** Native `react-native-razorpay` (requires Expo Dev Client / EAS prebuild; does not run inside standard Expo Go) vs. hosted Checkout / WebView fallback for Expo Go testing.
- [ ] **COD Eligibility:** Maximum order amount allowed for Cash on Delivery, or whether COD is always enabled.
- [ ] **Payment Failure / Retry Flow:** Timeout duration for `pending` online payments and stock/coupon reservation behavior.
- [ ] **Refund Workflow:** Automatic cancellation refunds vs. manual admin-triggered refunds in Phase 2.

---

## 5. Authentication & Push Notifications

- [ ] **Hosted Email Confirmations & SMTP:** Confirm whether **Confirm email** is enabled in Supabase Auth for production and configure a custom SMTP provider (default Supabase email has strict rate limits).
- [ ] **Email Auth Redirect Allowlist:** Add `chefwarriors://**` (and Universal Links / App Links if configured) to Supabase Auth **Redirect URLs** for email confirmation and password reset links.
- [ ] **Password Policy:** Confirm minimum password length (currently 8+ chars) and complexity requirements.
- [ ] **Phone OTP Provider (Future/Optional):** Select SMS provider in Supabase Auth (e.g., Twilio, MSG91, Vonage) before enabling phone OTP login.
- [ ] **Push Credentials:** Configure FCM v1 Service Account JSON (Android) and Apple APNs Key (iOS) in Expo/EAS for production push notifications.

---

## 6. Legal, Policies & App Store Metadata

- [ ] **Privacy Policy:** Final approved text and/or hosted URL.
- [ ] **Terms & Conditions:** Final approved text and/or hosted URL.
- [ ] **Cancellation & Refund Policy:** Final approved customer-facing policy text.
- [ ] **App Store Identifiers:** Final iOS `bundleIdentifier` and Android `package` name.
