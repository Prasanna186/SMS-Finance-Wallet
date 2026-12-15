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

If this project is stored in a private GitHub repository, open Actions → Android debug APK → Run workflow. The workflow downloads the Android SDK and uses the setup action's automatic SDK license acceptance. Review the licenses before running. Download the SMS-Finance-Wallet-debug artifact after a successful run and extract the APK. Each fresh runner can generate a different debug signing key. Use a stable private release key for distributed updates.

## Before testing with real accounts

- The APK bundles the web interface only. For server features, configure VITE_API_ORIGIN with your trusted HTTPS backend in a local .env file or GitHub repository variable before building. Without it, relative requests target the local web origin. Configure the server to allow the Capacitor origin and required request headers.
- Verify Firebase configuration and deployed access rules. Google sign-in still uses the browser popup flow and needs an Android-compatible implementation.
- Test navigation, balance masking, filters, transaction persistence and export with sample data first. Check narrow displays and dark mode.
- SMS entry is manual. This build requests no inbox permissions. Biometrics and native background processing are pending.
