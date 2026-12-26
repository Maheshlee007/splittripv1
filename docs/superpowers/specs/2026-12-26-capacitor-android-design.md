# SplitTrip as an Android app (Capacitor)

Branch: `feature-capacitor-android`, based on `feature-peer-v1`.

## Decision

Wrap the existing React/Vite PWA with Capacitor and keep its data in Android's own SQLite.

- A web app cannot do this job. SQLite compiled to WASM (Rust or C++, or the ready-made packages) stores its
  file in the browser's Origin Private File System, which falls under the same eviction rules as IndexedDB
  ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)),
  and no browser lets a page read SMS or other apps' notifications.
- A native rewrite would redo ~12k lines for no user-visible gain. The parts that must be native are native:
  storage, SMS, notifications.
- v0.1.0 used JSON files. Replaced in v0.2.0 because a write cut short could lose a file; SQLite
  transactions can't. It uses the platform's SQLite through ~100 lines of our own Java, no plugin dependency.

## What changed

| Area | Change |
|------|--------|
| `src/lib/storage.ts` | Facade: picks `storage.web.ts` (IndexedDB, unchanged) in the browser, `storage.native.ts` in the app. |
| `src/lib/storage.native.ts` | One key/value table (`StorePlugin.java`, `StoreDb.java`): `group/<id>`, `expense/<id>`, `lending/<id>`, ... in `splittrip.db`; bill photos in `photos.db`. Records hold `img:<key>` on disk and the data URL in memory, so UI/sync/export code is untouched. A failed read throws; it is never treated as "no data". |
| `src/lib/save-file.ts` | `saveFile()` and `shareText()`. Web: `<a download>` / `navigator.share`. Native: a copy in Documents/SplitTrip + the `@capacitor/share` sheet, because downloads do nothing in a WebView. All 11 download sites (PDF, Excel, JSON, PNG, backup) now go through it. |
| `src/lib/native.ts` | `isNative`, `publicOrigin()`, the back button, and the start screen (Personal in the app). Invite links use `VITE_PUBLIC_ORIGIN` (`.env.native`) instead of `https://localhost`. |
| `vite.config.ts` | `vite build --mode native` disables the service worker. |
| `android/` | Generated Capacitor project. Added CAMERA permission for QR scan and bill photos. |

## Where the data can still be lost

Never evicted by Android. Gone only on uninstall or "Clear data", and then:

- Google backup (if on for the phone) restores records after a reinstall signed with the same key. Bill photos
  are excluded because the limit is 25 MB per app (`res/xml/backup_rules.xml`, `data_extraction_rules.xml`).
- Me -> Export all writes a full JSON backup, photos included, to Documents/SplitTrip.

## Known gaps (deliberate)

- Biometric app lock uses WebAuthn, which Android WebView does not expose. The app falls back to the
  passcode lock automatically. Add `@aparajita/capacitor-biometric-auth` if fingerprint unlock is wanted.
- No data migration from the installed PWA: the app is a different origin. Use Backup -> Restore (JSON).
- Peer sync has no TURN relay, so two phones on mobile data often can't connect. Needs a paid or self-hosted server.
- Trip members are not cryptographically identified. Strangers with the invite link see only the trip and owner
  name until approved, but an approved member could still pretend to be another. Needs a key pair per member.
- Opening a shared invite link in the app (Android App Links) is not wired; the QR scanner and pasted
  codes still work.
- iOS platform not added (needs macOS). `npx cap add ios` is the only extra step.
- Launcher icon/splash are the Capacitor defaults. Replace with `npx @capacitor/assets generate`.

## Build and release

CI does it (`.github/workflows/build.yml`): unit tests, signed release APK, then `scripts/smoke-test.sh` runs that
APK on an emulator (SMS while closed, add, restart, update in place). Nothing is published unless all pass.

Signing: repo secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`. **Keep a private copy of the key.**
If it is lost, no future APK can update an installed app. Never commit it; the repo is public.

Local build (JDK 21 + Android SDK): `pnpm build:android`, then `pnpm android:open` or `pnpm android:run`.

## Payment capture (Android only)

Goal: when a UPI app or bank SMS says money went out, ask "add to expenses?".

- `SmsReceiver` reads incoming SMS (not from ordinary phone numbers). `PaymentNotificationListener` reads
  notifications of payment, bank and SMS apps only. Both feed `PaymentCapture.handle()`.
- `PaymentParser` is regex only, no AI. `src/test/resources/payment-samples.tsv` lists every format it must
  accept or ignore. When a bank's wording is missed, add the message there first (remove account and reference numbers).
- `PaymentDedupe`: the same amount from different sources within 10 minutes is one payment.
- Only amount, payee, source and time are queued, never the message. A notification asks "add it?"; the app then
  shows `PaymentPrompt`. Dismissing it keeps the payment for next time; "Not an expense" removes it.
- Permissions: Notification access, SMS, Notifications (Android 13+). For an APK installed from a file, Android 13+
  first needs App info -> menu -> "Allow restricted settings"; the Me page says so.
