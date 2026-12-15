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

- The APK bundles the web interface only. For server features, configure VITE_API_ORIGIN with your trusted HTTPS backend in a local .env file or GitHub repository variable before building. Without it, relative requests target the local web origin. Configure the server to allow the Capacitor origin and required request headers.
- Verify Firebase configuration and deployed access rules. Android uses Credential Manager for Google sign-in. Each signing certificate must be registered in Firebase for com.smswallet.finance.
- Test navigation, balance masking, filters, transaction persistence and export with sample data first. Check narrow displays and dark mode.
- SMS entry is manual. This build requests no inbox permissions. Biometrics and native background processing are pending.
