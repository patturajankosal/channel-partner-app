# Manju Channel Partner Mobile App

React Native + TypeScript partner-only mobile application reproducing `R:\channel-partner` (`dev`), connected to the Manju development MMS Convex backend (`origin/dev` of `R:\manjusitedevelopment`), and styled with M Connect's semantic design system (`Inter` & `Geist Mono` fonts, light/dark palettes, floating glass bottom tab bar, capsule toasts).

> **Scope**: Partner/vendor flows only. Internal CPM / admin moderation screens, partner switching, site-visit marking, and booking overrides are intentionally excluded. Existing `R:\channel-partner`, `R:\manjusitedevelopment`, and M Connect repositories are untouched.

---

## 1. Architecture & Framework Choice

- **Framework**: **Expo SDK 58** with Continuous Native Generation (`npx expo prebuild --platform android`), **React Native 0.88**, **TypeScript 6**.
- **Why Expo CNG over manual React Native CLI**:
  - First-party maintained native modules for encrypted Keystore/Keychain storage (`expo-secure-store`), PDF & image picking (`expo-document-picker`, `expo-image-picker`), deep linking (`expo-linking`), custom fonts (`expo-font`), web document preview (`expo-web-browser`), and offline detection (`@react-native-community/netinfo`).
  - Generates a standard native `android/` Gradle project via `npx expo prebuild --platform android` for APK builds via `./gradlew assembleDebug`.
- **Package / Bundle ID**: `com.manjugroups.channelpartner`
- **Deep Link Scheme & Fallback**:
  - Custom app scheme: `manjucp://activate?token=<TOKEN>`
  - HTTPS App/Web links: `https://devcp-mg.theairix.com/activate?token=<TOKEN>` (dev) / `https://cp-mg.theairix.com/activate?token=<TOKEN>` (prod fallback).
  - If the mobile app is not installed on the partner's device, opening an HTTPS activation link resolves directly to the existing Channel Partner web portal `/activate` page.
  - Note: `https://devcp-mg.theairix.com/.well-known/assetlinks.json` currently returns HTTP `404`, so Android App Links remain `autoVerify: false` until the web portal hosts `assetlinks.json` with the app's signing certificate SHA-256 fingerprint.

---

## 2. Environment Setup & Running

1. Copy `.env.example` to `.env` and verify the target Convex development URLs (no secrets or admin keys belong in `.env`):

```env
EXPO_PUBLIC_CONVEX_URL=https://dev-convex-mg.theairix.com
EXPO_PUBLIC_CONVEX_SITE_URL=https://dev-convex-http-mg.theairix.com
EXPO_PUBLIC_PORTAL_WEB_URL=https://devcp-mg.theairix.com
EXPO_PUBLIC_APP_ENV=development
```

2. Install dependencies, run typecheck & unit tests:

```powershell
npm install
npm run typecheck
npm test
```

3. Build standalone QA APK (with JS bundle embedded, no Metro required — requires Java 21 & Android SDK):

```powershell
cd android
.\gradlew assembleRelease --no-daemon "-PreactNativeArchitectures=armeabi-v7a,arm64-v8a,x86_64"
```

   - Output standalone QA APK: `android/app/build/outputs/apk/release/manju-cp-qa-dev-v1.0.0-qa.apk` (points strictly to `development` backend, labeled `Manju CP (QA)` / `QA · DEV BUILD`, signed with debug keystore for QA testing—not a production release).
   - `./plugins/withDebugNetworkSecurity` configures Android network security:
     - **Debug builds** (`android/app/src/debug/res/xml/network_security_config.xml`): permits cleartext traffic only for local Metro/dev and trusts `system` + `user` CAs.
     - **Standalone builds** (`android/app/src/main/res/xml/network_security_config.xml`): enforces `cleartextTrafficPermitted="false"` (HTTPS-only), trusting `system` + `user` CAs when `EXPO_PUBLIC_APP_ENV !== "production"` (and `system` CAs only when `production`).

4. Start Metro for interactive testing on an Android emulator or physical device:

```powershell
npx expo start --android
```

---

## 3. Screen-to-Web & API Mapping

See [CONTRACT_INVENTORY.md](./docs/CONTRACT_INVENTORY.md) for the full API contract, M Connect visual token table, and `origin/dev` backend authorization review notes.

