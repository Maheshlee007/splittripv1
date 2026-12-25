# SplitTrip as an Android app (Capacitor)

Branch: `feature-capacitor-android`, based on `feature-peer-v1`.

## Decision

Wrap the existing React/Vite PWA with Capacitor. Do not rewrite it natively and do not add SQLite.

- The UI, balances math, WebRTC/MQTT/Firestore sync, QR handshake, PDF/Excel exports all run unchanged
  inside the WebView. A native rewrite would redo ~15k lines for no user-visible gain.
- Data is document-shaped: a trip is one nested JSON blob saved whole, personal records are small
  flat arrays. SQLite would only be a key/value wrapper around JSON strings plus a schema/migration
  layer and a WASM fallback for browser dev. JSON files give the same durability with none of that.
  Upgrade path if querying ever matters: `@capacitor-community/sqlite` behind `src/lib/storage.ts`.
- Bill photos leave the records and become real image files, which is what "native" storage buys here.

## What changed

| Area | Change |
|------|--------|
| `src/lib/storage.ts` | Facade: picks `storage.web.ts` (IndexedDB, unchanged) in the browser, `storage.native.ts` in the app. |
| `src/lib/storage.native.ts` | `@capacitor/filesystem`, app data dir: `meta.json`, `groups/<id>.json`, `personal_expenses.json`, `personal_budgets.json`, `payment_methods.json`, `lendings.json`, `images/<id>.<ext>`. Records on disk hold `img:<file>`; in memory they hold the data URL, so UI/sync/export code is untouched. Unreferenced images are deleted on save/delete. Writes are serialised per file. |
| `src/lib/save-file.ts` | `saveFile()` and `shareText()`. Web: `<a download>` / `navigator.share`. Native: write to cache + `@capacitor/share` sheet, because downloads do nothing in a WebView. All 11 download sites (PDF, Excel, JSON, PNG, backup) now go through it. |
| `src/lib/native.ts` | `isNative`, `publicOrigin()`. Invite links use `VITE_PUBLIC_ORIGIN` (`.env.native`) instead of `https://localhost`. |
| `vite.config.ts` | `vite build --mode native` disables the service worker. |
| `android/` | Generated Capacitor project. Added CAMERA permission for QR scan and bill photos. |

## Known gaps (deliberate)

- Biometric app lock uses WebAuthn, which Android WebView does not expose. The app falls back to the
  passcode lock automatically. Add `@aparajita/capacitor-biometric-auth` if fingerprint unlock is wanted.
- No data migration from the installed PWA: the app is a different origin. Use Backup → Restore (JSON).
- Opening a shared invite link in the app (Android App Links) is not wired; the QR scanner and pasted
  codes still work.
- iOS platform not added (needs macOS). `npx cap add ios` is the only extra step.
- Launcher icon/splash are the Capacitor defaults. Replace with `npx @capacitor/assets generate`.

## Build

Needs JDK 21 and Android Studio (or the SDK + `ANDROID_HOME`). Neither is installed on the dev
machine this was written on, so the APK has not been built yet.

```
# 1. set the deployed PWA URL once
echo VITE_PUBLIC_ORIGIN=https://your-splittrip-domain > .env.native

# 2. bundle + copy into android/
pnpm build:android

# 3. open in Android Studio, or run on a connected device
pnpm android:open
pnpm android:run
```

Debug: `chrome://inspect` attaches DevTools to the WebView.

## Payment capture (Android only)

Goal: when a UPI app or bank SMS says money went out, ask "add to expenses?".

- `PaymentNotificationListener` (NotificationListenerService) reads other apps' notifications;
  `SmsReceiver` reads incoming SMS. Both feed `PaymentCapture.handle()`.
- `PaymentParser` is regex only: amount (`₹`, `Rs.`, `INR`), a debit word (paid/debited/sent…), payee
  after "to / at / towards" or a VPA. Credits, refunds and OTPs are ignored. The same payment seen
  twice within two minutes (app notification + bank SMS) is kept once. No AI; `PaymentParserTest` pins
  the formats. If a bank's wording is missed, add a sample to the test and widen the regex.
- Matches are queued in SharedPreferences and a notification "₹250 paid to Swiggy" is shown. Opening
  the app shows `PaymentPrompt`: Personal expense / Add to trip / Skip. The Me page has a
  "Payment capture" section for the three permissions and a "Test with sample text" button.
- Permissions the user grants: Notification access (system settings page), SMS (runtime), and
  Notifications on Android 13+. A sideloaded APK is fine; Play Store would refuse RECEIVE_SMS.
