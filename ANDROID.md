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
- The local review queue stores at most 100 encrypted summaries, separate from Firestore. The app prunes entries older than seven days when checking the queue. Signing out or disabling detection clears pending summaries. Imported transactions remain in the wallet. Biometrics are pending.