| Mobile Screen | Portal Web Route (`R:\channel-partner`) | Primary Backend Functions & HTTP Routes |
| --- | --- | --- |
| `LoginScreen` | `/login` | `cpAuth:requestLoginOtp`, `cpAuth:loginWithOtp`, `cpAuth:unifiedLogin` |
| `RegisterScreen` | `/register` | `channelPartners:validateReferringEmployee`, `channelPartners:registerChannelPartner` |
| `ApplicationStatusScreen` | `/status` | `channelPartners:checkApplicationStatus` |
| `ActivateScreen` | `/activate` | `cpAuth:verifyActivationToken`, `cpAuth:activateAccountAndSetPassword`, `cpActivationOtp:request` / `verify` / `activate` |
| `DashboardScreen` | `/dashboard` | `cpAuth:getSessionUser`, `cpLeads:listPartnerLeadsWithTracker`, `channelPartners:listDocuments`, `cpSettings:getSettings` |
| `LeadsScreen`, `SubmitLeadScreen`, `EditLeadScreen` | `/dashboard/leads`, `/dashboard/leads/new` | `cpLeads:listPartnerLeadsWithTracker`, `cpLeads:checkLeadDuplicate`, `cpLeads:submitLead`, `cpLeads:updatePartnerLead`, `GET /api/v1/airix/projects`, `/api/v1/airix/channel-partner/leads/import-job*` |
| `LeadTrackerScreen`, `LeadDetailScreen` | `/dashboard/lead-tracker` | `cpLeads:listPartnerLeadsWithTracker`, `cpSettings:getSettings` |
| `ProjectCommissionScreen` | `/dashboard/project-commission` | `GET /api/v1/airix/commissions/project-rules` (fallback `cpSettings:getProjectCommissionRules`) |
| `DocumentsScreen` | `/dashboard/documents` | `POST /api/v1/airix/channel-partner/documents/secure` (fallback `generateUploadUrl` + `uploadDocument`), `GET .../documents/secure/:type/preview`, `removeDocument`, `cancelPendingDocumentRevision`, `submitDocumentsForReview` |
| `NotificationsScreen` | `/dashboard/notifications` | `cpNotifications:listPartnerNotifications`, `cpNotifications:markNotificationRead`, `cpNotifications:markAllNotificationsRead` |
| `WorkflowScreen` | `/dashboard/workflow` | `cpSettings:getSettings`, dynamic lifecycle & capability guide |
| `ProfileScreen` | `/dashboard/profile` | `updateBasicDetails`, `updateAddressDetails` (token-scoped), `updateBusinessDetails`, `updateBankDetails`, `updateProfileImage`, `GET /api/v1/airix/location/pincode` (fallback `GET /api/pincode`), `cpAuth:logoutSession` |

---

## 4. Known Backend Gaps Preserved Without Modifying Server Code

Per scope constraints (`R:\manjusitedevelopment` is not deployed from here; `R:\channel-partner` and M Connect are untouched):

1. On deployed `origin/dev`, several `channelPartners:*` and `cpLeads:*` Convex functions (`getBankDetails`, `updateBasicDetails`, `updateBusinessDetails`, `updateBankDetails`, `updateProfileImage`, `listDocuments`, `uploadDocument`, `removeDocument`, `cancelPendingDocumentRevision`, `submitDocumentsForReview`, `checkLeadDuplicate`, `submitLead`, `updatePartnerLead`) accept `channelPartnerId` or `documentId` without requiring a `token` argument. So the mobile app binds identity exclusively from `cpAuth:getSessionUser({ token })`, prefers Bearer-authenticated `/api/v1/airix/*` HTTP endpoints where available, and restricts list/tracker queries to token-scoped endpoints.
2. Narrow local backend ownership fixes and tests were added in `R:\manjusitedevelopment\convex\cpNotifications.ts`, `cpLeads.ts`, `channelPartners.ts`, and `cpMobileSecurityAudit.test.ts` (not deployed/pushed): active non-expired session checks for notifications & lead tracker, strict recipient ownership in `cpNotifications:markNotificationRead`, and `token: v.optional(v.string())` ownership enforcement when `token` is passed on partner/lead/document functions (full removal of unauthenticated `channelPartnerId`-only access requires coordinated web+mobile cutover).
3. Staff/internal actions (`getAllPartnersBasic`, `recordSiteVisitConducted`, `markLeadBooked`) are not imported or exposed anywhere in the mobile app.
