# Security checks

Run `bun run security:test` with Java 21 and Node installed. This starts the local Firestore emulator using a demo project and tests owner isolation, verified sign-in, and loan validation. The Android workflow runs these checks before building the APK. Run the other tests with `node --import tsx --test --test-force-exit tests/*.test.mjs`.

The API limits authentication attempts by IP and AI requests by authenticated account. Limits are held in memory per server process. For multiple replicas, configure a shared rate-limit store at the gateway. Configure Express proxy trust to match the actual deployment topology before exposing the API.

Firestore rules must be deployed separately after changes to `firestore.rules`. This change does not alter the deployed rules. Firebase App Check enforcement remains a separate rollout. Android needs a Play Integrity integration and registered app before enforcement can safely be enabled for all clients. Monitor App Check metrics and test existing installations before enabling enforcement.
