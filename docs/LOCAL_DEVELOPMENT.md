# Chef Warriors — Safe Local Development Guide (No Staging Project)

This guide defines how to continue local development and automated testing cleanly **without** a separate cloud staging project and **without modifying** the linked Supabase project (`hbqfowayjvxxebfjumjg` / `"mobile app"`), which is reserved as the future production backend.

---

## 1. Golden Safety Rules

1. **Never run remote-mutating Supabase CLI commands without explicit approval:**
   - Do **not** run `supabase db push`, `supabase db reset --linked`, `supabase functions deploy`, or `supabase link` against `hbqfowayjvxxebfjumjg`.
   - Do **not** execute ad-hoc SQL or seed scripts against the linked cloud project.
2. **Never copy `SUPABASE_SERVICE_ROLE_KEY` into `apps/admin/.env.local` or `apps/mobile/.env` for local offline work.**
   - Leaving `SUPABASE_SERVICE_ROLE_KEY` unset ensures Admin write APIs fail closed (`503 SERVICE_KEY_REQUIRED`) instead of mutating remote data.
3. **Do not expose secrets:** never prefix server secrets with `NEXT_PUBLIC_` or `EXPO_PUBLIC_`, and never commit `.env*` secret files (protected by `.gitignore` and `apps/mobile/.gitignore`).

---

## 2. Local Development & Testing Capabilities (Observed)

### Available Now (100% Offline, No Docker Required)
- **Customer Mobile (`apps/mobile`)**:
  - TypeScript strict check (`npm.cmd run typecheck`)
  - ESLint (`npx.cmd eslint .` or `$env:EXPO_NO_TELEMETRY="1"; npm.cmd run lint`)
  - **23 Jest suites / 101 tests** (`npm.cmd test -- --ci`) covering:
    - Auth UI & services (`AuthFlow.test.tsx`, `authService.test.ts`, `env.test.ts`)
    - Home/Menu/Cart/Addresses/Checkout UI (`CartScreen.test.tsx`, `AddressesScreen.test.tsx`, `CheckoutScreen.test.tsx`, `e2eCustomerFlow.test.tsx`, `responsiveLayout.test.tsx`)
    - Pure business rules & services (`money.test.ts`, `schemas.test.ts`, `cartStore.test.ts`, `addressModule.test.ts`, `checkoutService.test.ts`, `orderServiceCheckout.test.ts`, `menuService.test.ts`, `orderStatus.test.ts`, `menuSync.test.tsx`, `settingsSyncAndRules.test.tsx`, `notificationsModule.test.tsx`, `OrderHistoryTracking.test.tsx`, `DietaryBadge.test.tsx`)
    - Edge Function handlers offline (`createOrderFunction.test.ts` including concurrent atomic coupon tests & private coupon validation; `sendOrderNotificationFunction.test.ts`)
- **Admin & Kitchen Portal (`apps/admin`)**:
  - TypeScript strict check (`npm.cmd run typecheck`)
  - ESLint (`npm.cmd run lint`)
  - Production build (`npm.cmd run build` / `next build`)
  - **9 Jest suites / 26 tests** (`npm.cmd test -- --ci`) covering:
    - Admin security, missing env guards, staff role boundaries, CRUD validation (`adminBackendSecurityAndReliability.test.ts`, `catalogServerAndValidation.test.ts`, `settingsServerAndRules.test.ts`, `adminWorkflowAndServer.test.ts`)
    - Full Admin <-> Mobile <-> Edge Function integration (`e2ePlatformIntegration.test.ts`)
    - Admin UI & responsiveness (`adminPortal.test.tsx`, `adminResponsive.test.tsx`, `menuManagementUi.test.tsx`, `settingsUi.test.tsx`)

### Optional Future Upgrade: Full Local Supabase Stack (Requires Docker Desktop)
Currently, `docker` and global `supabase` CLI are not installed on this workstation. If you later want to test real PostgreSQL `00001`–`00007` migrations, `FOR UPDATE` RPC locks, RLS, and Deno Edge Functions locally without touching `hbqfowayjvxxebfjumjg`:
1. Install **Docker Desktop** and start it.
2. Run **local-only** Supabase commands (never passing `--linked` / `--remote`):
   ```powershell
   npx.cmd supabase@latest start
   npx.cmd supabase@latest db reset   # runs local 00001-00007 + seed.sql inside local Docker ONLY
   npx.cmd supabase@latest functions serve --env-file supabase/.env.staging.local
   ```
3. Point temporary local dev env overrides in your shell to `http://127.0.0.1:54321` (local Docker) rather than `hbqfowayjvxxebfjumjg`.

---

## 3. Why Existing Test Commands Cannot Modify `hbqfowayjvxxebfjumjg`

Verified across `apps/mobile/src/__tests__/` and `apps/admin/src/__tests__/`:
- Every Jest suite mocks `@/lib/supabase`, `@/lib/supabaseClient`, `@/lib/env`, service modules, or injects an in-memory `MockDatabase` / `ServiceDbClient` + synthetic `https://example.supabase.co` / `https://demo.supabase.co` URLs.
- Zero tests reference `hbqfowayjvxxebfjumjg`, invoke Supabase CLI deployment commands, or execute unmocked network calls to remote Supabase.
- `apps/mobile/src/lib/supabase.ts` disables session persistence and token auto-refresh whenever `JEST_WORKER_ID` is set.

---

## 4. Safe Local Dev Commands (PowerShell)

### Run Offline Checks & Tests (Zero Remote Traffic)
```powershell
# Admin Portal checks + build
Push-Location "apps/admin"
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci
npm.cmd run build
Pop-Location

# Mobile App checks
$env:EXPO_NO_TELEMETRY = "1"
Push-Location "apps/mobile"
npm.cmd run typecheck
npx.cmd eslint .
npm.cmd test -- --ci
Pop-Location
```

### Guarded Local UI Preview (Offline Mode — No Remote Calls)
To preview UI screens in `apps/admin` (`npm.cmd run dev`) or `apps/mobile` (`npm.cmd start`) **without contacting `hbqfowayjvxxebfjumjg`**, override the public URL/key inside the current PowerShell session before starting the dev server (leaves `.env` and `.env.local` unchanged):

```powershell
# Admin Portal UI offline preview (login/guard renders safely without touching remote Supabase)
$env:NEXT_PUBLIC_SUPABASE_URL = "https://placeholder.supabase.co"
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = "placeholder-anon-key-offline-dev"
Push-Location "apps/admin"
npm.cmd run dev
Pop-Location
```

```powershell
# Mobile App UI offline preview (displays offline ConfigNoticeBanner safely; zero remote requests)
$env:EXPO_PUBLIC_SUPABASE_URL = "https://placeholder.supabase.co"
$env:EXPO_PUBLIC_SUPABASE_ANON_KEY = "placeholder-anon-key-offline-dev"
$env:EXPO_NO_TELEMETRY = "1"
Push-Location "apps/mobile"
npm.cmd start
Pop-Location
```

> **Warning:** Running `npm.cmd run dev` or `npm.cmd start` **without** the shell overrides above uses `apps/admin/.env.local` and `apps/mobile/.env`, which point to `hbqfowayjvxxebfjumjg`. Avoid signing in or submitting orders in that mode until you explicitly intend to sync and test against your target backend.
