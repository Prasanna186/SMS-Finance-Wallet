# SMS Finance Wallet

A React and Capacitor wallet for tracking accounts, budgets and transactions. Paste bank messages or import a CSV. On Android, signed-in users can opt into incoming bank alert detection and review summaries before importing.

See [Android build instructions](ANDROID.md) for the test APK. Pushes to main and develop trigger a debug build.

## Local setup

1. Install Node 24 and Bun, then run `bun install --frozen-lockfile`.
2. Create `firebase-applet-config.json` at the project root with your Firebase web client configuration and a `firestoreDatabaseId` field. For GitHub Actions, store that JSON as the repository secret `FIREBASE_WEB_CONFIG`. Client settings are bundled into the app. Never include service account credentials.
3. Copy `.env.example` to `.env` and configure Gemini for AI features.
4. Run `bun run dev`.
