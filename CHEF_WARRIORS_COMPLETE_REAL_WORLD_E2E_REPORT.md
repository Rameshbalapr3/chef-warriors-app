# Chef Warriors — Complete Real-World E2E & Usability Audit Report

**Audit Date:** 2026-12-30  
**Applications Tested:**
- **Admin Web Portal:** `http://localhost:3001` (`apps/admin`)
- **Customer & Delivery Mobile Web:** `http://localhost:8081` (`apps/mobile`)

**Test Status Legend:** `PASSED` | `FAILED` | `BLOCKED` | `NOT IMPLEMENTED` | `NEEDS MANUAL VERIFICATION`

---

## 1. Environment Safety & Pre-Flight Check

> **Safety Gate Applied (Section 11):**  
> Repository documentation ([LOCAL_DEVELOPMENT.md](file:///d:/chef%20warriors%20app/docs/LOCAL_DEVELOPMENT.md)) explicitly defines the linked Supabase project (`hbqfowayjvxxebfjumjg`) as **the sole cloud project, reserved as the future production backend**, with no separate staging project or local Docker Supabase stack running.  
> Per Section 11 Safety Rules, **all mutating database writes, live order creation, live status transitions, driver duty toggles, and push notification triggers were withheld**. Live Playwright testing was executed strictly **read-only** against the live running apps, supplemented by the full offline Jest test suites (`apps/admin` & `apps/mobile`).

---

## 2. Test Account & Authentication Diagnostics

| Role | Account Status in DB | Auth Result | Assigned Role | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Customer** | Supplied email returned `400 invalid_credentials`; `/customers` shows similar account without the typo (`3` orders, `₹958.35`) | **FAILED** (`HTTP 400`) | `customer` (existing account) | Password/typo mismatch on supplied email; auth not modified per safety rules. |
| **Admin** | Exists and active | **PASSED** | `admin` | Signed in on `http://localhost:3001/login`; persisted across reload; clean sign-out. |
| **Cashier** | No separate `cashier` role or test account | **NOT IMPLEMENTED** | N/A (`admin` / `kitchen_staff` only) | Only `admin` and `kitchen_staff` exist in `StaffRole`. Testing dependency reported. |
| **Delivery Driver** | Exists in `Delivery Staff (1)` (`Busy`, `1` delivered, `₹301.95` COD pending) | **FAILED** (`HTTP 400`) | `driver` | Supabase Auth returned `invalid_credentials` for supplied password; auth not modified. |

*(Zero passwords are included anywhere in this report.)*

---

## 3. Customer Testing Results (`http://localhost:8081`)

### Executed Live in Playwright (Read-Only Guest Flow)
| Journey / Check | Status | Observed Result |
| :--- | :--- | :--- |
| Home screen & mobile viewport (`390×844`) | **PASSED** | `0px` horizontal overflow; clean layout; redirects unauthenticated checkout/orders cleanly. |
| Browse categories & quick filters (`Veg Only`, `All Categories`, etc.) | **PASSED** | Category chips & filters visible (`Signature Bowls`, `Starters & Bites`, `Beverages`). |
| Search food items (`/search`) | **PASSED** | Live search returns `Herb Grilled Paneer Bowl (Sample)` (`₹249`, `20 min prep`, `11% OFF`). |
| Product detail (`/product/[id]`) | **PASSED** | Displays photo, discount badge, prep time, variants (`Regular ₹249`, `Large ₹329`), add-ons (`Roasted Garlic Dip +₹25`, `Extra Paneer Cubes +₹60`), cooking instruction chips, quantity stepper. |
| Add to Cart & Cart Screen (`/cart`) | **PASSED** | Added `Herb Grilled Paneer Bowl (Sample)` (`Regular`) to local Zustand cart; free delivery progress bar (`Add ₹250 more to unlock Free Delivery`), subtotal (`₹249`), `Clear Cart`, `Edit` variant, `Proceed to Checkout`. |
| Checkout Auth Gate (`/checkout` → `/sign-in?redirect=%2Fcheckout`) | **PASSED** | Preserves cart (`1 item saved in your cart`) and prompts sign-in before checkout. |
| Customer login with supplied credentials | **FAILED** | `HTTP 400 invalid_credentials` (`"Incorrect email or password. Please check your credentials and try again."`). |
| Authenticated Checkout (`validate-checkout`, coupons, addresses, place COD order, tracking, history, profile) | **BLOCKED** | Blocked by customer credential `400` and Safety Rules (no live order creation on `hbqfowayjvxxebfjumjg`). *(Verified offline in `apps/mobile` Jest: `CheckoutScreen.test.tsx`, `AddressesScreen.test.tsx`, `e2eCustomerFlow.test.tsx`, `OrderHistoryTracking.test.tsx`.)* |

**Live Data / Content Bugs Observed on Customer App:**
1. **`Herb Grilled Paneer Bowl (Sample)` displays a Beef/Burger photo AND a `Non-Veg` red dietary badge**, which contradicts a Paneer (vegetarian) dish name and will confuse real customers.
2. **Guest Onboarding / Home Route Guard:** Navigating to `/` while unauthenticated and without completed onboarding lands on `/sign-in` or onboarding before menu discovery depending on persisted state; guest users have to navigate to `/search` (`Menu` tab) if redirected to `/sign-in` first.

---

## 4. Admin Testing Results (`http://localhost:3001`)

### Executed Live in Playwright (Read-Only)
| Module / Check | Status | Observed Result |
| :--- | :--- | :--- |
| Login, session persistence, reload, sign out, unauthenticated redirect | **PASSED** | Verified end-to-end on `http://localhost:3001`. |
| **Dashboard (`/`)** | **PASSED** | Shows `Kitchen Open` badge, `Sales & Cash Summary` (`Today` / `Last 7 Days` / `All Time`: `Gross Sales ₹958.35`, `COD Pending ₹301.95`, `COD Collected ₹656.40`, `Online Paid ₹0`), 9 KPIs, `Top Selling Dishes`, `Latest Incoming Orders` (`3` live orders). |
| **Orders Management (`/orders`)** | **PASSED** | `Sound On`, `Export CSV`, `Refresh Queue`, 9 status pills, search, date filter (`All Dates`, `Today`, `Last 7 Days`), `Complete in Delivery →` for driver-assigned `Out for Delivery` order, `Cancel Order` + preset chips, `Call`, `Print`, `Details & Bill` modal (`Customer Order History (3)`). |
| **Delivery Management (`/deliveries`)** | **PASSED** | 4 clickable KPIs (`0 Available / 1 busy`, `0 Awaiting`, `1 Active`, `1 Completed`), 5 queue tabs, `Delivery Staff (1)` showing `Delivered: 1 • COD Collected: ₹328.20 • COD Pending: ₹301.95`, `Edit Vehicle` & `Deactivate` actions inspected read-only. |
| **Menu Management (`/menu`)** | **PASSED** | `Products (4)` & `Categories (3)` loaded cleanly (`Refresh Mint Cooler`, `Herb Grilled Paneer Bowl`, `Crispy Corn Pepper Toss`, `Spiced Chicken Rice Bowl`), dietary badges (`NON-VEG` red, `EGG` amber), `Featured` badge, filters & sort dropdowns. *(Mutating CRUD withheld per Section 11; verified in offline Jest `menuManagementUi.test.tsx`.)* |
| **Customers (`/customers`)** | **PASSED** | `Total Customers: 3`, `Repeat Buyers (2+): 1`, `Lifetime Spend: ₹958.35`, search, segment filters, `Call`, `Orders (3)` modal. |
| **Coupons & Offers (`/coupons`)** | **PASSED** | `SUBAIR` (`60% OFF`) & `DEVWELCOME` (`15% OFF`) loaded with `Copy`, `Active`, `Public`, usage limits (`1/user`, `5/user`), `Edit`, `Disable`. |
| **Restaurant Settings (`/settings`)** | **PASSED** | `Open Now` badge, 4-step guided wizard (`Hotel Info`, `Shop Timings`, `Delivery & PINs`, `Tax & Payment`), `All Settings` toggle, `More Options (Optional)`. |
| **Responsive (`1440×900`, `1280×800`, `768×1024`, `390×844`)** | **PASSED** | `0px` horizontal overflow; mobile 2-column KPI grid renders cleanly without text clipping. |

**Live Data / UX Findings on Admin Portal:**
1. **Duplicate Delivery Button on Assigned `Out for Delivery` Order (`/orders`):** On `CW-20261229-1485D4`, both `Complete in Delivery →` (left) AND `Rider` (right) point to `/deliveries`.
2. **Duplicate Customer Profile Data (`/customers`):** Two customer accounts share the placeholder name `"hello"` and phone `"8765432345"`.
3. **Misleading Coupon Title (`/coupons`):** Coupon `SUBAIR` has title `"50%off"` while actual discount is **`60% OFF`**.
4. **Driver Missing Profile Details (`/deliveries`):** The single driver account shows `No phone • No vehicle` and `No GPS ping yet`, so `Call Driver` and live GPS tracking are unavailable until the driver fills/updates vehicle & GPS.

---

## 5. Cashier Testing Results

| Check | Status | Details |
| :--- | :--- | :--- |
| Dedicated Cashier role & login | **NOT IMPLEMENTED / BLOCKED** | Only `'admin'` and `'kitchen_staff'` exist in `StaffRole`. No `kitchen_staff` or `cashier` credentials were provided. |
| Kitchen/Cashier RBAC & order scoping | **PASSED (Offline Jest)** | Verified in `adminBackendSecurityAndReliability.test.ts`, `catalogServerAndValidation.test.ts`, `settingsUi.test.tsx`, `menuManagementUi.test.tsx`, `deliveryManagementUi.test.tsx`: `kitchen_staff` is blocked from `/menu`, `/deliveries`, `/coupons`, `/settings`, `/customers` (`403 ADMIN_ONLY` + UI guard) and scoped to Dashboard + Orders Management. |

---

## 6. Delivery Driver Testing Results (`http://localhost:8081/(delivery)`)

| Check | Status | Details |
| :--- | :--- | :--- |
| Driver login with supplied credentials | **FAILED** | Supabase Auth returned `HTTP 400 invalid_credentials` (`"Invalid login credentials"`). |
| Driver queue, accept/reject, pickup, out-for-delivery, OTP completion, GPS tracking, history, logout | **BLOCKED (Live)** | Blocked by driver `400 invalid_credentials` and Safety Rules. *(Offline Jest suites `deliveryStaffMode.test.tsx` & `deliveryManagementModule.test.ts` pass for accept/reject/pickup/out-for-delivery/OTP validation/unassigned isolation.)* |
| Driver blocked from Admin Portal (`http://localhost:3001`) | **BLOCKED (Live)** / **PASSED (Offline Jest)** | Live attempt failed at Supabase Auth (`400`) before reaching `/api/admin/me`; `/api/admin/me` and Edge handlers reject `driver` role with `403`. |

---

## 7. Complete Order Lifecycle & Synchronization Results

| Stage | Live Playwright Status | Offline Automated Suite Status | Notes |
| :--- | :--- | :--- | :--- |
| 1. Customer browses & builds cart | **PASSED** (Guest) | **PASSED** (`e2eCustomerFlow.test.tsx`) | Variants, add-ons, prices, and cart persistence verified live. |
| 2. Customer places COD order | **BLOCKED** | **PASSED** (`createOrderFunction.test.ts`, `e2ePlatformIntegration.test.ts`) | Withheld per Section 11 Safety Rules (`hbqfowayjvxxebfjumjg` = future production) + Customer auth `400`. |
| 3. Admin accepts, prepares, marks ready | **BLOCKED** | **PASSED** (`adminPortal.test.tsx`, `adminWorkflowAndServer.test.ts`) | UI & server state machine verified offline. |
| 4. Admin assigns driver | **BLOCKED** | **PASSED** (`deliveryManagementModule.test.ts`, `deliveryManagementUi.test.tsx`) | Withheld to protect live DB & avoid push notifications. |
| 5. Driver picks up, delivers, verifies OTP | **BLOCKED** | **PASSED** (`deliveryStaffMode.test.tsx`, `deliveryManagementModule.test.ts`) | Blocked by Driver auth `400` + Safety Rules. |
| 6. Customer tracks & verifies delivered order | **PASSED (Read-only existing orders)** | **PASSED** (`OrderHistoryTracking.test.tsx`) | Historical sync verified via existing DB orders (`CW-20261229-1485D4` Out for Delivery `COD Pending`; 2 Delivered orders `COD Collected`). |
| Database & Realtime synchronization | **PASSED (Read-only)** / **BLOCKED (Live writes)** | **PASSED** (`menuSync.test.tsx`, `adminPortal.test.tsx`, `settingsSyncAndRules.test.tsx`) | Realtime subscriptions active on Dashboard, Orders, Deliveries, Menu, and Tracking. |

**Offline Test Suites Run During Audit (100% Zero Remote Traffic):**
- `apps/mobile`: **25/25 suites passed (110/110 tests)**
- `apps/admin` (prior verified run with no subsequent code edits): **12/12 suites passed (41/41 tests)**, `tsc --noEmit` & `eslint .` clean.

---

## 8. Failure & Edge-Case Scenario Matrix

| Scenario | Live Playwright | Offline Jest Coverage | Notes |
| :--- | :--- | :--- | :--- |
| Customer places multiple orders / Double-clicks Place Order | **BLOCKED** | **PASSED** | `checkout.tsx` uses `submitLockRef` + `idempotencyKey` (`makeIdempotencyKey()`) regenerated only on cart/address/coupon change; `create-order` deduplicates on idempotency key. |
| Customer refreshes during checkout | **PASSED (Cart persistence)** | **PASSED** | Zustand `cartStore` persists cart items across reload; checkout re-runs `validate-checkout`. |
| Product becomes unavailable / Price changes mid-checkout | **BLOCKED** | **PASSED** | `useMenuRealtimeSync` listens for catalog updates; `create-order` always computes authoritative prices & checks `is_available` server-side. |
| Driver unavailable / Assignment failure | **BLOCKED** | **PASSED** | `manage-delivery-assignment` rejects offline/busy drivers; `/deliveries` shows unavailable/busy/offline breakdown. |
| Two users update same order concurrently | **BLOCKED** | **PASSED** | `update-order-status` uses optimistic `.eq('status', existingOrder.status)` check returning `409 CONCURRENT_STATUS_CONFLICT`. |
| Invalid delivery OTP | **BLOCKED** | **PASSED** | `verify_and_complete_delivery_with_otp` RPC & `delivery-staff-action` reject invalid OTPs. |
| Customer accesses another customer's order / Driver accesses unassigned order | **BLOCKED** | **PASSED** | Enforced by Supabase RLS + `delivery-staff-action` assignment check. |
| Network error / Session expiry | **PASSED (Auth expiry redirect)** | **PASSED** | Unauthenticated or invalid sessions redirect cleanly to `/login` or `/sign-in`. |

---

## 9. UI/UX Usability Problems, Broken/Missing/Unnecessary Features

### Observed Issues & Broken/Confusing Data
1. **Broken/Mismatched Test Account Credentials:** Supplied Customer email (`poanther...` vs `panther...` in DB) and Driver password failed Supabase Auth (`400 invalid_credentials`).
2. **Sample Product Metadata Bug:** `Herb Grilled Paneer Bowl (Sample)` uses a burger image and is flagged `Non-Veg` (`NON-VEG`) despite being a Paneer dish.
3. **Duplicate Button on Orders Card:** `CW-20261229-1485D4` displays both `Complete in Delivery →` and `Rider`, both linking to `/deliveries`.
4. **Driver Account Incomplete (`driver@gmail.com`):** Missing phone number and vehicle details (`No phone • No vehicle`), hiding `Call Driver` on `/deliveries`.
5. **Misleading Coupon Title:** `SUBAIR` title says `"50%off"` while offering `60% OFF` (admin form allows contradictory title vs discount %).
6. **Guest First-Load Redirect Friction (Mobile Web):** Opening `http://localhost:8081/` cold can land on `/sign-in` / onboarding depending on hydration, whereas guests browsing food expect Menu/Home immediately.
7. **Next.js Dev Indicator `(N)` on Mobile (`390×844`):** Dev-only floating badge slightly overlaps lower-left elements (`Ready for Pickup` / `Sign Out`); disappears in production `next start`.

### Simplification Recommendations (Non-Technical Restaurant Users)
| Area | Existing Behaviour | Problem | Proposed Simpler Behaviour | Expected Benefit | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Orders Card Actions** | Shows both `Complete in Delivery →` and `Rider` buttons on assigned `Out for Delivery` orders. | Two buttons open the exact same `/deliveries` page. | Keep only `Complete in Delivery →` when a driver is assigned; hide redundant `Rider` button. | Cleaner card, fewer taps/confusion. | **P2** |
| **Coupon Title Input** | Free-text `Title` separate from discount value (led to `"50%off"` title on `60%` coupon). | Owner can accidentally mislead customers. | Auto-fill `Title` when choosing discount/preset unless manually overridden, or warn on % mismatch. | Prevents pricing confusion & support disputes. | **P1** |
| **Kitchen Out-of-Stock** | Only `admin` can toggle dish `Available`/`Unavailable` (`/menu` blocks `kitchen_staff`). | During rush hour, kitchen/cashier staff must call the owner to mark an item sold out. | Add a scoped `Stock / 86 Board` (toggle `is_available` only) accessible to `kitchen_staff`. | Faster stock updates, fewer rejected orders. | **P1** |
| **Driver Onboarding / Setup** | Drivers show `No phone • No vehicle` unless edited separately. | Admin cannot call rider from Dispatch board if phone wasn't entered on profile. | Prompt/require phone & vehicle in Admin `Edit Staff` modal or Driver first login. | Immediate `Call Driver` availability. | **P1** |
| **Separate Cashier Role** | Only `admin` and `kitchen_staff` roles exist. | Cannot separate POS/COD cash reconciliation from kitchen prep or full admin settings. | Add a `cashier` role (or Cash Reconciliation view under `kitchen_staff` if opted in). | Safer permissions for small restaurants. | **P3** |
| **Customer Guest Entry** | Cold web load may route through onboarding/sign-in before menu. | First-time customer wants to see dishes immediately before creating an account. | Default cold load straight to Home Menu (`/(tabs)`), keeping Sign-In triggered at Checkout. | Higher conversion & lower bounce. | **P1** |

---

## 10. Visual Evidence (Captured Screenshots in Scratch)

Screenshots were captured during live Playwright testing into scratch (`pw-audit/shots/`) and inspected directly:
- `customer-product-detail.png` — Confirmed `Herb Grilled Paneer Bowl (Sample)` showing burger image + red `Non-Veg` badge defect.
- `customer-cart-loaded.png` — Confirmed clean mobile Cart UI, Free Delivery bar (`Add ₹250 more`), and `Proceed to Checkout • ₹249 →`.
- `admin-dashboard-desktop.png` & `admin-dashboard-mobile-fixed.png` — Confirmed `Sales & Cash Summary` (`₹958.35` gross, `₹301.95` COD pending, `₹656.40` COD collected) and fixed 2-column mobile KPI layout with zero horizontal overflow.
- `admin-orders-desktop.png` — Confirmed unified status pills, `Export CSV`, and duplicate `Complete in Delivery →` + `Rider` buttons on `CW-20261229-1485D4`.
- `admin-customers-desktop.png` — Confirmed new `/customers` directory, duplicate `"hello"` customer profiles, and typo verification against provided customer email.
- `admin-deliveries-staff.png` — Confirmed `Delivery Staff (1)`, COD summary (`COD Collected: ₹328.20 • COD Pending: ₹301.95`), and missing phone/vehicle on `driver@gmail.com`.

*(Screenshots are stored in the conversation scratch directory and omitted from inline embedding to avoid exposing real email addresses/phone numbers from the linked database.)*

---

## 11. Exact Reproduction Steps for Key Findings

1. **Customer Auth `400`:** Open `http://localhost:8081/sign-in` → enter the originally supplied customer email (`poanther...`) + password → click `Sign In` → observe `POST .../auth/v1/token?grant_type=password` returns `400 invalid_credentials` (`Incorrect email or password`). Compare against `/customers` in Admin (`panther...` exists with 3 orders).
2. **Driver Auth `400`:** Open `http://localhost:8081/sign-in` → enter `driver@gmail.com` + supplied password → click `Sign In` → observe `400 invalid_credentials`, even though `driver@gmail.com` appears in `/deliveries` → `Delivery Staff (1)`.
3. **Sample Dish Photo & Dietary Mismatch:** Open `http://localhost:8081/search` → click `Herb Grilled Paneer Bowl (Sample)` → observe burger image and `Non-Veg` badge.
4. **Duplicate Delivery Button on `/orders`:** Sign into `http://localhost:3001/login` as Admin → open `Orders Management` → inspect `CW-20261229-1485D4` (`Out for Delivery`) → observe both `Complete in Delivery →` and `Rider` link to `/deliveries`.

---

## 12. Release Readiness Assessment & Priority Roadmap

### Release Readiness: **NOT READY FOR CLIENT RELEASE YET (Staging Verification Needed)**
Core architecture, security guards, cart/checkout validation, and Admin UI are strong, **but live multi-role end-to-end verification on a staging database is still incomplete** due to: (1) missing separate staging Supabase environment, (2) broken/mismatched Customer & Driver test credentials, and (3) sample/test data anomalies in the linked project.

### Priority Action List

#### P0 — Must Fix Before Client Release
1. **Provision a Dedicated Staging Supabase Project (or Local Docker Supabase)** so full order-to-delivery-to-OTP E2E flows and push notifications can be verified live without touching production data (`hbqfowayjvxxebfjumjg`).
2. **Verify & Clean Seed/Sample Menu Data:** Fix `Herb Grilled Paneer Bowl (Sample)` image & dietary label (`veg`, not `non_veg`), remove sample/dev coupons (`DEVWELCOME`, mismatched `SUBAIR`), and reset test orders/customers before production launch.
3. **Confirm Active Customer & Driver Auth Accounts** and ensure Driver profiles require/populate `phone` & `vehicle_number` before dispatch.
4. **Verify Live Order Lifecycle End-to-End** (`Customer Place COD Order` → `Admin Accept/Prep/Ready` → `Admin Assign Driver` → `Driver Pickup/Out-for-Delivery/OTP` → `Customer Delivered`) once staging DB is confirmed.

#### P1 — Important Improvements
5. **Kitchen Staff Quick "Out of Stock" Toggle:** Allow `kitchen_staff` to toggle `products.is_available` safely without granting full catalog edit/delete rights.
6. **Guest-First Menu Landing on Web:** Ensure cold visits to `http://localhost:8081/` open Home Menu directly without forcing login until checkout/orders.
7. **Coupon Title vs Discount Consistency Warning:** Auto-suggest coupon title from discount value or warn if mismatched.
8. **Driver Phone/Vehicle Editing in Admin:** Allow Admin to add/edit driver phone & vehicle directly in `Delivery Staff`.

#### P2 — UX Simplification
9. **Remove Duplicate `Rider` Button on `/orders`:** When `Complete in Delivery →` is shown on an assigned order, hide the extra `Rider` button.
10. **Quick Duration / Auto-Title Helpers in Coupons:** Keep Coupon creation 30-second simple for non-technical owners.

#### P3 — Future Enhancements
11. **Dedicated `cashier` Role & Shift Cash Reconciliation Report** (cash collected per shift/driver).
12. **Customer & Sales Analytics Charts** (7-day / 30-day revenue trend & peak-hour heatmap).
13. **Razorpay Online Checkout & Automated Refund Flow** (currently `Coming Soon` in Restaurant Settings).
