# Firestore Security Specification — SMS Finance Wallet

## 1. Data Invariants
1. **Owner-Only PII & Financial Data Isolation**: Every document in `/users/{userId}` and all subcollections (`loginHistory`, `accounts`, `categories`, `transactions`, `ledgerEntries`, `budgets`, `goals`, `recurringPayments`, `scenarios`, `importBatches`, `notifications`) may only be accessed when `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`. Collection listing on `/users` is permanently disabled (`allow list: if false`).
2. **Master Gate for Subcollections**: Every single-document `create` or `update` inside a `/users/{userId}` subcollection verifies that `/users/{userId}` exists and `uid == request.auth.uid`. Every `allow list` explicitly filters `resource.data.userId == request.auth.uid` (or `resource.data.uid == request.auth.uid` for `loginHistory`).
3. **Immutable Identity & Server Timestamps**: `id`, `userId`/`uid`, `authProvider`, and `createdAt` cannot change after creation. `createdAt`, `lastLoginAt`, `updatedAt`, and `loggedInAt` must equal `request.time`.
4. **Strict Key & Volumetric Bounds**: No arbitrary extra ("ghost") fields are permitted (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` per action on update). All IDs match `^[a-zA-Z0-9_\-]+$` (`1..128` chars), all strings enforce explicit `size()` limits, and all lists enforce `.size()` and first-element type guards.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Profile/Ledger Read (`GET /users/uid_123/accounts/acc_1`)**: `request.auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write (`CREATE /users/uid_123/transactions/tx_1`)**: `request.auth.token.email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-User Spoof (`CREATE /users/uid_other/accounts/acc_1`)**: `request.auth.uid = 'uid_attacker'`, `data.userId = 'uid_other'` -> `PERMISSION_DENIED`.
4. **Shadow/Ghost Field Injection (`CREATE /users/uid_123/accounts/acc_1`)**: Valid fields + `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` rejects).
5. **Blanket User List Scrape (`LIST /users`)**: Authenticated user queries `/users` -> `PERMISSION_DENIED` (`allow list: if false`).
6. **Client-Spoofed Timestamp (`CREATE /users/uid_123/transactions/tx_1`)**: `createdAt` set to past date instead of `request.time` -> `PERMISSION_DENIED`.
7. **Immutable Field Tampering (`UPDATE /users/uid_123/transactions/tx_1`)**: Attempts to change `userId`, `id`, `accountId`, or `createdAt` -> `PERMISSION_DENIED`.
8. **Value Poisoning (`UPDATE /users/uid_123/accounts/acc_1`)**: Updates `name` to 5,000-character string -> `PERMISSION_DENIED` (`name.size() <= 120`).
9. **Path ID Poisoning (`CREATE /users/uid_123/transactions/bad$id`)**: Document ID contains `$` or exceeds 128 chars -> `PERMISSION_DENIED` (`isValidId`).
10. **Orphaned Subcollection Record (`CREATE /users/uid_123/accounts/acc_1`)**: Parent `/users/uid_123` does not exist -> `PERMISSION_DENIED` (`exists(...)` fails).
11. **Unbounded Array Poisoning (`CREATE /users/uid_123/categories/cat_1`)**: `merchantKeywords` contains 500 entries or non-string `[0]` -> `PERMISSION_DENIED`.
12. **Unscoped List Query (`LIST /users/uid_other/transactions`)**: Another signed-in user attempts to list `uid_other`'s transactions -> `PERMISSION_DENIED`.
