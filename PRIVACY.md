# Privacy and account deletion deployment

The app includes an in-app privacy notice and account deletion controls. The web build also emits `privacy.html` and `delete-account.html` with their required assets.

Before public release:

1. Create a monitored privacy mailbox. `privacy@smsfinancewallet.in` is a suggestion if you own that domain.
2. Set `VITE_SUPPORT_EMAIL` in `.env` for local builds or the GitHub Actions repository variable for CI builds. Rebuild after changing it.
3. Host the built web pages and their `assets/` directory on a public HTTPS site. Verify both pages and the deletion email link without signing in. Submit the privacy and deletion URLs in Play Console.
4. Review the policy for your actual operator identity, contact details, processors, retention periods and applicable laws. Add any required disclosures before publishing.
5. Establish a process to verify emailed deletion requests and remove associated data and authentication accounts. The email link opens a request; it does not perform deletion automatically.
6. Test deletion with disposable Firebase accounts, including Google, password, interrupted network requests, and accounts with many records. Verify the Firebase Authentication user and all associated records are gone. Test the linked legacy server account if that backend is enabled.

Deletion currently runs from the signed-in client in batches and retries are necessary after an interruption. For production at scale, use a trusted server-side deletion job with durable progress tracking and a way to prevent concurrent writes from other devices. The client cannot guarantee cleanup of external backups or data retained by other services.
