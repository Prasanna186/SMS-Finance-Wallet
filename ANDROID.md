# SMS Finance Wallet for Android

The Capacitor app uses the ID `com.smswallet.finance`. Confirm this ID before registering Android OAuth credentials or releasing the app.

## Build on Windows

Install JDK 21, Android SDK Platform 36, Android SDK Build Tools 36 and platform tools. Set JAVA_HOME to the JDK 21 folder and ANDROID_HOME to the SDK folder. Review the SDK licenses in Android Studio. Use Node 24 and Bun 1.4.

Run these commands from the project folder.

```powershell
bun install --frozen-lockfile
bun run lint
bun run android:debug
```

The installable test file will be at `android/app/build/outputs/apk/debug/app-debug.apk`.

## Direct production APK distribution

The production key is kept locally in `.signing/` and is excluded from Git. On Windows the generated password is protected by the current Windows account. Make a portable encrypted backup before distributing the APK:

```powershell
./scripts/backup-release-key.ps1 -Destination 'E:/secure-backup/wallet-release.p12'
```

Choose a strong backup password when prompted and store it separately. Keep the backup in a secure location. Losing the signing key prevents normal updates for installed copies. Never commit or upload the key or password.

1. Set the version in `release-version.json`. Use `major.minor.patch` with minor and patch below 100. The code is `major * 10000 + minor * 100 + patch` and must increase for every release. Tests check the mapping.
2. Run **Build unsigned production APK** in GitHub Actions and download the `wallet-unsigned-release` artifact.
3. Sign locally using Android SDK Build Tools `apksigner` and the local key:

```powershell
./scripts/sign-release.ps1 -UnsignedApk 'C:/path/app-release-unsigned.apk' -ApkSigner 'C:/Android/Sdk/build-tools/36.0.0/apksigner.bat'
```

4. Verify the signed APK on a real device, including Google sign-in, sync and an in-place upgrade. Existing debug installs use a different key and cannot be upgraded in place. Export or verify cloud recovery before removing them.
5. Create a GitHub release with the matching tag, such as `v1.0.0`, and upload the signed file as `sms-finance-wallet.apk`. Include release notes and the SHA-256 printed by the signing script. Publish only after testing. Profile → App updates checks the latest published release and opens its APK download. Android handles installation and signature checks.

The update checker contacts GitHub only when the user selects **Check for updates**. It accepts only the expected release asset from this repository. No installation permission is requested by the wallet.

## Build with GitHub Actions

Open Actions → Android debug APK → Run workflow. Download the SMS-Finance-Wallet-debug artifact after a successful run and extract the APK. The workflow uses ANDROID_TEST_KEYSTORE_BASE64 and checks the signing certificate before upload. CI test builds starting with the accounts update can replace one another. Earlier builds and locally signed builds may use different keys. Export and verify any local data before removing an old installation. Use a separate private release key for production.

## Before testing with real accounts

Loan tracking requires the updated Firestore rules. Review `firestore.rules` before deploying it to the project and named database in your local Firebase configuration. Sign in with an account authorized to deploy rules, then run:

```powershell
npx firebase-tools login
node scripts/deploy-firestore-rules.mjs
```

This deploys the complete rules file for that database. It is a separate step from building the APK.

- The APK bundles the web interface only. For server features, configure VITE_API_ORIGIN with your trusted HTTPS backend in a local .env file or GitHub repository variable before building. Without it, relative requests target the local web origin. Configure the server to allow the Capacitor origin and required request headers.
- Verify Firebase configuration and deployed access rules. Android uses Credential Manager for Google sign-in. Each signing certificate must be registered in Firebase for com.smswallet.finance.
- Test navigation, balance masking, filters, transaction persistence and export with sample data first. Check narrow displays and dark mode.
- In SMS & Imports, enable detection and grant RECEIVE_SMS if available. The app does not request READ_SMS or SEND_SMS. For installation restrictions see [Android's RECEIVE_SMS permission](https://developer.android.com/reference/android/Manifest.permission#RECEIVE_SMS). Manual paste works without SMS permission.
- Test on a phone with an alphanumeric sender ID and a masked account matching the wallet. Check foreground and background delivery, then review the queue and confirm the account, merchant, amount, category and date. Android detection uses the SMS timestamp in India time. Sender names are not verified. Numeric senders, alerts without a four-digit mask and unsupported formats are skipped.
- The local review queue stores at most 100 encrypted summaries, separate from Firestore. The app prunes entries older than seven days when checking the queue. Signing out or disabling detection clears pending summaries. Imported transactions remain in the wallet.

## Android notifications

Open Settings & Alerts → On this phone and enable System notifications. Grant the Android permission when prompted. Use Send test notification to check the notification shade and tap behavior. Android notification settings also lets you change channel sounds and visibility.

Bill and loan reminders have a separate toggle. They are scheduled by Android WorkManager and may be delayed by device battery restrictions. Bank alert notifications require SMS detection and show a generic review prompt. Budget and other wallet alerts are delivered when the app loads updated wallet data. Remote push delivery while the app is closed is not configured.

Notification text omits transaction amounts and merchant names. Android controls lock-screen display and notification channel behavior.

## Optional wallet tools

- Open Settings & Alerts → On this phone to add the Android home-screen widget. It shows the current budget and upcoming card alert count. Tracked assets can be shown with a separate opt-in toggle. Balance hiding also masks the widget. The widget refreshes when the wallet loads updated data.
- Open Shared expenses to record each person's share, settle it, or reopen it. These balances are tracked separately from wallet transactions.
- In Add transaction, enter a foreign amount and your own INR exchange rate to convert it. The original amount and rate are retained in the transaction notes. The wallet uses INR as its accounting currency.
- Settings & Alerts includes category notification preferences. Budget, payment, bank, savings and insight alerts can be controlled separately.
- Open an account's reconciliation panel to review a CSV statement. Check matches and select missing entries before importing. Review suggested matches manually.

Shared expenses and notification preferences sync with the signed-in owner's wallet and are included in wallet backups. Test widget placement, privacy masking and notification delivery on an Android phone before publishing.
