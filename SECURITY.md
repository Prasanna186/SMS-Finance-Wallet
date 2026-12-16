# Security checks

Run `bun run security:test` with Java 21 and Node installed. This starts the local Firestore emulator using a demo project and tests owner isolation, verified sign-in, and loan validation. The Android workflow runs these checks before building the APK. Run the other tests with `node --import tsx --test --test-force-exit tests/*.test.mjs`.

The API limits authentication attempts by IP and AI requests by authenticated account. Limits are held in memory per server process. For multiple replicas, configure a shared rate-limit store at the gateway. Configure Express proxy trust to match the actual deployment topology before exposing the API.

Firestore rules must be deployed separately after changes to `firestore.rules`. This change does not alter the deployed rules. Firebase App Check enforcement remains a separate rollout. Android needs a Play Integrity integration and registered app before enforcement can safely be enabled for all clients. Monitor App Check metrics and test existing installations before enabling enforcement.

## Free-tier recovery

Users can opt into daily cloud snapshots in Profile. The app keeps three rotating copies in the same Firestore database, each limited to 150 KB. Snapshots run while the app is open and connected. Larger wallets can use Export data. These copies consume the project's Firestore quota and do not protect against loss of the entire database. Managed scheduled backups require a billing-enabled project. No billing upgrade is configured here.

Deploy `firestore.rules` to the configured database before enabling snapshots. The owner-only snapshot rules are covered by the emulator tests.

## App Check rollout

The Android bridge is available but disabled until `FIREBASE_ANDROID_CONFIG` is supplied as a GitHub Actions secret containing the matching Android `google-services.json`. Register the Android app and its signing certificate with Firebase App Check and configure Play Integrity first. For local builds, supply `android/app/google-services.json` and set `VITE_ANDROID_APP_CHECK_ENABLED=true` when building. Web clients can optionally set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` after registering a web provider.

Test token issuance on the actual distribution channel and review App Check metrics before enabling enforcement. Sideloaded debug APKs may require a separately configured debug provider for testing. Do not publish debug tokens.
